import type { FullConfig, FullResult, Reporter, Suite, TestCase, TestResult } from '@playwright/test/reporter';
import ExcelJS from 'exceljs';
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

function sanitizeFilename(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .toLowerCase();
}

function getAnnotation(test: TestCase, type: string): string {
  const found = test.annotations.find((a) => a.type === type);
  return found?.description?.trim() ?? '';
}

function stripAnsi(str: string): string {
  return str.replace(/\x1B\[[0-9;]*[A-Za-z]/g, '');
}

export default class UatReporter implements Reporter {
  private currentRunRows: UatRow[] = [];
  private baseUrl = 'https://gati.vn';
  private startTime = Date.now();
  private outDir = '';
  private shotsDir = '';

  onBegin(config: FullConfig, _suite: Suite): void {
    this.startTime = Date.now();
    this.baseUrl = config.projects[0]?.use?.baseURL || process.env.GATI_BASE_URL || 'https://gati.vn';
    const today = getTodayStr();
    this.outDir = path.resolve(process.cwd(), 'reports', today);
    this.shotsDir = path.join(this.outDir, 'screenshots');
    fs.mkdirSync(this.shotsDir, { recursive: true });
  }

  onTestEnd(test: TestCase, result: TestResult): void {
    const idx = this.currentRunRows.length + 1;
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
      actualResult = skipReason ? `Bỏ qua: ${skipReason}` : 'Bỏ qua';
    } else {
      status = 'FAIL';
      const rawErr = result.errors?.[0]?.message || result.status;
      const cleanErr = stripAnsi(rawErr).split('\n').slice(0, 3).join(' | ');
      actualResult = `Lỗi: ${cleanErr}`;
      if (!note) note = cleanErr;
    }

    // Uu tien anh dinh kem bang chung tu test (profile-*, shop-*), sau do moi lay screenshot mac dinh cua Playwright
    const imageAttachments = result.attachments.filter(
      (a) => a.path && fs.existsSync(a.path) && (a.contentType?.startsWith('image/') || a.path.endsWith('.png')),
    );
    const chosenAttachment =
      imageAttachments.find((a) => a.name.startsWith('profile-') || a.name.startsWith('evidence-')) ||
      imageAttachments.find((a) => a.name === 'screenshot') ||
      imageAttachments[0];

    let savedShotPath = '';
    if (chosenAttachment?.path) {
      const destName = `${sanitizeFilename(test.title) || `tc-${idx}`}.png`;
      const destPath = path.join(this.shotsDir, destName);
      try {
        fs.copyFileSync(chosenAttachment.path, destPath);
        savedShotPath = destPath;
      } catch {
        savedShotPath = chosenAttachment.path;
      }
    }

    this.currentRunRows.push({
      id: idx,
      testCase: test.title,
      module: moduleName,
      action,
      expectedResult: expected,
      actualResult,
      status,
      durationMs: result.duration,
      screenshotPath: savedShotPath,
      note,
    });
  }

  async onEnd(_result: FullResult): Promise<void> {
    const today = getTodayStr();
    const jsonPath = path.join(this.outDir, `uat-report-${today}.json`);

    // Gop cong don ket qua voi cac lan chay truoc trong cung ngay (upsert theo ten testCase)
    let mergedRows: UatRow[] = [];
    if (fs.existsSync(jsonPath)) {
      try {
        const prev = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
        if (Array.isArray(prev?.rows)) {
          mergedRows = prev.rows;
        }
      } catch {
        mergedRows = [];
      }
    }

    for (const row of this.currentRunRows) {
      const existingIdx = mergedRows.findIndex((r) => r.testCase === row.testCase);
      if (existingIdx >= 0) {
        mergedRows[existingIdx] = row;
      } else {
        mergedRows.push(row);
      }
    }

    // Danh so lai ID tuan tu 1..N
    mergedRows = mergedRows.map((r, i) => ({ ...r, id: i + 1 }));

    const total = mergedRows.length;
    const passCount = mergedRows.filter((r) => r.status === 'PASS').length;
    const failCount = mergedRows.filter((r) => r.status === 'FAIL').length;
    const blockedCount = mergedRows.filter((r) => r.status === 'BLOCKED').length;
    const executedCount = passCount + failCount;

    const passRate = total > 0 ? Number((passCount / total).toFixed(4)) : 0;
    const failRate = total > 0 ? Number((failCount / total).toFixed(4)) : 0;
    const blockedRate = total > 0 ? Number((blockedCount / total).toFixed(4)) : 0;
    const completionRate = total > 0 ? Number((executedCount / total).toFixed(4)) : 0;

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
        passRate,
        failRate,
        blockedRate,
        completionRate,
      },
      rows: mergedRows,
    };

    // 1. JSON (dung cho Google Sheets Apps Script & merge trong ngay)
    fs.writeFileSync(jsonPath, JSON.stringify(jsonPayload, null, 2), 'utf8');

    // 2. CSV (khop format Portal_UAT_Report_MVP_Version)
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

    for (const r of mergedRows) {
      csvLines.push(
        [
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
          r.status === 'PASS' ? 'x' : '',
          r.status === 'FAIL' ? 'x' : '',
          r.status === 'BLOCKED' ? 'x' : '',
          csvEscape(r.screenshotPath ? path.basename(r.screenshotPath) : ''),
          csvEscape(r.note),
        ].join(','),
      );
    }
    const csvPath = path.join(this.outDir, `uat-report-${today}.csv`);
    fs.writeFileSync(csvPath, '\uFEFF' + csvLines.join('\r\n'), 'utf8');

    // 3. Excel .xlsx that co nhung anh bang chung truc tiep vao cot Screenshot
    const xlsxPath = path.join(this.outDir, `uat-report-${today}.xlsx`);
    await this.writeExcelWithScreenshots(xlsxPath, jsonPayload);

    // 4. HTML Summary co nhung anh bang chung
    const htmlPath = path.join(this.outDir, `uat-report-${today}.html`);
    fs.writeFileSync(htmlPath, this.renderHtml(jsonPayload), 'utf8');

    console.log(`\n[UAT Report] Da xuat & gop report ngay ${today} (${total} TC: ${passCount} PASS, ${failCount} FAIL, ${blockedCount} BLOCKED):`);
    console.log(`  - Excel (.xlsx co anh bang chung): ${xlsxPath}`);
    console.log(`  - HTML Summary:                    ${htmlPath}`);
    console.log(`  - CSV (UAT format):                ${csvPath}`);
    console.log(`  - Thu muc anh bang chung:          ${this.shotsDir}`);
  }

  private async writeExcelWithScreenshots(
    xlsxPath: string,
    data: {
      testDate: string;
      environment: string;
      summary: {
        total: number;
        pass: number;
        fail: number;
        blocked: number;
        passRate: number;
        failRate: number;
        blockedRate: number;
        completionRate: number;
      };
      rows: UatRow[];
    },
  ): Promise<void> {
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'Gati QA Automation';
    workbook.created = new Date();

    const sheet = workbook.addWorksheet(`UAT_${data.testDate}`);

    // Thiet lap do rong cot
    sheet.columns = [
      { key: 'id', width: 6 },
      { key: 'testCase', width: 34 },
      { key: 'module', width: 22 },
      { key: 'action', width: 36 },
      { key: 'expected', width: 36 },
      { key: 'actual', width: 34 },
      { key: 'pass', width: 9 },
      { key: 'fail', width: 10 },
      { key: 'blocked', width: 10 },
      { key: 'screenshot', width: 30 },
      { key: 'note', width: 30 },
    ];

    // Khoi Summary phia tren
    sheet.mergeCells('A1:D1');
    sheet.getCell('A1').value = 'Test Execution Info';
    sheet.getCell('A1').font = { bold: true, size: 12, color: { argb: 'FFFFFFFF' } };
    sheet.getCell('A1').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };

    sheet.mergeCells('E1:K1');
    sheet.getCell('E1').value = 'Execution Summary';
    sheet.getCell('E1').font = { bold: true, size: 12, color: { argb: 'FFFFFFFF' } };
    sheet.getCell('E1').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };

    sheet.getCell('A2').value = 'Module';
    sheet.getCell('B2').value = 'Daily Automation';
    sheet.getCell('A3').value = 'Test Date';
    sheet.getCell('B3').value = data.testDate;
    sheet.getCell('A4').value = 'Environment';
    sheet.getCell('B4').value = data.environment;

    sheet.getCell('E2').value = 'Metric';
    sheet.getCell('F2').value = 'Count';
    sheet.getCell('G2').value = 'Pass Rate';
    sheet.getCell('H2').value = 'Fail Rate';
    sheet.getCell('I2').value = 'Blocked Rate';
    sheet.getCell('J2').value = 'Completion';
    ['E2', 'F2', 'G2', 'H2', 'I2', 'J2'].forEach((c) => {
      sheet.getCell(c).font = { bold: true };
      sheet.getCell(c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
    });

    sheet.getCell('E3').value = 'Total Test Cases';
    sheet.getCell('F3').value = data.summary.total;
    sheet.getCell('G3').value = `${(data.summary.passRate * 100).toFixed(1)}%`;
    sheet.getCell('H3').value = `${(data.summary.failRate * 100).toFixed(1)}%`;
    sheet.getCell('I3').value = `${(data.summary.blockedRate * 100).toFixed(1)}%`;
    sheet.getCell('J3').value = `${(data.summary.completionRate * 100).toFixed(1)}%`;

    sheet.getCell('E4').value = 'Pass';
    sheet.getCell('F4').value = data.summary.pass;
    sheet.getCell('E5').value = 'Fail';
    sheet.getCell('F5').value = data.summary.fail;
    sheet.getCell('E6').value = 'Blocked';
    sheet.getCell('F6').value = data.summary.blocked;

    // Header bang chi tiet tai dong 8
    const headerRowIdx = 8;
    const headerRow = sheet.getRow(headerRowIdx);
    headerRow.values = [
      'ID',
      'Test Case',
      'Module',
      'Action',
      'Expected Result',
      'Actual Result',
      'Pass',
      'Not Pass',
      'Blocked',
      'Screenshot (Bằng chứng)',
      'Note',
    ];
    headerRow.height = 24;
    headerRow.eachCell((cell) => {
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
      cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    });

    // Ghi tung dong test case + nhung anh bang chung
    for (let i = 0; i < data.rows.length; i++) {
      const r = data.rows[i];
      const excelRowNum = headerRowIdx + 1 + i;
      const row = sheet.getRow(excelRowNum);
      row.values = [
        r.id,
        r.testCase,
        r.module,
        r.action,
        r.expectedResult,
        r.actualResult,
        r.status === 'PASS' ? 'x' : '',
        r.status === 'FAIL' ? 'x' : '',
        r.status === 'BLOCKED' ? 'x' : '',
        r.screenshotPath ? '' : '(Không có ảnh)',
        r.note,
      ];

      row.eachCell((cell, colNum) => {
        cell.alignment = {
          vertical: 'top',
          horizontal: colNum === 1 || (colNum >= 7 && colNum <= 9) ? 'center' : 'left',
          wrapText: true,
        };
        cell.border = {
          top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
          left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
          bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
          right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        };
      });

      if (r.status === 'PASS') {
        row.getCell(7).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD1FAE5' } };
        row.getCell(7).font = { bold: true, color: { argb: 'FF065F46' } };
      } else if (r.status === 'FAIL') {
        row.getCell(8).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEE2E2' } };
        row.getCell(8).font = { bold: true, color: { argb: 'FF991B1B' } };
      } else {
        row.getCell(9).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF3C7' } };
        row.getCell(9).font = { bold: true, color: { argb: 'FF92400E' } };
      }

      if (r.screenshotPath && fs.existsSync(r.screenshotPath)) {
        row.height = 95;
        const imgId = workbook.addImage({
          filename: r.screenshotPath,
          extension: 'png',
        });
        // Cot J (0-based col = 9), row 0-based = excelRowNum - 1
        sheet.addImage(imgId, {
          tl: { col: 9.05, row: excelRowNum - 0.95 },
          ext: { width: 195, height: 112 },
        });
      } else {
        row.height = 28;
      }
    }

    sheet.views = [{ state: 'frozen', ySplit: headerRowIdx }];
    await workbook.xlsx.writeFile(xlsxPath);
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
        const shotRel = r.screenshotPath ? `screenshots/${path.basename(r.screenshotPath)}` : '';
        const shotHtml = shotRel
          ? `<a href="${escapeHtml(shotRel)}" target="_blank"><img src="${escapeHtml(shotRel)}" style="max-width:180px;border-radius:6px;border:1px solid #334155;" /></a>`
          : '-';
        return `<tr>
          <td><strong>${r.id}</strong></td>
          <td>${escapeHtml(r.module)}</td>
          <td>${escapeHtml(r.testCase)}</td>
          <td>${escapeHtml(r.action)}</td>
          <td>${escapeHtml(r.expectedResult)}</td>
          <td>${escapeHtml(r.actualResult)}</td>
          <td><span class="badge ${badgeClass}">${r.status}</span></td>
          <td>${shotHtml}</td>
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
    .wrap { max-width: 1400px; margin: 0 auto; }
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
    <div class="meta">Environment: ${escapeHtml(data.environment)} &bull; Tổng thời gian lượt cuối: ${data.durationSeconds}s</div>
    <div class="kpis">
      <div class="kpi"><div class="lbl">Total</div><div class="val">${data.summary.total}</div></div>
      <div class="kpi"><div class="lbl">Pass</div><div class="val pass">${data.summary.pass}</div></div>
      <div class="kpi"><div class="lbl">Fail</div><div class="val fail">${data.summary.fail}</div></div>
      <div class="kpi"><div class="lbl">Blocked / Skipped</div><div class="val blocked">${data.summary.blocked}</div></div>
    </div>
    <table>
      <thead>
        <tr>
          <th>ID</th><th>Module</th><th>Test Case</th><th>Action</th><th>Expected Result</th><th>Actual Result</th><th>Status</th><th>Screenshot</th><th>Note</th>
        </tr>
      </thead>
      <tbody>${rowsHtml}</tbody>
    </table>
  </div>
</body>
</html>`;
  }
}
