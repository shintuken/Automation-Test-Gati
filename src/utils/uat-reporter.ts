import type { FullConfig, FullResult, Reporter, Suite, TestCase, TestResult } from '@playwright/test/reporter';
import fs from 'fs';
import path from 'path';

export interface UatRow {
  id: number;
  testCase: string;
  module: string;
  action: string;
  expectedResult: string;
  actualResult: string;
  status: 'PASS' | 'FAIL' | 'BLOCKED';
  durationMs: number;
  screenshotPath: string;
  note: string;
}

function getTodayStr(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function csvEscape(val: string | number): string {
  const s = String(val ?? '');
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function getAnnotation(test: TestCase, type: string): string {
  const found = test.annotations.find((a) => a.type === type);
  return found?.description?.trim() ?? '';
}

function stripAnsi(str: string): string {
  return str.replace(/\x1B\[[0-9;]*[A-Za-z]/g, '');
}

export default class UatReporter implements Reporter {
  private rows: UatRow[] = [];
  private baseUrl = 'https://gati.vn';
  private startTime = Date.now();

  onBegin(config: FullConfig, _suite: Suite): void {
    this.startTime = Date.now();
    this.baseUrl = config.projects[0]?.use?.baseURL || process.env.GATI_BASE_URL || 'https://gati.vn';
  }

  onTestEnd(test: TestCase, result: TestResult): void {
    const idx = this.rows.length + 1;
    const moduleName = getAnnotation(test, 'uat_module') || path.basename(test.location.file, '.spec.ts');
    const action = getAnnotation(test, 'uat_action') || test.title;
    const expected = getAnnotation(test, 'uat_expected') || 'Hiển thị và hoạt động đúng';
    const customActualPass = getAnnotation(test, 'uat_actual_pass') || 'Hiển thị đúng';
    let note = getAnnotation(test, 'uat_note');

    let status: UatRow['status'] = 'BLOCKED';
    let actualResult = 'Chưa thực thi / Bỏ qua';

    if (result.status === 'passed') {
      status = 'PASS';
      actualResult = customActualPass;
    } else if (result.status === 'skipped') {
      status = 'BLOCKED';
      const skipReason = getAnnotation(test, 'skip');
      actualResult = skipReason ? `Bỏ qua: ${skipReason}` : 'Bỏ qua (chờ xác nhận OTP / điều kiện trước)';
    } else {
      status = 'FAIL';
      const rawErr = result.errors?.[0]?.message || result.status;
      const cleanErr = stripAnsi(rawErr).split('\n').slice(0, 3).join(' | ');
      actualResult = `Lỗi: ${cleanErr}`;
      if (!note) note = cleanErr;
    }

    const shotAttachment = result.attachments.find((a) => a.name === 'screenshot' && a.path);
    const screenshotPath = shotAttachment?.path || '';

    this.rows.push({
      id: idx,
      testCase: test.title,
      module: moduleName,
      action,
      expectedResult: expected,
      actualResult,
      status,
      durationMs: result.duration,
      screenshotPath,
      note,
    });
  }

  onEnd(_result: FullResult): void {
    const today = getTodayStr();
    const outDir = path.resolve(process.cwd(), 'reports', today);
    fs.mkdirSync(outDir, { recursive: true });

    const total = this.rows.length;
    const passCount = this.rows.filter((r) => r.status === 'PASS').length;
    const failCount = this.rows.filter((r) => r.status === 'FAIL').length;
    const blockedCount = this.rows.filter((r) => r.status === 'BLOCKED').length;
    const executedCount = passCount + failCount;

    const passRate = total > 0 ? (passCount / total).toFixed(4) : '0';
    const failRate = total > 0 ? (failCount / total).toFixed(4) : '0';
    const blockedRate = total > 0 ? (blockedCount / total).toFixed(4) : '0';
    const completionRate = total > 0 ? (executedCount / total).toFixed(4) : '0';

    // 1. Export JSON payload (dung cho Google Sheets Apps Script)
    const jsonPayload = {
      testDate: today,
      generatedAt: new Date().toISOString(),
      environment: this.baseUrl,
      durationSeconds: Number(((Date.now() - this.startTime) / 1000).toFixed(2)),
      summary: {
        total,
        pass: passCount,
        fail: failCount,
        blocked: blockedCount,
        notExecuted: 0,
        passRate: Number(passRate),
        failRate: Number(failRate),
        blockedRate: Number(blockedRate),
        completionRate: Number(completionRate),
      },
      rows: this.rows,
    };
    const jsonPath = path.join(outDir, `uat-report-${today}.json`);
    fs.writeFileSync(jsonPath, JSON.stringify(jsonPayload, null, 2), 'utf8');

    // 2. Export CSV theo dung format mau Gati Games - Portal_UAT_Report_MVP_Version
    const csvLines: string[] = [];
    csvLines.push(',Test Execution Info,,,,Execution Summary,,,,,,,,,,,');
    csvLines.push(',Module,,Daily Automation,,Metric,Count,Pass Rate,Fail Rate,Blocked Rate,Completion Rate,,,,,,');
    csvLines.push(`,Test Date,,${today},,Total Test Cases,${total},${passRate},${failRate},${blockedRate},${completionRate},,,,,,`);
    csvLines.push(`,"Environment (Access mạng local)",,${csvEscape(this.baseUrl)},,Pass,${passCount},,,,,,,,,,`);
    csvLines.push(`,,,,,Fail,${failCount},,,,,,,,,,`);
    csvLines.push(`,,,,,Blocked,${blockedCount},,,,,,,,,,`);
    csvLines.push(',,,,,Not Executed,0,,,,,,,,,,');
    csvLines.push(',,,,,,,,,,,,,,,,');
    csvLines.push(',ID,Test Case,Module,Action,,Expected Result,,,Actual Result,,,Pass,Not Pass,Blocked,Screenshot,Note');

    for (const r of this.rows) {
      const passMark = r.status === 'PASS' ? 'x' : '';
      const failMark = r.status === 'FAIL' ? 'x' : '';
      const blockedMark = r.status === 'BLOCKED' ? 'x' : '';
      const rowCols = [
        '',
        r.id,
        csvEscape(r.testCase),
        csvEscape(r.module),
        csvEscape(r.action),
        '',
        csvEscape(r.expectedResult),
        '',
        '',
        csvEscape(r.actualResult),
        '',
        '',
        passMark,
        failMark,
        blockedMark,
        csvEscape(r.screenshotPath ? path.basename(r.screenshotPath) : ''),
        csvEscape(r.note),
      ];
      csvLines.push(rowCols.join(','));
    }

    const csvPath = path.join(outDir, `uat-report-${today}.csv`);
    fs.writeFileSync(csvPath, '\uFEFF' + csvLines.join('\r\n'), 'utf8');

    // 3. Export HTML summary nhe de mo xem nhanh
    const htmlPath = path.join(outDir, `uat-report-${today}.html`);
    fs.writeFileSync(htmlPath, this.renderHtml(jsonPayload), 'utf8');

    console.log(`\n[UAT Report] Da xuat report ngay ${today}:`);
    console.log(`  - CSV (Excel/UAT format): ${csvPath}`);
    console.log(`  - HTML Summary:           ${htmlPath}`);
    console.log(`  - JSON (Push GSheet):     ${jsonPath}`);
  }

  private renderHtml(data: {
    testDate: string;
    environment: string;
    durationSeconds: number;
    summary: { total: number; pass: number; fail: number; blocked: number };
    rows: UatRow[];
  }): string {
    const escapeHtml = (s: string) =>
      s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

    const rowsHtml = data.rows
      .map((r) => {
        const badgeClass =
          r.status === 'PASS' ? 'badge-pass' : r.status === 'FAIL' ? 'badge-fail' : 'badge-blocked';
        return `<tr>
          <td><strong>${r.id}</strong></td>
          <td>${escapeHtml(r.module)}</td>
          <td>${escapeHtml(r.testCase)}</td>
          <td>${escapeHtml(r.action)}</td>
          <td>${escapeHtml(r.expectedResult)}</td>
          <td>${escapeHtml(r.actualResult)}</td>
          <td><span class="badge ${badgeClass}">${r.status}</span></td>
          <td>${(r.durationMs / 1000).toFixed(1)}s</td>
          <td>${escapeHtml(r.note)}</td>
        </tr>`;
      })
      .join('\n');

    return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8" />
  <title>Gati UAT Daily Report - ${data.testDate}</title>
  <style>
    body { font-family: "Segoe UI", system-ui, sans-serif; background: #0f172a; color: #e2e8f0; margin: 0; padding: 24px; }
    .wrap { max-width: 1280px; margin: 0 auto; }
    h1 { margin: 0 0 6px; font-size: 22px; }
    .meta { color: #94a3b8; font-size: 13px; margin-bottom: 18px; }
    .kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 12px; margin-bottom: 20px; }
    .kpi { background: #1e293b; border: 1px solid #334155; border-radius: 10px; padding: 14px; }
    .kpi .lbl { color: #94a3b8; font-size: 12px; }
    .kpi .val { font-size: 26px; font-weight: 700; margin-top: 4px; }
    .pass { color: #10b981; } .fail { color: #ef4444; } .blocked { color: #f59e0b; }
    table { width: 100%; border-collapse: collapse; background: #1e293b; border: 1px solid #334155; font-size: 13px; }
    th, td { padding: 10px 12px; border-bottom: 1px solid #334155; text-align: left; vertical-align: top; }
    th { background: #0b1220; color: #94a3b8; font-weight: 600; }
    .badge { padding: 3px 9px; border-radius: 999px; font-size: 11px; font-weight: 700; }
    .badge-pass { background: rgba(16,185,129,0.15); color: #10b981; }
    .badge-fail { background: rgba(239,68,68,0.15); color: #ef4444; }
    .badge-blocked { background: rgba(245,158,11,0.15); color: #f59e0b; }
  </style>
</head>
<body>
  <div class="wrap">
    <h1>Gati Games — Portal UAT Daily Report (${data.testDate})</h1>
    <div class="meta">Environment: ${escapeHtml(data.environment)} &bull; Tổng thời gian: ${data.durationSeconds}s</div>
    <div class="kpis">
      <div class="kpi"><div class="lbl">Total</div><div class="val">${data.summary.total}</div></div>
      <div class="kpi"><div class="lbl">Pass</div><div class="val pass">${data.summary.pass}</div></div>
      <div class="kpi"><div class="lbl">Fail</div><div class="val fail">${data.summary.fail}</div></div>
      <div class="kpi"><div class="lbl">Blocked / Skipped</div><div class="val blocked">${data.summary.blocked}</div></div>
    </div>
    <table>
      <thead>
        <tr>
          <th>ID</th><th>Module</th><th>Test Case</th><th>Action</th><th>Expected Result</th><th>Actual Result</th><th>Status</th><th>Time</th><th>Note</th>
        </tr>
      </thead>
      <tbody>${rowsHtml}</tbody>
    </table>
  </div>
</body>
</html>`;
  }
}
