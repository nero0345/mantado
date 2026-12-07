import type { AnyRecord, Change, SyncEntity } from '../types.ts';
import type { SyncStorage } from './client.ts';

/** In-memory SyncStorage, used by tests and as reference implementation. */
export class MemoryStorage implements SyncStorage {
  readonly records = new Map<SyncEntity, Map<string, AnyRecord>>();
  outbox: Change[] = [];
  readonly meta = new Map<string, unknown>();

  async transaction<T>(fn: () => Promise<T>): Promise<T> {
    // Snapshot for rollback on error, mirroring a real database transaction.
    const snapshot = {
      records: new Map([...this.records].map(([k, v]) => [k, new Map(v)])),
      outbox: [...this.outbox],
      meta: new Map(this.meta),
    };
    try {
      return await fn();
    } catch (err) {
      this.records.clear();
      for (const [k, v] of snapshot.records) this.records.set(k, v);
      this.outbox = snapshot.outbox;
      this.meta.clear();
      for (const [k, v] of snapshot.meta) this.meta.set(k, v);
      throw err;
    }
  }

  private table(entity: SyncEntity): Map<string, AnyRecord> {
    let t = this.records.get(entity);
    if (!t) {
      t = new Map();
      this.records.set(entity, t);
    }
    return t;
  }

  async getRecord(entity: SyncEntity, id: string) {
    const r = this.table(entity).get(id);
    return r ? structuredClone(r) : undefined;
  }
  async putRecord(entity: SyncEntity, record: AnyRecord) {
    this.table(entity).set(record.id, structuredClone(record));
  }
  async deleteRecord(entity: SyncEntity, id: string) {
    this.table(entity).delete(id);
  }
  async clearRecords() {
    this.records.clear();
  }
  async outboxAll() {
    return structuredClone(this.outbox);
  }
  async outboxAdd(change: Change) {
    this.outbox.push(structuredClone(change));
  }
  async outboxRemove(opIds: readonly string[]) {
    const ids = new Set(opIds);
    this.outbox = this.outbox.filter((c) => !ids.has(c.op_id));
  }
  async getMeta(key: string) {
    return this.meta.get(key);
  }
  async setMeta(key: string, value: unknown) {
    this.meta.set(key, value);
  }

  /** Test helper: all records of an entity. */
  all<T extends AnyRecord>(entity: SyncEntity): T[] {
    return [...this.table(entity).values()] as T[];
  }
}
