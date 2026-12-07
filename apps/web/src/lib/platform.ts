// Browser or desktop app (Linux, Tauri, phase 6, D-086).
//
// In the browser the web client comes from the Mantado server, so the API is on the same origin.
// The desktop app ships the same client and loads it from its own origin; there the user enters
// the server address at login and every API call goes there.

const SERVER_KEY = 'mantado.server';

/** True inside the Tauri desktop app. */
export function isDesktop(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

/** Base URL of the server without trailing slash; '' in the browser (same origin). */
export function serverUrl(): string {
  if (!isDesktop()) return '';
  try {
    return localStorage.getItem(SERVER_KEY) ?? '';
  } catch {
    return '';
  }
}

export function setServerUrl(url: string): void {
  try {
    localStorage.setItem(SERVER_KEY, url);
  } catch {
    // storage unavailable: nothing to remember
  }
}

/**
 * "mantado.example.org" → "https://mantado.example.org". Accepts a pasted app or API address and
 * keeps a path prefix (server behind a sub-path). null if it is not an http(s) address.
 */
export function normalizeServerUrl(input: string): string | null {
  let value = input.trim();
  if (!value) return null;
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(value)) value = `https://${value}`;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  if (!url.hostname) return null;
  const path = url.pathname.replace(/\/+$/, '').replace(/\/api(\/v1)?$/, '');
  return `${url.origin}${path}`;
}

/** Full URL of an API path such as "/sync". */
export function apiUrl(path: string): string {
  return `${serverUrl()}/api/v1${path}`;
}

/** Address of the web app for links (invitations): the server's in the desktop app. */
export function webOrigin(): string {
  return serverUrl() || location.origin;
}
