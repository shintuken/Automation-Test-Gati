import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

async function main() {
  const webhookUrl = process.env.GSHEET_WEBHOOK_URL;
  if (!webhookUrl) {
    console.error('Thieu GSHEET_WEBHOOK_URL trong file .env. Vui long xem README.md de dan URL Apps Script.');
    process.exit(1);
  }

  const reportsRoot = path.resolve(process.cwd(), 'reports');
  if (!fs.existsSync(reportsRoot)) {
    console.error('Chua co thu muc reports/. Hay chay test truoc.');
    process.exit(1);
  }

  const dateDirs = fs.readdirSync(reportsRoot).sort().reverse();
  if (dateDirs.length === 0) {
    console.error('Khong tim thay report nao trong reports/.');
    process.exit(1);
  }

  const latestDate = dateDirs[0];
  const jsonFile = path.join(reportsRoot, latestDate, `uat-report-${latestDate}.json`);
  if (!fs.existsSync(jsonFile)) {
    console.error(`Khong tim thay file ${jsonFile}`);
    process.exit(1);
  }

  const payload = JSON.parse(fs.readFileSync(jsonFile, 'utf8'));
  payload.templateTab = process.env.GSHEET_TEMPLATE_TAB || 'Template_Daily';

  console.log(`Dang day report ngay ${latestDate} (${payload.rows.length} test cases) len Google Sheets...`);
  const res = await fetch(webhookUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  const text = await res.text();
  console.log('Phan hoi tu Google Sheets:', res.status, text);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
