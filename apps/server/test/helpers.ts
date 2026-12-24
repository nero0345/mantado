import fs from 'node:fs';
import type { FastifyInstance } from 'fastify';
import type { ValidateFunction } from 'ajv';
import {
  MemoryStorage,
  buildFollowUp,
  toLocalDate,
  SyncClient,
  sortKeyAfterAll,
  uuid,
  type Label,
  type SyncRequest,
  type SyncResponse,
  type SyncUser,
  type Task,
  type Topic,
} from '@family-tasks/shared';
import { buildApp, type RouteInfo } from '../src/app.ts';
import { testConfig, type Config } from '../src/config.ts';
import type { AppContext } from '../src/context.ts';
import { setScryptCostForTests } from '../src/auth/crypto.ts';
import { createUser } from '../src/auth/service.ts';
import { createAjv, SPEC_SCHEMA_ID } from '../src/spec.ts';
import type { PushSender, PushTarget, SendResult } from '../src/notify/push.ts';
import type { NotificationMessage } from '@family-tasks/shared';

setScryptCostForTests(1024);

export const START = Date.parse('2026-11-21T08:00:00.000Z');

const ajv = createAjv();
export function specValidator(schema: string): ValidateFunction {
  const fn = ajv.getSchema(`${SPEC_SCHEMA_ID}#/components/schemas/${schema}`);
  if (!fn) throw new Error(`unknown schema ${schema}`);
  return fn;
}

export function expectValid(schema: string, value: unknown): void {
  const validate = specValidator(schema);
  if (!validate(value)) {
    throw new Error(`Response does not match ${schema}: ${ajv.errorsText(validate.errors)}\n${JSON.stringify(value, null, 2)}`);
  }
}

export interface Response<T = any> {
  status: number;
  body: T;
}

export interface RecordedPush {
  endpoint: string;
  message: NotificationMessage;
  ttlSeconds: number;
}

/** Push service stand-in: records messages; endpoints containing "gone" / "broken" fail. */
export class FakePushSender implements PushSender {
  readonly sent: RecordedPush[] = [];
  /** The push service answers 503 while set. */
  down = false;
  async send(target: PushTarget, message: NotificationMessage, options: { ttlSeconds: number }): Promise<SendResult> {
    if (this.down) return { outcome: 'failed', status: 503, error: 'unavailable', temporary: true };
    if (target.endpoint.includes('gone')) return { outcome: 'gone', status: 410 };
    if (target.endpoint.includes('broken')) return { outcome: 'failed', status: 500, error: 'server error' };
    this.sent.push({ endpoint: target.endpoint, message, ttlSeconds: options.ttlSeconds });
    return { outcome: 'sent', status: 201 };
  }
  /** Messages delivered so far, then forget them. */
  take(): RecordedPush[] {
    return this.sent.splice(0);
  }
}

export class TestServer {
  app!: FastifyInstance;
  ctx!: AppContext;
  routes: RouteInfo[] = [];
  time = START;
  readonly push = new FakePushSender();

  static async create(overrides: Partial<Config> = {}): Promise<TestServer> {
    const s = new TestServer();
    const { app, ctx, routes } = await buildApp(testConfig(overrides), { now: () => s.time, pushSender: s.push });
    s.app = app;
    s.ctx = ctx;
    s.routes = routes;
    return s;
  }

  advance(ms: number): void {
    this.time += ms;
  }

  async close(): Promise<void> {
    await this.app.close();
    fs.rmSync(this.ctx.config.attachmentsDir, { recursive: true, force: true });
    fs.rmSync(this.ctx.config.appsDir, { recursive: true, force: true });
    fs.rmSync(this.ctx.config.avatarsDir, { recursive: true, force: true });
  }

  /** Multipart upload like the clients send it (fields first, then the file). */
  async upload(
    token: string,
    taskId: string,
    file: { id?: string; name: string; type: string; data: Buffer },
  ): Promise<Response> {
    const boundary = `----mantado${uuid()}`;
    const parts: Buffer[] = [];
    if (file.id !== undefined) {
      parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="id"\r\n\r\n${file.id}\r\n`));
    }
    parts.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${file.name}"\r\nContent-Type: ${file.type}\r\n\r\n`,
      ),
      file.data,
      Buffer.from(`\r\n--${boundary}--\r\n`),
    );
    const res = await this.app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/attachments`,
      headers: { authorization: `Bearer ${token}`, 'content-type': `multipart/form-data; boundary=${boundary}` },
      payload: Buffer.concat(parts),
    });
    return { status: res.statusCode, body: res.body ? JSON.parse(res.body) : undefined };
  }

  /** Multipart PUT of a single file, as the profile photo upload (D-167). */
  async putFile(token: string, url: string, file: { name: string; type: string; data: Buffer }): Promise<Response> {
    const boundary = `----mantado${uuid()}`;
    const payload = Buffer.concat([
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${file.name}"\r\nContent-Type: ${file.type}\r\n\r\n`),
      file.data,
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ]);
    const res = await this.app.inject({
      method: 'PUT',
      url: `/api/v1${url}`,
      headers: { authorization: `Bearer ${token}`, 'content-type': `multipart/form-data; boundary=${boundary}` },
      payload,
    });
    return { status: res.statusCode, body: res.body ? JSON.parse(res.body) : undefined };
  }

  /** Raw GET (binary bodies, headers). */
  raw(token: string, url: string) {
    return this.app.inject({ method: 'GET', url: `/api/v1${url}`, headers: { authorization: `Bearer ${token}` } });
  }

  async request<T = any>(method: string, url: string, token?: string | null, body?: unknown): Promise<Response<T>> {
    const res = await this.app.inject({
      method: method as 'GET',
      url: `/api/v1${url}`,
      headers: token ? { authorization: `Bearer ${token}` } : {},
      ...(body !== undefined ? { payload: body as object } : {}),
    });
    return { status: res.statusCode, body: res.body ? (JSON.parse(res.body) as T) : (undefined as T) };
  }

  /** Creates a user directly in the database (the first one becomes admin). */
  async addUser(username: string, role: 'admin' | 'user' = 'user'): Promise<TestUser> {
    const password = `${username}-password-123`;
    const row = await createUser(this.ctx.db, { username, display_name: username, password, role }, () => this.time);
    const user = new TestUser(this, row.id, username, password);
    await user.login();
    return user;
  }
}

export class TestUser {
  token = '';
  deviceId = '';
  readonly server: TestServer;
  readonly id: string;
  readonly username: string;
  readonly password: string;

  constructor(server: TestServer, id: string, username: string, password: string) {
    this.server = server;
    this.id = id;
    this.username = username;
    this.password = password;
  }

  async login(deviceName = 'test'): Promise<string> {
    const res = await this.server.request('POST', '/auth/login', null, {
      username: this.username,
      password: this.password,
      device_name: deviceName,
      platform: 'other',
    });
    if (res.status !== 200) throw new Error(`login failed: ${JSON.stringify(res.body)}`);
    this.token = res.body.token;
    this.deviceId = res.body.device.id;
    return this.token;
  }

  /** Registers a (fake) Web Push subscription for the login device. */
  async enablePush(endpoint = `https://push.example/${this.username}/${uuid()}`): Promise<string> {
    const res = await this.req('PUT', `/devices/${this.deviceId}/push`, {
      kind: 'webpush',
      endpoint,
      keys: { p256dh: 'BPublicKeyForTests', auth: 'authSecret' },
    });
    if (res.status !== 200) throw new Error(`push registration failed: ${JSON.stringify(res.body)}`);
    return endpoint;
  }

  req<T = any>(method: string, url: string, body?: unknown) {
    return this.server.request<T>(method, url, this.token, body);
  }

  /** A new simulated client device of this user, with its own token, storage and clock offset. */
  async device(name: string, clockOffsetMs = 0): Promise<TestDevice> {
    const res = await this.server.request('POST', '/auth/login', null, {
      username: this.username,
      password: this.password,
      device_name: name,
      platform: 'web',
    });
    return new TestDevice(this, res.body.token, name, clockOffsetMs);
  }
}

/** Simulated offline-first client using the real SyncClient from @family-tasks/shared. */
export class TestDevice {
  readonly storage = new MemoryStorage();
  readonly client: SyncClient;
  online = true;
  readonly user: TestUser;
  token: string;
  clockOffsetMs: number;
  lastResponse: SyncResponse | null = null;

  constructor(user: TestUser, token: string, name: string, clockOffsetMs: number) {
    this.user = user;
    this.token = token;
    this.clockOffsetMs = clockOffsetMs;
    this.client = new SyncClient({
      storage: this.storage,
      transport: (req) => this.transport(req),
      nodeId: `${name}${uuid().slice(0, 8)}`,
      now: () => this.user.server.time + this.clockOffsetMs,
      pageSize: 50,
    });
  }

  private async transport(request: SyncRequest): Promise<SyncResponse> {
    if (!this.online) throw new Error('offline');
    const res = await this.user.server.request<SyncResponse>('POST', '/sync', this.token, request);
    if (res.status !== 200) throw new Error(`sync failed ${res.status}: ${JSON.stringify(res.body)}`);
    expectValid('SyncResponse', res.body);
    this.lastResponse = res.body;
    return res.body;
  }

  sync() {
    return this.client.sync();
  }

  tasks(): Task[] {
    return this.storage.all<Task>('task');
  }
  task(id: string): Task | undefined {
    return this.tasks().find((t) => t.id === id);
  }
  topics(): Topic[] {
    return this.storage.all<Topic>('topic');
  }
  labels(): Label[] {
    return this.storage.all<Label>('label');
  }
  users(): SyncUser[] {
    return this.storage.all<SyncUser>('user');
  }

  async createTask(fields: Partial<Task> & { title: string }): Promise<Task> {
    const now = new Date(this.user.server.time + this.clockOffsetMs).toISOString();
    const task: Task = {
      id: uuid(),
      description: null,
      topic_id: null,
      parent_id: null,
      label_ids: [],
      due_date: null,
      due_time: null,
      duration_min: null,
      location: null,
      priority: 0,
      status: 'open',
      done_at: null,
      creator_id: this.user.id,
      assignee_id: null,
      recurrence: null,
      series_id: null,
      postpone_count: 0,
      sort_key: sortKeyAfterAll(this.tasks().map((t) => t.sort_key)),
      created_at: now,
      deleted_at: null,
      seq: 0,
      access: 'full',
      ...fields,
    };
    await this.client.create('task', task);
    return task;
  }

  /** Marks a task done like the apps do: with the local preview of the follow-up (D-092). */
  async complete(id: string): Promise<Task | null> {
    const task = this.task(id)!;
    const now = this.user.server.time + this.clockOffsetMs;
    await this.client.update('task', id, { status: 'done', done_at: new Date(now).toISOString() });
    const next = buildFollowUp(
      task,
      this.tasks().filter((t) => t.parent_id === id),
      toLocalDate(new Date(now)),
      new Date(now).toISOString(),
    );
    if (!next) return null;
    await this.client.putProvisional('task', next.task);
    for (const sub of next.subtasks) await this.client.putProvisional('task', sub);
    return next.task;
  }

  async createTopic(fields: Partial<Topic> & { name: string }): Promise<Topic> {
    const topic: Topic = {
      id: uuid(),
      color: null,
      icon: null,
      owner_id: this.user.id,
      shared: false,
      member_ids: [],
      shopping: false,
      shopping_sections: {},
      shopping_sorted: true,
      sort_key: 'a0',
      created_at: new Date(this.user.server.time).toISOString(),
      deleted_at: null,
      seq: 0,
      access: 'owner',
      ...fields,
    };
    await this.client.create('topic', topic);
    return topic;
  }
}

/** Server and two users (admin "anna", user "ben") with one device each. */
export async function familySetup() {
  const server = await TestServer.create();
  const anna = await server.addUser('anna', 'admin');
  const ben = await server.addUser('ben');
  return { server, anna, ben };
}
