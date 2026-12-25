// The tasks in memory always equal the table, whatever changed it (D-215).
import 'fake-indexeddb/auto';
import { expect, it, vi } from 'vitest';
import { uuid, type Task } from '@family-tasks/shared';
import { LocalDb } from './db.ts';
import { TaskStore } from './task-store.ts';

const task = (title: string) => ({ id: uuid(), title, sort_key: 'a0', parent_id: null, topic_id: null }) as unknown as Task;

it('follows single changes, bulk changes, transactions and clearing', async () => {
  const db = new LocalDb(`store-${uuid()}`);
  const [a, b] = [task('A'), task('B')];
  await db.tasks.bulkPut([a, b]);
  const store = new TaskStore(db);
  const calls = vi.fn();
  store.subscribe(calls);
  const same = () => vi.waitFor(async () => {
    expect(store.loaded()).toBe(true);
    expect(store.snapshot()).toEqual(await db.tasks.toArray());
  });
  await same();
  expect(store.snapshot()).toHaveLength(2);

  const whole = vi.spyOn(db.tasks, 'toArray');
  await db.tasks.update(a.id, { title: 'A2' });
  await vi.waitFor(() => expect(store.snapshot().find((t) => t.id === a.id)?.title).toBe('A2'));
  await db.tasks.bulkPut([task('C'), task('D')]);
  await vi.waitFor(() => expect(store.snapshot()).toHaveLength(4));
  await db.tasks.delete(b.id);
  await vi.waitFor(() => expect(store.snapshot()).toHaveLength(3));
  expect(whole).not.toHaveBeenCalled();
  whole.mockRestore();
  await same();

  // Many at once while reading is still going on, as in a first sync.
  await Promise.all(Array.from({ length: 20 }, (_, i) => db.transaction('rw', db.tasks, async () => {
    await db.tasks.put(task(`T${i}`));
    await db.tasks.update(a.id, { title: `A${i}` });
  })));
  await vi.waitFor(() => expect(store.snapshot()).toHaveLength(23));
  await same();

  await db.tasks.clear();
  await vi.waitFor(() => expect(store.snapshot()).toHaveLength(0));
  await same();
  store.stop();
  db.close();
});
