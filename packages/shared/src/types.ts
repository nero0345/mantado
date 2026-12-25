// Domain and wire types shared by server and clients.
// Must stay in sync with packages/api-spec/openapi.yaml (enforced by contract tests).

import type { NotificationMessage } from './notify-text.ts';

export type Uuid = string;
/** ISO 8601 timestamp in UTC. */
export type Timestamp = string;
/** Local calendar date, YYYY-MM-DD. */
export type LocalDate = string;
/** Local wall-clock time, HH:MM. */
export type LocalTime = string;

export type Role = 'admin' | 'user';
export type Platform = 'web' | 'android' | 'wear' | 'linux' | 'other';
export type TaskStatus = 'open' | 'in_progress' | 'done';

export const TASK_STATUSES: readonly TaskStatus[] = ['open', 'in_progress', 'done'];

export type TaskAccess = 'full' | 'assignee';
export type TopicAccess = 'owner' | 'member';

export interface Task {
  id: Uuid;
  title: string;
  description: string | null;
  /** null = Inbox */
  topic_id: Uuid | null;
  /** set = subtask (one level deep) */
  parent_id: Uuid | null;
  label_ids: Uuid[];
  due_date: LocalDate | null;
  /** null = all day */
  due_time: LocalTime | null;
  duration_min: number | null;
  location: string | null;
  /** 0 none, 1 low, 2 medium, 3 high */
  priority: number;
  status: TaskStatus;
  done_at: Timestamp | null;
  creator_id: Uuid;
  assignee_id: Uuid | null;
  recurrence: string | null;
  /** Recurring tasks: who takes turns, in this order (D-208); fewer than two = nobody does. Optional: older servers do not send it. */
  rotation_ids?: Uuid[];
  series_id: Uuid | null;
  postpone_count: number;
  /** Dates of a series that were left out (D-209). Optional: older servers do not send it. */
  skip_count?: number;
  sort_key: string;
  created_at: Timestamp;
  deleted_at: Timestamp | null;
  seq: number;
  access: TaskAccess;
}

export interface Topic {
  id: Uuid;
  name: string;
  color: string | null;
  /** Symbol of the project, a key from TOPIC_ICONS (D-166). Optional: older servers do not send it. */
  icon?: string | null;
  owner_id: Uuid;
  shared: boolean;
  /** Members besides the owner. */
  member_ids: Uuid[];
  /** Shown as a shopping list: big ticks, done items at the bottom (D-124). */
  shopping: boolean;
  /** Departments the shopping list remembers, by item name (shoppingKey) (D-157). */
  shopping_sections: Record<string, string>;
  /** Grouped by department (default); false keeps the order items were added (D-159). */
  shopping_sorted: boolean;
  /** Items the list had before, newest first, for suggestions (D-210). Optional: older servers do not send it. */
  shopping_known?: string[];
  /** Put away by its owner: hidden everywhere but in the archive (D-211). Optional: older servers do not send it. */
  archived?: boolean;
  sort_key: string;
  created_at: Timestamp;
  deleted_at: Timestamp | null;
  seq: number;
  access: TopicAccess;
}

export interface Label {
  id: Uuid;
  name: string;
  color: string | null;
  created_at: Timestamp;
  deleted_at: Timestamp | null;
  seq: number;
}

export interface SyncUser {
  id: Uuid;
  username: string;
  display_name: string;
  /** Version of the profile photo (D-167); null = initials. Optional: older servers do not send it. */
  avatar?: string | null;
  role: Role;
  disabled: boolean;
  created_at: Timestamp;
  seq: number;
}

export interface Attachment {
  id: Uuid;
  task_id: Uuid;
  uploader_id: Uuid;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  sha256: string;
  has_preview: boolean;
  created_at: Timestamp;
  deleted_at: Timestamp | null;
  seq: number;
}

/** GET /attachments/usage: storage of the whole household. limit_bytes null = unlimited. */
/** Android release offered by the own server (D-125): the phone app, or the watch app (D-144). */
export interface AppRelease {
  platform: 'android' | 'wear';
  version_code: number;
  version_name: string;
  size_bytes: number;
  sha256: string;
  /** Download path below the API base URL. */
  url: string;
}

export interface AttachmentUsage {
  used_bytes: number;
  limit_bytes: number | null;
  max_file_bytes: number;
  count: number;
}

export interface User {
  id: Uuid;
  username: string;
  display_name: string;
  /** Version of the profile photo (D-167); null = initials. Optional: older servers do not send it. */
  avatar?: string | null;
  role: Role;
  disabled: boolean;
  created_at: Timestamp;
}

export interface Me extends User {
  /** Lead time for tasks with a time; null = no default reminder. */
  default_reminder_min: number | null;
  /** Time of the reminder for all-day tasks; null = none. */
  allday_reminder_time: LocalTime | null;
  /** The all-day reminder comes this many days before the due date (0 = on the day). */
  allday_reminder_days_before: number;
  /** New tasks are assigned to me instead of nobody (D-097). Applied by the clients. */
  assign_new_tasks_to_me: boolean;
  /** Morning summary at this time (D-164); null = off. Optional: older servers do not send it. */
  daily_summary_time?: LocalTime | null;
  /** Household time zone of the server (IANA). */
  timezone: string;
}

/** poll: no push service, the device fetches its messages (Android app, D-059). */
export type PushKind = 'ntfy' | 'unifiedpush' | 'webpush' | 'poll';

/** Second factor at sign-in (D-193). */
export interface TwoFactorStatus {
  enabled: boolean;
  recovery_codes_left: number;
}

export interface TwoFactorSetup {
  secret: string;
  otpauth_url: string;
}

/** Access of another program to tasks, projects and labels (D-192). */
export interface AccessKey {
  id: Uuid;
  name: string;
  /** May only read, not create, change or delete. */
  read_only: boolean;
  created_at: string;
  last_used_at: string | null;
}

export interface CreatedAccessKey extends AccessKey {
  /** Only in the answer to its creation. */
  token: string;
}

/** When deploy/backup.sh last ran (D-191); last_at null = not known. */
export interface BackupStatus {
  last_at: string | null;
  size_bytes: number | null;
  warn_after_days: number;
  overdue: boolean;
  /** The last backup was made by an older backup.sh than the one of this server (D-197). */
  script_outdated: boolean;
}

export interface Device {
  id: Uuid;
  user_id: Uuid;
  name: string;
  platform: Platform;
  notifications_enabled: boolean;
  /** null = no push address registered. */
  push_kind: PushKind | null;
  /** Quiet hours HH:MM (may wrap over midnight); null = none. */
  quiet_start: LocalTime | null;
  quiet_end: LocalTime | null;
  /** ISO weekdays (1 = Monday) on which the device notifies. */
  notify_days: number[];
  /** Language of the notification texts the server sends to this device (D-115). */
  language: 'de' | 'en';
  created_at: Timestamp;
  last_seen_at: Timestamp | null;
  revoked_at: Timestamp | null;
  current: boolean;
}

export interface LoginResponse {
  token: string;
  user: Me;
  device: Device;
}

export interface PushConfig {
  vapid_public_key: string;
}

/** GET /push/messages: the inbox of a device that fetches its notifications (D-059). */
export interface PushMessages {
  messages: { id: number; message: NotificationMessage }[];
}

/** Lead time before the task time, or a fixed local date and time (YYYY-MM-DDTHH:MM). */
export type ReminderItem = { offset_min: number } | { at: string };

/** The current user's reminders for one task (id = task id). Private per user. */
export interface Reminder {
  id: Uuid;
  /** null = my defaults, [] = no reminder. */
  items: ReminderItem[] | null;
  /** After the last reminder, remind again every so many minutes until the task is done (D-218); null = once. Optional: older servers do not send it. */
  repeat_min?: number | null;
  seq: number;
}

/** Subtask of a template (D-217). */
export interface TemplateSubtask {
  title: string;
  description: string | null;
  /** Days from the day the template is about, 0 = that day, -3 = three days before; null = no date. */
  day: number | null;
}

/** Task of a template (D-217). */
export interface TemplateItem extends TemplateSubtask {
  due_time: LocalTime | null;
  location: string | null;
  priority: number;
  label_ids: Uuid[];
  assignee_id: Uuid | null;
  subtasks: TemplateSubtask[];
}

/** Tasks to create again later (D-217). Not part of the sync: the apps fetch and keep a copy. */
export interface Template {
  id: Uuid;
  /** Only the owner changes or deletes it. */
  owner_id: Uuid;
  name: string;
  /** Everyone on the server may use it. */
  shared: boolean;
  /** Project the tasks go to unless another one is chosen; null = Inbox, or not visible to me. */
  topic_id: Uuid | null;
  items: TemplateItem[];
  updated_at: Timestamp;
}

export type TemplateInput = Pick<Template, 'name' | 'shared' | 'topic_id' | 'items'>;

/** Something deleted that can still be brought back (D-216). */
export interface TrashEntry {
  entity: 'task' | 'topic';
  id: Uuid;
  title: string;
  deleted_at: Timestamp;
  /** Gone for good at the first cleanup after this. */
  expires_at: Timestamp;
  /** Project of a task, task of a subtask; null = none. */
  context: string | null;
  /** Subtasks or tasks that come back with it. */
  count: number;
  /** Shopping list instead of project. */
  shopping: boolean;
}

/**
 * A comment on a task (D-123): a short note like "Hab angerufen, die melden sich". Everyone who
 * sees the task sees its comments and may add some; only the author edits or deletes their own.
 */
export interface Comment {
  id: Uuid;
  task_id: Uuid;
  author_id: Uuid;
  body: string;
  created_at: Timestamp;
  /** Set when the author changed the text later. */
  edited_at: Timestamp | null;
  deleted_at: Timestamp | null;
  seq: number;
}

// ---------- sync protocol ----------

export type WritableEntity = 'task' | 'topic' | 'label' | 'reminder' | 'comment';
export type SyncEntity = WritableEntity | 'user' | 'attachment';

export interface EntityRecordMap {
  task: Task;
  topic: Topic;
  label: Label;
  reminder: Reminder;
  comment: Comment;
  user: SyncUser;
  attachment: Attachment;
}

export type AnyRecord = EntityRecordMap[SyncEntity];

export type TaskFields = Partial<
  Pick<
    Task,
    | 'title'
    | 'description'
    | 'topic_id'
    | 'parent_id'
    | 'label_ids'
    | 'due_date'
    | 'due_time'
    | 'duration_min'
    | 'location'
    | 'priority'
    | 'status'
    | 'done_at'
    | 'assignee_id'
    | 'recurrence'
    | 'rotation_ids'
    | 'skip_count'
    | 'sort_key'
    | 'deleted_at'
  >
>;
export type TopicFields = Partial<Pick<Topic, 'name' | 'color' | 'icon' | 'shared' | 'member_ids' | 'shopping' | 'shopping_sections' | 'shopping_sorted' | 'shopping_known' | 'archived' | 'sort_key' | 'deleted_at'>>;
export type LabelFields = Partial<Pick<Label, 'name' | 'color' | 'deleted_at'>>;
export type ReminderFields = Partial<Pick<Reminder, 'items' | 'repeat_min'>>;
export type CommentFields = Partial<Pick<Comment, 'task_id' | 'body' | 'deleted_at'>>;

export interface EntityFieldsMap {
  task: TaskFields;
  topic: TopicFields;
  label: LabelFields;
  reminder: ReminderFields;
  comment: CommentFields;
}

export interface Change<E extends WritableEntity = WritableEntity> {
  op_id: Uuid;
  entity: E;
  id: Uuid;
  hlc: string;
  fields: EntityFieldsMap[E];
}

export interface SyncRequest {
  cursor: string | null;
  changes: Change[];
  limit?: number;
}

export type RejectReason = 'forbidden' | 'not_found' | 'deleted' | 'gone' | 'invalid';

export interface ChangeResult {
  op_id: Uuid;
  status: 'applied' | 'partial' | 'rejected' | 'duplicate';
  reason?: RejectReason;
  message?: string;
  rejected_fields?: string[];
  superseded_fields?: string[];
}

export type SyncItem =
  | { entity: SyncEntity; id: Uuid; seq: number; op: 'upsert'; data: AnyRecord }
  | { entity: SyncEntity; id: Uuid; seq: number; op: 'remove' };

export interface SyncResponse {
  cursor: string;
  reset: boolean;
  has_more: boolean;
  items: SyncItem[];
  results: ChangeResult[];
  server_hlc: string;
  server_time: Timestamp;
}

export interface ApiError {
  error: { code: string; message: string; details?: unknown };
}
