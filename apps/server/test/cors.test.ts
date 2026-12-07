// Cross-origin access for the desktop app (D-086).
import { afterEach, describe, expect, it } from 'vitest';
import { parseOrigins } from '../src/cors.ts';
import { TestServer } from './helpers.ts';

let server: TestServer;
afterEach(async () => server?.close());

describe('CORS for the desktop app', () => {
  it('answers the preflight of the Tauri origin before authentication', async () => {
    server = await TestServer.create();
    const res = await server.app.inject({
      method: 'OPTIONS',
      url: '/api/v1/sync',
      headers: { origin: 'tauri://localhost', 'access-control-request-method': 'POST', 'access-control-request-headers': 'authorization,content-type' },
    });
    expect(res.statusCode).toBe(204);
    expect(res.headers['access-control-allow-origin']).toBe('tauri://localhost');
    expect(res.headers['access-control-allow-headers']).toContain('Authorization');
    expect(res.headers['access-control-allow-methods']).toContain('PATCH');
  });

  it('adds the headers to real responses, also to errors', async () => {
    server = await TestServer.create();
    const user = await server.addUser('anna');
    await user.login();
    const ok = await server.app.inject({
      method: 'GET',
      url: '/api/v1/me',
      headers: { origin: 'http://tauri.localhost', authorization: `Bearer ${user.token}` },
    });
    expect(ok.statusCode).toBe(200);
    expect(ok.headers['access-control-allow-origin']).toBe('http://tauri.localhost');
    expect(ok.headers.vary).toContain('Origin');

    const denied = await server.app.inject({ method: 'GET', url: '/api/v1/me', headers: { origin: 'tauri://localhost' } });
    expect(denied.statusCode).toBe(401);
    expect(denied.headers['access-control-allow-origin']).toBe('tauri://localhost');
  });

  it('ignores other origins', async () => {
    server = await TestServer.create();
    const preflight = await server.app.inject({
      method: 'OPTIONS',
      url: '/api/v1/sync',
      headers: { origin: 'https://evil.example', 'access-control-request-method': 'POST' },
    });
    expect(preflight.headers['access-control-allow-origin']).toBeUndefined();
    expect(preflight.statusCode).not.toBe(204);
    const health = await server.app.inject({ method: 'GET', url: '/api/v1/health', headers: { origin: 'https://evil.example' } });
    expect(health.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('takes extra origins from CORS_ORIGINS', async () => {
    expect(parseOrigins(' http://localhost:5173/ ,https://x.example')).toEqual(
      expect.arrayContaining(['tauri://localhost', 'http://localhost:5173', 'https://x.example']),
    );
    server = await TestServer.create({ corsOrigins: parseOrigins('http://localhost:5173') });
    const res = await server.app.inject({ method: 'GET', url: '/api/v1/health', headers: { origin: 'http://localhost:5173' } });
    expect(res.headers['access-control-allow-origin']).toBe('http://localhost:5173');
  });

  it('keeps the headers on the event stream', async () => {
    server = await TestServer.create();
    const user = await server.addUser('anna');
    await user.login();
    const address = await server.app.listen({ port: 0, host: '127.0.0.1' });
    const controller = new AbortController();
    const res = await fetch(`${address}/api/v1/events`, {
      headers: { origin: 'tauri://localhost', authorization: `Bearer ${user.token}` },
      signal: controller.signal,
    });
    expect(res.status).toBe(200);
    expect(res.headers.get('access-control-allow-origin')).toBe('tauri://localhost');
    expect(res.headers.get('content-type')).toContain('text/event-stream');
    controller.abort();
  });
});
