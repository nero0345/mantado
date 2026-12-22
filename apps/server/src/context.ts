import { HybridLogicalClock } from '@family-tasks/shared';
import type { Config } from './config.ts';
import { getMeta, type Db } from './db/database.ts';
import type { EngineDeps } from './domain/engine.ts';
import type { DeviceRow } from './auth/service.ts';
import { FactorLimiter } from './auth/totp.ts';
import type { UserRow } from './domain/records.ts';
import { EventBus } from './events.ts';
import type { Notifier } from './notify/dispatcher.ts';
import { createFieldValidators } from './spec.ts';

export interface AppContext {
  config: Config;
  db: Db;
  now: () => number;
  engine: EngineDeps;
  bus: EventBus;
  notifier: Notifier;
  factorLimiter: FactorLimiter;
  /** Public VAPID key for Web Push subscriptions. */
  vapidPublicKey: string;
}

export interface AuthInfo {
  user: UserRow;
  device: DeviceRow;
}

declare module 'fastify' {
  interface FastifyRequest {
    auth: AuthInfo | null;
  }
  interface FastifyContextConfig {
    /** Route needs no authentication. */
    public?: boolean;
  }
}

export function createContext(
  config: Config,
  db: Db,
  now: () => number,
  push: { notifier: Notifier; vapidPublicKey: string },
): AppContext {
  const clock = new HybridLogicalClock('server', now, getMeta(db, 'server_hlc'));
  return {
    config,
    db,
    now,
    engine: { db, clock, now, maxClockDriftMs: config.maxClockDriftMs, validators: createFieldValidators(), timezone: config.timezone },
    bus: new EventBus(),
    factorLimiter: new FactorLimiter(),
    ...push,
  };
}
