import Database from 'better-sqlite3-multiple-ciphers';
import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

type SqliteDatabase = InstanceType<typeof Database>;

interface Migration {
  version: number;
  up: (db: SqliteDatabase) => void;
}

export interface AppStateRow {
  store_name: string;
  version: number;
  json: string;
  updated_at: string;
}

const migrations: Migration[] = [
  {
    version: 1,
    up: (db) => {
      db.exec(`
        CREATE TABLE app_state (
          store_name TEXT PRIMARY KEY,
          version INTEGER NOT NULL,
          json TEXT NOT NULL,
          updated_at TEXT NOT NULL
        )
      `);
    },
  },
];

const globalForDatabase = globalThis as typeof globalThis & {
  finsightSqlite?: SqliteDatabase;
};

export function readDatabaseKey(): Buffer {
  const configuredPath = process.env.DB_KEY_FILE;
  if (!configuredPath) {
    throw new Error('DB_KEY_FILE must point to a file containing a 32-byte database key.');
  }

  const keyPath = path.resolve(configuredPath);
  let contents: Buffer;
  try {
    contents = readFileSync(keyPath);
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'unknown filesystem error';
    throw new Error(`Unable to read DB_KEY_FILE at "${keyPath}": ${reason}`);
  }

  if (contents.length === 32) {
    return contents;
  }

  const text = contents.toString('utf8').trim();
  if (/^[0-9a-fA-F]{64}$/.test(text)) {
    return Buffer.from(text, 'hex');
  }

  if (/^[A-Za-z0-9+/]+={0,2}$/.test(text)) {
    const decoded = Buffer.from(text, 'base64');
    if (
      decoded.length === 32 &&
      decoded.toString('base64').replace(/=+$/, '') === text.replace(/=+$/, '')
    ) {
      return decoded;
    }
  }

  throw new Error(`DB_KEY_FILE at "${keyPath}" must contain exactly 32 random bytes, 64 hex characters, or their base64 encoding.`);
}

export function runMigrations(db: SqliteDatabase): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      applied_at TEXT NOT NULL
    )
  `);

  const applied = new Set(
    db.prepare<[], { version: number }>('SELECT version FROM schema_migrations')
      .all()
      .map((row) => row.version),
  );
  const recordMigration = db.prepare(
    'INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)',
  );

  for (const migration of migrations) {
    if (applied.has(migration.version)) continue;

    db.transaction(() => {
      migration.up(db);
      recordMigration.run(migration.version, new Date().toISOString());
    }).immediate();
  }
}

export function openEncryptedDatabase(
  databasePath: string,
  key: Buffer,
): SqliteDatabase {
  const resolvedPath = path.resolve(databasePath);
  const databaseDirectory = path.dirname(resolvedPath);
  mkdirSync(databaseDirectory, { recursive: true });

  const isNewDatabase =
    !existsSync(resolvedPath) || statSync(resolvedPath).size === 0;
  const db = new Database(resolvedPath);

  try {
    db.pragma("cipher='sqlcipher'");
    db.pragma('legacy=4');

    const keyHex = key.toString('hex');
    if (isNewDatabase) {
      db.pragma(`rekey='${keyHex}'`);
    } else {
      db.pragma(`key='${keyHex}'`);
      db.prepare('SELECT name FROM sqlite_schema LIMIT 1').all();
    }

    db.pragma('busy_timeout=5000');
    db.pragma('journal_mode=WAL');
    runMigrations(db);
    return db;
  } catch (error) {
    let closeError: unknown;
    if (db.open) {
      try {
        db.close();
      } catch (caught) {
        closeError = caught;
      }
    }

    if (!isNewDatabase) {
      const keyError = new Error(
        'Could not open the encrypted database. Check DB_KEY_FILE; the key may be incorrect or the database may be damaged.',
        { cause: error },
      );
      if (closeError) {
        throw new AggregateError([keyError, closeError], keyError.message);
      }
      throw keyError;
    }

    if (closeError) {
      throw new AggregateError([error, closeError], 'Could not initialize the encrypted database.');
    }
    throw error;
  }
}

export function getDatabase(): SqliteDatabase {
  if (globalForDatabase.finsightSqlite?.open) {
    return globalForDatabase.finsightSqlite;
  }

  const key = readDatabaseKey();
  try {
    const databasePath = path.resolve(process.env.DB_PATH || './data/finsight.db');
    const db = openEncryptedDatabase(databasePath, key);
    globalForDatabase.finsightSqlite = db;
    return db;
  } finally {
    key.fill(0);
  }
}
