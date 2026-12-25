// Drives the shared SyncClient in the browser: debounced after local edits, on reconnect,
// when the tab becomes visible, on SSE hints from the server and as a periodic fallback.
import { SyncClient, type ChangeResult, type SyncRequest, type SyncResponse } from '@family-tasks/shared';
import { api, ApiRequestError, NetworkError } from './api.ts';
import { apiUrl } from './platform.ts';
import { processFiles } from './attachments.ts';
import { readShared, storeShared } from './shared-in.ts';
import { db, storage } from './db.ts';
import { getSession, nodeId } from './session.ts';

export interface SyncStatus {
  state: 'idle' | 'syncing' | 'offline' | 'error';
  pending: number;
  lastSyncAt: string | null;
  error: string | null;
}

type Listener = (status: SyncStatus) => void;
type ProblemListener = (problems: ChangeResult[]) => void;

const PERIODIC_MS = 60_000;
const OWNER_KEY = 'owner.user';
const DEBOUNCE_MS = 400;

class SyncManager {
  readonly client = new SyncClient({
    storage,
    nodeId: nodeId(),
    transport: (request: SyncRequest) => api<SyncResponse>('POST', '/sync', request),
  });

  private status: SyncStatus = { state: 'idle', pending: 0, lastSyncAt: null, error: null };
  private readonly listeners = new Set<Listener>();
  private readonly problemListeners = new Set<ProblemListener>();
  private readonly syncedListeners = new Set<() => void>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private interval: ReturnType<typeof setInterval> | null = null;
  private events: AbortController | null = null;
  private started = false;

  getStatus(): SyncStatus {
    return this.status;
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  onProblems(listener: ProblemListener): () => void {
    this.problemListeners.add(listener);
    return () => this.problemListeners.delete(listener);
  }

  /** Called after every successful sync (desktop app: fetch the notification inbox). */
  onSynced(listener: () => void): () => void {
    this.syncedListeners.add(listener);
    return () => this.syncedListeners.delete(listener);
  }

  private set(patch: Partial<SyncStatus>) {
    this.status = { ...this.status, ...patch };
    for (const l of this.listeners) l(this.status);
  }

  async refreshPending(): Promise<void> {
    this.set({ pending: await this.client.pendingCount() });
  }

  /** Sync soon (coalesces bursts of local edits). */
  schedule(delay = DEBOUNCE_MS): void {
    void this.refreshPending();
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.syncNow(), delay);
  }

  async syncNow(): Promise<void> {
    if (!getSession()) return;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (!navigator.onLine) {
      this.set({ state: 'offline' });
      await this.refreshPending();
      return;
    }
    this.set({ state: 'syncing', error: null });
    try {
      const summary = await this.client.sync();
      this.set({ state: 'idle', lastSyncAt: new Date().toISOString(), error: null });
      if (summary.problems.length) for (const l of this.problemListeners) l(summary.problems);
      for (const l of this.syncedListeners) l();
      // Uploads wait for their task to reach the server, so they run after the sync.
      void processFiles();
    } catch (err) {
      if (err instanceof NetworkError || (err instanceof ApiRequestError && err.status >= 502)) {
        this.set({ state: 'offline' });
      } else {
        this.set({ state: 'error', error: err instanceof Error ? err.message : String(err) });
      }
    } finally {
      await this.refreshPending();
    }
  }

  start(): void {
    if (this.started) return;
    this.started = true;
    window.addEventListener('online', this.onOnline);
    window.addEventListener('offline', this.onOffline);
    document.addEventListener('visibilitychange', this.onVisible);
    this.interval = setInterval(() => void this.syncNow(), PERIODIC_MS);
    void this.syncNow();
    void this.listen();
  }

  stop(): void {
    this.started = false;
    window.removeEventListener('online', this.onOnline);
    window.removeEventListener('offline', this.onOffline);
    document.removeEventListener('visibilitychange', this.onVisible);
    if (this.interval) clearInterval(this.interval);
    if (this.timer) clearTimeout(this.timer);
    this.events?.abort();
    this.events = null;
  }

  /** Logout: stop and drop all local data of this account. */
  /**
   * Local records, cursor and outbox belong to one account (D-130). Before a session of another
   * account starts (a lost session, then someone else signs in), they go; the same account
   * signing in again keeps its unsent changes.
   */
  async claimFor(userId: string): Promise<void> {
    const owner = (await db.meta.get(OWNER_KEY))?.value;
    // Shared with the app while nobody was signed in (D-206): it waits for whoever signs in now.
    const shared = owner === undefined ? await readShared() : null;
    if (owner !== userId) await this.reset();
    if (shared) await storeShared(shared);
    await db.meta.put({ key: OWNER_KEY, value: userId });
  }

  /** Installations from before D-130 have no owner yet: the signed-in account is it. */
  async noteOwner(userId: string): Promise<void> {
    if (!(await db.meta.get(OWNER_KEY))) await db.meta.put({ key: OWNER_KEY, value: userId });
  }

  async reset(): Promise<void> {
    this.stop();
    await this.client.clear();
    await db.meta.clear();
    await db.files.clear();
    this.set({ state: 'idle', pending: 0, lastSyncAt: null, error: null });
  }

  private onOnline = () => {
    void this.syncNow();
    void this.listen();
  };
  private onOffline = () => this.set({ state: 'offline' });
  private onVisible = () => {
    if (document.visibilityState === 'visible') void this.syncNow();
  };

  /** SSE via fetch (EventSource cannot send the Authorization header). */
  private async listen(): Promise<void> {
    if (this.events || !this.started) return;
    const session = getSession();
    if (!session) return;
    const controller = new AbortController();
    this.events = controller;
    let retryMs = 2_000;
    while (this.started && !controller.signal.aborted && getSession()) {
      try {
        const res = await fetch(apiUrl('/events'), {
          headers: { Authorization: `Bearer ${getSession()!.token}`, Accept: 'text/event-stream' },
          signal: controller.signal,
        });
        if (res.status === 401) break;
        if (!res.ok || !res.body) throw new Error(`events ${res.status}`);
        retryMs = 2_000;
        const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
        let buffer = '';
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += value;
          let idx: number;
          while ((idx = buffer.indexOf('\n\n')) >= 0) {
            const block = buffer.slice(0, idx);
            buffer = buffer.slice(idx + 2);
            if (/^event: sync$/m.test(block)) this.schedule(100);
          }
        }
      } catch {
        if (controller.signal.aborted) break;
      }
      await new Promise((r) => setTimeout(r, retryMs));
      retryMs = Math.min(retryMs * 2, 60_000);
    }
    if (this.events === controller) this.events = null;
  }
}

export const sync = new SyncManager();
