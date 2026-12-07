import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// The server runs the shared sources as they are, so every folder they import data from must be
// copied into the image. help.json was missing once and only the smoke test in CI noticed (D-139).
const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '../../..');

describe('Dockerfile', () => {
  it('copies every folder the shared code reads at runtime', () => {
    const folders = new Set<string>();
    for (const file of readdirSync(here).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'))) {
      for (const m of readFileSync(join(here, file), 'utf8').matchAll(/from '\.\.\/([\w-]+)\//g)) folders.add(m[1]!);
    }
    expect(folders.size).toBeGreaterThan(0);
    const dockerfile = readFileSync(join(root, 'Dockerfile'), 'utf8');
    const missing = [...folders].filter((f) => !dockerfile.includes(`COPY packages/shared/${f} packages/shared/${f}`));
    expect(missing).toEqual([]);
  });
});
