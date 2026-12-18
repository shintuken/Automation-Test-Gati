/**
 * Google Apps Script - Gan vao file Google Sheet "Gati Games - Portal_UAT_Report_MVP_Version"
 * Cach cai dat / cap nhat:
 *   1. Mo file Google Sheet -> Tien ich mo rong (Extensions) -> Apps Script.
 *   2. Dan toan bo code nay thay cho Code.gs cu -> Luu (Ctrl+S).
 *   3. Nhan Deploy -> Manage deployments -> chon bieu tuong but chi (Edit) -> Version: "New version" -> Deploy.
 *      (URL /exec giu nguyen, KHONG can sua lai .env!)
 *
 * Chuc nang:
 *   - Tao / cap nhat tab theo ngay (vi du "2026-12-18") voi format chuan 11 cot (A..K) giong file Excel local:
 *     A=ID, B=Test Case, C=Module, D=Action, E=Expected Result, F=Actual Result,
 *     G=Pass, H=Not Pass, I=Blocked, J=Screenshot (anh nhung truc tiep trong o), K=Note.
 *   - Tu dong can chinh do rong cot, wrap text, to mau badge PASS/FAIL/BLOCKED, dinh dang % ty le, dong bang header.
 *   - Cap nhat (upsert) dong lich su theo ngay vao tab "Summary_History" (khong bi trung lap dong khi push nhieu lan/ngay).
 */

var DEFAULT_SPREADSHEET_ID = '1z0aHzryH5my0YWuLc_guMWhTs7uVSv-TmtX50KVbrV4';

function doPost(e) {
  try {
    var payload = JSON.parse(e.postData.contents);
    var ssId = payload.spreadsheetId || DEFAULT_SPREADSHEET_ID;
    var ss = SpreadsheetApp.getActiveSpreadsheet() || SpreadsheetApp.openById(ssId);

    var testDate =
      payload.testDate || Utilities.formatDate(new Date(), 'Asia/Ho_Chi_Minh', 'yyyy-MM-dd');
    var targetSheetName = testDate;

    var sheet = ss.getSheetByName(targetSheetName);
    if (!sheet) {
      sheet = ss.insertSheet(targetSheetName, 1);
    } else {
      // Xoa sach noi dung, format va merge cu de rebuild dung layout chuan 11 cot
      sheet.clear();
      sheet.getRange(1, 1, Math.max(sheet.getMaxRows(), 100), Math.max(sheet.getMaxColumns(), 20)).breakApart();
    }

    // Dat tab ngay sau Summary_History (vi tri so 2)
    var histSheet = ss.getSheetByName('Summary_History');
    var targetPos = histSheet ? 2 : 1;
    ss.setActiveSheet(sheet);
    ss.moveActiveSheet(targetPos);

    renderModernUatSheet_(sheet, testDate, payload);
    upsertHistory_(ss, testDate, payload);

    SpreadsheetApp.flush();

    var rowsCount = (payload.rows || []).length;
    return ContentService
      .createTextOutput(
        JSON.stringify({ ok: true, sheetName: targetSheetName, rowsWritten: rowsCount })
      )
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({ ok: false, error: String(err) }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

function renderModernUatSheet_(sheet, testDate, payload) {
  var rows = payload.rows || [];
  var summary = payload.summary || {};
  var total = Number(summary.total || rows.length || 0);
  var pass = Number(summary.pass || 0);
  var fail = Number(summary.fail || 0);
  var blocked = Number(summary.blocked || 0);
  var passRate = total > 0 ? pass / total : Number(summary.passRate || 0);
  var failRate = total > 0 ? fail / total : Number(summary.failRate || 0);
  var blockedRate = total > 0 ? blocked / total : Number(summary.blockedRate || 0);
  var completionRate = total > 0 ? (pass + fail) / total : Number(summary.completionRate || 0);

  var updatedStr = formatLocalTimestamp_(payload.generatedAt);
  var durationStr =
    payload.durationSeconds != null ? String(payload.durationSeconds) + 's' : '-';

  // 1. Thiet lap do rong 11 cot (A..K)
  var colWidths = [52, 245, 155, 275, 265, 245, 68, 78, 78, 235, 225];
  for (var c = 0; c < colWidths.length; c++) {
    sheet.setColumnWidth(c + 1, colWidths[c]);
  }

  // An bot cac cot du thua tu L tro di cho gon
  var maxCols = sheet.getMaxColumns();
  if (maxCols > 11) {
    sheet.deleteColumns(12, maxCols - 11);
  }

  // 2. Khoi Dashboard phia tren (Dong 1..6)
  sheet.getRange('A1:D1').merge().setValue('Test Execution Info');
  sheet.getRange('E1:K1').merge().setValue('Execution Summary');
  sheet
    .getRange('A1:K1')
    .setBackground('#1e293b')
    .setFontColor('#ffffff')
    .setFontWeight('bold')
    .setFontSize(11)
    .setVerticalAlignment('middle')
    .setHorizontalAlignment('left');
  sheet.setRowHeight(1, 30);

  // Thong tin ben trai (A2:D6)
  var infoRows = [
    ['Module', 'Daily Automation'],
    ['Test Date', testDate],
    ['Environment', payload.environment || 'https://gati.vn'],
    ['Updated At', updatedStr],
    ['Last Run', durationStr],
  ];
  for (var rIdx = 0; rIdx < infoRows.length; rIdx++) {
    var rowN = 2 + rIdx;
    sheet.setRowHeight(rowN, 22);
    sheet
      .getRange(rowN, 1)
      .setValue(infoRows[rIdx][0])
      .setBackground('#f1f5f9')
      .setFontWeight('bold')
      .setFontColor('#334155')
      .setVerticalAlignment('middle');
    sheet
      .getRange(rowN, 2, 1, 3)
      .merge()
      .setValue(infoRows[rIdx][1])
      .setBackground('#ffffff')
      .setFontColor('#0f172a')
      .setVerticalAlignment('middle')
      .setHorizontalAlignment('left');
  }

  // Bang thong ke ben phai (E2:K6)
  sheet
    .getRange('E2:K2')
    .setValues([
      ['Metric', 'Count', 'Pass Rate', 'Fail Rate', 'Blocked Rate', 'Completion', 'Result'],
    ])
    .setBackground('#e2e8f0')
    .setFontWeight('bold')
    .setFontColor('#0f172a')
    .setHorizontalAlignment('center')
    .setVerticalAlignment('middle');
  sheet.getRange('E2').setHorizontalAlignment('left');

  var overallText = fail > 0 ? 'HAS FAIL' : blocked > 0 ? 'PARTIAL' : 'ALL PASS';
  var overallBg = fail > 0 ? '#fee2e2' : blocked > 0 ? '#fef3c7' : '#d1fae5';
  var overallFg = fail > 0 ? '#991b1b' : blocked > 0 ? '#92400e' : '#065f46';

  sheet
    .getRange('E3:K3')
    .setValues([
      ['Total Test Cases', total, passRate, failRate, blockedRate, completionRate, overallText],
    ])
    .setBackground('#ffffff')
    .setVerticalAlignment('middle');
  sheet.getRange('E3').setFontWeight('bold');
  sheet.getRange('F3').setHorizontalAlignment('center').setFontWeight('bold');
  sheet
    .getRange('G3:J3')
    .setNumberFormat('0.0%')
    .setHorizontalAlignment('center')
    .setFontWeight('bold');
  sheet
    .getRange('K3')
    .setBackground(overallBg)
    .setFontColor(overallFg)
    .setFontWeight('bold')
    .setHorizontalAlignment('center');

  sheet.getRange('E4:F4').setValues([['Pass', pass]]);
  sheet.getRange('E4').setBackground('#ecfdf5').setFontColor('#065f46').setFontWeight('bold');
  sheet
    .getRange('F4')
    .setBackground('#ecfdf5')
    .setFontColor('#065f46')
    .setFontWeight('bold')
    .setHorizontalAlignment('center');

  sheet.getRange('E5:F5').setValues([['Fail', fail]]);
  sheet
    .getRange('E5:F5')
    .setBackground(fail > 0 ? '#fef2f2' : '#ffffff')
    .setFontColor(fail > 0 ? '#991b1b' : '#475569')
    .setFontWeight('bold');
  sheet.getRange('F5').setHorizontalAlignment('center');

  sheet.getRange('E6:F6').setValues([['Blocked', blocked]]);
  sheet
    .getRange('E6:F6')
    .setBackground(blocked > 0 ? '#fffbeb' : '#ffffff')
    .setFontColor(blocked > 0 ? '#92400e' : '#475569')
    .setFontWeight('bold');
  sheet.getRange('F6').setHorizontalAlignment('center');

  sheet.getRange('G4:K6').setBackground('#f8fafc');
  sheet
    .getRange('A1:K6')
    .setBorder(true, true, true, true, true, true, '#cbd5e1', SpreadsheetApp.BorderStyle.SOLID);

  // Dong trong ngan cach
  sheet.setRowHeight(7, 10);

  // 3. Header bang chi tiet (Dong 8)
  var headerRowIdx = 8;
  sheet
    .getRange(headerRowIdx, 1, 1, 11)
    .setValues([
      [
        'ID',
        'Test Case',
        'Module',
        'Action',
        'Expected Result',
        'Actual Result',
        'Pass',
        'Not Pass',
        'Blocked',
        'Screenshot',
        'Note',
      ],
    ])
    .setBackground('#0f172a')
    .setFontColor('#ffffff')
    .setFontWeight('bold')
    .setFontSize(10)
    .setHorizontalAlignment('center')
    .setVerticalAlignment('middle')
    .setWrap(true)
    .setBorder(true, true, true, true, true, true, '#334155', SpreadsheetApp.BorderStyle.SOLID);
  sheet.setRowHeight(headerRowIdx, 28);
  sheet.setFrozenRows(headerRowIdx);

  if (rows.length === 0) return;

  // 4. Ghi du lieu hang loat (nhanh, khong lag)
  var startDataRow = headerRowIdx + 1;
  var values = [];
  var backgrounds = [];
  var fontColors = [];
  var fontWeights = [];
  var hAligns = [];
  var vAligns = [];

  for (var i = 0; i < rows.length; i++) {
    var r = rows[i];
    var zebra = i % 2 === 0 ? '#ffffff' : '#f8fafc';
    var hasImg = Boolean(r.screenshotDataUrl);
    var shotText = hasImg ? '' : r.screenshotFileName || '(Không có ảnh)';

    values.push([
      r.id != null ? r.id : i + 1,
      r.testCase || '',
      r.module || '',
      r.action || '',
      r.expectedResult || '',
      r.actualResult || '',
      r.status === 'PASS' ? 'x' : '',
      r.status === 'FAIL' ? 'x' : '',
      r.status === 'BLOCKED' ? 'x' : '',
      shotText,
      r.note || '',
    ]);

    var rowBg = [zebra, zebra, zebra, zebra, zebra, zebra, zebra, zebra, zebra, zebra, zebra];
    var rowFg = [
      '#0f172a',
      '#0f172a',
      '#334155',
      '#1e293b',
      '#1e293b',
      '#1e293b',
      '#0f172a',
      '#0f172a',
      '#0f172a',
      '#64748b',
      '#334155',
    ];
    var rowFw = [
      'bold',
      'bold',
      'normal',
      'normal',
      'normal',
      'normal',
      'bold',
      'bold',
      'bold',
      'normal',
      'normal',
    ];

    if (r.status === 'PASS') {
      rowBg[6] = '#d1fae5';
      rowFg[6] = '#065f46';
    } else if (r.status === 'FAIL') {
      rowBg[5] = '#fff1f2';
      rowFg[5] = '#991b1b';
      rowBg[7] = '#fee2e2';
      rowFg[7] = '#991b1b';
    } else {
      rowBg[8] = '#fef3c7';
      rowFg[8] = '#92400e';
    }

    backgrounds.push(rowBg);
    fontColors.push(rowFg);
    fontWeights.push(rowFw);
    hAligns.push([
      'center',
      'left',
      'left',
      'left',
      'left',
      'left',
      'center',
      'center',
      'center',
      'center',
      'left',
    ]);
    vAligns.push([
      'middle',
      'top',
      'top',
      'top',
      'top',
      'top',
      'middle',
      'middle',
      'middle',
      'middle',
      'top',
    ]);
  }

  var dataRange = sheet.getRange(startDataRow, 1, rows.length, 11);
  dataRange
    .setValues(values)
    .setBackgrounds(backgrounds)
    .setFontColors(fontColors)
    .setFontWeights(fontWeights)
    .setHorizontalAlignments(hAligns)
    .setVerticalAlignments(vAligns)
    .setFontSize(10)
    .setWrap(true)
    .setBorder(true, true, true, true, true, true, '#cbd5e1', SpreadsheetApp.BorderStyle.SOLID);

  // 5. Nhung anh thumbnail truc tiep vao o Cot J + dat chieu cao dong
  for (var j = 0; j < rows.length; j++) {
    var rowItem = rows[j];
    var sheetRow = startDataRow + j;
    if (rowItem.screenshotDataUrl) {
      sheet.setRowHeight(sheetRow, 126);
      try {
        var cellImg = SpreadsheetApp.newCellImage()
          .setSourceUrl(rowItem.screenshotDataUrl)
          .setAltTextTitle(String(rowItem.testCase || 'Screenshot'))
          .build();
        sheet.getRange(sheetRow, 10).setValue(cellImg);
      } catch (imgErr) {
        sheet
          .getRange(sheetRow, 10)
          .setValue(rowItem.screenshotFileName || 'Lỗi tải ảnh: ' + String(imgErr));
      }
    } else {
      sheet.setRowHeight(sheetRow, 42);
    }
  }
}

function upsertHistory_(ss, testDate, payload) {
  var hist = ss.getSheetByName('Summary_History');
  var headers = [
    'Ngày Test',
    'Cập nhật lúc',
    'Environment',
    'Tổng TC',
    'Pass',
    'Fail',
    'Blocked',
    'Pass Rate',
    'Thời gian (s)',
  ];

  if (!hist) {
    hist = ss.insertSheet('Summary_History', 0);
  }

  // Dam bao header chuan
  var firstCell = String(hist.getRange(1, 1).getValue() || '').trim();
  if (firstCell !== 'Ngày Test') {
    hist.clear();
  }
  hist
    .getRange(1, 1, 1, headers.length)
    .setValues([headers])
    .setFontWeight('bold')
    .setBackground('#0f172a')
    .setFontColor('#ffffff')
    .setHorizontalAlignment('center')
    .setVerticalAlignment('middle');
  hist.setRowHeight(1, 26);
  hist.setFrozenRows(1);

  var histWidths = [110, 155, 190, 85, 75, 75, 85, 95, 110];
  for (var w = 0; w < histWidths.length; w++) {
    hist.setColumnWidth(w + 1, histWidths[w]);
  }

  var s = payload.summary || {};
  var total = Number(s.total || 0);
  var pass = Number(s.pass || 0);
  var fail = Number(s.fail || 0);
  var blocked = Number(s.blocked || 0);
  var passRate = total > 0 ? pass / total : Number(s.passRate || 0);

  var rowValues = [
    testDate,
    formatLocalTimestamp_(payload.generatedAt),
    payload.environment || 'https://gati.vn',
    total,
    pass,
    fail,
    blocked,
    passRate,
    payload.durationSeconds != null ? Number(payload.durationSeconds) : '',
  ];

  // Tim xem da co dong nao cua ngay testDate chua -> ghi de thay vi nhan ban
  var lastRow = hist.getLastRow();
  var targetRow = -1;
  if (lastRow >= 2) {
    var dateVals = hist.getRange(2, 1, lastRow - 1, 1).getDisplayValues();
    for (var i = 0; i < dateVals.length; i++) {
      if (String(dateVals[i][0]).trim() === testDate) {
        targetRow = 2 + i;
        break;
      }
    }
  }
  if (targetRow === -1) {
    targetRow = Math.max(lastRow + 1, 2);
  }

  var rowRange = hist.getRange(targetRow, 1, 1, headers.length);
  rowRange
    .setValues([rowValues])
    .setVerticalAlignment('middle')
    .setHorizontalAlignment('center')
    .setBorder(true, true, true, true, true, true, '#cbd5e1', SpreadsheetApp.BorderStyle.SOLID);
  hist.getRange(targetRow, 3).setHorizontalAlignment('left');
  hist.getRange(targetRow, 8).setNumberFormat('0.0%').setFontWeight('bold');
  hist
    .getRange(targetRow, 8)
    .setBackground(fail > 0 ? '#fee2e2' : '#d1fae5')
    .setFontColor(fail > 0 ? '#991b1b' : '#065f46');
}

function formatLocalTimestamp_(isoStr) {
  var d = isoStr ? new Date(isoStr) : new Date();
  if (isNaN(d.getTime())) d = new Date();
  return Utilities.formatDate(d, 'Asia/Ho_Chi_Minh', 'yyyy-MM-dd HH:mm:ss');
}
