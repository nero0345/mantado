// Linux app (D-182): the inbox must not stay blocked, and the test button must say what happened.
//
// The Linux app shows messages only after fetching them from its inbox on the server. A fetch or a
// call to the notification service that never returns used to block every later fetch until the
// app was restarted, while "Testnachricht senden" still reported success. Each fetch now has a
// time limit, and the test waits until the test message was really handed to the desktop.

export type TestOutcome = { shown: true } | { shown: false; error: string };

/** The value of `promise`, or `timedOut` if it takes longer than `ms`. */
export function withTimeout<T>(promise: Promise<T>, ms: number): Promise<{ timedOut: false; value: T } | { timedOut: true }> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => resolve({ timedOut: true }), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve({ timedOut: false, value });
      },
      (err: unknown) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

export class TestMessageError extends Error {
  readonly kind: 'not-arrived' | 'not-shown';
  readonly detail: string;
  constructor(kind: 'not-arrived' | 'not-shown', detail = '') {
    super(kind === 'not-arrived' ? 'test message not fetched' : `test message not shown: ${detail}`);
    this.kind = kind;
    this.detail = detail;
  }
}

const pause = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * After the server accepted the test: fetch the inbox until the test message has come through
 * (it may also arrive through the event stream meanwhile). Throws if it did not come or the
 * desktop refused to show it.
 */
export async function awaitTestMessage(
  poll: () => Promise<void>,
  outcome: () => TestOutcome | null,
  { tries = 4, delayMs = 1000, wait = pause }: { tries?: number; delayMs?: number; wait?: (ms: number) => Promise<void> } = {},
): Promise<void> {
  for (let i = 0; i < tries && !outcome(); i++) {
    if (i > 0) await wait(delayMs);
    await poll();
  }
  const result = outcome();
  if (!result) throw new TestMessageError('not-arrived');
  if (!result.shown) throw new TestMessageError('not-shown', result.error);
}
