// Service worker: offline app shell (precache) plus push notifications.
//
// Push messages carry a NotificationMessage (packages/shared/src/notify-text.ts). Reminders use the
// same tag the open app uses for its local reminders, so a device shows each reminder once.
// A "dismiss" message closes notifications that became stale elsewhere.
// Actions "Erledigt" / "Morgen": handled by an open app window if there is one (local first, via
// the outbox), otherwise directly against the API with the token of this device. A click on a
// notification about a task opens the quick view of the app (D-112).
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { clientsClaim } from 'workbox-core';
import { base64UrlToBytes, notificationOptions, postponeDate, toLocalDate, type NotificationMessage } from '@family-tasks/shared';
import { db } from './lib/db.ts';
import { keepShared, SHARE_TARGET } from './lib/shared-in.ts';

declare const self: ServiceWorkerGlobalScope & { __WB_MANIFEST: Array<{ url: string; revision: string | null }> };

// New versions take over immediately; the page reloads once (data lives in IndexedDB).
void self.skipWaiting();
clientsClaim();
cleanupOutdatedCaches();
precacheAndRoute(self.__WB_MANIFEST);
// API and event stream are never served from the cache.
registerRoute(new NavigationRoute(createHandlerBoundToURL('/index.html'), { denylist: [/^\/api\//] }));

// "Teilen → Mantado" of the installed web app (D-206, share_target in the manifest). What was shared
// waits in the local database; the app shows it and creates the task only after a tap, because any
// web page can send this form as well.
registerRoute(
  ({ url }) => url.pathname === SHARE_TARGET,
  async ({ request }) => {
    try {
      await keepShared(await request.formData());
    } catch {
      // unreadable: the app just opens
    }
    return Response.redirect('/', 303);
  },
  'POST',
);

interface SwSession {
  token: string;
  deviceId: string;
}

async function session(): Promise<SwSession | null> {
  return ((await db.meta.get('sw.session'))?.value as SwSession | null | undefined) ?? null;
}

type Action = 'done' | 'tomorrow';

async function showMessage(registration: ServiceWorkerRegistration, msg: NotificationMessage): Promise<void> {
  // A repeat (D-218) sounds again, but not a second time for the one the open app has just shown.
  const shown = msg.repeat === true && (await registration.getNotifications({ tag: msg.tag })).some((n) => n.data?.timestamp === msg.timestamp);
  // actions / timestamp / renotify are not in TypeScript's NotificationOptions yet.
  return registration.showNotification(msg.title, notificationOptions(msg, shown) as NotificationOptions);
}

self.addEventListener('push', (event) => {
  let msg: NotificationMessage;
  try {
    msg = event.data!.json() as NotificationMessage;
  } catch {
    msg = { type: 'task', tag: 'mantado', title: 'Mantado', body: event.data?.text() ?? '', url: '/', actions: false, timestamp: Date.now() };
  }
  event.waitUntil(msg.type === 'dismiss' ? closeNotifications(msg.tags ?? []) : showMessage(self.registration, msg));
});

/**
 * The task was done, deleted or moved on another device (decision D-057). Browsers expect every
 * push to show something; Chrome tolerates a few that do not, so the server sends these only to
 * devices that actually got the notification.
 */
async function closeNotifications(tags: string[]): Promise<void> {
  for (const tag of tags) {
    for (const n of await self.registration.getNotifications({ tag })) n.close();
  }
}

self.addEventListener('notificationclick', (event) => {
  const notification = event.notification;
  const data = (notification.data ?? {}) as ClickData;
  notification.close();
  event.waitUntil(handleClick(event.action, data, notification.tag));
});

interface ClickData {
  url?: string;
  task_id?: string;
  due_date?: string | null;
}

async function handleClick(action: string, data: ClickData, tag: string): Promise<void> {
  const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  const client = windows[0];
  if ((action === 'done' || action === 'tomorrow') && data.task_id) {
    if (client) {
      client.postMessage({ type: 'task-action', action, task_id: data.task_id });
      return;
    }
    if (await apiAction(action, data.task_id, data.due_date ?? null)) return;
    // No silent change from a URL (D-130): the quick view opens and the user taps the action there.
    await self.clients.openWindow(`/?task=${data.task_id}&quick=${encodeURIComponent(tag)}`);
    return;
  }
  // A notification about a task opens the quick view in the app (D-112): done, postpone,
  // snooze, or on to the details.
  if (data.task_id) {
    if (client) {
      await client.focus();
      client.postMessage({ type: 'quick', task_id: data.task_id, tag });
      return;
    }
    await self.clients.openWindow(`/?task=${data.task_id}&quick=${encodeURIComponent(tag)}`);
    return;
  }
  const url = data.url ?? '/';
  if (client) {
    await client.focus();
    client.postMessage({ type: 'open', url });
    return;
  }
  await self.clients.openWindow(url);
}

/** Changes the task on the server directly (no app window open). */
async function apiAction(action: Action, taskId: string, due: string | null): Promise<boolean> {
  const s = await session();
  if (!s) return false;
  // Same rule as the app; the due date is the one the notification was made for.
  const body =
    action === 'done'
      ? { status: 'done' }
      : { due_date: postponeDate('tomorrow', due, toLocalDate(new Date())) };
  try {
    const res = await fetch(`/api/v1/tasks/${taskId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${s.token}` },
      body: JSON.stringify(body),
    });
    return res.ok;
  } catch {
    return false;
  }
}

// The browser replaced the push subscription (expiry, key rotation): register the new one.
self.addEventListener('pushsubscriptionchange', (event) => {
  (event as ExtendableEvent).waitUntil(resubscribe());
});

async function resubscribe(): Promise<void> {
  const s = await session();
  if (!s) return;
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${s.token}` };
  const config = (await (await fetch('/api/v1/push/config', { headers })).json()) as { vapid_public_key: string };
  const subscription = await self.registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: base64UrlToBytes(config.vapid_public_key),
  });
  const json = subscription.toJSON();
  await fetch(`/api/v1/devices/${s.deviceId}/push`, {
    method: 'PUT',
    headers,
    body: JSON.stringify({ kind: 'webpush', endpoint: json.endpoint, keys: json.keys }),
  });
}
