// "Anhänge" section of the task detail: list, add (file picker, camera, drag and drop),
// image viewer, download and delete. Works offline through the queue in lib/attachments.ts.
import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Camera, Download, FileText, Paperclip, RotateCcw, Trash2 } from 'lucide-react';
import type { Attachment, SyncUser, Task } from '@family-tasks/shared';
import {
  addFiles,
  downloadAttachment,
  fetchFile,
  formatBytes,
  isViewableImage,
  previewUrl,
  removeAttachment,
  retryFile,
  saveBlob,
} from '../lib/attachments.ts';
import { db, type PendingFile } from '../lib/db.ts';
import { formatTimestamp, userName } from '../lib/format.ts';
import { useMediaQuery, useSyncStatus } from '../lib/hooks.ts';
import { Dialog } from './common.tsx';
import { t } from '@family-tasks/shared';

type Item = { kind: 'server'; attachment: Attachment } | { kind: 'pending'; file: PendingFile };

export function Attachments({
  task,
  me,
  full,
  users,
}: {
  task: Task;
  me: string;
  full: boolean;
  users: Map<string, SyncUser>;
}) {
  const attachments = useLiveQuery(() => db.attachments.where('task_id').equals(task.id).toArray(), [task.id]);
  const queued = useLiveQuery(() => db.files.where('task_id').equals(task.id).toArray(), [task.id]);
  const [viewing, setViewing] = useState<Attachment | null>(null);
  const [dropping, setDropping] = useState(false);
  const pickFile = useRef<HTMLInputElement>(null);
  const takePhoto = useRef<HTMLInputElement>(null);
  const touch = useMediaQuery('(pointer: coarse)');
  const offline = useSyncStatus().state === 'offline';

  const items = useMemo<Item[]>(() => {
    const deleting = new Set((queued ?? []).filter((f) => f.kind === 'delete').map((f) => f.id));
    const server: Item[] = (attachments ?? [])
      .filter((a) => !a.deleted_at && !deleting.has(a.id))
      .sort((a, b) => a.created_at.localeCompare(b.created_at))
      .map((attachment) => ({ kind: 'server', attachment }));
    const pending: Item[] = (queued ?? [])
      .filter((f) => f.kind === 'upload')
      .sort((a, b) => a.created_at.localeCompare(b.created_at))
      .map((file) => ({ kind: 'pending', file }));
    return [...server, ...pending];
  }, [attachments, queued]);

  const add = (files: FileList | null) => {
    if (files?.length) void addFiles(task.id, Array.from(files));
  };
  const onDrop = (e: DragEvent) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    setDropping(false);
    add(e.dataTransfer.files);
  };

  return (
    <div
      className={`field attachments${dropping ? ' is-over' : ''}`}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
        setDropping(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropping(false);
      }}
      onDrop={onDrop}
    >
      <span className="field__label">
        {t('Anhänge')} {items.length > 0 && items.length}
      </span>
      {items.length > 0 && (
        <ul className="attachments__list">
          {items.map((item) =>
            item.kind === 'server' ? (
              <ServerRow
                key={item.attachment.id}
                attachment={item.attachment}
                uploader={userName(users, item.attachment.uploader_id)}
                canDelete={full || item.attachment.uploader_id === me}
                onView={() => setViewing(item.attachment)}
              />
            ) : (
              <PendingRow key={item.file.id} file={item.file} offline={offline} />
            ),
          )}
        </ul>
      )}
      <div className="attachments__actions">
        <button type="button" className="btn btn--secondary btn--sm" onClick={() => pickFile.current?.click()}>
          <Paperclip size={16} /> {t('Datei hinzufügen')}
        </button>
        {touch && (
          <button type="button" className="btn btn--secondary btn--sm" onClick={() => takePhoto.current?.click()}>
            <Camera size={16} /> {t('Foto aufnehmen')}
          </button>
        )}
        {!touch && items.length === 0 && <span className="attachments__hint">{t('oder Dateien hierher ziehen')}</span>}
      </div>
      <input
        ref={pickFile}
        type="file"
        multiple
        hidden
        onChange={(e) => {
          add(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={takePhoto}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={(e) => {
          add(e.target.files);
          e.target.value = '';
        }}
      />
      {viewing && <ImageViewer attachment={viewing} onClose={() => setViewing(null)} />}
    </div>
  );
}

function Thumb({ src, mime }: { src: string | null; mime: string }) {
  if (src) return <img className="attachment__thumb" src={src} alt="" />;
  return (
    <span className="attachment__thumb attachment__thumb--icon" aria-hidden>
      {mime.startsWith('image/') ? <Camera size={20} /> : <FileText size={20} />}
    </span>
  );
}

function ServerRow({
  attachment,
  uploader,
  canDelete,
  onView,
}: {
  attachment: Attachment;
  uploader: string;
  canDelete: boolean;
  onView: () => void;
}) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    if (!attachment.has_preview) return;
    let alive = true;
    void previewUrl(attachment.id).then((url) => alive && setSrc(url));
    return () => {
      alive = false;
    };
  }, [attachment.id, attachment.has_preview]);
  const viewable = attachment.has_preview && isViewableImage(attachment.mime_type);
  return (
    <li className="attachment">
      <button
        type="button"
        className="attachment__main"
        onClick={() => (viewable ? onView() : void downloadAttachment(attachment))}
        title={viewable ? t('Anzeigen') : t('Herunterladen')}
      >
        <Thumb src={src} mime={attachment.mime_type} />
        <span className="attachment__text">
          <span className="attachment__name">{attachment.file_name}</span>
          <span className="attachment__meta">
            {formatBytes(attachment.size_bytes)} · {uploader}, {formatTimestamp(attachment.created_at)}
          </span>
        </span>
      </button>
      <button
        type="button"
        className="icon-btn icon-btn--sm"
        aria-label={t('„{name}“ herunterladen', { name: attachment.file_name })}
        onClick={() => void downloadAttachment(attachment)}
      >
        <Download size={18} />
      </button>
      {canDelete && (
        <button
          type="button"
          className="icon-btn icon-btn--sm"
          aria-label={t('„{name}“ löschen', { name: attachment.file_name })}
          onClick={() => {
            if (confirm(t('„{name}“ löschen?', { name: attachment.file_name }))) void removeAttachment(attachment.id, attachment.task_id);
          }}
        >
          <Trash2 size={18} />
        </button>
      )}
    </li>
  );
}

function PendingRow({ file, offline }: { file: PendingFile; offline: boolean }) {
  const src = useMemo(
    () => (file.blob && isViewableImage(file.mime_type) ? URL.createObjectURL(file.blob) : null),
    [file.blob, file.mime_type],
  );
  useEffect(() => () => void (src && URL.revokeObjectURL(src)), [src]);
  const state = file.error ?? (offline ? t('Wartet auf Verbindung') : t('Wird hochgeladen …'));
  return (
    <li className={`attachment is-pending${file.error ? ' is-failed' : ''}`}>
      <div className="attachment__main">
        <Thumb src={src} mime={file.mime_type} />
        <span className="attachment__text">
          <span className="attachment__name">{file.file_name}</span>
          <span className="attachment__meta">
            {formatBytes(file.size_bytes)} · {state}
          </span>
        </span>
      </div>
      {file.error && (
        <button type="button" className="icon-btn icon-btn--sm" aria-label={t('Erneut versuchen')} onClick={() => void retryFile(file.id)}>
          <RotateCcw size={18} />
        </button>
      )}
      <button
        type="button"
        className="icon-btn icon-btn--sm"
        aria-label={t('„{name}“ verwerfen', { name: file.file_name })}
        onClick={() => void removeAttachment(file.id, file.task_id)}
      >
        <Trash2 size={18} />
      </button>
    </li>
  );
}

function ImageViewer({ attachment, onClose }: { attachment: Attachment; onClose: () => void }) {
  const [blob, setBlob] = useState<Blob | null>(null);
  const [error, setError] = useState<string | null>(null);
  const url = useMemo(() => (blob ? URL.createObjectURL(blob) : null), [blob]);
  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url]);
  useEffect(() => {
    let alive = true;
    fetchFile(attachment).then(
      (b) => alive && setBlob(b),
      (err: Error) => alive && setError(err.message),
    );
    return () => {
      alive = false;
    };
  }, [attachment]);
  return (
    <Dialog title={attachment.file_name} onClose={onClose} wide>
      <div className="viewer">
        {url ? <img src={url} alt={attachment.file_name} /> : <p className="muted">{error ?? t('Wird geladen …')}</p>}
      </div>
      <div className="dialog__actions">
        <button className="btn btn--secondary" disabled={!blob} onClick={() => blob && saveBlob(blob, attachment.file_name)}>
          <Download size={16} /> {t('Herunterladen')}
        </button>
      </div>
    </Dialog>
  );
}
