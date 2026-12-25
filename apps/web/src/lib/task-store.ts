// All local tasks, kept in memory for everyone who shows them (D-215). Every list, the sidebar and
// the reminders need them. Before, each of them read the whole table after every change, which was
// noticeable from a few thousand tasks on. Now the table is read once, and after a change only the
// changed tasks. Dexie reports them for this tab, other tabs and the service worker alike.
import { Dexie, RangeSet } from 'dexie';
import type { Task } from '@family-tasks/shared';
import { db, type LocalDb } from './db.ts';

/** More changed tasks than this (first sync, sign-out): reading everything is as fast. */
const MAX_SINGLE = 2000;

export class TaskStore {
  private readonly db: LocalDb;
  private tasks: Task[] = [];
  private isLoaded = false;
  private started = false;
  private readonly listeners = new Set<() => void>();
  /** Changed since the last read; null = read everything. */
  private dirty: Set<string> | null = null;
  private running = false;
  private again = false;

  constructor(database: LocalDb) {
    this.db = database;
  }

  /** The tasks by id, as last read; a new array after every change. Empty until the first read is done. */
  snapshot = (): Task[] => this.tasks;

  loaded(): boolean {
    return this.isLoaded;
  }

  /** Calls `listener` after every change. */
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    if (!this.started) {
      this.started = true;
      Dexie.on('storagemutated', this.onMutated);
      void this.read();
    }
    return () => this.listeners.delete(listener);
  };

  stop(): void {
    Dexie.on.storagemutated.unsubscribe(this.onMutated);
  }

  private onMutated = (parts: Record<string, unknown>): void => {
    const ranges = parts[`idb://${this.db.name}/tasks/`];
    if (!ranges) return;
    if (this.dirty) {
      for (const { from, to } of new RangeSet().add(ranges as never) as unknown as Iterable<{ from: unknown; to: unknown }>) {
        if (typeof from !== 'string' || from !== to || this.dirty.size >= MAX_SINGLE) {
          this.dirty = null;
          break;
        }
        this.dirty.add(from);
      }
    }
    void this.read();
  };

  private async read(): Promise<void> {
    if (this.running) {
      this.again = true;
      return;
    }
    this.running = true;
    try {
      do {
        this.again = false;
        const ids = this.dirty && [...this.dirty];
        this.dirty = new Set();
        try {
          this.tasks = ids ? merge(this.tasks, ids, await this.db.tasks.bulkGet(ids)) : await this.db.tasks.toArray();
        } catch {
          // The database is closing (another tab updates it): everything again at the next change.
          this.dirty = null;
          return;
        }
        this.isLoaded = true;
        for (const l of this.listeners) l();
      } while (this.again);
    } finally {
      this.running = false;
    }
  }
}

/** `tasks` (sorted by id) with the tasks `ids` as they are now; undefined = deleted. */
function merge(tasks: Task[], ids: string[], current: (Task | undefined)[]): Task[] {
  const changed = new Map(ids.map((id, i) => [id, current[i]]));
  const added: Task[] = [];
  const next: Task[] = [];
  for (const t of tasks) {
    if (!changed.has(t.id)) next.push(t);
    else {
      const now = changed.get(t.id);
      if (now) next.push(now);
      changed.delete(t.id);
    }
  }
  for (const t of changed.values()) if (t) added.push(t);
  if (added.length === 0) return next;
  return [...next, ...added].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

export const taskStore = new TaskStore(db);
