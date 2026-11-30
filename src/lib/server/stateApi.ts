import { z } from 'zod';

export const MAX_STATE_REQUEST_BYTES = 10 * 1024 * 1024;

const persistedStateSchema = z.object({
  state: z.record(z.string(), z.unknown()),
  version: z.number().int().nonnegative().optional(),
}).passthrough();

export class StateApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export async function readJsonRequestBody(request: Request): Promise<unknown> {
  const contentLength = Number(request.headers.get('content-length'));
  if (Number.isFinite(contentLength) && contentLength > MAX_STATE_REQUEST_BYTES) {
    throw new StateApiError('Request body exceeds the allowed size.', 413);
  }

  const text = await request.text();
  if (Buffer.byteLength(text, 'utf8') > MAX_STATE_REQUEST_BYTES) {
    throw new StateApiError('Request body exceeds the allowed size.', 413);
  }

  try {
    return JSON.parse(text);
  } catch {
    throw new StateApiError('Request body must be valid JSON.', 400);
  }
}

export function isValidPersistedState(json: string): boolean {
  if (Buffer.byteLength(json, 'utf8') > MAX_STATE_REQUEST_BYTES) return false;
  try {
    return persistedStateSchema.safeParse(JSON.parse(json)).success;
  } catch {
    return false;
  }
}

export function getStorageMode(): 'sqlite' | 'browser' {
  const configuredMode = process.env.STORAGE_MODE;
  if (!configuredMode || configuredMode === 'sqlite') return 'sqlite';
  if (configuredMode === 'browser') return 'browser';
  throw new Error('STORAGE_MODE must be either "sqlite" or "browser".');
}

export function isSqliteStorageEnabled(): boolean {
  return getStorageMode() === 'sqlite';
}
