// Storage-agnostic offline-first sync client.
//
// Local model: each table holds the *merged* view = last known server state with all pending
// outbox changes applied on top. Every local edit is written to the table and appended to the
// outbox in one transaction. A sync uploads the outbox, receives everything new since the cursor
// and re-applies still-pending changes on top of incoming server records, so in-flight edits
// are never lost and the UI never flickers back.
//
// Used by the web client (Dexie storage) and by the sync tests (memory storage).

import { HybridLogicalClock } from '../hlc.ts';
import { uuid } from '../ids.ts';
import { WRITABLE_FIELDS } from '../fields.ts';
import type {
  AnyRecord,
  Change,
  ChangeResult,
  EntityFieldsMap,
  EntityRecordMap,
  SyncEntity,
  SyncRequest,
  SyncResponse,
  WritableEntity,
} from '../types.ts';

export interface SyncStorage {
  /** Runs fn atomically (as far as the backend allows). */
  transaction<T>(fn: () => Promise<T>): Promise<T>;
  getRecord(entity: SyncEntity, id: string): Promise<AnyRecord | undefined>;
  putRecord(entity: SyncEntity, record: AnyRecord): Promise<void>;
  deleteRecord(entity: SyncEntity, id: string): Promise<void>;
  clearRecords(): Promise<void>;
  /** Outbox in insertion order. */
  outboxAll(): Promise<Change[]>;
  outboxAdd(change: Change): Promise<void>;
  outboxRemove(opIds: readonly string[]): Promise<void>;
  getMeta(key: string): Promise<unknown>;
  setMeta(key: string, value: unknown): Promise<void>;
}

export type SyncTransport = (request: SyncRequest) => Promise<SyncResponse>;

export interface SyncClientOptions {
  storage: SyncStorage;
  transport: SyncTransport;
  /** Stable per installation, becomes the HLC node id. */
  nodeId: string;
  now?: () => number;
  /** Max changes uploaded per request. */
  batchSize?: number;
  /** Max items downloaded per request. */
  pageSize?: number;
}

export interface SyncSummary {
  pushed: number;
  received: number;
  /** Changes the server did not (fully) accept. */
  problems: ChangeResult[];
  reset: boolean;
}

const META_CURSOR = 'sync.cursor';
const META_HLC = 'sync.hlc';
/** Records created locally without an outbox entry, expected from the server (D-092). */
const META_PROVISIONAL = 'sync.provisional';

const key = (entity: string, id: string) => `${entity}:${id}`;

export function applyFields<T extends object>(record: T, fields: object): T {
  return { ...record, ...fields };
}

export class SyncClient {
  private readonly storage: SyncStorage;
  private readonly transport: SyncTransport;
  private readonly batchSize: number;
  private readonly pageSize: number;
  private clock: HybridLogicalClock;
  private readonly nodeId: string;
  private readonly now: () => number;
  private running: Promise<SyncSummary> | null = null;
  private rerun = false;
  private initialized = false;

  constructor(options: SyncClientOptions) {
    this.storage = options.storage;
    this.transport = options.transport;
    this.nodeId = options.nodeId;
    this.now = options.now ?? Date.now;
    this.batchSize = options.batchSize ?? 200;
    this.pageSize = options.pageSize ?? 500;
    this.clock = new HybridLogicalClock(this.nodeId, this.now);
  }

  async init(): Promise<void> {
    if (this.initialized) return;
    const last = (await this.storage.getMeta(META_HLC)) as string | undefined;
    this.clock = new HybridLogicalClock(this.nodeId, this.now, last);
    this.initialized = true;
  }

  /** Creates a record locally. `record` is the full local representation; only writable fields are sent. */
  async create<E extends WritableEntity>(entity: E, record: EntityRecordMap[E]): Promise<void> {
    const fields: Record<string, unknown> = {};
    for (const f of WRITABLE_FIELDS[entity]) {
      if (f in record) fields[f] = (record as unknown as Record<string, unknown>)[f];
    }
    await this.write(entity, record.id, fields as EntityFieldsMap[E], record);
  }

  async update<E extends WritableEntity>(entity: E, id: string, fields: EntityFieldsMap[E]): Promise<void> {
    await this.write(entity, id, fields);
  }

  /** Deletes a record; one that is already gone (deleted elsewhere meanwhile) is fine (D-199). */
  async remove(entity: WritableEntity, id: string): Promise<void> {
    await this.write(entity, id, { deleted_at: new Date(this.now()).toISOString() });
  }

  /**
   * Stores a record the server is going to create by itself (the follow-up of a recurring task,
   * D-092). Nothing goes to the outbox. When the server sends the record, it replaces this one;
   * if a sync ends with an empty outbox and the server did not send it, it is removed again.
   * An existing record is left alone.
   */
  async putProvisional(entity: SyncEntity, record: AnyRecord): Promise<boolean> {
    await this.init();
    return this.storage.transaction(async () => {
      if (await this.storage.getRecord(entity, record.id)) return false;
      await this.storage.putRecord(entity, record);
      const list = await this.provisional();
      list.push(key(entity, record.id));
      await this.storage.setMeta(META_PROVISIONAL, list);
      return true;
    });
  }

  private async provisional(): Promise<string[]> {
    return [...(((await this.storage.getMeta(META_PROVISIONAL)) as string[] | null | undefined) ?? [])];
  }

  async pendingCount(): Promise<number> {
    return (await this.storage.outboxAll()).length;
  }

  /** Runs sync rounds until the outbox is empty and the server has nothing more. Calls are coalesced. */
  sync(): Promise<SyncSummary> {
    if (this.running) {
      this.rerun = true;
      return this.running;
    }
    this.running = (async () => {
      const total: SyncSummary = { pushed: 0, received: 0, problems: [], reset: false };
      try {
        do {
          this.rerun = false;
          await this.syncUntilIdle(total);
        } while (this.rerun);
        return total;
      } finally {
        this.running = null;
      }
    })();
    return this.running;
  }

  /** Drops all local data (logout). */
  async clear(): Promise<void> {
    await this.storage.transaction(async () => {
      await this.storage.clearRecords();
      await this.storage.outboxRemove((await this.storage.outboxAll()).map((c) => c.op_id));
      await this.storage.setMeta(META_CURSOR, null);
      await this.storage.setMeta(META_PROVISIONAL, []);
    });
  }

  private async write<E extends WritableEntity>(
    entity: E,
    id: string,
    fields: EntityFieldsMap[E],
    base?: EntityRecordMap[E],
  ): Promise<void> {
    await this.init();
    await this.storage.transaction(async () => {
      const existing = base ?? ((await this.storage.getRecord(entity, id)) as EntityRecordMap[E] | undefined);
      if (!existing) {
        if ((fields as { deleted_at?: unknown }).deleted_at) return;
        throw new Error(`Unknown ${entity} ${id}`);
      }
      const hlc = this.clock.now();
      const merged = applyFields(existing, fields);
      if ((merged as { deleted_at?: unknown }).deleted_at) {
        await this.storage.deleteRecord(entity, id);
      } else {
        await this.storage.putRecord(entity, merged);
      }
      await this.storage.outboxAdd({ op_id: uuid(), entity, id, hlc, fields } as Change);
      await this.storage.setMeta(META_HLC, this.clock.current());
    });
  }

  private async syncUntilIdle(total: SyncSummary): Promise<void> {
    await this.init();
    // Bounded loop: every round either empties part of the outbox or advances the cursor.
    for (let round = 0; round < 10_000; round++) {
      const outbox = await this.storage.outboxAll();
      const batch = outbox.slice(0, this.batchSize);
      const cursor = ((await this.storage.getMeta(META_CURSOR)) as string | null | undefined) ?? null;
      const response = await this.transport({ cursor, changes: batch, limit: this.pageSize });
      await this.applyResponse(response);
      total.pushed += batch.length;
      total.received += response.items.length;
      total.reset ||= response.reset;
      for (const r of response.results) if (r.status === 'rejected' || r.status === 'partial') total.problems.push(r);
      if (!response.has_more && (await this.dropUnconfirmed())) return;
    }
    throw new Error('Sync did not converge');
  }

  /**
   * Outbox empty and server done: provisional records it did not send are not coming. Removed in
   * the same transaction as the check, so a record added meanwhile (with its outbox entry) stays.
   */
  private async dropUnconfirmed(): Promise<boolean> {
    return this.storage.transaction(async () => {
      if ((await this.storage.outboxAll()).length > 0) return false;
      const list = await this.provisional();
      if (list.length === 0) return true;
      for (const k of list) {
        const i = k.indexOf(':');
        await this.storage.deleteRecord(k.slice(0, i) as SyncEntity, k.slice(i + 1));
      }
      await this.storage.setMeta(META_PROVISIONAL, []);
      return true;
    });
  }

  private async applyResponse(response: SyncResponse): Promise<void> {
    this.clock.receive(response.server_hlc);
    await this.storage.transaction(async () => {
      await this.storage.outboxRemove(response.results.map((r) => r.op_id));
      if (response.reset) await this.storage.clearRecords();
      const provisional = new Set(await this.provisional());
      const confirmed = provisional.size
        ? response.items.filter((item) => provisional.delete(key(item.entity, item.id))).length
        : 0;
      if (confirmed) await this.storage.setMeta(META_PROVISIONAL, [...provisional]);

      const pending = new Map<string, Change[]>();
      for (const change of await this.storage.outboxAll()) {
        const k = key(change.entity, change.id);
        const list = pending.get(k);
        if (list) list.push(change);
        else pending.set(k, [change]);
      }

      for (const item of response.items) {
        if (item.op === 'remove') {
          await this.storage.deleteRecord(item.entity, item.id);
          continue;
        }
        let record: AnyRecord = item.data;
        for (const change of pending.get(key(item.entity, item.id)) ?? []) {
          record = applyFields(record, change.fields);
        }
        if ((record as { deleted_at?: unknown }).deleted_at) {
          await this.storage.deleteRecord(item.entity, item.id);
        } else {
          await this.storage.putRecord(item.entity, record);
        }
      }
      await this.storage.setMeta(META_CURSOR, response.cursor);
      await this.storage.setMeta(META_HLC, this.clock.current());
    });
  }
}
