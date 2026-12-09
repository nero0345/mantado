// Linux app inbox (D-182): no endless block, and an honest test button.
import { describe, expect, it } from 'vitest';
import { awaitTestMessage, TestMessageError, withTimeout, type TestOutcome } from './inbox-guard.ts';

const noWait = () => Promise.resolve();

describe('inbox guard', () => {
  it('gives up on a fetch that never returns', async () => {
    const never = new Promise<number>(() => {});
    expect(await withTimeout(never, 10)).toEqual({ timedOut: true });
    expect(await withTimeout(Promise.resolve(3), 1000)).toEqual({ timedOut: false, value: 3 });
    await expect(withTimeout(Promise.reject(new Error('offline')), 1000)).rejects.toThrow('offline');
  });

  it('passes once the test message was shown, fetching again until it comes', async () => {
    let outcome: TestOutcome | null = null;
    let polls = 0;
    await awaitTestMessage(
      async () => {
        polls++;
        if (polls === 2) outcome = { shown: true };
      },
      () => outcome,
      { wait: noWait },
    );
    expect(polls).toBe(2);
  });

  it('does not fetch at all when the event stream already brought it', async () => {
    let polls = 0;
    await awaitTestMessage(async () => void polls++, () => ({ shown: true }), { wait: noWait });
    expect(polls).toBe(0);
  });

  it('reports a message that never arrived instead of claiming success', async () => {
    let polls = 0;
    const err = await awaitTestMessage(async () => void polls++, () => null, { wait: noWait }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(TestMessageError);
    expect((err as TestMessageError).kind).toBe('not-arrived');
    expect(polls).toBe(4);
  });

  it('reports what the desktop said when it refused to show it', async () => {
    const err = await awaitTestMessage(async () => {}, () => ({ shown: false, error: 'no notification service' }), { wait: noWait }).catch((e: unknown) => e);
    expect((err as TestMessageError).kind).toBe('not-shown');
    expect((err as TestMessageError).detail).toBe('no notification service');
  });
});
