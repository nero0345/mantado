// Profile photos (D-167). The picture of a user comes from /users/{id}/avatar?v=<version>; the
// version changes with every new photo, so a stored copy stays valid until the sync brings a new
// one. Copies live in the Cache API (also offline, also after a reload) and as blob URLs in memory.
import { useEffect, useState } from 'react';
import type { Me } from '@family-tasks/shared';
import { api, ApiRequestError, authFetch } from './api.ts';
import { apiUrl } from './platform.ts';

const CACHE = 'mantado-avatars';
const urls = new Map<string, Promise<string | null>>();

async function load(id: string, version: string): Promise<string | null> {
  const path = `/users/${id}/avatar?v=${encodeURIComponent(version)}`;
  const key = apiUrl(path);
  const store = typeof caches === 'undefined' ? null : await caches.open(CACHE).catch(() => null);
  let res = (await store?.match(key)) ?? null;
  if (!res) {
    const fresh = await authFetch(path).catch(() => null);
    if (!fresh?.ok) return null;
    res = fresh;
    await store?.put(key, fresh.clone()).catch(() => undefined);
  }
  return URL.createObjectURL(await res.blob());
}

/** Signing out: the faces belong to the account, too (D-207). */
export async function clearAvatars(): Promise<void> {
  urls.clear();
  if (typeof caches !== 'undefined') await caches.delete(CACHE).catch(() => false);
}

/** Blob URL of the photo, or null while loading, without a photo or when it cannot be fetched. */
export function avatarUrl(id: string, version: string): Promise<string | null> {
  const key = `${id}:${version}`;
  let p = urls.get(key);
  if (!p) {
    p = load(id, version).catch(() => null);
    p.then((url) => url === null && urls.delete(key));
    urls.set(key, p);
  }
  return p;
}

export function useAvatarUrl(id: string, version: string | null | undefined): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    setUrl(null);
    if (!version) return;
    let alive = true;
    void avatarUrl(id, version).then((u) => alive && setUrl(u));
    return () => {
      alive = false;
    };
  }, [id, version]);
  return url;
}

export async function uploadAvatar(file: Blob): Promise<Me> {
  const form = new FormData();
  form.append('file', file, 'avatar');
  const res = await authFetch('/me/avatar', { method: 'PUT', body: form });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string; message?: string };
    throw new ApiRequestError(res.status, body.error ?? 'error', body.message ?? res.statusText);
  }
  return (await res.json()) as Me;
}

export function removeAvatar(): Promise<Me> {
  return api<Me>('DELETE', '/me/avatar');
}
