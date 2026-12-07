// App updates from the own server (D-125).
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import { expectValid, TestServer } from './helpers.ts';

let server: TestServer;
afterEach(async () => server?.close());

function publish(dir: string, versionCode: number, versionName: string, apk: Buffer, platform = 'android') {
  const android = path.join(dir, platform);
  fs.mkdirSync(android, { recursive: true });
  fs.writeFileSync(path.join(android, 'app-release.apk'), apk);
  fs.writeFileSync(
    path.join(android, 'output-metadata.json'),
    JSON.stringify({
      version: 3,
      applicationId: 'org.familytasks.app',
      variantName: 'release',
      elements: [{ type: 'SINGLE', versionCode, versionName, outputFile: 'app-release.apk' }],
    }),
  );
}

describe('android release', () => {
  it('is not offered until the admin puts one on the server', async () => {
    server = await TestServer.create();
    expect((await server.request('GET', '/apps/android')).status).toBe(404);
    expect((await server.request('GET', '/apps/android/download')).status).toBe(404);
  });

  it('tells the version and serves the APK without login', async () => {
    server = await TestServer.create();
    const apk = Buffer.from('PK fake apk content');
    publish(server.ctx.config.appsDir, 14, '0.8.4', apk);

    const info = await server.request('GET', '/apps/android');
    expect(info.status).toBe(200);
    expectValid('AppRelease', info.body);
    expect(info.body).toEqual({
      platform: 'android',
      version_code: 14,
      version_name: '0.8.4',
      size_bytes: apk.length,
      sha256: createHash('sha256').update(apk).digest('hex'),
      url: '/apps/android/download',
    });

    const res = await server.app.inject({ method: 'GET', url: '/api/v1/apps/android/download' });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toBe('application/vnd.android.package-archive');
    expect(res.headers['content-disposition']).toBe('attachment; filename="mantado-0.8.4.apk"');
    expect(res.rawPayload.equals(apk)).toBe(true);

    // A newer build replaces the old one without a restart.
    publish(server.ctx.config.appsDir, 15, '0.8.5', Buffer.from('PK newer'));
    expect((await server.request('GET', '/apps/android')).body.version_code).toBe(15);
  });

  it('ignores metadata that points outside its directory', async () => {
    server = await TestServer.create();
    const android = path.join(server.ctx.config.appsDir, 'android');
    fs.mkdirSync(android, { recursive: true });
    fs.writeFileSync(
      path.join(android, 'output-metadata.json'),
      JSON.stringify({ elements: [{ versionCode: 1, versionName: '1', outputFile: '../../secret.apk' }] }),
    );
    fs.writeFileSync(path.join(server.ctx.config.appsDir, 'secret.apk'), 'nope');
    expect((await server.request('GET', '/apps/android')).status).toBe(404);
  });
});

describe('watch release (D-144)', () => {
  it('is offered separately from the phone app, without login', async () => {
    server = await TestServer.create();
    expect((await server.request('GET', '/apps/wear')).status).toBe(404);
    const phone = Buffer.from('PK phone');
    const watch = Buffer.from('PK watch app');
    publish(server.ctx.config.appsDir, 90060, '0.9.6', phone);
    publish(server.ctx.config.appsDir, 90061, '0.9.6', watch, 'wear');

    const info = await server.request('GET', '/apps/wear');
    expect(info.status).toBe(200);
    expectValid('AppRelease', info.body);
    expect(info.body).toEqual({
      platform: 'wear',
      version_code: 90061,
      version_name: '0.9.6',
      size_bytes: watch.length,
      sha256: createHash('sha256').update(watch).digest('hex'),
      url: '/apps/wear/download',
    });
    expect((await server.request('GET', '/apps/android')).body.version_code).toBe(90060);

    const res = await server.app.inject({ method: 'GET', url: '/api/v1/apps/wear/download' });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-disposition']).toBe('attachment; filename="mantado-wear-0.9.6.apk"');
    expect(res.rawPayload.equals(watch)).toBe(true);
  });
});
