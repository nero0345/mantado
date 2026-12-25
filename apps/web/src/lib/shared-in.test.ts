// What the share target of the installed web app keeps (D-206).
import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { forgetShared, keepShared, readShared } from './shared-in.ts';

const form = (fields: Record<string, string>, files: File[] = []) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.append(k, v);
  for (const file of files) f.append('files', file);
  return f;
};

afterEach(forgetShared);

describe('shared with the web app', () => {
  it('keeps title, text and address, the address only once', async () => {
    await keepShared(form({ title: 'Rezept', text: 'Lecker', url: 'https://example.org/r' }));
    expect(await readShared()).toEqual({ title: 'Rezept', description: 'Lecker\nhttps://example.org/r', files: [] });
    await keepShared(form({ text: 'https://example.org/r', url: 'https://example.org/r' }));
    expect(await readShared()).toEqual({ title: 'https://example.org/r', description: null, files: [] });
  });

  it('waits for the next sign-in, but does not reach another account', async () => {
    vi.stubGlobal('window', { removeEventListener: () => undefined });
    vi.stubGlobal('document', { removeEventListener: () => undefined });
    const { sync } = await import('./sync.ts');
    await sync.reset();
    await keepShared(form({ title: 'Rezept' }));
    await sync.claimFor('anna');
    expect((await readShared())!.title).toBe('Rezept');
    await sync.claimFor('anna');
    expect((await readShared())!.title).toBe('Rezept');
    await sync.claimFor('ben');
    expect(await readShared()).toBeNull();
    vi.unstubAllGlobals();
  });

  it('keeps files, and ignores a share with nothing in it', async () => {
    await keepShared(form({ title: '', text: '' }, [new File([], 'leer.png')]));
    expect(await readShared()).toBeNull();
    await keepShared(form({}, [new File(['x'], 'foto.png', { type: 'image/png' })]));
    expect((await readShared())!.files).toHaveLength(1);
    await forgetShared();
    expect(await readShared()).toBeNull();
  });
});
