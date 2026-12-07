import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// One licence everywhere (D-141): the manifests, the Linux app and the image say the same as LICENSE.
const root = join(dirname(fileURLToPath(import.meta.url)), '../../..');
const read = (path: string) => readFileSync(join(root, path), 'utf8');
const SPDX = 'AGPL-3.0-or-later';

describe('licence', () => {
  it('LICENSE is the unchanged AGPL text, so GitHub recognises it', () => {
    const text = read('LICENSE');
    expect(text.trimStart().startsWith('GNU AFFERO GENERAL PUBLIC LICENSE')).toBe(true);
    expect(text).toContain('Version 3, 19 November 2007');
    expect(text).not.toContain('Google Play');
  });

  it('NOTICE carries the additional permission for Google Play services', () => {
    const notice = read('NOTICE');
    expect(notice).toContain('either version 3 of the License, or (at your option) any');
    expect(notice).toContain('Additional permission under GNU AGPL version 3 section 7');
    expect(notice).toContain('Google Play services');
  });

  it('every manifest declares the same licence', () => {
    const manifests = ['package.json', 'apps/desktop', 'apps/server', 'apps/web', 'packages/api-spec', 'packages/shared'].map(
      (dir) => (dir.endsWith('.json') ? dir : `${dir}/package.json`),
    );
    const wrong = manifests.filter((m) => (JSON.parse(read(m)) as { license?: string }).license !== SPDX);
    expect(wrong).toEqual([]);
    expect(read('apps/desktop/src-tauri/Cargo.toml')).toContain(`license = "${SPDX}"`);
  });

  it('the image and the Linux package ship the licence text', () => {
    expect(read('Dockerfile')).toMatch(/^COPY LICENSE /m);
    type Bundle = { licenseFile?: string; linux?: { deb?: { files?: Record<string, string> } } };
    const bundle = (JSON.parse(read('apps/desktop/src-tauri/tauri.conf.json')) as { bundle: Bundle }).bundle;
    expect(bundle.licenseFile).toBe('../../../LICENSE');
    // The deb bundler ignores licenseFile; Debian keeps the notice in /usr/share/doc/<package>/copyright.
    expect(bundle.linux?.deb?.files).toEqual({
      '/usr/share/doc/mantado/copyright': '../../../NOTICE',
      '/usr/share/doc/mantado/LICENSE': '../../../LICENSE',
    });
  });
});
