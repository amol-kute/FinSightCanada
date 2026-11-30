import { NextResponse } from 'next/server';
import { z } from 'zod';
import { APP_STATE_STORE_NAMES } from '@/lib/store/appStateStoreNames';
import type { AppStateRow } from '@/lib/server/db';
import { getDatabase } from '@/lib/server/db';
import { requireAccess } from '@/lib/server/auth-guard';
import {
  isSqliteStorageEnabled,
  isValidPersistedState,
  readJsonRequestBody,
  StateApiError,
} from '@/lib/server/stateApi';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const putSchema = z.object({
  version: z.number().int().nonnegative(),
  json: z.string(),
});

type StoreContext = { params: Promise<{ store: string }> };

function isAllowedStore(store: string): boolean {
  return APP_STATE_STORE_NAMES.some((name) => name === store);
}

function errorResponse(error: unknown) {
  if (error instanceof StateApiError) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }
  const message = error instanceof Error ? error.message : 'State storage is unavailable.';
  return NextResponse.json({ error: message }, { status: 500 });
}

async function getStoreName(context: StoreContext): Promise<string> {
  const { store } = await context.params;
  return store;
}

export async function GET(request: Request, context: StoreContext) {
  await requireAccess(request);
  if (!isSqliteStorageEnabled()) {
    return NextResponse.json({ error: 'SQLite storage is not enabled.' }, { status: 404 });
  }

  const store = await getStoreName(context);
  if (!isAllowedStore(store)) {
    return NextResponse.json({ error: 'Unknown store.' }, { status: 404 });
  }

  try {
    const row = getDatabase()
      .prepare<[string], AppStateRow>(
        'SELECT store_name, version, json, updated_at FROM app_state WHERE store_name = ?',
      )
      .get(store);
    return NextResponse.json(
      row ? { version: row.version, json: row.json } : { version: 0, json: null },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PUT(request: Request, context: StoreContext) {
  await requireAccess(request);
  if (!isSqliteStorageEnabled()) {
    return NextResponse.json({ error: 'SQLite storage is not enabled.' }, { status: 404 });
  }

  const store = await getStoreName(context);
  if (!isAllowedStore(store)) {
    return NextResponse.json({ error: 'Unknown store.' }, { status: 404 });
  }

  try {
    const body = putSchema.safeParse(await readJsonRequestBody(request));
    if (!body.success || !isValidPersistedState(body.data.json)) {
      return NextResponse.json({ error: 'Invalid persisted state.' }, { status: 400 });
    }

    const db = getDatabase();
    const save = db.transaction(() => {
      const current = db
        .prepare<[string], AppStateRow>(
          'SELECT store_name, version, json, updated_at FROM app_state WHERE store_name = ?',
        )
        .get(store);
      const currentVersion = current?.version ?? 0;
      if (body.data.version !== currentVersion) {
        return {
          conflict: true,
          version: currentVersion,
          json: current?.json ?? null,
        };
      }

      const version = currentVersion + 1;
      const updatedAt = new Date().toISOString();
      db.prepare(
        `INSERT INTO app_state (store_name, version, json, updated_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(store_name) DO UPDATE SET
           version = excluded.version,
           json = excluded.json,
           updated_at = excluded.updated_at`,
      ).run(store, version, body.data.json, updatedAt);
      return { conflict: false, version, json: body.data.json };
    }).immediate();

    if (save.conflict) {
      return NextResponse.json(
        { version: save.version, json: save.json },
        { status: 409, headers: { 'Cache-Control': 'no-store' } },
      );
    }

    return NextResponse.json(
      { version: save.version },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error) {
    return errorResponse(error);
  }
}

export async function DELETE(request: Request, context: StoreContext) {
  await requireAccess(request);
  if (!isSqliteStorageEnabled()) {
    return NextResponse.json({ error: 'SQLite storage is not enabled.' }, { status: 404 });
  }

  const store = await getStoreName(context);
  if (!isAllowedStore(store)) {
    return NextResponse.json({ error: 'Unknown store.' }, { status: 404 });
  }

  try {
    getDatabase().prepare('DELETE FROM app_state WHERE store_name = ?').run(store);
    return NextResponse.json({ deleted: true });
  } catch (error) {
    return errorResponse(error);
  }
}
