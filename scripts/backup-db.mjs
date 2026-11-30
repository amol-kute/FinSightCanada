import { randomUUID } from 'node:crypto';
import { mkdir, rename, rm } from 'node:fs/promises';
import path from 'node:path';

const { getDatabase, openEncryptedDatabase, readDatabaseKey } =
  await import('../src/lib/server/db/index.ts');

const databasePath = path.resolve(process.env.DB_PATH || './data/finsight.db');
const backupDirectory = path.join(path.dirname(databasePath), 'backups');
const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
const backupPath = path.join(
  backupDirectory,
  `finsight-${timestamp}-${randomUUID().slice(0, 8)}.db`,
);
const temporaryPath = path.join(
  backupDirectory,
  `.finsight-backup-${randomUUID()}.tmp`,
);

let key;
let source;
let destination;
let backupCreated = false;

async function removeTemporaryFiles() {
  for (const suffix of ['', '-wal', '-shm', '-journal']) {
    await rm(`${temporaryPath}${suffix}`, { force: true });
  }
}

try {
  await mkdir(backupDirectory, { recursive: true });
  key = readDatabaseKey();
  source = getDatabase();

  const snapshot = source.transaction(() =>
    source
      .prepare('SELECT store_name, version, json, updated_at FROM app_state')
      .all(),
  ).deferred();
  source.close();
  source = undefined;

  destination = openEncryptedDatabase(temporaryPath, key);
  const insert = destination.prepare(
    `INSERT INTO app_state (store_name, version, json, updated_at)
     VALUES (?, ?, ?, ?)`,
  );
  destination.transaction(() => {
    for (const row of snapshot) {
      insert.run(row.store_name, row.version, row.json, row.updated_at);
    }
  })();

  const checkpoint = destination.pragma('wal_checkpoint(TRUNCATE)');
  if (
    !Array.isArray(checkpoint) ||
    checkpoint.length === 0 ||
    checkpoint[0].busy !== 0 ||
    checkpoint[0].log > checkpoint[0].checkpointed
  ) {
    throw new Error('Could not finalize the encrypted backup database.');
  }

  destination.close();
  destination = undefined;
  await rename(temporaryPath, backupPath);
  backupCreated = true;
  console.log(`Encrypted database backup created: ${backupPath}`);
} catch (error) {
  const message = error instanceof Error ? error.message : 'Unknown backup error';
  console.error(`Database backup failed: ${message}`);
  process.exitCode = 1;
} finally {
  key?.fill(0);
  if (source?.open) source.close();
  if (destination?.open) destination.close();
  if (!backupCreated) await removeTemporaryFiles();
}
