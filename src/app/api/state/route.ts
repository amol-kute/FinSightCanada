import { NextResponse } from 'next/server';
import { z } from 'zod';
import { APP_STATE_STORE_NAMES } from '@/lib/store/appStateStoreNames';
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

const importSchema = z.object({
  stores: z.record(z.string(), z.string()),
});

function errorResponse(error: unknown) {
  if (error instanceof StateApiError) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }
  const message = error instanceof Error ? error.message : 'State storage is unavailable.';
  return NextResponse.json({ error: message }, { status: 500 });
}

export async function GET(request: Request) {
  await requireAccess(request);

  if (!isSqliteStorageEnabled()) {
    return NextResponse.json(
      { mode: 'browser' },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  }

  try {
    const db = getDatabase();
    const row = db.prepare('SELECT COUNT(*) AS count FROM app_state').get() as
      | { count: number }
      | undefined;
    return NextResponse.json(
      { mode: 'sqlite', empty: row?.count === 0 },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request) {
  await requireAccess(request);
  if (!isSqliteStorageEnabled()) {
    return NextResponse.json({ error: 'SQLite storage is not enabled.' }, { status: 404 });
  }

  try {
    const body = importSchema.safeParse(await readJsonRequestBody(request));
    if (!body.success) {
      return NextResponse.json({ error: 'Invalid import request.' }, { status: 400 });
    }

    const stores = Object.entries(body.data.stores);
    if (
      stores.length === 0 ||
      stores.some(([name, json]) =>
        !APP_STATE_STORE_NAMES.includes(name as (typeof APP_STATE_STORE_NAMES)[number]) ||
        !isValidPersistedState(json)
      )
    ) {
      return NextResponse.json({ error: 'Import contains invalid or unsupported store data.' }, { status: 400 });
    }

    const db = getDatabase();
    const importStores = db.transaction(() => {
      const current = db.prepare('SELECT COUNT(*) AS count FROM app_state').get() as
        | { count: number }
        | undefined;
      if (current?.count !== 0) return false;

      const insert = db.prepare(
        `INSERT INTO app_state (store_name, version, json, updated_at)
         VALUES (?, 1, ?, ?)`,
      );
      const now = new Date().toISOString();
      for (const [name, json] of stores) {
        insert.run(name, json, now);
      }
      return true;
    }).immediate();

    if (!importStores) {
      return NextResponse.json(
        { error: 'SQLite already contains data; browser import is only allowed into an empty database.' },
        { status: 409 },
      );
    }

    return NextResponse.json({ imported: stores.length }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function DELETE(request: Request) {
  await requireAccess(request);
  if (!isSqliteStorageEnabled()) {
    return NextResponse.json({ error: 'SQLite storage is not enabled.' }, { status: 404 });
  }

  try {
    getDatabase().prepare('DELETE FROM app_state').run();
    return NextResponse.json({ cleared: true });
  } catch (error) {
    return errorResponse(error);
  }
}
