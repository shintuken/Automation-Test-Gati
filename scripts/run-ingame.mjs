import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import readline from 'readline';

const READY_FILE = path.resolve(process.cwd(), '.ingame-ready.txt');

function cleanupReadyFile() {
  try {
    if (fs.existsSync(READY_FILE)) {
      fs.unlinkSync(READY_FILE);
    }
  } catch {
    // ignore
  }
}

cleanupReadyFile();

const child = spawn('npx.cmd', ['playwright', 'test', 'tests/05-ingame-uid-sync.spec.ts', '--headed'], {
  stdio: ['ignore', 'inherit', 'inherit'],
  env: { ...process.env },
  shell: true,
});

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
});

rl.on('line', (line) => {
  const payload = (line || '').trim() || 'READY';
  fs.writeFileSync(READY_FILE, `${payload}:${Date.now()}`, 'utf8');
});

child.on('exit', (code) => {
  rl.close();
  cleanupReadyFile();
  process.exit(code ?? 1);
});

process.on('SIGINT', () => {
  rl.close();
  cleanupReadyFile();
  child.kill('SIGINT');
});
