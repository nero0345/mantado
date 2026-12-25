// Notifications in the browser (concept: "Benachrichtigungen", phase 2).
//
// * Push: permission + Web Push subscription of this device, registered at the server. The server
//   sends reminders and change notifications even when no app window is open.
// * Local reminders: while the app is open, reminders of the next 24 hours are scheduled here as
//   well, so they also come without network. Push and local use the same tag: one notification.
// * Cleanup: reminder notifications of tasks that are done, deleted or rescheduled are closed.
// * Actions from notifications ("Erledigt", "Morgen") arrive from the service worker as messages.
// * Desktop app (D-087): no service worker and no Web Push. The device registers as "poll" like the
//   Android app; after every sync it fetches its inbox, and the desktop shows everything natively.
import { liveQuery, type Subscription } from 'dexie';
import { navigate } from 'wouter/use-browser-location';
import { base64UrlToBytes, isQuietTime, notificationOptions, reminderMessage, remindersBetween, remindersForTask, taskIdOfReminderKey, type Device, type Me, type PushConfig, type NotificationMessage, type PushMessages, type PlannedReminder, type ReminderItem, reminderPrefsOf, type Task, type Topic, withoutArchived, language, t } from '@family-tasks/shared';
import { api } from './api.ts';
import { postpone, setStatus } from './actions.ts';
import { db } from './db.ts';
import {
  closeDesktopNotifications,
  type DesktopAction,
  initAutostart,
  onDesktopAction,
  openDesktopNotifications,
  showDesktopNotification,
} from './desktop.ts';
import { isDesktop } from './platform.ts';
import { awaitTestMessage, withTimeout, type TestOutcome } from './inbox-guard.ts';
import { getSession, setSession } from './session.ts';
import { sync } from './sync.ts';
import { taskStore } from './task-store.ts';
import { openQuick, openTask, showToast, type QuickEntry } from './ui-state.ts';

const HORIZON_MS = 24 * 60 * 60_000;

export type PushSupport = 'ok' | 'insecure' | 'ios-install' | 'unsupported';

export function pushSupport(): PushSupport {
  if (isDesktop()) return 'ok';
  if (!window.isSecureContext) return 'insecure';
  const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  if (supported) return 'ok';
  return /iPhone|iPad/i.test(navigator.userAgent) ? 'ios-install' : 'unsupported';
}

export function permission(): NotificationPermission | 'unsupported' {
  // The Linux desktop has no permission prompt for notifications.
  if (isDesktop()) return 'granted';
  return 'Notification' in window ? Notification.permission : 'unsupported';
}

export function householdTimeZone(me: Me | undefined): string {
  return me?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
}

// ---------------------------------------------------------------- this device's settings

type DeviceListener = (device: Device | null) => void;
let currentDevice: Device | null = null;
/** The server confirmed currentDevice since this start; until then it is what was stored last time. */
let deviceLoaded = false;
const DEVICE_KEY = 'mantado.device';
const deviceListeners = new Set<DeviceListener>();

export function getCurrentDevice(): Device | null {
  return currentDevice;
}

export function onDeviceChange(listener: DeviceListener): () => void {
  deviceListeners.add(listener);
  return () => deviceListeners.delete(listener);
}

/** The settings of this device as last seen, so a start without network can plan reminders (D-199). */
function storedDevice(): Device | null {
  try {
    const device = JSON.parse(localStorage.getItem(DEVICE_KEY) ?? 'null') as Device | null;
    return device && device.id === getSession()?.deviceId ? device : null;
  } catch {
    return null;
  }
}

function setCurrentDevice(device: Device | null): void {
  currentDevice = device;
  deviceLoaded = device !== null;
  try {
    if (device) localStorage.setItem(DEVICE_KEY, JSON.stringify(device));
    else localStorage.removeItem(DEVICE_KEY);
  } catch {
    // no storage: only known while the page is open
  }
  for (const l of deviceListeners) l(device);
  reminders.replan();
}

export async function loadCurrentDevice(): Promise<Device | null> {
  try {
    const devices = await api<Device[]>('GET', '/devices');
    const device = devices.find((d) => d.current) ?? null;
    setCurrentDevice(device);
    // Push texts come in the language this device shows (D-115).
    if (device && device.language !== language()) setCurrentDevice(await api<Device>('PATCH', `/devices/${device.id}`, { language: language() }));
  } catch {
    // offline: keep what we have
  }
  return currentDevice;
}

export async function updateCurrentDevice(patch: Partial<Pick<Device, 'notifications_enabled' | 'quiet_start' | 'quiet_end' | 'notify_days' | 'name' | 'language'>>): Promise<Device> {
  const session = getSession()!;
  const device = await api<Device>('PATCH', `/devices/${session.deviceId}`, patch);
  setCurrentDevice(device);
  return device;
}

/** Fresh profile (reminder defaults, time zone) after start; older sessions lack the new fields. */
export async function refreshMe(): Promise<void> {
  const session = getSession();
  if (!session) return;
  try {
    const user = await api<Me>('GET', '/me');
    if (getSession()?.token === session.token) setSession({ ...session, user });
  } catch {
    // offline
  }
}

// ---------------------------------------------------------------- push subscription

function sameKey(current: ArrayBuffer | null, vapidKey: string): boolean {
  if (!current) return false;
  const a = new Uint8Array(current);
  const b = base64UrlToBytes(vapidKey);
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

/** Asks for permission, subscribes this browser and registers the subscription for this device. */
export async function enablePush(): Promise<Device> {
  const session = getSession()!;
  if (isDesktop()) {
    let device = await api<Device>('PUT', `/devices/${session.deviceId}/push`, { kind: 'poll' });
    if (!device.notifications_enabled) {
      device = await api<Device>('PATCH', `/devices/${session.deviceId}`, { notifications_enabled: true });
    }
    setCurrentDevice(device);
    void pollInbox();
    return device;
  }
  const result = await Notification.requestPermission();
  if (result !== 'granted') throw new Error('permission-denied');
  const registration = await navigator.serviceWorker.ready;
  const { vapid_public_key } = await api<PushConfig>('GET', '/push/config');
  let subscription = await registration.pushManager.getSubscription();
  if (subscription && !sameKey(subscription.options.applicationServerKey, vapid_public_key)) {
    await subscription.unsubscribe();
    subscription = null;
  }
  subscription ??= await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: base64UrlToBytes(vapid_public_key),
  });
  const json = subscription.toJSON();
  let device = await api<Device>('PUT', `/devices/${session.deviceId}/push`, { kind: 'webpush', endpoint: json.endpoint, keys: json.keys });
  if (!device.notifications_enabled) {
    device = await api<Device>('PATCH', `/devices/${session.deviceId}`, { notifications_enabled: true });
  }
  setCurrentDevice(device);
  return device;
}

export async function disablePush(): Promise<void> {
  const session = getSession()!;
  if (isDesktop()) {
    setCurrentDevice(await api<Device>('DELETE', `/devices/${session.deviceId}/push`));
    return;
  }
  try {
    const registration = await navigator.serviceWorker.getRegistration();
    await (await registration?.pushManager.getSubscription())?.unsubscribe();
  } catch {
    // nothing to unsubscribe
  }
  setCurrentDevice(await api<Device>('DELETE', `/devices/${session.deviceId}/push`));
}

export async function sendTestPush(): Promise<void> {
  testOutcome = null;
  await api('POST', `/devices/${getSession()!.deviceId}/push/test`);
  // Linux app: only report success once the message was really handed to the desktop (D-182).
  if (isDesktop()) await awaitTestMessage(pollInbox, () => testOutcome);
}

/** Logout: the browser subscription belongs to the account that is leaving. */
export async function forgetPushSubscription(): Promise<void> {
  if (isDesktop()) {
    await closeAll().catch(() => undefined);
    setCurrentDevice(null);
    return;
  }
  try {
    const registration = await navigator.serviceWorker.getRegistration();
    await (await registration?.pushManager.getSubscription())?.unsubscribe();
  } catch {
    // ignore
  }
  setCurrentDevice(null);
}

// ---------------------------------------------------------------- local reminders


class LocalReminders {
  private timers = new Map<string, ReturnType<typeof setTimeout>>();
  private subscription: Subscription | null = null;
  private interval: ReturnType<typeof setInterval> | null = null;
  private tasks: readonly Task[] = [];
  private items = new Map<string, ReminderItem[] | null>();
  /** Every so many minutes again until done (D-218). */
  private repeats = new Map<string, number | null | undefined>();
  private topics: Topic[] = [];
  /** Reminders and projects were read; only then is anything planned or closed. */
  private ready = false;
  private unsubscribeTasks: (() => void) | null = null;

  start(): void {
    if (this.subscription) return;
    this.subscription = liveQuery(() => Promise.all([db.reminders.toArray(), db.topics.toArray()])).subscribe({
      next: ([reminders, topics]) => {
        this.topics = topics;
        this.items = new Map(reminders.map((r) => [r.id, r.items]));
        this.repeats = new Map(reminders.map((r) => [r.id, r.repeat_min]));
        this.ready = true;
        this.tasksChanged();
      },
    });
    this.unsubscribeTasks = taskStore.subscribe(() => this.tasksChanged());
    // The 24-hour window moves on.
    this.interval = setInterval(() => this.replan(), 5 * 60_000);
  }

  stop(): void {
    this.subscription?.unsubscribe();
    this.subscription = null;
    this.unsubscribeTasks?.();
    this.unsubscribeTasks = null;
    this.ready = false;
    if (this.interval) clearInterval(this.interval);
    this.interval = null;
    this.clearTimers();
  }

  private tasksChanged(): void {
    if (!this.ready || !taskStore.loaded()) return;
    this.tasks = withoutArchived(taskStore.snapshot(), this.topics);
    this.replan();
  }

  private clearTimers(): void {
    for (const t of this.timers.values()) clearTimeout(t);
    this.timers.clear();
  }

  replan(): void {
    const session = getSession();
    const device = currentDevice;
    if (!session || !this.ready || !taskStore.loaded()) return;
    void this.closeStale(session.user);
    if (permission() !== 'granted' || !device?.notifications_enabled) {
      this.clearTimers();
      return;
    }
    const now = Date.now();
    const tz = householdTimeZone(session.user);
    const planned = remindersBetween(this.tasks, this.items, session.user.id, reminderPrefsOf(session.user), tz, now, now + HORIZON_MS, this.repeats);
    const keys = new Set(planned.map((p) => p.key));
    for (const [key, timer] of this.timers) {
      if (!keys.has(key)) {
        clearTimeout(timer);
        this.timers.delete(key);
      }
    }
    for (const p of planned) {
      if (this.timers.has(p.key)) continue;
      this.timers.set(
        p.key,
        setTimeout(() => {
          this.timers.delete(p.key);
          void this.fire(p);
        }, p.fire_at - now),
      );
    }
  }

  private async fire({ task_id: taskId, key, tag, fire_at: fireAt }: PlannedReminder): Promise<void> {
    const session = getSession();
    const device = currentDevice;
    const task = await db.tasks.get(taskId);
    if (!session || !task || !device || permission() !== 'granted') return;
    const tz = householdTimeZone(session.user);
    if (isQuietTime(device, Date.now(), tz)) return;
    // Still due at this time? (changed since planning → replan has a new key)
    const planned = remindersForTask(task, this.items.get(taskId), session.user.id, reminderPrefsOf(session.user), tz, this.repeats.get(taskId));
    if (!planned.some((r) => r.key === key)) return;
    // The computer slept: of several repeats only the latest (D-218); none while snoozed here.
    if (planned.some((r) => r.tag === tag && r.fire_at > fireAt && r.fire_at <= Date.now())) return;
    const repeat = key !== tag;
    if (repeat && (snoozed.get(tag) ?? 0) > Date.now()) return;
    await showMessage(reminderMessage(task, tag, fireAt, tz, language(), repeat));
  }

  /** Concept: a reminder disappears when the task is done or moved, also on other devices. */
  private async closeStale(me: Me): Promise<void> {
    const tz = householdTimeZone(me);
    const byId = new Map(this.tasks.map((t) => [t.id, t]));
    const stale = (await openTags()).filter((tag) => {
      const taskId = taskIdOfReminderKey(tag);
      if (!taskId) return false;
      const task = byId.get(taskId);
      return !(task && remindersForTask(task, this.items.get(taskId), me.id, reminderPrefsOf(me), tz).some((r) => r.key === tag));
    });
    await closeTags(stale);
  }
}

// ---------------------------------------------------------------- showing and closing

/** Desktop: the repeat (D-218) last shown per tag, so the one from the inbox does not sound again. */
const shownRepeats = new Map<string, number>();
/** Until when a reminder is snoozed on this device: its repeats (D-218) wait as well. */
const snoozed = new Map<string, number>();
const SNOOZE_MS = 60 * 60_000;

async function showMessage(msg: NotificationMessage): Promise<void> {
  if (isDesktop()) {
    if (msg.repeat) {
      if (shownRepeats.get(msg.tag) === msg.timestamp) return;
      shownRepeats.set(msg.tag, msg.timestamp);
      // Replacing one in place is silent on most desktops: close it, then show it anew.
      await closeDesktopNotifications([msg.tag]);
    }
    return showDesktopNotification(msg);
  }
  const registration = await navigator.serviceWorker.ready;
  const shown = msg.repeat === true && (await registration.getNotifications({ tag: msg.tag })).some((n) => n.data?.timestamp === msg.timestamp);
  // actions / timestamp / renotify are not in TypeScript's NotificationOptions yet.
  await registration.showNotification(msg.title, notificationOptions(msg, shown) as NotificationOptions);
}

async function openTags(): Promise<string[]> {
  if (isDesktop()) return openDesktopNotifications();
  if (!('serviceWorker' in navigator)) return [];
  const registration = await navigator.serviceWorker.getRegistration();
  return registration ? (await registration.getNotifications()).map((n) => n.tag) : [];
}

async function closeTags(tags: string[]): Promise<void> {
  if (!tags.length) return;
  if (isDesktop()) return closeDesktopNotifications(tags);
  const registration = await navigator.serviceWorker.getRegistration();
  if (!registration) return;
  for (const n of await registration.getNotifications()) if (tags.includes(n.tag)) n.close();
}

/** Closes the notifications with these tags (quick view: done, postponed, "Verwerfen"). */
export function closeNotifications(tags: string[]): Promise<void> {
  return closeTags(tags);
}

// ---------------------------------------------------------------- quick view (D-112)

/** Opens the quick view for a clicked notification, plus all other reminders still shown. */
export async function openReminderQuickView(tag: string, taskId: string): Promise<void> {
  const others = (await openTags().catch(() => [] as string[]))
    .map((t) => ({ tag: t, taskId: taskIdOfReminderKey(t) }))
    .filter((e): e is QuickEntry => !!e.taskId);
  const seen = new Set<string>();
  openQuick([{ tag, taskId }, ...others].filter((e) => !seen.has(e.taskId) && !!seen.add(e.taskId)));
}

/** "Schlummern": the server shows the reminder on this device again in an hour. */
export async function snoozeReminder(tag: string, taskId: string): Promise<boolean> {
  try {
    await api('POST', '/push/snooze', { task_id: taskId, tag });
  } catch {
    showToast(t('Schlummern braucht eine Verbindung zum Server.'), 'error');
    return false;
  }
  snoozed.set(tag, Date.now() + SNOOZE_MS);
  await closeTags([tag]);
  return true;
}

async function closeAll(): Promise<void> {
  await closeTags(await openTags());
}

// ---------------------------------------------------------------- inbox of the desktop app

function inboxKey(deviceId: string): string {
  return `mantado.inbox.${deviceId}`;
}

let inboxRun: Promise<void> | null = null;
let inboxAgain = false;
/** What became of the last test message (D-182). */
let testOutcome: TestOutcome | null = null;
/** A fetch that hangs must not block every later one until a restart (D-182). */
const INBOX_TIMEOUT_MS = 30_000;

/**
 * Fetches the messages waiting for this device (D-059) and shows them. The id of the last one
 * is kept locally and confirms them with the next fetch; the server then deletes them.
 */
export async function pollInbox(): Promise<void> {
  if (inboxRun) {
    inboxAgain = true;
    return inboxRun;
  }
  inboxRun = (async () => {
    do {
      inboxAgain = false;
      await withTimeout(fetchInbox(), INBOX_TIMEOUT_MS);
    } while (inboxAgain);
  })().finally(() => {
    inboxRun = null;
  });
  return inboxRun;
}

async function fetchInbox(): Promise<void> {
  const session = getSession();
  if (!isDesktop() || !session) return;
  // Started with the computer before the network was up: the device was never loaded (D-182).
  if (!deviceLoaded) await loadCurrentDevice();
  if (currentDevice?.push_kind !== 'poll') return;
  const key = inboxKey(session.deviceId);
  let after = 0;
  try {
    after = Number(localStorage.getItem(key) ?? 0) || 0;
  } catch {
    // no storage: start at 0, the server has deleted what was confirmed
  }
  let res: PushMessages;
  try {
    res = await api<PushMessages>('GET', `/push/messages?after=${after}`);
  } catch {
    return; // offline: next sync
  }
  for (const { id, message } of res.messages) {
    try {
      if (message.type === 'dismiss') await closeTags(message.tags ?? []);
      else await showMessage(message);
      if (message.type === 'test') testOutcome = { shown: true };
    } catch (err) {
      // the notification service is gone (desktop session ending): drop it, like a missed push
      if (message.type === 'test') testOutcome = { shown: false, error: err instanceof Error ? err.message : String(err) };
    }
    after = Math.max(after, id);
  }
  try {
    localStorage.setItem(key, String(after));
  } catch {
    // see above
  }
}


const reminders = new LocalReminders();

// ---------------------------------------------------------------- actions from notifications

async function runTaskAction(action: string, taskId: string): Promise<void> {
  const task = await db.tasks.get(taskId);
  if (!task) {
    showToast(t('Die Aufgabe gibt es auf diesem Gerät nicht (mehr).'), 'error');
    return;
  }
  if (action === 'done') {
    await setStatus(task, 'done');
    showToast(t('Erledigt: {title}', { title: task.title }));
  } else if (action === 'tomorrow') {
    await postpone(task, 'tomorrow');
    showToast(t('Verschoben: {title}', { title: task.title }));
  }
}

function openUrl(url: string): void {
  const target = new URL(url, location.origin);
  const taskId = target.searchParams.get('task');
  navigate(target.pathname);
  if (taskId) openTask(taskId);
}

const onServiceWorkerMessage = (event: MessageEvent) => {
  const data = event.data as { type?: string; action?: string; task_id?: string; url?: string; tag?: string } | null;
  if (data?.type === 'task-action' && data.action && data.task_id) void runTaskAction(data.action, data.task_id);
  if (data?.type === 'open' && data.url) openUrl(data.url);
  if (data?.type === 'quick' && data.task_id && data.tag) void openReminderQuickView(data.tag, data.task_id);
};

/** Handles ?task=…&quick=… from a notification that opened the app. */
async function handleLaunchParams(): Promise<void> {
  const params = new URLSearchParams(location.search);
  const taskId = params.get('task');
  if (!taskId) return;
  history.replaceState(null, '', location.pathname);
  // A launch URL never changes a task by itself: any site could link to it (D-130). It only
  // opens the task or the quick view, where the user decides.
  const quick = params.get('quick');
  if (quick) {
    if (!(await db.tasks.get(taskId))) await new Promise((r) => setTimeout(r, 1500));
    await openReminderQuickView(quick, taskId);
    return;
  }
  openTask(taskId);
}

function onDesktopNotificationAction(a: DesktopAction): void {
  if ((a.action === 'done' || a.action === 'tomorrow') && a.data.task_id) void runTaskAction(a.action, a.data.task_id);
  else if (a.data.task_id) void openReminderQuickView(a.tag, a.data.task_id);
  else if (a.data.url) openUrl(a.data.url);
}

function notifyInitKey(deviceId: string): string {
  return `mantado.notify.init.${deviceId}`;
}

/**
 * Desktop app: switch notifications on once per login, like the Android app does (the concept
 * wants the app in the background with reminders). Switched off later, they stay off.
 */
async function enableOnFirstStart(): Promise<void> {
  const session = getSession();
  if (!session) return;
  try {
    if (localStorage.getItem(notifyInitKey(session.deviceId))) return;
  } catch {
    return;
  }
  const device = await loadCurrentDevice();
  if (!device) return; // offline: next start
  if (device.push_kind !== 'poll') await enablePush();
  try {
    localStorage.setItem(notifyInitKey(session.deviceId), '1');
  } catch {
    // ignore
  }
}

/** Called when a session starts (App). */
export function startNotifications(): () => void {
  deviceLoaded = false;
  currentDevice = storedDevice();
  reminders.start();
  navigator.serviceWorker?.addEventListener('message', onServiceWorkerMessage);
  const cleanups: (() => void)[] = [];
  let stopped = false;
  if (isDesktop()) {
    void initAutostart();
    void onDesktopAction(onDesktopNotificationAction).then((unlisten) => (stopped ? unlisten() : cleanups.push(unlisten)));
    cleanups.push(sync.onSynced(() => void pollInbox()));
  } else {
    // Started without network: fetch the device once the server can be reached.
    cleanups.push(sync.onSynced(() => void (deviceLoaded || loadCurrentDevice())));
  }
  void refreshMe().then(() => reminders.replan());
  void loadCurrentDevice().then(async () => {
    if (isDesktop()) {
      await enableOnFirstStart().catch(() => undefined);
      await pollInbox();
    }
  });
  void handleLaunchParams();
  return () => {
    stopped = true;
    reminders.stop();
    navigator.serviceWorker?.removeEventListener('message', onServiceWorkerMessage);
    for (const c of cleanups) c();
  };
}

/** After profile changes (default lead time etc.). */
export function replanReminders(): void {
  reminders.replan();
}
