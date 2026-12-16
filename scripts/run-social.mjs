import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import readline from 'readline';

const SIGNAL_FILE = path.resolve(process.cwd(), '.social-signal.txt');

function cleanupSignalFile() {
  try {
    if (fs.existsSync(SIGNAL_FILE)) {
      fs.unlinkSync(SIGNAL_FILE);
    }
  } catch {
    // ignore
  }
}

cleanupSignalFile();

const child = spawn('npx.cmd', ['playwright', 'test', 'tests/07-social-login.spec.ts', '--headed'], {
  stdio: ['ignore', 'inherit', 'inherit'],
  env: { ...process.env },
  shell: true,
});

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
});

rl.on('line', (line) => {
  const payload = (line || '').trim();
  if (payload) {
    fs.writeFileSync(SIGNAL_FILE, payload, 'utf8');
  }
});

child.on('exit', (code) => {
  rl.close();
  cleanupSignalFile();
  process.exit(code ?? 1);
});

process.on('SIGINT', () => {
  rl.close();
  cleanupSignalFile();
  child.kill('SIGINT');
});
