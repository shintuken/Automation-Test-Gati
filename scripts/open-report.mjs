import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';

const reportsRoot = path.resolve(process.cwd(), 'reports');
if (!fs.existsSync(reportsRoot)) {
  console.error('Chua co thu muc reports/. Hay chay test truoc (npm.cmd run login / otp / ingame / all).');
  process.exit(1);
}

const dateDirs = fs.readdirSync(reportsRoot).sort().reverse();
if (dateDirs.length === 0) {
  console.error('Chua co bao cao nao trong reports/.');
  process.exit(1);
}

const latestDate = dateDirs[0];
const dir = path.join(reportsRoot, latestDate);
const xlsxPath = path.join(dir, `uat-report-${latestDate}.xlsx`);
const htmlPath = path.join(dir, `uat-report-${latestDate}.html`);

console.log(`=== BAO CAO UAT MOI NHAT (${latestDate}) ===`);
console.log(`- File Excel (.xlsx co anh bang chung): ${xlsxPath}`);
console.log(`- File HTML tong hop:                   ${htmlPath}`);
console.log(`- Thu muc anh bang chung:               ${path.join(dir, 'screenshots')}`);

// Tu dong mo file Excel (neu co) va thu muc bao cao tren Windows
try {
  if (fs.existsSync(xlsxPath)) {
    execSync(`start "" "${xlsxPath}"`, { shell: 'cmd.exe' });
  } else if (fs.existsSync(htmlPath)) {
    execSync(`start "" "${htmlPath}"`, { shell: 'cmd.exe' });
  }
} catch {
  // Ignore if running in non-interactive environment
}
