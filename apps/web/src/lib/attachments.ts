// Attachments in the browser: offline queue for uploads and deletions, image downscaling,
// authenticated previews and downloads. The metadata itself comes through the normal sync.
import { uuid, type Attachment, t, intlLocale } from '@family-tasks/shared';
import { authFetch, NetworkError } from './api.ts';
import { db, type PendingFile } from './db.ts';
import { getSession } from './session.ts';
import { showToast } from './ui-state.ts';

/** Photos are scaled down to this edge length before upload. */
export const MAX_IMAGE_EDGE = 2560;
const JPEG_QUALITY = 0.85;
const SCALABLE = new Set(['image/jpeg', 'image/png', 'image/webp']);
/** Types the browser may show inline from a blob (never HTML or SVG). */
const VIEWABLE = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif']);

export function isViewableImage(mime: string): boolean {
  return VIEWABLE.has(mime);
}

/** Large photos become JPEGs of at most MAX_IMAGE_EDGE px (this also drops EXIF incl. location). */
export async function shrinkImage(file: File): Promise<{ blob: Blob; name: string; type: string }> {
  const original = { blob: file as Blob, name: file.name || t('Datei'), type: file.type || 'application/octet-stream' };
  if (!SCALABLE.has(file.type) || typeof createImageBitmap !== 'function') return original;
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    return original;
  }
  const scale = Math.min(1, MAX_IMAGE_EDGE / Math.max(bitmap.width, bitmap.height));
  if (scale === 1) {
    bitmap.close();
    return original;
  }
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY));
  if (!blob || blob.size >= file.size) return original;
  const base = original.name.replace(/\.[^.]+$/, '');
  return { blob, name: `${base}.jpg`, type: 'image/jpeg' };
}

/** Queues files for a task; they upload right away when online, otherwise later. */
export async function addFiles(taskId: string, files: Iterable<File>): Promise<void> {
  const now = Date.now();
  let i = 0;
  for (const file of files) {
    const { blob, name, type } = await shrinkImage(file);
    await db.files.add({
      id: uuid(),
      task_id: taskId,
      kind: 'upload',
      file_name: name,
      mime_type: type,
      size_bytes: blob.size,
      blob,
      // Keeps the selection order even within the same millisecond.
      created_at: new Date(now + i++).toISOString(),
      error: null,
    });
  }
  void processFiles();
}

export async function removeAttachment(id: string, taskId: string): Promise<void> {
  const pending = await db.files.get(id);
  if (pending?.kind === 'upload') {
    // Not on the server yet: just drop it from the queue.
    await db.files.delete(id);
    return;
  }
  await db.files.put({
    id,
    task_id: taskId,
    kind: 'delete',
    file_name: '',
    mime_type: '',
    size_bytes: 0,
    created_at: new Date().toISOString(),
    error: null,
  });
  void processFiles();
}

export async function retryFile(id: string): Promise<void> {
  await db.files.update(id, { error: null });
  void processFiles();
}

async function taskStillPending(taskId: string): Promise<boolean> {
  return (await db.outbox.where('[entity+id]').equals(['task', taskId]).count()) > 0;
}

function uploadError(status: number): string {
  if (status === 413) return t('Die Datei ist zu groß für den Server.');
  if (status === 507) return t('Der Speicher für Anhänge ist voll. Erst andere Anhänge löschen.');
  if (status === 404) return t('Die Aufgabe ist nicht (mehr) sichtbar.');
  if (status === 403) return t('Keine Berechtigung.');
  return t('Hochladen fehlgeschlagen ({status}).', { status });
}

type Outcome = 'done' | 'wait' | 'stop';

async function upload(row: PendingFile): Promise<Outcome> {
  const form = new FormData();
  form.append('id', row.id);
  form.append('file', new File([row.blob!], row.file_name, { type: row.mime_type }));
  const res = await authFetch(`/tasks/${row.task_id}/attachments`, { method: 'POST', body: form });
  if (res.ok) {
    const attachment = (await res.json()) as Attachment;
    await db.transaction('rw', db.attachments, db.files, async () => {
      await db.attachments.put(attachment);
      await db.files.delete(row.id);
    });
    return 'done';
  }
  if (res.status === 404 && (await taskStillPending(row.task_id))) return 'wait';
  // 507 (storage full) is not temporary: the row gets an error and a retry button instead.
  if ((res.status >= 500 && res.status !== 507) || res.status === 429 || res.status === 401) return 'stop';
  if (res.status === 410) {
    await db.files.delete(row.id);
    return 'done';
  }
  const error = uploadError(res.status);
  await db.files.update(row.id, { error });
  showToast(t('„{name}“: {error}', { name: row.file_name, error }), 'error');
  return 'done';
}

async function remove(row: PendingFile): Promise<Outcome> {
  const res = await authFetch(`/attachments/${row.id}`, { method: 'DELETE' });
  if (res.ok || res.status === 404 || res.status === 410) {
    await db.transaction('rw', db.attachments, db.files, async () => {
      await db.attachments.delete(row.id);
      await db.files.delete(row.id);
    });
    return 'done';
  }
  // 507 (storage full) is not temporary: the row gets an error and a retry button instead.
  if ((res.status >= 500 && res.status !== 507) || res.status === 429 || res.status === 401) return 'stop';
  // Not allowed: the file stays, the queue entry goes.
  await db.files.delete(row.id);
  showToast(res.status === 403 ? t('Nur wer die Datei hochgeladen hat oder die Aufgabe verwaltet, darf sie löschen.') : t('Löschen fehlgeschlagen ({status}).', { status: res.status }), 'error');
  return 'done';
}

let running: Promise<void> | null = null;
let again = false;

/** Works through the queue in order; stops at the first network problem. */
export function processFiles(): Promise<void> {
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    if (!getSession() || !navigator.onLine) return;
    const rows = await db.files.orderBy('created_at').toArray();
    for (const row of rows) {
      if (row.error) continue;
      try {
        const outcome = row.kind === 'upload' ? await upload(row) : await remove(row);
        if (outcome === 'stop') break;
      } catch (err) {
        if (err instanceof NetworkError) break;
        throw err;
      }
    }
  })().finally(() => {
    running = null;
    if (again) {
      again = false;
      void processFiles();
    }
  });
  return running;
}

// ---------- reading files ----------

const previews = new Map<string, Promise<string | null>>();

/** Object URL of the server preview (cached for the session). */
export function previewUrl(id: string): Promise<string | null> {
  let p = previews.get(id);
  if (!p) {
    p = authFetch(`/attachments/${id}/preview`)
      .then(async (res) => (res.ok ? URL.createObjectURL(await res.blob()) : null))
      .catch(() => null);
    p.then((url) => url === null && previews.delete(id));
    previews.set(id, p);
  }
  return p;
}

export async function fetchFile(attachment: Pick<Attachment, 'id' | 'mime_type'>): Promise<Blob> {
  const res = await authFetch(`/attachments/${attachment.id}/download`);
  if (!res.ok) throw new Error(res.status === 410 ? t('Die Datei wurde gelöscht.') : t('Download fehlgeschlagen ({status}).', { status: res.status }));
  const blob = await res.blob();
  // The server always says octet-stream; only known image types get their real type back.
  return isViewableImage(attachment.mime_type) ? new Blob([blob], { type: attachment.mime_type }) : blob;
}

export function saveBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export async function downloadAttachment(attachment: Attachment): Promise<void> {
  try {
    saveBlob(await fetchFile(attachment), attachment.file_name);
  } catch (err) {
    showToast(err instanceof NetworkError ? t('Keine Verbindung zum Server.') : (err as Error).message, 'error');
  }
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  if (bytes < 1024 ** 3) return `${(bytes / 1024 / 1024).toLocaleString(intlLocale(), { maximumFractionDigits: 1 })} MB`;
  return `${(bytes / 1024 ** 3).toLocaleString(intlLocale(), { maximumFractionDigits: 1 })} GB`;
}
