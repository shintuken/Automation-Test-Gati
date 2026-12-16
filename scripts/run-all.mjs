import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

function runStep(label, cmd, args, extraEnv = {}) {
  return new Promise((resolve) => {
    console.log(`\n==================================================`);
    console.log(`[ALL] ${label}`);
    console.log(`==================================================`);
    const child = spawn(cmd, args, {
      stdio: 'inherit',
      env: { ...process.env, ...extraEnv },
      shell: true,
    });
    child.on('exit', (code) => {
      resolve(code ?? 1);
    });
  });
}

async function main() {
  // 1. Dang ky moi (thanh1234) + Quen mat khau (doi thanh123) -> luu .last-registered.json
  const otpCode = await runStep(
    'Buoc 1/6: Dang ky tai khoan moi + Quen mat khau (OTP)',
    'npx.cmd',
    ['playwright', 'test', 'tests/04-register-and-forgot-otp.spec.ts', '--headed'],
    { RUN_OTP_TESTS: 'true' },
  );
  if (otpCode !== 0) {
    console.log('\n[Canh bao] Buoc OTP co loi hoac chua hoan tat, van tiep tuc cac buoc sau...');
  }

  // 2. Login tung tab + Portal + Check Trang Nap (tu dong dung acc moi tao neu co .last-registered.json)
  await runStep(
    'Buoc 2/6: Check Mainsite + Login 3 luong + Trang Nap (/topup)',
    'npx.cmd',
    [
      'playwright',
      'test',
      'tests/01-portal-mainsite.spec.ts',
      'tests/02-login-logout.spec.ts',
      'tests/03-topup-portal.spec.ts',
    ],
  );

  // 3. Ho so, Do tuoi (<16 & <18), Phu huynh & Xoa tai khoan (acc rieng test<ddmmyy>delacc)
  await runStep(
    'Buoc 3/6: Ho so Phu huynh (<16t), Check tuoi 18+, Sua ho so & Xoa tai khoan',
    'node',
    ['scripts/run-profile.mjs'],
  );

  // 4. Dang nhap Google & Apple ID (Human-in-the-loop)
  await runStep(
    'Buoc 4/6: Dang nhap Google & Apple ID',
    'node',
    ['scripts/run-social.mjs'],
  );

  // 5. Test Ingame (ban tu thao tac ingame, script so sanh 2 UID)
  await runStep(
    'Buoc 5/6: Test Nap Ingame & Doi chieu UID (3 game)',
    'node',
    ['scripts/run-ingame.mjs'],
  );

  // 6. Gui report len Google Sheets (neu da cau hinh) & thong bao file Excel + HTML
  console.log('\n==================================================');
  console.log('[ALL] Buoc 6/6: Tong hop & Gui Report');
  console.log('==================================================');

  if (process.env.GSHEET_WEBHOOK_URL?.trim()) {
    await runStep('Day report len Google Sheets', 'node', ['scripts/push-to-gsheet.mjs']);
  } else {
    console.log('[Info] Chua cau hinh GSHEET_WEBHOOK_URL trong .env -> bo qua buoc day Google Sheets.');
  }

  const reportsRoot = path.resolve(process.cwd(), 'reports');
  if (fs.existsSync(reportsRoot)) {
    const latestDate = fs.readdirSync(reportsRoot).sort().reverse()[0];
    if (latestDate) {
      const dir = path.join(reportsRoot, latestDate);
      console.log(`\n[HOAN TAT] Bao cao ngay ${latestDate} da san sang tai:`);
      console.log(`  - Excel (.xlsx co anh bang chung): ${path.join(dir, `uat-report-${latestDate}.xlsx`)}`);
      console.log(`  - HTML Summary:                    ${path.join(dir, `uat-report-${latestDate}.html`)}`);
      console.log(`  - Thu muc anh bang chung:          ${path.join(dir, 'screenshots')}`);
      console.log('\nDe mo bao cao nhanh, chay: npm.cmd run report');
    }
  }
}

main();
