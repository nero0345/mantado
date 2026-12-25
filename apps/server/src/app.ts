import fs from 'node:fs';
import path from 'node:path';
import Fastify, { type FastifyError, type FastifyInstance, type FastifyRequest } from 'fastify';
import zlib from 'node:zlib';
import compress from '@fastify/compress';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import fastifyStatic from '@fastify/static';
import addFormatsModule from 'ajv-formats';
import type { Config } from './config.ts';
import { createContext, type AppContext } from './context.ts';
import { migrate, openDatabase } from './db/database.ts';
import { authenticateToken, countUsers, createUser } from './auth/service.ts';
import { purgeTombstones } from './domain/purge.ts';
import { finishRestore } from './db/restore.ts';
import { assignMissingSortKeys } from './domain/sortkeys.ts';
import { Notifier, TICK_INTERVAL_MS } from './notify/dispatcher.ts';
import { createWebPushSender, loadVapidKeys, type PushSender } from './notify/push.ts';
import { forbidden, HttpError, unauthorized } from './errors.ts';
import { registerCors } from './cors.ts';
import { specSchemaDocument } from './spec.ts';
import { authRoutes } from './routes/auth.ts';
import { userRoutes } from './routes/users.ts';
import { keyMayCall, securityRoutes } from './routes/security.ts';
import { deviceRoutes } from './routes/devices.ts';
import { templateRoutes } from './routes/templates.ts';
import { trashRoutes } from './routes/trash.ts';
import { syncRoutes } from './routes/sync.ts';
import { labelRoutes, taskRoutes, topicRoutes } from './routes/records.ts';
import { healthRoutes } from './routes/health.ts';
import { attachmentRoutes, removeAttachmentFiles } from './routes/attachments.ts';
import { avatarRoutes } from './routes/avatars.ts';
import { APP_PLATFORMS, appRoutes } from './routes/apps.ts';
import { syncAppFromGitHub } from './apps/github.ts';

const PURGE_INTERVAL_MS = 24 * 60 * 60 * 1000;
const APP_UPDATE_DELAY_MS = 30 * 1000;
const APP_UPDATE_INTERVAL_MS = 6 * 60 * 60 * 1000;

export interface BuildOptions {
  now?: () => number;
  /** Run the periodic tombstone purge (off in tests). */
  schedulePurge?: boolean;
  /** Send reminders and change notifications periodically (off in tests: they call tick()). */
  scheduleNotifications?: boolean;
  /** Install new Android app releases from GitHub every few hours (D-134; off in tests). */
  scheduleAppUpdates?: boolean;
  /** Replaces real Web Push delivery (tests). */
  pushSender?: PushSender;
}

const addFormats = (addFormatsModule as unknown as { default?: unknown }).default ?? addFormatsModule;

export interface RouteInfo {
  method: string;
  url: string;
}

export async function buildApp(
  config: Config,
  options: BuildOptions = {},
): Promise<{ app: FastifyInstance; ctx: AppContext; routes: RouteInfo[] }> {
  const now = options.now ?? Date.now;
  const db = openDatabase(config.dbPath);
  const migrations = migrate(db);
  const app = Fastify({
    logger: config.logLevel === 'silent' ? false : { level: config.logLevel, redact: ['req.headers.authorization'] },
    trustProxy: config.trustProxy,
    bodyLimit: 5 * 1024 * 1024,
    // A request must arrive completely within 5 minutes (enough for a large attachment on a slow
    // link); a stalled or trickled body gets 408 and frees its buffer (D-130). Only covers receiving
    // the request, so the long-lived sync event stream is not affected.
    requestTimeout: 300_000,
    // Idle sockets close after 90 s, well above the 25 s heartbeat of the event stream.
    connectionTimeout: 90_000,
    ajv: {
      customOptions: { strict: false, removeAdditional: false, allErrors: false },
      plugins: [addFormats as never],
    },
  });
  // A household needs a few dozen connections; this caps what idle sockets can tie up.
  app.server.maxConnections = 1024;
  if (migrations.length) app.log.info({ migrations }, 'database migrated');
  if (config.dbPath !== ':memory:') {
    const restoredSeq = finishRestore(db, config.dataDir, now());
    if (restoredSeq !== null) app.log.warn({ seq: restoredSeq }, 'backup restored: all devices resync');
  }

  const vapid = loadVapidKeys(db, config.vapid);
  const notifier = new Notifier({
    db,
    config,
    now,
    sender: options.pushSender ?? createWebPushSender(vapid, config.vapidSubject, undefined, config.pushHosts),
    log: app.log,
  });
  const ctx = createContext(config, db, now, { notifier, vapidPublicKey: vapid.publicKey });
  notifier.wake = (deviceId) => ctx.bus.notifyDevice(deviceId);

  const routes: RouteInfo[] = [];
  app.addHook('onRoute', (route) => {
    for (const method of [route.method].flat()) routes.push({ method: String(method), url: route.url });
  });

  app.decorateRequest('auth', null);
  app.addSchema(specSchemaDocument());

  await app.register(helmet, {
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:', 'blob:'],
        fontSrc: ["'self'"],
        connectSrc: ["'self'"],
        workerSrc: ["'self'"],
        manifestSrc: ["'self'"],
        objectSrc: ["'none'"],
        // Must stay off: the app is also used via plain HTTP inside the home network.
        upgradeInsecureRequests: null,
        frameAncestors: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
      },
    },
    crossOriginEmbedderPolicy: false,
  });
  await app.register(rateLimit, { global: false });
  // Answers and the web client go out compressed (D-214): about a third of the size, which counts on
  // the first load and the first sync. Quality 5 costs a few milliseconds where the default of
  // Brotli (11) would take seconds. Pictures and other packed formats are left alone, and so are the
  // event stream (hijacked) and downloads (compress: false), whose length the apps show as progress.
  await app.register(compress, {
    encodings: ['br', 'gzip'],
    brotliOptions: { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5 } },
  });

  app.setErrorHandler((error: FastifyError | HttpError, request, reply) => {
    if (error instanceof HttpError) {
      return reply.status(error.statusCode).send({
        error: { code: error.code, message: error.message, ...(error.details !== undefined ? { details: error.details } : {}) },
      });
    }
    if ('validation' in error && error.validation) {
      return reply.status(400).send({ error: { code: 'validation', message: error.message, details: error.validation } });
    }
    const status = error.statusCode ?? 500;
    if (status === 429) {
      return reply.status(429).send({ error: { code: 'rate_limited', message: 'too many requests' } });
    }
    if (status >= 500) request.log.error(error);
    return reply.status(status).send({
      error: { code: status >= 500 ? 'internal' : 'bad_request', message: status >= 500 ? 'internal error' : error.message },
    });
  });

  registerCors(app, config.corsOrigins);

  await app.register(
    async (api) => {
      // Authentication for every API route that is not marked public. The hook lives in the
      // /api/v1 scope, so it is bound to the matched route and not to the raw URL: encoded
      // (/%61pi/...) or absolute-form (http://host/api/...) request targets cannot skip it.
      api.addHook('onRequest', async (request: FastifyRequest) => {
        if (request.routeOptions.config?.public) return;
        const header = request.headers.authorization;
        const token = header?.startsWith('Bearer ') ? header.slice(7).trim() : null;
        if (!token) throw unauthorized();
        const auth = authenticateToken(db, token, now);
        if (!auth) throw unauthorized('invalid or revoked token');
        const { api_key, key_read_only } = auth.device;
        if (Number(api_key) === 1 && !keyMayCall(request.method, request.routeOptions.url, Number(key_read_only) === 1)) throw forbidden('not available for access keys');
        request.auth = auth;
      });
      await healthRoutes(api, ctx);
      await authRoutes(api, ctx);
      await userRoutes(api, ctx);
      await securityRoutes(api, ctx);
      await deviceRoutes(api, ctx);
      await syncRoutes(api, ctx);
      await taskRoutes(api, ctx);
      await topicRoutes(api, ctx);
      await labelRoutes(api, ctx);
      await trashRoutes(api, ctx);
      await templateRoutes(api, ctx);
      await attachmentRoutes(api, ctx);
      // After the attachments: they register the multipart parser for this scope.
      await avatarRoutes(api, ctx);
      await appRoutes(api, ctx);
    },
    { prefix: '/api/v1' },
  );

  // Web client (single container serves API and PWA).
  const webDir = config.webDir;
  const hasWeb = webDir !== null && fs.existsSync(path.join(webDir, 'index.html'));
  if (hasWeb) {
    await app.register(fastifyStatic, {
      root: webDir,
      // Serve files present at request time (not only at startup).
      wildcard: true,
      setHeaders(res, filePath) {
        const name = path.basename(filePath);
        if (name === 'sw.js' || name === 'index.html' || name.endsWith('.webmanifest')) {
          res.header('Cache-Control', 'no-cache');
        } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
          res.header('Cache-Control', 'public, max-age=31536000, immutable');
        }
      },
    });
  }
  app.setNotFoundHandler((request, reply) => {
    const pathname = request.url.split('?')[0] ?? '';
    // SPA fallback only for app routes; missing files (e.g. old hashed assets) stay 404.
    const isFile = pathname.startsWith('/assets/') || /\.[a-z0-9]+$/i.test(pathname);
    if (pathname.startsWith('/api/') || !hasWeb || request.method !== 'GET' || isFile) {
      return reply.status(404).send({ error: { code: 'not_found', message: 'route not found' } });
    }
    return reply.header('Cache-Control', 'no-cache').sendFile('index.html');
  });

  // Records from before D-078 (or from old REST calls) get a real position.
  const fixedKeys = assignMissingSortKeys(db);
  if (fixedKeys) app.log.info({ records: fixedKeys }, 'assigned missing sort keys');

  // First admin from the environment (there is no open registration).
  if (config.admin && countUsers(db) === 0) {
    await createUser(
      db,
      { username: config.admin.username, display_name: config.admin.displayName, password: config.admin.password, role: 'admin' },
      now,
    );
    app.log.info({ username: config.admin.username }, 'initial admin created');
  } else if (countUsers(db) === 0) {
    app.log.warn('no users yet: set ADMIN_USERNAME and ADMIN_PASSWORD to create the first admin');
  }

  const purge = () => {
    try {
      const { files, ...stats } = purgeTombstones(db, now(), config.tombstoneRetentionDays);
      for (const f of files) removeAttachmentFiles(config.attachmentsDir, f);
      if (stats.records || stats.revocations) app.log.info(stats, 'purged tombstones');
    } catch (err) {
      app.log.error(err, 'purge failed');
    }
  };
  if (options.schedulePurge) {
    purge();
    const timer = setInterval(purge, PURGE_INTERVAL_MS);
    timer.unref();
    app.addHook('onClose', async () => clearInterval(timer));
  }
  if (options.scheduleNotifications) {
    const timer = setInterval(() => {
      notifier.tick().catch((err: unknown) => app.log.error(err, 'notification tick failed'));
    }, TICK_INTERVAL_MS);
    timer.unref();
    app.addHook('onClose', async () => clearInterval(timer));
  }
  if (options.scheduleAppUpdates && config.appUpdateRepo) {
    const repo = config.appUpdateRepo;
    const update = async () => {
      for (const platform of APP_PLATFORMS) {
        const result = await syncAppFromGitHub({ repo, appsDir: config.appsDir, platform });
        const what = platform === 'android' ? 'android app' : 'watch app';
        if (result.outcome === 'updated') app.log.info({ repo, ...result }, `${what} updated from GitHub`);
        else if (result.outcome === 'failed') app.log.warn({ repo, error: result.error }, `${what} update from GitHub failed`);
      }
    };
    const first = setTimeout(() => void update(), APP_UPDATE_DELAY_MS);
    const timer = setInterval(() => void update(), APP_UPDATE_INTERVAL_MS);
    first.unref();
    timer.unref();
    app.addHook('onClose', async () => {
      clearTimeout(first);
      clearInterval(timer);
    });
  }
  app.addHook('onClose', async () => db.close());

  return { app, ctx, routes };
}
