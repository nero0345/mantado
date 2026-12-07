// The real Web Push sender against a local stand-in push service: the message arrives encrypted
// (RFC 8291, aes128gcm) and VAPID-signed (RFC 8292), and decrypts to what was sent.
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import type http from 'node:http';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import type { AddressInfo } from 'node:net';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { NotificationMessage } from '@family-tasks/shared';
import { createWebPushSender } from '../src/notify/push.ts';

// http_ece is what browsers' push services decrypt like; it ships as a dependency of web-push.
const require = createRequire(import.meta.resolve('web-push'));
const ece = require('http_ece') as {
  decrypt(buffer: Buffer, params: { version: string; privateKey: crypto.ECDH; authSecret: string }): Buffer;
};
const webpush = require('web-push') as { generateVAPIDKeys(): { publicKey: string; privateKey: string } };

let close: (() => void) | null = null;
afterEach(() => close?.());

interface Received {
  headers: http.IncomingHttpHeaders;
  body: Buffer;
}

// Push services speak HTTPS only (web-push always uses it): self-signed certificate for 127.0.0.1.
function selfSignedCert(): { key: string; cert: string } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'family-tasks-tls-'));
  try {
    execFileSync('openssl', ['req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes',
      '-keyout', path.join(dir, 'key.pem'), '-out', path.join(dir, 'cert.pem'), '-days', '1', '-subj', '/CN=127.0.0.1'], { stdio: 'ignore' });
    return { key: fs.readFileSync(path.join(dir, 'key.pem'), 'utf8'), cert: fs.readFileSync(path.join(dir, 'cert.pem'), 'utf8') };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
const tls = selfSignedCert();
// Accept the self-signed certificate in this test process only (vitest runs each file in its own fork).
beforeAll(() => {
  process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';
});
afterAll(() => {
  delete process.env.NODE_TLS_REJECT_UNAUTHORIZED;
});

async function pushService(status: number): Promise<{ url: string; received: Received[] }> {
  const received: Received[] = [];
  const srv = https.createServer(tls, (req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      received.push({ headers: req.headers, body: Buffer.concat(chunks) });
      res.writeHead(status).end();
    });
  });
  await new Promise<void>((resolve) => srv.listen(0, '127.0.0.1', resolve));
  close = () => srv.close();
  return { url: `https://127.0.0.1:${(srv.address() as AddressInfo).port}/push/abc`, received };
}

const message: NotificationMessage = {
  type: 'reminder',
  tag: 'reminder:t1:1',
  title: 'Zahnarzt',
  body: 'Heute, 10:00',
  task_id: 't1',
  url: '/?task=t1',
  actions: true,
  timestamp: 1,
};

describe('web push sender', () => {
  it('delivers an encrypted, VAPID-signed message that decrypts to the payload', async () => {
    const service = await pushService(201);
    const browserKey = crypto.createECDH('prime256v1');
    browserKey.generateKeys();
    const auth = crypto.randomBytes(16).toString('base64url');
    const vapid = webpush.generateVAPIDKeys();
    const sender = createWebPushSender(vapid, 'mailto:test@example.org');

    const result = await sender.send(
      { endpoint: service.url, keys: { p256dh: browserKey.getPublicKey().toString('base64url'), auth } },
      message,
      { ttlSeconds: 3600, urgency: 'high' },
    );
    expect(result).toEqual({ outcome: 'sent', status: 201 });
    const [req] = service.received;
    expect(req!.headers['content-encoding']).toBe('aes128gcm');
    expect(req!.headers.ttl).toBe('3600');
    expect(req!.headers.urgency).toBe('high');
    expect(req!.headers.authorization).toMatch(new RegExp(`^vapid t=[\\w-]+\\.[\\w-]+\\.[\\w-]+, k=${vapid.publicKey}$`));
    const plain = ece.decrypt(req!.body, { version: 'aes128gcm', privateKey: browserKey, authSecret: auth });
    expect(JSON.parse(plain.toString('utf8'))).toEqual(message);
  });

  it('reports expired subscriptions as gone and other errors as failed', async () => {
    const vapid = webpush.generateVAPIDKeys();
    const sender = createWebPushSender(vapid, 'mailto:test@example.org');
    const key = crypto.createECDH('prime256v1');
    key.generateKeys();
    const keys = { p256dh: key.getPublicKey().toString('base64url'), auth: crypto.randomBytes(16).toString('base64url') };

    const gone = await pushService(410);
    expect((await sender.send({ endpoint: gone.url, keys }, message, { ttlSeconds: 60, urgency: 'normal' })).outcome).toBe('gone');
    close?.();
    const broken = await pushService(500);
    expect(await sender.send({ endpoint: broken.url, keys }, message, { ttlSeconds: 60, urgency: 'normal' })).toMatchObject({
      outcome: 'failed',
      status: 500,
    });
  });

  // D-129: a user-chosen endpoint must not hold the shared notification tick.
  it.each(['trickle', 'close-mid-body', 'no-answer'] as const)('gives up within the deadline when the endpoint stalls (%s)', async (mode) => {
    const timers: NodeJS.Timeout[] = [];
    const srv = https.createServer(tls, (req, res) => {
      req.resume();
      req.on('end', () => {
        if (mode === 'no-answer') return;
        res.writeHead(201, { 'content-length': '100000' });
        res.write('x');
        if (mode === 'trickle') timers.push(setInterval(() => res.write('x'), 50));
        else timers.push(setTimeout(() => res.socket?.end(), 50));
      });
    });
    await new Promise<void>((resolve) => srv.listen(0, '127.0.0.1', resolve));
    close = () => {
      timers.forEach((t) => clearInterval(t));
      srv.closeAllConnections();
      srv.close();
    };
    const key = crypto.createECDH('prime256v1');
    key.generateKeys();
    const keys = { p256dh: key.getPublicKey().toString('base64url'), auth: crypto.randomBytes(16).toString('base64url') };
    const sender = createWebPushSender(webpush.generateVAPIDKeys(), 'mailto:test@example.org', 400);
    const started = Date.now();
    const result = await sender.send(
      { endpoint: `https://127.0.0.1:${(srv.address() as AddressInfo).port}/push/x`, keys },
      message,
      { ttlSeconds: 60, urgency: 'normal' },
    );
    expect(Date.now() - started).toBeLessThan(2000);
    // The status line is enough: a 201 counts as delivered even if the body never ends.
    expect(result.outcome).toBe(mode === 'no-answer' ? 'failed' : 'sent');
  });
});
