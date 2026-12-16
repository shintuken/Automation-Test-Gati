import { spawn } from 'child_process';
import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

const child = spawn(
  'npx.cmd',
  ['playwright', 'test', 'tests/06-profile-age-parent-delete.spec.ts', '--headed'],
  {
    stdio: 'inherit',
    env: { ...process.env, RUN_OTP_TESTS: 'true' },
    shell: true,
  },
);

child.on('exit', (code) => {
  process.exit(code ?? 0);
});
