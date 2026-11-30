import { spawn } from 'node:child_process';
import path from 'node:path';

const command = process.argv[2];
const storageMode = process.env.STORAGE_MODE || 'sqlite';
const nextOptions = process.argv.slice(3);
const overridesHost = nextOptions.some(
  (option) =>
    option === '-H' ||
    option === '--hostname' ||
    option === '--host' ||
    option.startsWith('--hostname=') ||
    option.startsWith('--host='),
);

if (storageMode !== 'sqlite' && storageMode !== 'browser') {
  console.error('STORAGE_MODE must be either "sqlite" or "browser".');
  process.exitCode = 1;
} else if (storageMode === 'sqlite' && overridesHost) {
  console.error('SQLite mode must remain bound to 127.0.0.1; host overrides are not allowed.');
  process.exitCode = 1;
} else if (command !== 'dev' && command !== 'start') {
  console.error('Usage: node scripts/next.mjs <dev|start> [...next-options]');
  process.exitCode = 1;
} else {
  process.env.STORAGE_MODE = storageMode;
  const nextCli = path.resolve('node_modules/next/dist/bin/next');
  const args = [nextCli, command];

  if (storageMode === 'sqlite') {
    args.push('-H', '127.0.0.1');
  }
  args.push(...nextOptions);

  const next = spawn(process.execPath, args, { stdio: 'inherit' });
  next.on('error', (error) => {
    console.error(`Could not start Next.js: ${error.message}`);
    process.exitCode = 1;
  });
  next.on('exit', (code, signal) => {
    process.exitCode = signal ? 1 : code ?? 1;
  });
}
