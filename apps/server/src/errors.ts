import type { ChangeResult } from '@family-tasks/shared';

export class HttpError extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly details?: unknown;
  constructor(statusCode: number, code: string, message: string, details?: unknown) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export const badRequest = (message: string, details?: unknown) => new HttpError(400, 'bad_request', message, details);
export const unauthorized = (message = 'authentication required') => new HttpError(401, 'unauthorized', message);
export const forbidden = (message = 'not allowed') => new HttpError(403, 'forbidden', message);
export const notFound = (message = 'not found') => new HttpError(404, 'not_found', message);
export const conflict = (message: string) => new HttpError(409, 'conflict', message);

/** Maps a rejected/partial sync result to the matching HTTP error for REST endpoints. */
export function errorFromChangeResult(result: ChangeResult): HttpError {
  const details = {
    ...(result.rejected_fields ? { rejected_fields: result.rejected_fields } : {}),
    ...(result.superseded_fields ? { superseded_fields: result.superseded_fields } : {}),
  };
  switch (result.reason) {
    case 'not_found':
      return notFound(result.message);
    case 'deleted':
    case 'gone':
      return new HttpError(410, 'gone', result.message ?? 'deleted');
    case 'invalid':
      return badRequest(result.message ?? 'invalid', details);
    case 'forbidden':
      return new HttpError(403, 'forbidden', result.message ?? 'not allowed', details);
    default:
      return conflict(result.message ?? 'change was not applied');
  }
}
