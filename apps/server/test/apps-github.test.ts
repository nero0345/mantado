// Android app releases installed from GitHub (D-134).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import { syncAndroidFromGitHub, syncAppFromGitHub, type Fetch } from '../src/apps/github.ts';
import { loadConfig } from '../src/config.ts';
import { findAndroidRelease, findRelease } from '../src/routes/apps.ts';

const REPO = 'nero0345/mantado';
const API = `https://api.github.com/repos/${REPO}/releases/latest`;
const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

function appsDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mantado-gh-'));
  dirs.push(dir);
  return dir;
}

interface FakeRelease {
  version: string;
  versionCode: number;
  apk?: Buffer;
  sums?: string;
  downloadBase?: string;
  /** Also a watch APK with its own metadata, as release.yml writes it since D-144. */
  wear?: boolean;
}

/** A fake GitHub with one latest release; records every URL asked for. */
function github(release: FakeRelease | null, status = 200) {
  const urls: string[] = [];
  const apkName = `mantado-android-${release?.version}.apk`;
  const apk = release?.apk ?? Buffer.from(`PK apk ${release?.version}`);
  const wearName = `mantado-wear-${release?.version}.apk`;
  const wearApk = Buffer.from(`PK wear ${release?.version}`);
  const base = release?.downloadBase ?? `https://github.com/${REPO}/releases/download/v${release?.version}/`;
  const files: Record<string, Buffer> = release
    ? {
        [apkName]: apk,
        'output-metadata.json': Buffer.from(
          JSON.stringify({
            version: 3,
            applicationId: 'org.mantado.app',
            variantName: 'release',
            elements: [{ type: 'SINGLE', versionCode: release.versionCode, versionName: release.version, outputFile: apkName }],
          }),
        ),
        SHA256SUMS: Buffer.from(
          release.sums ??
            `${createHash('sha256').update(apk).digest('hex')}  ${apkName}\n${createHash('sha256').update(wearApk).digest('hex')}  ${wearName}\n`,
        ),
        // Without wear: an old release, whose watch APK has no metadata of its own.
        [wearName]: wearApk,
        ...(release.wear
          ? {
              'output-metadata-wear.json': Buffer.from(
                JSON.stringify({
                  version: 3,
                  applicationId: 'org.mantado.app',
                  variantName: 'release',
                  elements: [{ type: 'SINGLE', versionCode: release.versionCode + 1, versionName: release.version, outputFile: wearName }],
                }),
              ),
            }
          : {}),
      }
    : {};
  const fetch: Fetch = async (url) => {
    urls.push(url);
    if (url === API) {
      if (!release) return new Response('{"message":"Not Found"}', { status: 404 });
      if (status !== 200) return new Response('', { status });
      const assets = Object.entries(files).map(([name, data]) => ({
        name,
        size: data.length,
        browser_download_url: `${base}${name}`,
      }));
      return Response.json({ tag_name: `v${release.version}`, assets });
    }
    const name = url.slice(base.length);
    if (url.startsWith(base) && files[name]) return new Response(files[name]);
    return new Response('', { status: 404 });
  };
  return { fetch, urls, apk, apkName, wearApk, wearName };
}

function publishByHand(dir: string, versionCode: number) {
  const android = path.join(dir, 'android');
  fs.mkdirSync(android, { recursive: true });
  fs.writeFileSync(path.join(android, 'app-release.apk'), 'PK by hand');
  fs.writeFileSync(
    path.join(android, 'output-metadata.json'),
    JSON.stringify({ elements: [{ versionCode, versionName: 'hand', outputFile: 'app-release.apk' }] }),
  );
}

describe('android app from GitHub', () => {
  it('installs a newer release and the server offers it', async () => {
    const dir = appsDir();
    publishByHand(dir, 16);
    const gh = github({ version: '1.0.0', versionCode: 10000000 });

    const result = await syncAndroidFromGitHub({ repo: REPO, appsDir: dir, fetch: gh.fetch });

    expect(result).toEqual({ outcome: 'updated', version_code: 10000000, version_name: '1.0.0' });
    const found = findAndroidRelease(dir)!;
    expect(found.release.version_code).toBe(10000000);
    expect(found.release.sha256).toBe(createHash('sha256').update(gh.apk).digest('hex'));
    // The hand-published older APK and no temporary files remain.
    expect(fs.readdirSync(path.join(dir, 'android')).sort()).toEqual([gh.apkName, 'output-metadata.json']);
  });

  it('downloads nothing when the server already has this or a newer version', async () => {
    const dir = appsDir();
    publishByHand(dir, 20000000);
    const gh = github({ version: '1.0.0', versionCode: 10000000 });

    expect(await syncAndroidFromGitHub({ repo: REPO, appsDir: dir, fetch: gh.fetch })).toEqual({ outcome: 'current' });
    expect(gh.urls.some((u) => u.endsWith('.apk'))).toBe(false);
    expect(findAndroidRelease(dir)!.release.version_name).toBe('hand');
  });

  it('rejects an APK that does not match SHA256SUMS', async () => {
    const dir = appsDir();
    publishByHand(dir, 16);
    const gh = github({ version: '1.0.0', versionCode: 10000000, sums: `${'a'.repeat(64)}  mantado-android-1.0.0.apk\n` });

    const result = await syncAndroidFromGitHub({ repo: REPO, appsDir: dir, fetch: gh.fetch });

    expect(result).toEqual({ outcome: 'failed', error: 'mantado-android-1.0.0.apk does not match SHA256SUMS' });
    expect(findAndroidRelease(dir)!.release.version_code).toBe(16);
    expect(fs.readdirSync(path.join(dir, 'android')).sort()).toEqual(['app-release.apk', 'output-metadata.json']);
  });

  it('only downloads files of the configured repository', async () => {
    const dir = appsDir();
    const gh = github({ version: '1.0.0', versionCode: 10000000, downloadBase: 'https://evil.example/' });

    const result = await syncAndroidFromGitHub({ repo: REPO, appsDir: dir, fetch: gh.fetch });

    expect(result.outcome).toBe('failed');
    expect(gh.urls.filter((u) => u.startsWith('https://evil.example/'))).toEqual([]);
    expect(findAndroidRelease(dir)).toBeNull();
  });

  it('treats a repository without releases as nothing to do', async () => {
    const dir = appsDir();
    expect(await syncAndroidFromGitHub({ repo: REPO, appsDir: dir, fetch: github(null).fetch })).toEqual({
      outcome: 'no-release',
    });
  });

  it('reports network and API errors instead of throwing', async () => {
    const dir = appsDir();
    const offline: Fetch = async () => {
      throw new TypeError('fetch failed');
    };
    expect(await syncAndroidFromGitHub({ repo: REPO, appsDir: dir, fetch: offline })).toEqual({
      outcome: 'failed',
      error: 'fetch failed',
    });
    const limited = github({ version: '1.0.0', versionCode: 10000000 }, 403);
    expect(await syncAndroidFromGitHub({ repo: REPO, appsDir: dir, fetch: limited.fetch })).toEqual({
      outcome: 'failed',
      error: 'GitHub API: HTTP 403',
    });
  });

  it('is on by default and can be switched off', () => {
    expect(loadConfig({}).appUpdateRepo).toBe('nero0345/mantado');
    expect(loadConfig({ APP_UPDATE_REPO: '' }).appUpdateRepo).toBeNull();
    expect(loadConfig({ APP_UPDATE_REPO: ' someone/fork ' }).appUpdateRepo).toBe('someone/fork');
    expect(() => loadConfig({ APP_UPDATE_REPO: 'https://github.com/x/y' })).toThrow(/owner\/name/);
  });
});

describe('watch app from GitHub (D-144)', () => {
  it('installs the watch APK of a release into apps/wear, next to the phone app', async () => {
    const dir = appsDir();
    const gh = github({ version: '1.0.0', versionCode: 10000000, wear: true });

    expect(await syncAppFromGitHub({ repo: REPO, appsDir: dir, fetch: gh.fetch, platform: 'wear' })).toEqual({
      outcome: 'updated',
      version_code: 10000001,
      version_name: '1.0.0',
    });
    expect(await syncAndroidFromGitHub({ repo: REPO, appsDir: dir, fetch: gh.fetch })).toMatchObject({ outcome: 'updated' });

    const wear = findRelease(dir, 'wear')!;
    expect(wear.release).toMatchObject({ platform: 'wear', version_code: 10000001, url: '/apps/wear/download' });
    expect(wear.release.sha256).toBe(createHash('sha256').update(gh.wearApk).digest('hex'));
    expect(fs.readdirSync(path.join(dir, 'wear')).sort()).toEqual([gh.wearName, 'output-metadata.json']);
    expect(findAndroidRelease(dir)!.release.version_code).toBe(10000000);
  });

  it('leaves the watch alone for releases from before D-144', async () => {
    const dir = appsDir();
    const gh = github({ version: '1.0.0', versionCode: 10000000 });
    expect(await syncAppFromGitHub({ repo: REPO, appsDir: dir, fetch: gh.fetch, platform: 'wear' })).toEqual({ outcome: 'no-release' });
    expect(findRelease(dir, 'wear')).toBeNull();
    expect(gh.urls.some((u) => u.endsWith('.apk'))).toBe(false);
  });
});
