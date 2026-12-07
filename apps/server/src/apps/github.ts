// The Android apps from the GitHub releases (D-134, D-144). Every few hours the server asks GitHub
// for the latest published release. If it carries a newer phone APK than the one in
// DATA_DIR/apps/android (or a newer watch APK than in DATA_DIR/apps/wear), the server downloads
// it, checks it against SHA256SUMS of the same release and puts it where deploy/publish-apk.sh
// would. The apps then offer it as usual (D-125). An APK put there by hand with a higher version
// is never replaced. Drafts and pre-releases are not "latest" on GitHub, so a release only
// reaches the devices once it is published.
import { createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { findRelease, type AppPlatform } from '../routes/apps.ts';

export type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

export interface GitHubAppsOptions {
  /** owner/name of the repository whose releases count. */
  repo: string;
  appsDir: string;
  fetch?: Fetch;
  /** Phone app (default) or watch app. */
  platform?: AppPlatform;
}

export type GitHubAppsResult =
  | { outcome: 'updated'; version_code: number; version_name: string }
  | { outcome: 'current' | 'no-release' }
  | { outcome: 'failed'; error: string };

interface Asset {
  name: string;
  browser_download_url: string;
  size: number;
}

// The names release.yml gives the files. The watch's metadata came with D-144; older releases
// have none, so their watch APK is not taken over.
const ASSETS: Record<AppPlatform, { apk: RegExp; meta: string }> = {
  android: { apk: /^mantado-android-\d{1,3}\.\d{1,3}\.\d{1,3}\.apk$/, meta: 'output-metadata.json' },
  wear: { apk: /^mantado-wear-\d{1,3}\.\d{1,3}\.\d{1,3}\.apk$/, meta: 'output-metadata-wear.json' },
};
const MAX_SMALL_BYTES = 256 * 1024;
const MAX_APK_BYTES = 200 * 1024 * 1024;
const HEADERS = { 'User-Agent': 'mantado-server', Accept: 'application/vnd.github+json' };

/** Reads a body, but never more than `max` bytes. */
async function readLimited(res: Response, max: number): Promise<Buffer> {
  const declared = Number(res.headers.get('content-length') ?? 0);
  if (declared > max) throw new Error(`file larger than ${max} bytes`);
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of res.body ?? []) {
    size += chunk.length;
    if (size > max) throw new Error(`file larger than ${max} bytes`);
    chunks.push(Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

export const syncAndroidFromGitHub = (options: GitHubAppsOptions) => syncAppFromGitHub({ ...options, platform: 'android' });

export async function syncAppFromGitHub(options: GitHubAppsOptions): Promise<GitHubAppsResult> {
  const fetchFn = options.fetch ?? fetch;
  const platform = options.platform ?? 'android';
  const names = ASSETS[platform];
  const download = async (asset: Asset, max: number): Promise<Buffer> => {
    // Only files of this repository's releases, wherever GitHub then redirects to.
    if (!asset.browser_download_url.startsWith(`https://github.com/${options.repo}/releases/download/`)) {
      throw new Error(`unexpected download address for ${asset.name}`);
    }
    if (asset.size > max) throw new Error(`${asset.name} is larger than ${max} bytes`);
    const res = await fetchFn(asset.browser_download_url, { headers: { 'User-Agent': HEADERS['User-Agent'] } });
    if (!res.ok) throw new Error(`${asset.name}: HTTP ${res.status}`);
    return readLimited(res, max);
  };

  try {
    const res = await fetchFn(`https://api.github.com/repos/${options.repo}/releases/latest`, { headers: HEADERS });
    if (res.status === 404) return { outcome: 'no-release' };
    if (!res.ok) throw new Error(`GitHub API: HTTP ${res.status}`);
    const release = JSON.parse((await readLimited(res, MAX_SMALL_BYTES)).toString('utf8')) as { assets?: Asset[] };
    const assets = release.assets ?? [];
    const apk = assets.find((a) => names.apk.test(a.name));
    const metaAsset = assets.find((a) => a.name === names.meta);
    const sumsAsset = assets.find((a) => a.name === 'SHA256SUMS');
    if (!apk || !metaAsset || !sumsAsset) return { outcome: 'no-release' };

    const meta = JSON.parse((await download(metaAsset, MAX_SMALL_BYTES)).toString('utf8')) as {
      elements?: { versionCode?: number; versionName?: string; outputFile?: string }[];
    };
    const element = meta.elements?.find((e) => e.outputFile === apk.name);
    if (!element || !Number.isInteger(element.versionCode) || !element.versionName) {
      throw new Error('output-metadata.json does not describe the APK of the release');
    }
    const current = findRelease(options.appsDir, platform);
    if (current && current.release.version_code >= element.versionCode!) return { outcome: 'current' };

    const sums = (await download(sumsAsset, MAX_SMALL_BYTES)).toString('utf8');
    const expected = sums
      .split('\n')
      .map((line) => /^([0-9a-f]{64})\s+\*?(\S+)$/.exec(line.trim()))
      .find((m) => m?.[2] === apk.name)?.[1];
    if (!expected) throw new Error(`SHA256SUMS has no entry for ${apk.name}`);

    const data = await download(apk, MAX_APK_BYTES);
    const actual = createHash('sha256').update(data).digest('hex');
    if (actual !== expected) throw new Error(`${apk.name} does not match SHA256SUMS`);

    // APK first, then the metadata naming it, each via rename: the server never points to a file
    // that is not complete yet (same order as deploy/publish-apk.sh).
    const dir = path.join(options.appsDir, platform);
    fs.mkdirSync(dir, { recursive: true });
    const tmp = (name: string) => path.join(dir, `.${name}.${randomBytes(6).toString('hex')}`);
    const apkTmp = tmp(apk.name);
    fs.writeFileSync(apkTmp, data);
    fs.renameSync(apkTmp, path.join(dir, apk.name));
    const metaTmp = tmp('output-metadata.json');
    fs.writeFileSync(metaTmp, JSON.stringify(meta, null, 2));
    fs.renameSync(metaTmp, path.join(dir, 'output-metadata.json'));
    // Older APKs are no longer offered.
    for (const name of fs.readdirSync(dir)) {
      if (name.endsWith('.apk') && name !== apk.name) fs.rmSync(path.join(dir, name), { force: true });
    }
    return { outcome: 'updated', version_code: element.versionCode!, version_name: element.versionName };
  } catch (err) {
    return { outcome: 'failed', error: err instanceof Error ? err.message : String(err) };
  }
}
