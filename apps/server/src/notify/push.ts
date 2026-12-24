// Web Push delivery (RFC 8030/8291/8292) via the web-push package.
// The sender is an interface so tests can record messages instead of sending them.
import type http from 'node:http';
import https from 'node:https';
// web-push 4 is a pure ES module without a default export; the types still come from @types/web-push.
import * as webpush from 'web-push';
import type { NotificationMessage } from '@family-tasks/shared';
import { getMeta, setMeta, type Db } from '../db/database.ts';

export interface VapidKeys {
  publicKey: string;
  privateKey: string;
}

/** Keys from the environment, else from the database, else newly generated and stored. */
export function loadVapidKeys(db: Db, configured: VapidKeys | null): VapidKeys {
  if (configured) return configured;
  const publicKey = getMeta(db, 'vapid_public_key');
  const privateKey = getMeta(db, 'vapid_private_key');
  if (publicKey && privateKey) return { publicKey, privateKey };
  const keys = webpush.generateVAPIDKeys();
  setMeta(db, 'vapid_public_key', keys.publicKey);
  setMeta(db, 'vapid_private_key', keys.privateKey);
  return keys;
}

export interface PushTarget {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

export interface SendResult {
  /** gone = the subscription no longer exists and must be removed. */
  outcome: 'sent' | 'gone' | 'failed';
  status?: number;
  error?: string;
  /** Failed, but trying again soon may work (no answer, 429, 5xx). */
  temporary?: boolean;
}

export interface PushSender {
  send(target: PushTarget, message: NotificationMessage, options: { ttlSeconds: number; urgency: 'normal' | 'high' }): Promise<SendResult>;
}

/**
 * POST the prepared request and settle on the status line alone, within a hard total deadline
 * (D-129). web-push's own `timeout` is only a socket idle timeout and never settles when the
 * endpoint trickles or closes mid-body, which would hold up the notification tick for everyone.
 * Endpoints are user-chosen, so the response body is never read.
 */
function postWithDeadline(details: webpush.RequestDetails, timeoutMs: number): Promise<number> {
  return new Promise((resolve, reject) => {
    let done = false;
    const finish = (fn: () => void) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      fn();
    };
    const req = https.request(details.endpoint, { method: details.method, headers: details.headers as http.OutgoingHttpHeaders }, (res) => {
      const status = res.statusCode ?? 0;
      res.destroy();
      finish(() => resolve(status));
    });
    const timer = setTimeout(() => {
      req.destroy();
      finish(() => reject(new Error(`push service did not answer within ${timeoutMs} ms`)));
    }, timeoutMs);
    req.on('error', (err) => finish(() => reject(err)));
    req.end(details.body ?? undefined);
  });
}

/**
 * The push services of the browsers (D-131). A subscription points at one of them; any other
 * address would let a signed-in user make the server POST to hosts of their choosing, for
 * example services in the home network. A leading dot allows the subdomains.
 */
export const WEBPUSH_HOSTS: readonly string[] = [
  'fcm.googleapis.com', // Chrome, Edge on Android, Samsung Internet, Opera, Brave
  'jmt17.google.com', // Vivaldi on the desktop: Google's second FCM endpoint (D-183)
  'updates.push.services.mozilla.com', // Firefox
  'web.push.apple.com', // Safari
  '.notify.windows.com', // Edge on Windows
];

/** The host of an endpoint for messages, or "?" if it is no URL. */
export function pushHost(endpoint: string): string {
  try {
    return new URL(endpoint).host || '?';
  } catch {
    return '?';
  }
}

/** An https URL on the default port of an allowed push service host. */
export function isPushServiceUrl(endpoint: string, hosts: readonly string[]): boolean {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:' || url.port !== '' || url.username || url.password) return false;
  const host = url.hostname.toLowerCase();
  return hosts.some((h) => {
    const allowed = h.toLowerCase();
    return allowed.startsWith('.') ? host.endsWith(allowed) && host.length > allowed.length : host === allowed;
  });
}

/** `allowedHosts` null: no host check (only for tests against a local push server). */
export function createWebPushSender(
  keys: VapidKeys,
  subject: string,
  timeoutMs = 10_000,
  allowedHosts: readonly string[] | null = null,
): PushSender {
  return {
    async send(target, message, options) {
      // Registered before D-131, or the list was narrowed since: never sent.
      if (allowedHosts && !isPushServiceUrl(target.endpoint, allowedHosts)) {
        return { outcome: 'failed', error: 'endpoint is not a known push service' };
      }
      try {
        const details = webpush.generateRequestDetails(target, JSON.stringify(message), {
          vapidDetails: { subject, publicKey: keys.publicKey, privateKey: keys.privateKey },
          TTL: options.ttlSeconds,
          urgency: options.urgency,
        });
        const status = await postWithDeadline(details, timeoutMs);
        if (status === 404 || status === 410) return { outcome: 'gone', status };
        if (status < 200 || status > 299) return { outcome: 'failed', status, error: `push service answered ${status}`, temporary: status === 429 || status >= 500 };
        return { outcome: 'sent', status };
      } catch (err) {
        return { outcome: 'failed', error: err instanceof Error ? err.message : String(err), temporary: true };
      }
    },
  };
}
