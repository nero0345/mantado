// Desktop app (Tauri, D-087): native notifications with actions, and autostart.
// The Rust side (apps/desktop/src-tauri/src/notify.rs) shows the notifications through the
// desktop's notification service and reports clicks and actions back as "notification-action".
import { getVersion } from '@tauri-apps/api/app';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { disable, enable, isEnabled } from '@tauri-apps/plugin-autostart';
import type { Lang, NotificationMessage } from '@family-tasks/shared';
import { t } from '@family-tasks/shared';

export interface DesktopNotification {
  tag: string;
  title: string;
  body: string;
  actions: { id: string; label: string }[];
  /** Label of a click on the notification itself. */
  open_label: string;
  /** Comes back unchanged with the action. */
  data: { task_id: string | null; url: string; due_date: string | null };
}

export interface DesktopAction {
  /** "default" = the notification itself was clicked; otherwise an action id. */
  action: string;
  tag: string;
  data: DesktopNotification['data'];
}

export function desktopNotification(msg: NotificationMessage): DesktopNotification {
  return {
    tag: msg.tag,
    title: msg.title,
    body: msg.body,
    actions: msg.actions
      ? [
          { id: 'done', label: t('Erledigt') },
          { id: 'tomorrow', label: msg.postpone_title ?? t('Morgen') },
        ]
      : [],
    open_label: t('Öffnen'),
    data: { task_id: msg.task_id ?? null, url: msg.url, due_date: msg.due_date ?? null },
  };
}

/** Shows or replaces (same tag) a notification. */
export async function showDesktopNotification(msg: NotificationMessage): Promise<void> {
  await invoke('notify', { notification: desktopNotification(msg) });
}

export async function closeDesktopNotifications(tags: string[]): Promise<void> {
  if (tags.length) await invoke('close_notifications', { tags });
}

/** Tags of the notifications this app has on screen. */
export function openDesktopNotifications(): Promise<string[]> {
  return invoke<string[]>('open_notifications');
}

export function onDesktopAction(handler: (action: DesktopAction) => void): Promise<() => void> {
  return listen<DesktopAction>('notification-action', (event) => handler(event.payload));
}

export const autostart = { isEnabled, enable, disable };

/** Version of the installed Linux app (tauri.conf.json, set from the release tag). */
export const desktopVersion = (): Promise<string> => getVersion();

/** The tray menu follows the language of the client (D-115). */
export async function setDesktopLanguage(lang: Lang): Promise<void> {
  await invoke('set_language', { lang });
}

/** Opens a link in the default browser; the window of the app stays where it is (D-202). */
export async function openInBrowser(url: string): Promise<void> {
  await invoke('open_link', { url });
}

const AUTOSTART_KEY = 'mantado.autostart.init';

/** First start: start with the computer, as the concept asks. The setting can switch it off. */
export async function initAutostart(): Promise<void> {
  try {
    if (localStorage.getItem(AUTOSTART_KEY)) return;
    if (!(await isEnabled())) await enable();
    localStorage.setItem(AUTOSTART_KEY, '1');
  } catch {
    // no autostart on this system: the settings show the switch anyway
  }
}
