// What "Teilen → Mantado" brought to the installed web app (D-206). The service worker keeps it in
// the local database until the app has shown it (components/SharedIn.tsx).
import { sharedTask } from '@family-tasks/shared';
import { db } from './db.ts';

/** Same path as share_target in vite.config.ts. */
export const SHARE_TARGET = '/share-target';
const KEY = 'share';
const MAX_FILES = 20;

export interface SharedIn {
  title: string;
  description: string | null;
  files: File[];
}

const field = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === 'string' ? value.trim() : '';
};

/** Keeps the newest share only. */
export async function keepShared(form: FormData): Promise<void> {
  const url = field(form, 'url');
  const text = field(form, 'text');
  const files = form.getAll('files').filter((f): f is File => f instanceof File && f.size > 0).slice(0, MAX_FILES);
  // Android puts the address of a page into the text, other systems into "url".
  const all = url && !text.includes(url) ? [text, url].filter(Boolean).join('\n') : text;
  const task = sharedTask(field(form, 'title'), all);
  if (!task.title && files.length === 0) return;
  await storeShared({ ...task, files });
}

export async function storeShared(shared: SharedIn): Promise<void> {
  await db.meta.put({ key: KEY, value: shared });
}

export async function readShared(): Promise<SharedIn | null> {
  return ((await db.meta.get(KEY))?.value as SharedIn | undefined) ?? null;
}

export async function forgetShared(): Promise<void> {
  await db.meta.delete(KEY);
}
