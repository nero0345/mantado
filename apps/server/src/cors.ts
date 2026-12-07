// Cross-origin access for the desktop app (D-086). The Linux app (Tauri) ships the web client
// itself and loads it from its own origin, so its API calls are cross-origin. Only the origins
// listed here get CORS headers; the API uses bearer tokens, no cookies, so a page cannot borrow
// a signed-in session either way.
import type { FastifyInstance } from 'fastify';

/** Origins of the Tauri webview (Linux/macOS use tauri://localhost, Windows http(s)://tauri.localhost). */
export const DESKTOP_ORIGINS = ['tauri://localhost', 'http://tauri.localhost', 'https://tauri.localhost'];

export function parseOrigins(value: string | undefined): string[] {
  const extra = (value ?? '')
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  return [...new Set([...DESKTOP_ORIGINS, ...extra])];
}

export function registerCors(app: FastifyInstance, origins: readonly string[]): void {
  const allowed = new Set(origins);
  app.addHook('onRequest', async (request, reply) => {
    if (!request.url.startsWith('/api/')) return;
    const origin = request.headers.origin;
    if (!origin || !allowed.has(origin)) return;
    reply.header('Access-Control-Allow-Origin', origin);
    reply.header('Vary', 'Origin');
    reply.header('Access-Control-Expose-Headers', 'Content-Disposition, Retry-After');
    if (request.method === 'OPTIONS') {
      // Preflight: answered here, before authentication.
      reply.header('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE');
      reply.header('Access-Control-Allow-Headers', 'Authorization, Content-Type, Accept');
      reply.header('Access-Control-Max-Age', '600');
      return reply.status(204).send();
    }
  });
}
