// App updates from the own server (D-125). The admin puts the release APK of the Android app
// together with the output-metadata.json that Gradle writes next to it into
// DATA_DIR/apps/android, the watch app the same way into DATA_DIR/apps/wear (D-144). The phone
// app asks for both versions: it offers its own update and hands the watch's to the watch. The
// routes are public: the APKs hold no secrets, and a download is opened in the browser, which
// has no token.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import type { AppContext } from '../context.ts';
import { notFound } from '../errors.ts';

export type AppPlatform = 'android' | 'wear';
export const APP_PLATFORMS: AppPlatform[] = ['android', 'wear'];

export interface AppRelease {
  platform: AppPlatform;
  version_code: number;
  version_name: string;
  size_bytes: number;
  sha256: string;
  /** Path of the download below the API prefix. */
  url: string;
}

interface Found {
  release: AppRelease;
  file: string;
}

const hashes = new Map<string, { mtimeMs: number; size: number; sha256: string }>();

function sha256Of(file: string, stat: fs.Stats): string {
  const cached = hashes.get(file);
  if (cached && cached.mtimeMs === stat.mtimeMs && cached.size === stat.size) return cached.sha256;
  const sha256 = createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  hashes.set(file, { mtimeMs: stat.mtimeMs, size: stat.size, sha256 });
  return sha256;
}

/** Reads the current release from disk on every request, so a new APK needs no restart. */
export function findRelease(appsDir: string, platform: AppPlatform): Found | null {
  const dir = path.join(appsDir, platform);
  let meta: { applicationId?: string; elements?: { versionCode?: number; versionName?: string; outputFile?: string }[] };
  try {
    meta = JSON.parse(fs.readFileSync(path.join(dir, 'output-metadata.json'), 'utf8'));
  } catch {
    return null;
  }
  const element = meta.elements?.find((e) => typeof e.outputFile === 'string' && e.outputFile.endsWith('.apk'));
  if (!element || !Number.isInteger(element.versionCode) || !element.versionName) return null;
  // Only a plain file name inside the directory.
  const name = path.basename(element.outputFile!);
  const file = path.join(dir, name);
  let stat: fs.Stats;
  try {
    stat = fs.statSync(file);
  } catch {
    return null;
  }
  if (!stat.isFile()) return null;
  return {
    file,
    release: {
      platform,
      version_code: element.versionCode!,
      version_name: element.versionName,
      size_bytes: stat.size,
      sha256: sha256Of(file, stat),
      url: `/apps/${platform}/download`,
    },
  };
}

export const findAndroidRelease = (appsDir: string) => findRelease(appsDir, 'android');

export async function appRoutes(app: FastifyInstance, ctx: AppContext) {
  for (const platform of APP_PLATFORMS) {
    const current = () => {
      const found = findRelease(ctx.config.appsDir, platform);
      if (!found) throw notFound('no app release on this server');
      return found;
    };
    // mantado-0.9.6.apk for the phone (as before), mantado-wear-0.9.6.apk for the watch.
    const prefix = platform === 'android' ? 'mantado' : `mantado-${platform}`;

    app.get(`/apps/${platform}`, { config: { public: true } }, async (_request, reply) => {
      reply.header('Cache-Control', 'no-cache');
      return current().release;
    });

    app.get(`/apps/${platform}/download`, { config: { public: true }, compress: false }, async (_request, reply) => {
      const { file, release } = current();
      return reply
        .header('Content-Type', 'application/vnd.android.package-archive')
        .header('Content-Length', release.size_bytes)
        .header('Content-Disposition', `attachment; filename="${prefix}-${release.version_name.replace(/[^0-9A-Za-z.-]/g, '')}.apk"`)
        .header('Cache-Control', 'no-cache')
        .send(fs.createReadStream(file));
    });
  }
}
