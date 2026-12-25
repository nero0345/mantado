// Local database in the browser (IndexedDB via Dexie) and its SyncStorage adapter.
import Dexie, { type Table } from 'dexie';
import type {
  AnyRecord,
  Attachment,
  Change,
  Comment,
  Label,
  Reminder,
  SyncEntity,
  SyncStorage,
  SyncUser,
  Task,
  Topic,
} from '@family-tasks/shared';

interface OutboxRow extends Change {
  seqNo?: number;
}

/** File work that waits for the network: uploads carry the file itself. */
export interface PendingFile {
  id: string;
  task_id: string;
  kind: 'upload' | 'delete';
  file_name: string;
  mime_type: string;
  size_bytes: number;
  blob?: Blob;
  created_at: string;
  /** Set when the server refused it for good (too large, no access); the user decides. */
  error: string | null;
}

interface MetaRow {
  key: string;
  value: unknown;
}

export class LocalDb extends Dexie {
  tasks!: Table<Task, string>;
  topics!: Table<Topic, string>;
  labels!: Table<Label, string>;
  reminders!: Table<Reminder, string>;
  users!: Table<SyncUser, string>;
  attachments!: Table<Attachment, string>;
  comments!: Table<Comment, string>;
  outbox!: Table<OutboxRow, number>;
  files!: Table<PendingFile, string>;
  meta!: Table<MetaRow, string>;

  constructor(name = 'mantado') {
    super(name);
    this.version(1).stores({
      tasks: 'id, parent_id, topic_id, due_date, assignee_id',
      topics: 'id',
      labels: 'id',
      users: 'id',
      attachments: 'id, task_id',
      outbox: '++seqNo, &op_id, [entity+id]',
      meta: 'key',
    });
    // Phase 2: own reminders per task (id = task id).
    this.version(2).stores({ reminders: 'id' });
    // Phase 4: offline queue for attachment uploads and deletions.
    this.version(3).stores({ files: 'id, task_id, created_at' });
    // Comments on tasks (D-123).
    this.version(4).stores({ comments: 'id, task_id' });
    // The last position without reading every task (D-215).
    this.version(5).stores({ tasks: 'id, parent_id, topic_id, due_date, assignee_id, sort_key' });
  }

  tableFor(entity: SyncEntity): Table<AnyRecord, string> {
    const map = {
      task: this.tasks,
      topic: this.topics,
      label: this.labels,
      reminder: this.reminders,
      user: this.users,
      attachment: this.attachments,
      comment: this.comments,
    } as const;
    return map[entity] as unknown as Table<AnyRecord, string>;
  }

  get recordTables() {
    return [this.tasks, this.topics, this.labels, this.reminders, this.users, this.attachments, this.comments];
  }
}

export class DexieStorage implements SyncStorage {
  readonly db: LocalDb;
  constructor(db: LocalDb) {
    this.db = db;
  }

  transaction<T>(fn: () => Promise<T>): Promise<T> {
    const d = this.db;
    return d.transaction('rw', [...d.recordTables, d.outbox, d.meta], fn);
  }
  async getRecord(entity: SyncEntity, id: string) {
    return this.db.tableFor(entity).get(id);
  }
  async putRecord(entity: SyncEntity, record: AnyRecord) {
    await this.db.tableFor(entity).put(record);
  }
  async deleteRecord(entity: SyncEntity, id: string) {
    await this.db.tableFor(entity).delete(id);
  }
  async clearRecords() {
    for (const t of this.db.recordTables) await t.clear();
  }
  async outboxAll(): Promise<Change[]> {
    const rows = await this.db.outbox.orderBy('seqNo').toArray();
    return rows.map(({ seqNo: _seqNo, ...change }) => change as Change);
  }
  async outboxAdd(change: Change) {
    await this.db.outbox.add({ ...change });
  }
  async outboxRemove(opIds: readonly string[]) {
    if (opIds.length) await this.db.outbox.where('op_id').anyOf([...opIds]).delete();
  }
  async getMeta(key: string) {
    return (await this.db.meta.get(key))?.value;
  }
  async setMeta(key: string, value: unknown) {
    await this.db.meta.put({ key, value });
  }
}

export const db = new LocalDb();
export const storage = new DexieStorage(db);
