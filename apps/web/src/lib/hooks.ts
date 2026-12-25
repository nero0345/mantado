import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { toLocalDate, withoutArchived, type Comment, type Label, type SyncUser, type Task, type Topic } from '@family-tasks/shared';
import { db } from './db.ts';
import { getSession, onSessionChange, type Session } from './session.ts';
import { sync, type SyncStatus } from './sync.ts';
import { taskStore } from './task-store.ts';
import { useHiddenTaskIds, withoutHidden } from './undo-delete.ts';

const EMPTY: never[] = [];

export function useSession(): Session | null {
  return useSyncExternalStore(onSessionChange, getSession);
}

export function useSyncStatus(): SyncStatus {
  return useSyncExternalStore(
    (cb) => sync.subscribe(cb),
    () => sync.getStatus(),
  );
}

/** All local tasks (merged view incl. pending changes). */
export function useTasks(): Task[] {
  const tasks = useSyncExternalStore(taskStore.subscribe, taskStore.snapshot);
  // Tasks waiting for "Rückgängig" to run out are gone already (D-154).
  const hidden = useHiddenTaskIds();
  return useMemo(() => withoutHidden(tasks, hidden), [tasks, hidden]);
}

export function useTopics(): Topic[] {
  const topics = useLiveQuery(() => db.topics.toArray(), [], EMPTY as Topic[]);
  return useMemo(
    () =>
      topics
        .filter((t) => !t.deleted_at)
        .sort((a, b) => (a.sort_key === b.sort_key ? a.name.localeCompare(b.name) : a.sort_key < b.sort_key ? -1 : 1)),
    [topics],
  );
}

/** Projects that are not in the archive (D-211): for lists and for choosing one. */
export function useActiveTopics(): Topic[] {
  const topics = useTopics();
  return useMemo(() => topics.filter((t) => !t.archived), [topics]);
}

/** Tasks without those of archived projects (D-211): for everything but the project itself. */
export function useActiveTasks(): readonly Task[] {
  const tasks = useTasks();
  const topics = useTopics();
  return useMemo(() => withoutArchived(tasks, topics), [tasks, topics]);
}

/** All comments, for the search (D-212); read only while there is something to search for. */
export function useSearchComments(searching: boolean): Comment[] {
  return useLiveQuery(() => (searching ? db.comments.toArray() : EMPTY), [searching], EMPTY as Comment[]);
}

export function useLabels(): Label[] {
  const labels = useLiveQuery(() => db.labels.toArray(), [], EMPTY as Label[]);
  return useMemo(() => labels.filter((l) => !l.deleted_at).sort((a, b) => a.name.localeCompare(b.name)), [labels]);
}

export function useUsers(): SyncUser[] {
  const users = useLiveQuery(() => db.users.toArray(), [], EMPTY as SyncUser[]);
  return useMemo(() => [...users].sort((a, b) => a.display_name.localeCompare(b.display_name)), [users]);
}

export function useMaps() {
  const topics = useTopics();
  const labels = useLabels();
  const users = useUsers();
  return useMemo(
    () => ({
      topics: new Map(topics.map((t) => [t.id, t])),
      labels: new Map(labels.map((l) => [l.id, l])),
      users: new Map(users.map((u) => [u.id, u])),
    }),
    [topics, labels, users],
  );
}

const NO_COUNTS = new Map<string, number>();

/** Comments per task (D-123). */
export function useCommentCounts(): Map<string, number> {
  return useLiveQuery(
    async () => {
      const counts = new Map<string, number>();
      await db.comments.each((c) => {
        if (!c.deleted_at) counts.set(c.task_id, (counts.get(c.task_id) ?? 0) + 1);
      });
      return counts;
    },
    [],
    NO_COUNTS,
  );
}

/** Attachments per task, including uploads still in the queue. */
export function useAttachmentCounts(): Map<string, number> {
  return useLiveQuery(
    async () => {
      const counts = new Map<string, number>();
      const queued = await db.files.toArray();
      const deleting = new Set(queued.filter((f) => f.kind === 'delete').map((f) => f.id));
      await db.attachments.each((a) => {
        if (!a.deleted_at && !deleting.has(a.id)) counts.set(a.task_id, (counts.get(a.task_id) ?? 0) + 1);
      });
      for (const f of queued) if (f.kind === 'upload') counts.set(f.task_id, (counts.get(f.task_id) ?? 0) + 1);
      return counts;
    },
    [],
    NO_COUNTS,
  );
}

/** Today's local date; updates after midnight. */
export function useToday(): string {
  const [today, setToday] = useState(() => toLocalDate(new Date()));
  useEffect(() => {
    const id = setInterval(() => setToday(toLocalDate(new Date())), 60_000);
    return () => clearInterval(id);
  }, []);
  return today;
}

export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia(query);
      mq.addEventListener('change', cb);
      return () => mq.removeEventListener('change', cb);
    },
    () => window.matchMedia(query).matches,
  );
}
