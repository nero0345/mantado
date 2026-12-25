// Login state of this browser (one device token per browser).
import { uuid, type Me, t } from '@family-tasks/shared';
import { db } from './db.ts';

export interface Session {
  token: string;
  deviceId: string;
  user: Me;
}

const KEY = 'mantado.session';
const NODE_KEY = 'mantado.node';

type Listener = (s: Session | null) => void;
const listeners = new Set<Listener>();

function read(): Session | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Session) : null;
  } catch {
    return null;
  }
}

let current: Session | null = read();

export function getSession(): Session | null {
  return current;
}

export function setSession(session: Session | null): void {
  const stored = read();
  // Another tab signed someone else in meanwhile: that session is not ours to remove (D-201).
  const foreign = !session && !!current && !!stored && stored.token !== current.token;
  current = session;
  if (foreign) {
    for (const l of listeners) l(session);
    return;
  }
  try {
    if (session) localStorage.setItem(KEY, JSON.stringify(session));
    else localStorage.removeItem(KEY);
  } catch {
    // storage unavailable (private mode): keep the session in memory only
  }
  mirrorForServiceWorker(session);
  for (const l of listeners) l(session);
}

/**
 * All tabs of a browser share one session and one local database. When another tab signs in or
 * out, this one starts over with what is stored now; with its old token it would mix two accounts.
 */
export function followOtherTabs(reload: () => void): void {
  window.addEventListener('storage', (e) => {
    if ((e.key === KEY || e.key === null) && read()?.token !== current?.token) reload();
  });
}

/** The service worker cannot read localStorage: it finds token and device id in IndexedDB. */
export function mirrorForServiceWorker(session: Session | null = current): void {
  void db.meta
    .put({ key: 'sw.session', value: session ? { token: session.token, deviceId: session.deviceId } : null })
    .catch(() => undefined);
}

export function onSessionChange(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Stable id of this installation, used as HLC node id. */
export function nodeId(): string {
  try {
    let id = localStorage.getItem(NODE_KEY);
    if (!id) {
      id = uuid().replace(/-/g, '').slice(0, 16);
      localStorage.setItem(NODE_KEY, id);
    }
    return id;
  } catch {
    return uuid().replace(/-/g, '').slice(0, 16);
  }
}

export function defaultDeviceName(): string {
  const ua = navigator.userAgent;
  const os = /Android/i.test(ua)
    ? 'Android'
    : /iPhone|iPad/i.test(ua)
      ? 'iOS'
      : /Windows/i.test(ua)
        ? 'Windows'
        : /Mac OS/i.test(ua)
          ? 'macOS'
          : /Linux/i.test(ua)
            ? 'Linux'
            : '';
  const browser = /Firefox/i.test(ua) ? 'Firefox' : /Edg\//i.test(ua) ? 'Edge' : /Chrome/i.test(ua) ? 'Chrome' : /Safari/i.test(ua) ? 'Safari' : 'Browser';
  return os ? t('{browser} auf {os}', { browser, os }) : browser;
}
