import readline from 'readline';
import { spawn } from 'child_process';
import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const ask = (q) => new Promise((resolve) => rl.question(q, resolve));

async function main() {
  const phone = process.env.GATI_OTP_PHONE || '0389957209';
  const regUser = process.env.GATI_REGISTER_USERNAME || 'tu dong (test<ddmmyy>)';

  console.log('=== KIEM TRA LUONG CO OTP (DANG KY & QUEN MAT KHAU) ===');
  console.log(`- Tai khoan du kien dang ky: ${regUser}`);
  console.log(`- So dien thoai nhan OTP:    ${phone}`);

  const ans = (await ask('\nBan co dang tien nhan ma OTP qua SĐT tren ngay bay gio khong? (y/n): ')).trim().toLowerCase();
  if (ans !== 'y' && ans !== 'yes' && ans !== 'co') {
    console.log('Da bo qua luong test OTP theo yeu cau.');
    rl.close();
    process.exit(0);
  }

  const otpInput = (await ask('Neu muon nhap san OTP hay nhap o day (hoac an Enter de tu go truc tiep tren trinh duyet khi toi buoc OTP): ')).trim();
  rl.close();

  const env = {
    ...process.env,
    RUN_OTP_TESTS: 'true',
    OTP_CODE: otpInput,
  };

  const child = spawn('npx.cmd', ['playwright', 'test', 'tests/04-register-and-forgot-otp.spec.ts', '--headed'], {
    stdio: 'inherit',
    env,
    shell: true,
  });

  child.on('exit', (code) => {
    process.exit(code ?? 0);
  });
}

main();
