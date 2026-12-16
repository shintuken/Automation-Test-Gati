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

const GAME_ALIASES = {
  '3qpk': 'tam-quoc-phan-cong',
  tamquoc: 'tam-quoc-phan-cong',
  'tam-quoc': 'tam-quoc-phan-cong',
  'tam-quoc-phan-cong': 'tam-quoc-phan-cong',
  kvpv: 'kiem-vu-phong-van',
  kiemvu: 'kiem-vu-phong-van',
  'kiem-vu': 'kiem-vu-phong-van',
  'kiem-vu-phong-van': 'kiem-vu-phong-van',
  tmtt: 'than-ma-tu-tien',
  thanma: 'than-ma-tu-tien',
  'than-ma': 'than-ma-tu-tien',
  'than-ma-tu-tien': 'than-ma-tu-tien',
};

const rawArg = (process.argv[2] || '').trim().toLowerCase();
const gameFilter = rawArg ? GAME_ALIASES[rawArg] || rawArg : '';

const child = spawn('npx.cmd', ['playwright', 'test', 'tests/05-ingame-uid-sync.spec.ts', '--headed'], {
  stdio: ['ignore', 'inherit', 'inherit'],
  env: { ...process.env, ...(gameFilter ? { GATI_GAME_FILTER: gameFilter } : {}) },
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
