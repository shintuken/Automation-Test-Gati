import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

const DEFAULT_SPREADSHEET_ID = '1z0aHzryH5my0YWuLc_guMWhTs7uVSv-TmtX50KVbrV4';

async function main() {
  const spreadsheetId = process.env.GSHEET_SPREADSHEET_ID || DEFAULT_SPREADSHEET_ID;
  const sheetUrl =
    process.env.GSHEET_URL || `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`;
  const webhookUrl = process.env.GSHEET_WEBHOOK_URL;
  if (!webhookUrl) {
    console.error(`Thieu GSHEET_WEBHOOK_URL trong file .env.`);
    console.error(`Hay mo Google Sheet: ${sheetUrl}`);
    console.error(`-> Extensions -> Apps Script -> dan file google-apps-script/Code.gs -> Deploy Web app -> dan URL vao GSHEET_WEBHOOK_URL trong .env`);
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
  payload.spreadsheetId = spreadsheetId;
  payload.templateTab = process.env.GSHEET_TEMPLATE_TAB || 'Template_Daily';

  console.log(`Dang day report ngay ${latestDate} (${payload.rows.length} test cases) len Google Sheets...`);
  console.log(`Sheet dich: ${sheetUrl}`);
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
