import { randomBytes } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import path from 'node:path';

const requestedPath = process.argv[2];
if (!requestedPath) {
  console.error('Usage: npm run db:keygen -- <key-file-path>');
  process.exitCode = 1;
} else {
  const keyPath = path.resolve(requestedPath);
  const key = randomBytes(32);

  try {
    writeFileSync(keyPath, `${key.toString('base64')}\n`, {
      encoding: 'utf8',
      flag: 'wx',
      mode: 0o600,
    });
    console.log(`Created a 32-byte database key file: ${keyPath}`);
    console.log('In Command Prompt, restrict access to your Windows user with:');
    console.log(`icacls "${keyPath}" /inheritance:r /grant:r "%USERNAME%:(F)"`);
    console.log('Back up this key separately in a password manager. The database cannot be recovered without it.');
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'EEXIST') {
      console.error(`Refusing to overwrite the existing key file: ${keyPath}`);
    } else {
      console.error(`Could not create the key file at "${keyPath}".`);
      process.exitCode = 1;
    }
  } finally {
    key.fill(0);
  }
}
