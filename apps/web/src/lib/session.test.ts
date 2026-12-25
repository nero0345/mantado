// One session for all tabs of a browser (D-201).
import 'fake-indexeddb/auto';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import type { Session } from './session.ts';

const store = new Map<string, string>();
let onStorage: (e: { key: string | null }) => void;
beforeAll(() => {
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  });
  vi.stubGlobal('window', { addEventListener: (_: string, l: typeof onStorage) => (onStorage = l) });
});
afterAll(() => vi.unstubAllGlobals());

const session = (token: string) => ({ token, deviceId: token, user: { id: token } }) as unknown as Session;

it('does not remove a session another tab stored, and starts over when that changes', async () => {
  const { followOtherTabs, getSession, setSession } = await import('./session.ts');
  const reload = vi.fn();
  followOtherTabs(reload);
  setSession(session('anna'));
  onStorage({ key: 'mantado.session' });
  expect(reload).not.toHaveBeenCalled();

  store.set('mantado.session', JSON.stringify(session('ben')));
  onStorage({ key: 'something.else' });
  expect(reload).not.toHaveBeenCalled();
  onStorage({ key: 'mantado.session' });
  expect(reload).toHaveBeenCalledOnce();

  // The old token got a 401 before the page was loaded again.
  setSession(null);
  expect(getSession()).toBeNull();
  expect(JSON.parse(store.get('mantado.session')!).token).toBe('ben');

  setSession(session('cleo'));
  setSession(null);
  expect(store.has('mantado.session')).toBe(false);
});
