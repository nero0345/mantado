// After every tenth task ticked off on this device the manta crosses the page (D-117).
import { beforeEach, describe, expect, it, vi } from 'vitest';

describe('manta reward', () => {
  beforeEach(() => {
    vi.resetModules();
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    });
    vi.stubGlobal('window', { matchMedia: () => ({ matches: false }) });
  });

  it('asks for a crossing on the tenth, twentieth … task ticked off', async () => {
    const { noteTaskDone, onSurprise, takeSurprise } = await import('./manta.ts');
    const calls: number[] = [];
    onSurprise(() => calls.push(Number(localStorage.getItem('mantado.manta.done'))));
    for (let i = 0; i < 9; i++) noteTaskDone();
    expect(takeSurprise()).toBe(false);
    noteTaskDone();
    expect(calls).toEqual([10]);
    expect(takeSurprise()).toBe(true);
    expect(takeSurprise()).toBe(false);
    for (let i = 0; i < 10; i++) noteTaskDone();
    expect(calls).toEqual([10, 20]);
  });

  it('stays still for people who switched animations off', async () => {
    vi.stubGlobal('window', { matchMedia: () => ({ matches: true }) });
    const { noteTaskDone, takeSurprise } = await import('./manta.ts');
    for (let i = 0; i < 10; i++) noteTaskDone();
    expect(takeSurprise()).toBe(false);
  });
});
