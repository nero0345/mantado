// Visibility and permission rules (concept: "Rechte und Sichtbarkeit").
// This is the only place where access is decided. Sync, REST and SSE all go through it.
//
// Topic:
//   private  -> visible to and writable by the owner only
//   shared   -> visible to and writable by owner + members; sharing, members and deletion: owner only
// Task (top level):
//   in Inbox (no topic)  -> creator has full access
//   in a topic           -> everyone who can see the topic has full access
//   assignee             -> always sees the task; without full access may only change
//                           status, done_at, due_date, due_time (+ subtasks)
// Subtask: inherits visibility from its parent; anyone who can see the parent may edit subtasks.
import type { TaskAccess, TopicAccess } from '@family-tasks/shared';
import type { Db } from '../db/database.ts';
import { loadAllTopics, loadAllUsers, loadTask, type TaskState, type TopicState, type UserRow } from './records.ts';

export class AccessContext {
  readonly users: Map<string, UserRow>;
  readonly topics: Map<string, TopicState>;
  private readonly tasks = new Map<string, TaskState | null>();
  private readonly db: Db;

  constructor(db: Db) {
    this.db = db;
    this.users = loadAllUsers(db);
    this.topics = loadAllTopics(db);
  }

  getTask(id: string): TaskState | null {
    if (!this.tasks.has(id)) this.tasks.set(id, loadTask(this.db, id));
    return this.tasks.get(id) ?? null;
  }

  /** Keep the cache in sync after a write. */
  setTask(task: TaskState): void {
    this.tasks.set(task.id, task);
  }

  setTopic(topic: TopicState): void {
    this.topics.set(topic.id, topic);
  }

  isActiveUser(id: string | null | undefined): boolean {
    if (!id) return false;
    const u = this.users.get(id);
    return !!u && u.disabled_at === null;
  }

  topicAccess(topic: TopicState, userId: string): TopicAccess | null {
    if (topic.owner_id === userId) return 'owner';
    if (topic.shared && topic.member_ids.includes(userId)) return 'member';
    return null;
  }

  /** May create tasks in / move tasks into this topic. */
  canWriteTopic(topicId: string, userId: string): boolean {
    const topic = this.topics.get(topicId);
    return !!topic && topic.deleted_at === null && this.topicAccess(topic, userId) !== null;
  }

  taskAccess(task: TaskState, userId: string): TaskAccess | null {
    if (task.parent_id !== null) {
      const parent = this.getTask(task.parent_id);
      if (!parent || parent.parent_id !== null) return null;
      return this.taskAccess(parent, userId) ? 'full' : null;
    }
    const topic = task.topic_id ? this.topics.get(task.topic_id) : undefined;
    if (topic) {
      if (this.topicAccess(topic, userId)) return 'full';
    } else if (task.creator_id === userId) {
      // Inbox (or topic purged): belongs to its creator.
      return 'full';
    }
    if (task.assignee_id === userId) return 'assignee';
    return null;
  }

  /**
   * In a project its owner put away (D-211): no reminders for its members. Whoever only has the
   * single task does not know the project and keeps being reminded.
   */
  isArchived(task: TaskState, userId: string): boolean {
    const topic = task.topic_id ? this.topics.get(task.topic_id) : undefined;
    return !!topic?.archived && topic.deleted_at === null && this.topicAccess(topic, userId) !== null;
  }

  visibleUsersOfTask(task: TaskState): Set<string> {
    const result = new Set<string>();
    for (const id of this.users.keys()) if (this.taskAccess(task, id)) result.add(id);
    return result;
  }

  visibleUsersOfTopic(topic: TopicState): Set<string> {
    const result = new Set<string>();
    for (const id of this.users.keys()) if (this.topicAccess(topic, id)) result.add(id);
    return result;
  }
}
