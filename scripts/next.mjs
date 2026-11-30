import { spawn } from 'node:child_process';
import path from 'node:path';

const command = process.argv[2];
if (command !== 'dev' && command !== 'start') {
  console.error('Usage: node scripts/next.mjs <dev|start> [...next-options]');
  process.exitCode = 1;
} else {
  const nextCli = path.resolve('node_modules/next/dist/bin/next');
  const args = [nextCli, command];

  if (process.env.STORAGE_MODE === 'sqlite') {
    args.push('-H', '127.0.0.1');
  }
  args.push(...process.argv.slice(3));

  const next = spawn(process.execPath, args, { stdio: 'inherit' });
  next.on('error', (error) => {
    console.error(`Could not start Next.js: ${error.message}`);
    process.exitCode = 1;
  });
  next.on('exit', (code, signal) => {
    process.exitCode = signal ? 1 : code ?? 1;
  });
}
