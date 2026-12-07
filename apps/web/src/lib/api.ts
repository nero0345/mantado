import type { ApiError } from '@family-tasks/shared';
import { apiUrl } from './platform.ts';
import { getSession, setSession } from './session.ts';

export class ApiRequestError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export class NetworkError extends Error {}

/** fetch with the session token; network failures become NetworkError, 401 signs out. */
export async function authFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const token = getSession()?.token;
  let res: Response;
  try {
    res = await fetch(apiUrl(path), {
      ...init,
      headers: { ...(init.headers as Record<string, string> | undefined), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    });
  } catch (err) {
    throw new NetworkError(err instanceof Error ? err.message : 'network error');
  }
  if (res.status === 401 && token && getSession()?.token === token) setSession(null);
  return res;
}

export async function api<T>(
  method: string,
  path: string,
  body?: unknown,
  token: string | null | undefined = getSession()?.token,
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(apiUrl(path), {
      method,
      headers: {
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch (err) {
    throw new NetworkError(err instanceof Error ? err.message : 'network error');
  }
  if (res.status === 401 && token && getSession()?.token === token) {
    // Token revoked or expired: back to the login screen.
    setSession(null);
  }
  if (!res.ok) {
    let code = 'http_error';
    let message = `HTTP ${res.status}`;
    try {
      const data = (await res.json()) as ApiError;
      code = data.error.code;
      message = data.error.message;
    } catch {
      // not JSON (e.g. reverse proxy error page)
    }
    throw new ApiRequestError(res.status, code, message);
  }
  return (res.status === 204 ? undefined : await res.json()) as T;
}
