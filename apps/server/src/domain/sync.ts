import type { Change, ChangeResult, SyncRequest, SyncResponse, WritableEntity } from '@family-tasks/shared';
import { setMeta, transaction } from '../db/database.ts';
import { AccessContext } from './access.ts';
import { ChangeApplier, type EngineDeps, type RecordRef } from './engine.ts';
import { pull } from './pull.ts';

export interface SyncOutcome {
  response: SyncResponse;
  affectedUsers: Set<string>;
  changed: boolean;
}

export function runSync(deps: EngineDeps, userId: string, deviceId: string, request: SyncRequest): SyncOutcome {
  return transaction(deps.db, () => {
    const access = new AccessContext(deps.db);
    const applier = new ChangeApplier(deps, access, userId, deviceId);
    const results: ChangeResult[] = [];
    const forced: RecordRef[] = [];
    const affectedUsers = new Set<string>();
    let changed = false;
    for (const change of request.changes) {
      const outcome = applier.apply(change);
      results.push(outcome.result);
      forced.push(...outcome.force);
      if (outcome.result.status === 'applied' || outcome.result.status === 'partial') changed = true;
      for (const u of outcome.affectedUsers) affectedUsers.add(u);
    }
    const page = pull(deps.db, access, userId, request.cursor, request.limit ?? 500, forced);
    const serverHlc = deps.clock.now();
    setMeta(deps.db, 'server_hlc', serverHlc);
    return {
      response: {
        cursor: page.cursor,
        reset: page.reset,
        has_more: page.hasMore,
        items: page.items,
        results,
        server_hlc: serverHlc,
        server_time: new Date(deps.now()).toISOString(),
      },
      affectedUsers,
      changed,
    };
  });
}

export class ChangeRejectedError extends Error {
  readonly result: ChangeResult;
  constructor(result: ChangeResult) {
    super(result.message ?? result.reason ?? result.status);
    this.result = result;
  }
}

/**
 * Single change for the REST endpoints: all-or-nothing, stamped with the server clock.
 * Throws ChangeRejectedError (and rolls back) unless the change was fully applied.
 */
export function applySingle(
  deps: EngineDeps,
  userId: string,
  deviceId: string,
  entity: WritableEntity,
  id: string,
  fields: Record<string, unknown>,
  opId: string,
): Set<string> {
  return transaction(deps.db, () => {
    const access = new AccessContext(deps.db);
    const applier = new ChangeApplier(deps, access, userId, deviceId);
    const change = { op_id: opId, entity, id, hlc: deps.clock.now(), fields } as Change;
    const outcome = applier.apply(change);
    if (outcome.result.status !== 'applied') throw new ChangeRejectedError(outcome.result);
    return outcome.affectedUsers;
  });
}
