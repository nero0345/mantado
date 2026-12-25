// Merge engine: applies one client change to the database.
//
// Rules (concept: "Sync und Offline-First"):
// * Per-field last-writer-wins by HLC. Different fields changed on two devices both survive.
// * Deletion wins: once deleted_at is set, later edits are ignored (no resurrection). Only a
//   deliberate restore() brings a record back (D-216), never a synced change.
// * Unknown id = create. Ids of purged records can never be re-created.
// * Every change is processed at most once (op_id), so retries are safe.
// * Permissions are checked per field; forbidden fields are rejected, allowed ones applied.
// * Visibility changes write revocations so devices of users who lost access drop the record.
import {
  IMMUTABLE_FIELDS,
  REQUIRED_ON_CREATE,
  TASK_ASSIGNEE_FIELDS,
  TOPIC_OWNER_FIELDS,
  followUpId,
  isCalendarDate,
  isFollowUpId,
  isLocalDateTime,
  nextInRotation,
  parseHlc,
  parseRule,
  planFollowUp,
  shiftDate,
  shiftReminderItems,
  zonedToday,
  type Change,
  type ChangeResult,
  type HybridLogicalClock,
  type RejectReason,
  type SyncEntity,
  type WritableEntity,
} from '@family-tasks/shared';
import { nextSeq, type Db, type Row } from '../db/database.ts';
import { nextTaskSortKey, nextTopicSortKey } from './sortkeys.ts';
import { queueCommentNotifications, queueRestoredNotification, queueTaskNotifications, queueTurnNotification } from '../notify/changes.ts';
import { recordRestored, recordTaskHistory } from './history.ts';
import { inTrash, restorableTask, sameDeletion, tasksOfDeletedTopic } from './trash.ts';
import type { FieldValidators } from '../spec.ts';
import type { AccessContext } from './access.ts';
import {
  loadComment,
  loadLabel,
  loadReminder,
  reminderFromRow,
  saveComment,
  saveLabel,
  saveReminder,
  saveTask,
  saveTopic,
  isSkip,
  taskFromRow,
  type CommentState,
  type LabelState,
  type ReminderState,
  type TaskState,
  type TopicState,
} from './records.ts';

export interface EngineDeps {
  db: Db;
  clock: HybridLogicalClock;
  now: () => number;
  maxClockDriftMs: number;
  validators: FieldValidators;
  /** Household time zone: "today" for the date of follow-up tasks (D-092). */
  timezone: string;
}

export interface RecordRef {
  entity: WritableEntity;
  id: string;
}

type RevokedRef = { entity: SyncEntity; id: string };

export interface ApplyOutcome {
  result: ChangeResult;
  /** Records the client must receive in this response (server state after the change). */
  force: RecordRef[];
  /** Users whose devices should be told to sync. */
  affectedUsers: Set<string>;
}

class Rejection extends Error {
  readonly reason: RejectReason;
  constructor(reason: RejectReason, message: string) {
    super(message);
    this.reason = reason;
  }
}

type Fields = Record<string, unknown>;

export class ChangeApplier {
  private readonly deps: EngineDeps;
  private readonly access: AccessContext;
  private readonly userId: string;
  private readonly deviceId: string;

  constructor(deps: EngineDeps, access: AccessContext, userId: string, deviceId: string) {
    this.deps = deps;
    this.access = access;
    this.userId = userId;
    this.deviceId = deviceId;
  }

  private get db() {
    return this.deps.db;
  }

  private nowIso(): string {
    return new Date(this.deps.now()).toISOString();
  }

  apply(change: Change): ApplyOutcome {
    const ref: RecordRef = { entity: change.entity, id: change.id };
    const affectedUsers = new Set<string>();
    const done = (result: Omit<ChangeResult, 'op_id'>, force = result.status !== 'applied'): ApplyOutcome => ({
      result: { op_id: change.op_id, ...result },
      force: force ? [ref] : [],
      affectedUsers,
    });

    if (this.db.prepare('SELECT 1 FROM applied_ops WHERE op_id = ?').get(change.op_id)) {
      return done({ status: 'duplicate' }, true);
    }
    this.db
      .prepare('INSERT INTO applied_ops (op_id, device_id, entity, entity_id, applied_at) VALUES (?, ?, ?, ?, ?)')
      .run(change.op_id, this.deviceId, change.entity, change.id, this.nowIso());

    try {
      if (this.db.prepare('SELECT 1 FROM purged WHERE entity = ? AND id = ?').get(change.entity, change.id)) {
        throw new Rejection('gone', 'record was deleted permanently');
      }
      const validate = this.deps.validators[change.entity];
      if (!validate(change.fields)) {
        throw new Rejection('invalid', this.formatErrors(validate.errors));
      }
      const hlc = this.stamp(change.hlc);
      // "deleted_at": null says "not deleted", which is already so: no change, and never a deletion (D-199).
      const { deleted_at, ...others } = change.fields as Fields;
      const fields: Fields = deleted_at == null ? others : { ...others, deleted_at };
      const outcome =
        change.entity === 'task'
          ? this.applyTask(change.id, fields, hlc, affectedUsers)
          : change.entity === 'topic'
            ? this.applyTopic(change.id, fields, hlc, affectedUsers)
            : change.entity === 'reminder'
              ? this.applyReminder(change.id, fields, hlc, affectedUsers)
              : change.entity === 'comment'
                ? this.applyComment(change.id, fields, hlc, affectedUsers)
                : this.applyLabel(change.id, fields, hlc, affectedUsers);
      return done(outcome);
    } catch (err) {
      if (err instanceof Rejection) return done({ status: 'rejected', reason: err.reason, message: err.message });
      throw err;
    }
  }

  /** Accept the client HLC unless it is implausibly far in the future (wrong device clock). */
  private stamp(hlc: string): string {
    const { wall } = parseHlc(hlc);
    if (wall > this.deps.now() + this.deps.maxClockDriftMs) return this.deps.clock.now();
    this.deps.clock.receive(hlc);
    return hlc;
  }

  private formatErrors(errors: { instancePath: string; message?: string }[] | null | undefined): string {
    return (errors ?? []).map((e) => `${e.instancePath || 'fields'} ${e.message ?? 'invalid'}`).join('; ');
  }

  // ---------------------------------------------------------------- tasks

  private applyTask(id: string, fields: Fields, hlc: string, affected: Set<string>): Omit<ChangeResult, 'op_id'> {
    const existing = this.access.getTask(id);
    if (!existing) {
      // An edit of a follow-up the server never created (its completion was rejected, D-092).
      if (isFollowUpId(id)) throw new Rejection('not_found', 'task not found');
      return this.createTask(id, fields, hlc, affected);
    }

    const access = this.access.taskAccess(existing, this.userId);
    if (!access) throw new Rejection('not_found', 'task not found');
    if (existing.deleted_at) throw new Rejection('deleted', 'task is deleted');

    const isSubtask = existing.parent_id !== null;
    const next: TaskState = structuredClone(existing);
    const applied: string[] = [];
    const rejected: string[] = [];
    const superseded: string[] = [];

    for (const [field, value] of Object.entries(fields)) {
      if (IMMUTABLE_FIELDS.task.includes(field)) {
        if (value !== (existing as unknown as Fields)[field]) rejected.push(field);
        continue;
      }
      if (access === 'assignee' && !TASK_ASSIGNEE_FIELDS.includes(field)) {
        rejected.push(field);
        continue;
      }
      if (!this.taskFieldAllowed(existing, field, value, isSubtask)) {
        rejected.push(field);
        continue;
      }
      const current = existing.hlc[field];
      if (current !== undefined && current >= hlc) {
        superseded.push(field);
        continue;
      }
      (next as unknown as Fields)[field] = field === 'label_ids' ? this.knownLabels(value as string[]) : field === 'rotation_ids' ? this.knownUsers(value as string[]) : value;
      next.hlc[field] = hlc;
      applied.push(field);
    }

    if (applied.length > 0) {
      this.deriveTaskFields(existing, next, applied, hlc);
      const before = this.access.visibleUsersOfTask(existing);
      next.seq = nextSeq(this.db);
      saveTask(this.db, next);
      this.access.setTask(next);
      const after = this.access.visibleUsersOfTask(next);
      for (const u of before) affected.add(u);
      for (const u of after) affected.add(u);
      queueTaskNotifications(this.db, this.access, {
        actorId: this.userId,
        deviceId: this.deviceId,
        prev: existing,
        next,
        applied,
        now: this.deps.now(),
      });
      recordTaskHistory(this.db, this.userId, existing, next, applied, this.deps.now());

      if (applied.includes('status') && existing.status !== 'done' && next.status === 'done') {
        this.createFollowUp(next, hlc, affected);
      }
      if (isSkip(existing, next, applied)) this.shiftOthersReminders(existing, next, hlc, affected);

      const children = isSubtask ? [] : this.childrenOf(id);
      if (applied.includes('deleted_at')) {
        for (const child of children) {
          if (child.deleted_at) continue;
          this.writeTask({ ...child, deleted_at: next.deleted_at, hlc: { ...child.hlc, deleted_at: hlc } });
        }
      } else if (applied.includes('topic_id') || applied.includes('assignee_id')) {
        this.resendTaskExtras(id);
        for (const child of children) {
          // Subtasks follow their parent: same topic, re-sent to everyone who can now see them.
          this.writeTask({ ...child, topic_id: next.topic_id, hlc: { ...child.hlc, topic_id: hlc } });
          this.resendTaskExtras(child.id);
        }
        this.revoke(
          [...before].filter((u) => !after.has(u)),
          [id, ...children.map((c) => c.id)].map((cid) => ({ entity: 'task' as const, id: cid })),
        );
      }
    }

    return this.summarize(applied, rejected, superseded);
  }

  private createTask(id: string, fields: Fields, hlc: string, affected: Set<string>): Omit<ChangeResult, 'op_id'> {
    // Follow-up ids are derived from the lower-cased id: a case variant would claim another series' slot (D-130).
    if (id !== id.toLowerCase()) throw new Rejection('invalid', 'task ids must be lower case');
    this.requireOnCreate('task', fields);
    let topicId = (fields.topic_id as string | null | undefined) ?? null;
    const parentId = (fields.parent_id as string | null | undefined) ?? null;
    const assigneeId = (fields.assignee_id as string | null | undefined) ?? null;

    if (parentId) {
      const parent = this.access.getTask(parentId);
      if (!parent || !this.access.taskAccess(parent, this.userId)) throw new Rejection('not_found', 'parent task not found');
      if (parent.deleted_at) throw new Rejection('deleted', 'parent task is deleted');
      if (parent.parent_id !== null) throw new Rejection('invalid', 'subtasks can only be one level deep');
      if (assigneeId) throw new Rejection('invalid', 'subtasks cannot be assigned');
      topicId = parent.topic_id;
    } else if (topicId && !this.access.canWriteTopic(topicId, this.userId)) {
      const topic = this.access.topics.get(topicId);
      // Created offline in a topic that was deleted meanwhile: keep it, in the Inbox (D-040).
      if (topic?.deleted_at && this.access.topicAccess(topic, this.userId)) topicId = null;
      else throw new Rejection('forbidden', 'no write access to topic');
    }
    if (assigneeId && !this.access.isActiveUser(assigneeId)) throw new Rejection('invalid', 'unknown assignee');
    if (fields.due_date != null && !isCalendarDate(String(fields.due_date))) throw new Rejection('invalid', 'due_date is not a real date');
    const recurrence = (fields.recurrence as string | null | undefined) ?? null;
    if (recurrence !== null && (parentId || !parseRule(recurrence))) {
      throw new Rejection('invalid', parentId ? 'subtasks cannot recur' : 'unsupported recurrence rule');
    }

    const hlcMap: Record<string, string> = {};
    for (const f of Object.keys(fields)) hlcMap[f] = hlc;
    const task: TaskState = {
      id,
      title: String(fields.title),
      description: (fields.description as string | null | undefined) ?? null,
      topic_id: topicId,
      parent_id: parentId,
      label_ids: this.knownLabels((fields.label_ids as string[] | undefined) ?? []),
      due_date: (fields.due_date as string | null | undefined) ?? null,
      due_time: (fields.due_time as string | null | undefined) ?? null,
      duration_min: (fields.duration_min as number | null | undefined) ?? null,
      location: (fields.location as string | null | undefined) ?? null,
      priority: (fields.priority as number | undefined) ?? 0,
      status: (fields.status as TaskState['status'] | undefined) ?? 'open',
      done_at: (fields.done_at as string | null | undefined) ?? null,
      creator_id: this.userId,
      assignee_id: assigneeId,
      recurrence,
      rotation_ids: parentId ? [] : this.knownUsers((fields.rotation_ids as string[] | undefined) ?? []),
      series_id: recurrence ? id : null,
      postpone_count: 0,
      skip_count: 0,
      sort_key: (fields.sort_key as string | undefined) || nextTaskSortKey(this.db, topicId, parentId),
      created_at: this.nowIso(),
      deleted_at: fields.deleted_at ? this.nowIso() : null,
      hlc: hlcMap,
      seq: 0,
    };
    if (task.status === 'done' && !task.done_at) task.done_at = this.nowIso();
    if (task.status !== 'done') task.done_at = null;
    this.writeTask(task);
    for (const u of this.access.visibleUsersOfTask(task)) affected.add(u);
    queueTaskNotifications(this.db, this.access, {
      actorId: this.userId,
      deviceId: this.deviceId,
      prev: null,
      next: task,
      applied: Object.keys(fields),
      now: this.deps.now(),
    });
    recordTaskHistory(this.db, this.userId, null, task, Object.keys(fields), this.deps.now());
    if (task.status === 'done') this.createFollowUp(task, hlc, affected);
    return { status: 'applied' };
  }

  /** Semantic checks that need other records (the spec already checked types and formats). */
  private taskFieldAllowed(task: TaskState, field: string, value: unknown, isSubtask: boolean): boolean {
    switch (field) {
      case 'topic_id':
        if (isSubtask) return value === task.topic_id; // follows the parent
        if (value === null) return task.creator_id === this.userId; // into the own Inbox only
        return this.access.canWriteTopic(String(value), this.userId);
      case 'assignee_id':
        if (value === null) return true;
        if (isSubtask) return false;
        return this.access.isActiveUser(String(value));
      case 'recurrence':
        return value === null || (!isSubtask && parseRule(String(value)) !== null);
      case 'rotation_ids':
      case 'skip_count':
        return !isSubtask;
      case 'due_date':
        return value === null || isCalendarDate(String(value)); // D-129: no 2026-02-31
      default:
        return true;
    }
  }

  private deriveTaskFields(prev: TaskState, next: TaskState, applied: string[], hlc: string): void {
    if (applied.includes('status')) {
      if (next.status === 'done') {
        if (!next.done_at) next.done_at = this.nowIso();
      } else {
        next.done_at = null;
      }
      next.hlc.done_at = hlc;
    }
    if (applied.includes('due_date') && prev.due_date && next.due_date && next.due_date > prev.due_date && !isSkip(prev, next, applied)) {
      next.postpone_count = prev.postpone_count + 1;
      next.hlc.postpone_count = hlc;
    }
    if (applied.includes('deleted_at')) {
      next.deleted_at = this.nowIso();
    }
    if (applied.includes('recurrence') && next.recurrence && !next.series_id) {
      next.series_id = next.id;
      next.hlc.series_id = hlc;
    }
  }

  /**
   * The next task of a series (D-091): fixed id from the done task, so it is created only once,
   * whichever device completes it and however often. Created with the series creator's rights,
   * also when the assignee completes; subtasks come along open, reminders shifted.
   */
  private createFollowUp(done: TaskState, hlc: string, affected: Set<string>): void {
    const plan = planFollowUp(done, zonedToday(this.deps.now(), this.deps.timezone));
    // A series that would run past the year 9999 simply ends (D-129).
    if (!plan || !isCalendarDate(plan.due_date) || this.exists(plan.id)) return;
    const stamp = (keys: string[]) => Object.fromEntries(keys.map((k) => [k, hlc]));
    const task: TaskState = {
      ...done,
      id: plan.id,
      label_ids: this.knownLabels(done.label_ids),
      due_date: plan.due_date,
      status: 'open',
      done_at: null,
      series_id: plan.series_id,
      assignee_id: nextInRotation(done.rotation_ids, done.assignee_id, (id) => this.access.isActiveUser(id)),
      postpone_count: 0,
      skip_count: 0,
      sort_key: nextTaskSortKey(this.db, done.topic_id, null),
      created_at: this.nowIso(),
      deleted_at: null,
      hlc: stamp([
        'title', 'description', 'topic_id', 'label_ids', 'due_date', 'due_time', 'duration_min', 'location',
        'priority', 'status', 'done_at', 'assignee_id', 'recurrence', 'rotation_ids', 'series_id', 'sort_key',
      ]),
      seq: 0,
    };
    this.writeTask(task);
    for (const u of this.access.visibleUsersOfTask(task)) affected.add(u);
    if (task.assignee_id !== done.assignee_id) queueTurnNotification(this.db, this.access, this.userId, task, this.deps.now());

    for (const child of this.childrenOf(done.id)) {
      const childId = followUpId(child.id);
      if (child.deleted_at || this.exists(childId)) continue;
      this.writeTask({
        ...child,
        id: childId,
        parent_id: task.id,
        topic_id: task.topic_id,
        due_date: shiftDate(child.due_date, done.due_date, plan.due_date),
        status: 'open',
        done_at: null,
        postpone_count: 0,
        created_at: this.nowIso(),
        deleted_at: null,
        hlc: stamp([
          'title', 'description', 'parent_id', 'topic_id', 'label_ids', 'due_date', 'due_time', 'duration_min',
          'location', 'priority', 'status', 'sort_key',
        ]),
        seq: 0,
      });
    }

    const reminders = this.db.prepare('SELECT * FROM task_reminders WHERE task_id = ?').all(done.id) as Row[];
    for (const row of reminders.map(reminderFromRow)) {
      saveReminder(this.db, {
        task_id: task.id,
        user_id: row.user_id,
        items: shiftReminderItems(row.items, done.due_date, plan.due_date),
        repeat_min: row.repeat_min,
        hlc: { items: hlc, repeat_min: hlc },
        seq: nextSeq(this.db),
      });
      affected.add(row.user_id);
    }
  }

  /** A left out date (D-209): fixed reminder times of the others move along; the actor's device moves its own. */
  private shiftOthersReminders(prev: TaskState, next: TaskState, hlc: string, affected: Set<string>): void {
    const rows = this.db.prepare('SELECT * FROM task_reminders WHERE task_id = ? AND user_id != ?').all(next.id, this.userId) as Row[];
    for (const row of rows.map(reminderFromRow)) {
      const items = shiftReminderItems(row.items, prev.due_date, next.due_date!);
      if (JSON.stringify(items) === JSON.stringify(row.items)) continue;
      saveReminder(this.db, { ...row, items, hlc: { ...row.hlc, items: hlc }, seq: nextSeq(this.db) });
      affected.add(row.user_id);
    }
  }

  private exists(taskId: string): boolean {
    return (
      this.access.getTask(taskId) !== null ||
      this.db.prepare("SELECT 1 FROM purged WHERE entity = 'task' AND id = ?").get(taskId) !== undefined
    );
  }

  private knownLabels(ids: string[]): string[] {
    if (ids.length === 0) return [];
    const placeholders = ids.map(() => '?').join(',');
    const known = new Set(
      (this.db.prepare(`SELECT id FROM labels WHERE id IN (${placeholders})`).all(...ids) as Row[]).map((r) => String(r.id)),
    );
    return ids.filter((id) => known.has(id));
  }

  private knownUsers(ids: string[]): string[] {
    return ids.filter((id) => this.access.users.has(id));
  }

  private childrenOf(parentId: string): TaskState[] {
    return (this.db.prepare('SELECT * FROM tasks WHERE parent_id = ?').all(parentId) as Row[]).map(taskFromRow);
  }

  /**
   * Comments and attachments of a task whose audience changed get a new seq, so users who can see
   * the task only now also receive what was written or attached before (their cursor is past it).
   */
  private resendTaskExtras(taskId: string): void {
    // Tombstones too: a device that had the task before must learn what was deleted meanwhile (D-130).
    for (const table of ['comments', 'attachments'] as const) {
      const ids = this.db.prepare(`SELECT id FROM ${table} WHERE task_id = ?`).all(taskId) as Row[];
      const bump = this.db.prepare(`UPDATE ${table} SET seq = ? WHERE id = ?`);
      for (const r of ids) bump.run(nextSeq(this.db), String(r.id));
    }
    const reminders = this.db.prepare('SELECT user_id FROM task_reminders WHERE task_id = ?').all(taskId) as Row[];
    const bump = this.db.prepare('UPDATE task_reminders SET seq = ? WHERE task_id = ? AND user_id = ?');
    for (const r of reminders) bump.run(nextSeq(this.db), taskId, String(r.user_id));
  }

  /** What a device drops along with a task: its comments, attachments and the user's own reminders. */
  private taskDependents(taskId: string): RevokedRef[] {
    const ids = (table: string) =>
      (this.db.prepare(`SELECT id FROM ${table} WHERE task_id = ?`).all(taskId) as Row[]).map((r) => String(r.id));
    return [
      ...ids('comments').map((id) => ({ entity: 'comment' as const, id })),
      ...ids('attachments').map((id) => ({ entity: 'attachment' as const, id })),
      { entity: 'reminder', id: taskId },
    ];
  }

  private writeTask(task: TaskState): void {
    task.seq = nextSeq(this.db);
    saveTask(this.db, task);
    this.access.setTask(task);
  }

  // ---------------------------------------------------------------- restoring (D-216)

  /**
   * Brings back a deleted task or project with everything the same act deleted. Returns the users
   * whose devices should sync, or null if the user cannot restore it (unknown, not theirs, not
   * deleted, gone for good). The new stamp makes older deletions still on their way lose.
   */
  restore(entity: 'task' | 'topic', id: string): Set<string> | null {
    const affected = new Set<string>();
    const hlc = this.deps.clock.now();
    return (entity === 'task' ? this.restoreTask(id, hlc, affected) : this.restoreTopic(id, hlc, affected)) ? affected : null;
  }

  private restoreTask(id: string, hlc: string, affected: Set<string>): boolean {
    const task = this.access.getTask(id);
    if (!task || !restorableTask(this.db, this.access, task, this.userId)) return false;
    const next: TaskState = { ...task, deleted_at: null, hlc: { ...task.hlc, deleted_at: hlc } };
    const parent = task.parent_id ? this.access.getTask(task.parent_id) : null;
    const topic = task.topic_id ? this.access.topics.get(task.topic_id) : undefined;
    if (parent) {
      next.topic_id = parent.topic_id; // the parent may have moved meanwhile
    } else if (task.topic_id && (!topic || topic.deleted_at)) {
      // Its project is gone: it comes back into the Inbox of whoever restores it.
      next.topic_id = null;
      next.hlc.topic_id = hlc;
      next.creator_id = this.userId;
    }
    this.writeTask(next);
    this.resendTaskExtras(id);
    for (const child of parent ? [] : this.childrenOf(id)) {
      if (!sameDeletion(task, child)) continue;
      this.writeTask({ ...child, topic_id: next.topic_id, deleted_at: null, hlc: { ...child.hlc, deleted_at: hlc } });
      this.resendTaskExtras(child.id);
    }
    for (const u of this.access.visibleUsersOfTask(next)) affected.add(u);
    queueRestoredNotification(this.db, this.access, this.userId, next, this.deps.now());
    if (!parent) recordRestored(this.db, this.userId, id, this.deps.now());
    return true;
  }

  private restoreTopic(id: string, hlc: string, affected: Set<string>): boolean {
    const topic = this.access.topics.get(id);
    if (!topic || topic.owner_id !== this.userId || !inTrash(this.db, topic.deleted_at)) return false;
    const tasks = tasksOfDeletedTopic(this.db, id, topic.hlc.deleted_at);
    const next: TopicState = { ...topic, deleted_at: null, hlc: { ...topic.hlc, deleted_at: hlc }, seq: nextSeq(this.db) };
    saveTopic(this.db, next);
    this.access.setTopic(next);
    for (const u of this.access.visibleUsersOfTopic(next)) affected.add(u);
    // Everyone who sees a task in the Inbox now also sees it in the project: nothing to revoke.
    for (const t of tasks) {
      this.writeTask({ ...t, topic_id: id, deleted_at: null, hlc: { ...t.hlc, topic_id: hlc, ...(t.deleted_at ? { deleted_at: hlc } : {}) } });
      this.resendTaskExtras(t.id);
    }
    for (const t of tasks) for (const u of this.access.visibleUsersOfTask(this.access.getTask(t.id)!)) affected.add(u);
    return true;
  }

  // ---------------------------------------------------------------- topics

  private applyTopic(id: string, fields: Fields, hlc: string, affected: Set<string>): Omit<ChangeResult, 'op_id'> {
    const existing = this.access.topics.get(id);
    if (!existing) {
      this.requireOnCreate('topic', fields);
      const hlcMap: Record<string, string> = {};
      for (const f of Object.keys(fields)) hlcMap[f] = hlc;
      const topic: TopicState = {
        id,
        name: String(fields.name),
        color: (fields.color as string | null | undefined) ?? null,
        icon: (fields.icon as string | null | undefined) ?? null,
        owner_id: this.userId,
        shared: (fields.shared as boolean | undefined) ?? false,
        member_ids: this.validMembers((fields.member_ids as string[] | undefined) ?? [], this.userId),
        shopping: (fields.shopping as boolean | undefined) ?? false,
        shopping_sections: (fields.shopping_sections as Record<string, string> | undefined) ?? {},
        shopping_sorted: (fields.shopping_sorted as boolean | undefined) ?? true,
        shopping_known: (fields.shopping_known as string[] | undefined) ?? [],
        archived: (fields.archived as boolean | undefined) ?? false,
        sort_key: (fields.sort_key as string | undefined) || nextTopicSortKey(this.db),
        created_at: this.nowIso(),
        deleted_at: fields.deleted_at ? this.nowIso() : null,
        hlc: hlcMap,
        seq: nextSeq(this.db),
      };
      saveTopic(this.db, topic);
      this.access.setTopic(topic);
      for (const u of this.access.visibleUsersOfTopic(topic)) affected.add(u);
      return { status: 'applied' };
    }

    const access = this.access.topicAccess(existing, this.userId);
    if (!access) throw new Rejection('not_found', 'topic not found');
    if (existing.deleted_at) throw new Rejection('deleted', 'topic is deleted');

    const next: TopicState = structuredClone(existing);
    const applied: string[] = [];
    const rejected: string[] = [];
    const superseded: string[] = [];
    for (const [field, value] of Object.entries(fields)) {
      if (TOPIC_OWNER_FIELDS.includes(field) && access !== 'owner') {
        rejected.push(field);
        continue;
      }
      const current = existing.hlc[field];
      if (current !== undefined && current >= hlc) {
        superseded.push(field);
        continue;
      }
      (next as unknown as Fields)[field] =
        field === 'member_ids' ? this.validMembers(value as string[], existing.owner_id) : value;
      next.hlc[field] = hlc;
      applied.push(field);
    }

    if (applied.length > 0) {
      if (applied.includes('deleted_at')) next.deleted_at = this.nowIso();
      const tasks = (this.db.prepare('SELECT * FROM tasks WHERE topic_id = ?').all(id) as Row[]).map(taskFromRow);
      const topicBefore = this.access.visibleUsersOfTopic(existing);
      const tasksBefore = new Map(tasks.map((t) => [t.id, this.access.visibleUsersOfTask(t)]));

      next.seq = nextSeq(this.db);
      saveTopic(this.db, next);
      this.access.setTopic(next);
      const topicAfter = this.access.visibleUsersOfTopic(next);
      for (const u of topicBefore) affected.add(u);
      for (const u of topicAfter) affected.add(u);

      if (applied.includes('deleted_at') && next.shopping) {
        // A shopping list takes its items with it (D-149): "milk" and "bread" are no tasks for
        // the Inbox. The tombstones keep their topic, so every member still receives them.
        for (const t of tasks) {
          if (t.deleted_at) continue;
          this.writeTask({ ...t, deleted_at: next.deleted_at, hlc: { ...t.hlc, deleted_at: hlc } });
          for (const u of this.access.visibleUsersOfTask(t)) affected.add(u);
        }
      } else if (applied.includes('deleted_at')) {
        // Deleting a topic moves its tasks to their creators' Inbox (D-040). Subtasks carry the
        // same topic_id and follow their parent. Write all first: subtask visibility depends on the parent.
        // A creator who could no longer see the topic does not get the task back: it goes to the
        // owner's Inbox instead, so a revocation stays a revocation (D-130).
        const moved = tasks.filter((t) => !t.deleted_at);
        for (const t of moved) {
          const keepCreator = t.parent_id !== null || topicBefore.has(t.creator_id);
          this.writeTask({
            ...t,
            topic_id: null,
            ...(keepCreator ? {} : { creator_id: existing.owner_id }),
            hlc: { ...t.hlc, topic_id: hlc },
          });
          this.resendTaskExtras(t.id);
        }
        for (const t of moved) {
          const before = tasksBefore.get(t.id)!;
          const after = this.access.visibleUsersOfTask(this.access.getTask(t.id)!);
          for (const u of after) affected.add(u);
          this.revoke(
            [...before].filter((u) => !after.has(u)),
            [{ entity: 'task', id: t.id }],
          );
        }
      } else if (applied.includes('shared') || applied.includes('member_ids')) {
        this.revoke(
          [...topicBefore].filter((u) => !topicAfter.has(u)),
          [{ entity: 'topic', id }],
        );
        for (const t of tasks) {
          const before = tasksBefore.get(t.id)!;
          const after = this.access.visibleUsersOfTask(t);
          for (const u of after) affected.add(u);
          // Re-send every task: newly visible for some users, access level changed for others.
          this.writeTask({ ...t });
          this.resendTaskExtras(t.id);
          this.revoke(
            [...before].filter((u) => !after.has(u)),
            [{ entity: 'task', id: t.id }],
          );
        }
      }
    }
    return this.summarize(applied, rejected, superseded);
  }

  private validMembers(ids: string[], ownerId: string): string[] {
    return [...new Set(ids)].filter((id) => id !== ownerId && this.access.users.has(id)).sort();
  }

  // ---------------------------------------------------------------- labels

  private applyLabel(id: string, fields: Fields, hlc: string, affected: Set<string>): Omit<ChangeResult, 'op_id'> {
    // Labels are shared by all users (decision D-002).
    for (const u of this.access.users.keys()) affected.add(u);
    const existing = loadLabel(this.db, id);
    if (!existing) {
      this.requireOnCreate('label', fields);
      const hlcMap: Record<string, string> = {};
      for (const f of Object.keys(fields)) hlcMap[f] = hlc;
      const label: LabelState = {
        id,
        name: String(fields.name),
        color: (fields.color as string | null | undefined) ?? null,
        created_at: this.nowIso(),
        deleted_at: fields.deleted_at ? this.nowIso() : null,
        hlc: hlcMap,
        seq: nextSeq(this.db),
      };
      saveLabel(this.db, label);
      return { status: 'applied' };
    }
    if (existing.deleted_at) throw new Rejection('deleted', 'label is deleted');
    const next: LabelState = structuredClone(existing);
    const applied: string[] = [];
    const superseded: string[] = [];
    for (const [field, value] of Object.entries(fields)) {
      const current = existing.hlc[field];
      if (current !== undefined && current >= hlc) {
        superseded.push(field);
        continue;
      }
      (next as unknown as Fields)[field] = value;
      next.hlc[field] = hlc;
      applied.push(field);
    }
    if (applied.length > 0) {
      if (applied.includes('deleted_at')) next.deleted_at = this.nowIso();
      next.seq = nextSeq(this.db);
      saveLabel(this.db, next);
    }
    return this.summarize(applied, [], superseded);
  }

  // ---------------------------------------------------------------- comments

  /**
   * Comments on a task (D-123). Everyone who sees the task may write one; only the author changes
   * or deletes it. They are shown to the same people as the task.
   */
  private applyComment(id: string, fields: Fields, hlc: string, affected: Set<string>): Omit<ChangeResult, 'op_id'> {
    const existing = loadComment(this.db, id);
    const taskId = existing?.task_id ?? (fields.task_id as string | undefined);
    if (!existing) this.requireOnCreate('comment', fields);
    const task = taskId ? this.access.getTask(taskId) : null;
    if (!task || !this.access.taskAccess(task, this.userId)) throw new Rejection('not_found', 'task not found');
    for (const u of this.access.visibleUsersOfTask(task)) affected.add(u);

    if (!existing) {
      if (task.deleted_at) throw new Rejection('deleted', 'task is deleted');
      const hlcMap: Record<string, string> = {};
      for (const f of Object.keys(fields)) hlcMap[f] = hlc;
      const now = this.nowIso();
      const comment: CommentState = {
        id,
        task_id: task.id,
        author_id: this.userId,
        body: String(fields.body),
        created_at: now,
        edited_at: null,
        deleted_at: fields.deleted_at ? now : null,
        hlc: hlcMap,
        seq: nextSeq(this.db),
      };
      saveComment(this.db, comment);
      if (!comment.deleted_at) {
        queueCommentNotifications(this.db, this.access, { actorId: this.userId, task, body: comment.body, now: this.deps.now() });
      }
      return { status: 'applied' };
    }
    if (existing.deleted_at) throw new Rejection('deleted', 'comment is deleted');

    const next: CommentState = structuredClone(existing);
    const applied: string[] = [];
    const rejected: string[] = [];
    const superseded: string[] = [];
    for (const [field, value] of Object.entries(fields)) {
      if (IMMUTABLE_FIELDS.comment.includes(field)) {
        if (value !== existing.task_id) rejected.push(field);
        continue;
      }
      if (existing.author_id !== this.userId) {
        rejected.push(field);
        continue;
      }
      const current = existing.hlc[field];
      if (current !== undefined && current >= hlc) {
        superseded.push(field);
        continue;
      }
      (next as unknown as Fields)[field] = value;
      next.hlc[field] = hlc;
      applied.push(field);
    }
    if (applied.length > 0) {
      if (applied.includes('deleted_at')) next.deleted_at = next.deleted_at ? this.nowIso() : null;
      if (applied.includes('body')) next.edited_at = this.nowIso();
      next.seq = nextSeq(this.db);
      saveComment(this.db, next);
    }
    return this.summarize(applied, rejected, superseded);
  }

  // ---------------------------------------------------------------- helpers

  private requireOnCreate(entity: WritableEntity, fields: Fields): void {
    const missing = REQUIRED_ON_CREATE[entity].filter((f) => fields[f] === undefined);
    if (missing.length > 0) throw new Rejection('not_found', `${entity} not found (create requires ${missing.join(', ')})`);
  }

  /** Users who lost sight of a record; for a task also everything that hangs on it (D-021, D-123, D-130). */
  private revoke(userIds: string[], refs: RecordRef[]): void {
    if (userIds.length === 0) return;
    const all: RevokedRef[] = refs.flatMap((r) => (r.entity === 'task' ? [r, ...this.taskDependents(r.id)] : [r]));
    const insert = this.db.prepare(
      'INSERT INTO revocations (seq, user_id, entity, entity_id, created_at) VALUES (?, ?, ?, ?, ?)',
    );
    for (const u of userIds) for (const r of all) insert.run(nextSeq(this.db), u, r.entity, r.id, this.nowIso());
  }

  // ---------------------------------------------------------------- reminders

  /** The user's own reminders for a task (id = task id). Anyone who sees the task may set theirs. */
  private applyReminder(taskId: string, fields: Fields, hlc: string, affected: Set<string>): Omit<ChangeResult, 'op_id'> {
    const task = this.access.getTask(taskId);
    if (!task || !this.access.taskAccess(task, this.userId)) throw new Rejection('not_found', 'task not found');
    if (task.deleted_at) throw new Rejection('deleted', 'task is deleted');
    const existing = loadReminder(this.db, taskId, this.userId);
    const next: ReminderState = existing ?? { task_id: taskId, user_id: this.userId, items: null, repeat_min: null, hlc: {}, seq: 0 };
    const applied: string[] = [];
    const superseded: string[] = [];
    if ('items' in fields) {
      const items = fields.items as ReminderState['items'];
      if (items?.some((item) => 'at' in item && !isLocalDateTime(item.at))) {
        throw new Rejection('invalid', 'reminder time is not a real date');
      }
      const current = next.hlc.items;
      if (current !== undefined && current >= hlc) superseded.push('items');
      else {
        next.items = (fields.items as ReminderState['items']) ?? null;
        next.hlc = { ...next.hlc, items: hlc };
        applied.push('items');
      }
    }
    if ('repeat_min' in fields) {
      const current = next.hlc.repeat_min;
      if (current !== undefined && current >= hlc) superseded.push('repeat_min');
      else {
        next.repeat_min = (fields.repeat_min as number | null | undefined) ?? null;
        next.hlc = { ...next.hlc, repeat_min: hlc };
        applied.push('repeat_min');
      }
    }
    if (applied.length > 0 || !existing) {
      next.seq = nextSeq(this.db);
      saveReminder(this.db, next);
      affected.add(this.userId);
    }
    return this.summarize(applied, [], superseded);
  }

  private summarize(applied: string[], rejected: string[], superseded: string[]): Omit<ChangeResult, 'op_id'> {
    if (rejected.length === 0 && superseded.length === 0) return { status: 'applied' };
    if (applied.length === 0 && superseded.length === 0) {
      return { status: 'rejected', reason: 'forbidden', message: 'not allowed', rejected_fields: rejected };
    }
    return {
      status: 'partial',
      ...(rejected.length ? { reason: 'forbidden' as const, rejected_fields: rejected } : {}),
      ...(superseded.length ? { superseded_fields: superseded } : {}),
    };
  }
}
