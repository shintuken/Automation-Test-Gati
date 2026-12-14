/**
 * Google Apps Script - Gan vao file Google Sheet "Gati Games - Portal_UAT_Report_MVP_Version"
 * Cach cai dat:
 *   1. Mo file Google Sheet -> Tien ich mo rong (Extensions) -> Apps Script.
 *   2. Dan toan bo code nay vao file Code.gs -> Luu (Ctrl+S).
 *   3. Nhan Deploy -> New deployment -> Web app:
 *        - Execute as: Me
 *        - Who has access: Anyone (hoac Anyone with Google account neu chi goi thu cong)
 *   4. Copy Web app URL dan vao bien GSHEET_WEBHOOK_URL trong file .env
 *
 * Chuc nang:
 *   - Tu dong CLONE tab "Template_Daily" thanh tab ngay moi (vi du "2026-12-09"), giu nguyen 100% format/mau/cong thuc.
 *   - Dien ket qua tung dong vao dung cac cot UAT (B=ID, C=Test Case, D=Module, E=Action, G=Expected, J=Actual, M=Pass, N=Not Pass, O=Blocked, P=Screenshot, Q=Note).
 *   - Tu dong ghi them 1 dong lich su vao tab "Summary_History" de theo doi xu huong qua nhieu ngay.
 */

var DEFAULT_SPREADSHEET_ID = '1z0aHzryH5my0YWuLc_guMWhTs7uVSv-TmtX50KVbrV4';

function doPost(e) {
  try {
    var payload = JSON.parse(e.postData.contents);
    var ssId = payload.spreadsheetId || DEFAULT_SPREADSHEET_ID;
    var ss = SpreadsheetApp.getActiveSpreadsheet() || SpreadsheetApp.openById(ssId);

    var testDate = payload.testDate || Utilities.formatDate(new Date(), 'Asia/Ho_Chi_Minh', 'yyyy-MM-dd');
    var templateName = payload.templateTab || 'Template_Daily';
    var targetSheetName = testDate;

    var sheet = ss.getSheetByName(targetSheetName);
    if (!sheet) {
      var templateSheet = ss.getSheetByName(templateName);
      if (templateSheet) {
        sheet = templateSheet.copyTo(ss);
        sheet.setName(targetSheetName);
        ss.setActiveSheet(sheet);
        ss.moveActiveSheet(2); // Dat ngay sau tab Summary_History
      } else {
        sheet = ss.insertSheet(targetSheetName, 1);
        buildDefaultUatLayout_(sheet);
      }
    }

    // Cap nhat thong tin header UAT (khop theo vi tri trong file CSV mau)
    sheet.getRange('D3').setValue(testDate); // Test Date
    sheet.getRange('D4').setValue(payload.environment || 'https://gati.vn'); // Environment

    // Tim dong header bang "ID" o cot B
    var headerRow = findRowByValue_(sheet, 2, 'ID');
    if (headerRow === -1) {
      headerRow = 9;
    }

    var startDataRow = headerRow + 1;
    var rows = payload.rows || [];

    // Xoa du lieu cu trong vung bang neu chay lai cung ngay (giu nguyen format)
    var maxClearRows = Math.max(rows.length + 10, 60);
    sheet.getRange(startDataRow, 2, maxClearRows, 16).clearContent();

    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      var rowNum = startDataRow + i;
      sheet.getRange(rowNum, 2).setValue(r.id);                        // B: ID
      sheet.getRange(rowNum, 3).setValue(r.testCase || '');            // C: Test Case
      sheet.getRange(rowNum, 4).setValue(r.module || '');              // D: Module
      sheet.getRange(rowNum, 5).setValue(r.action || '');              // E: Action
      sheet.getRange(rowNum, 7).setValue(r.expectedResult || '');      // G: Expected Result
      sheet.getRange(rowNum, 10).setValue(r.actualResult || '');       // J: Actual Result
      sheet.getRange(rowNum, 13).setValue(r.status === 'PASS' ? 'x' : '');    // M: Pass
      sheet.getRange(rowNum, 14).setValue(r.status === 'FAIL' ? 'x' : '');    // N: Not Pass
      sheet.getRange(rowNum, 15).setValue(r.status === 'BLOCKED' ? 'x' : ''); // O: Blocked
      sheet.getRange(rowNum, 16).setValue(r.screenshotPath || '');     // P: Screenshot
      sheet.getRange(rowNum, 17).setValue(r.note || '');               // Q: Note
    }

    // Cap nhat thong ke Summary neu template khong dung cong thuc tu dong
    if (payload.summary) {
      sheet.getRange('G3').setValue(payload.summary.total);
      sheet.getRange('G4').setValue(payload.summary.pass);
      sheet.getRange('G5').setValue(payload.summary.fail);
      sheet.getRange('G6').setValue(payload.summary.blocked);
      sheet.getRange('H3').setValue(payload.summary.passRate);
      sheet.getRange('I3').setValue(payload.summary.failRate);
      sheet.getRange('J3').setValue(payload.summary.blockedRate);
      sheet.getRange('K3').setValue(payload.summary.completionRate);
    }

    appendHistory_(ss, testDate, payload);

    return ContentService
      .createTextOutput(JSON.stringify({ ok: true, sheetName: targetSheetName, rowsWritten: rows.length }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({ ok: false, error: String(err) }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

function findRowByValue_(sheet, col, targetText) {
  var lastRow = Math.min(sheet.getLastRow(), 30);
  if (lastRow < 1) return -1;
  var vals = sheet.getRange(1, col, lastRow, 1).getValues();
  for (var i = 0; i < vals.length; i++) {
    if (String(vals[i][0]).trim() === targetText) {
      return i + 1;
    }
  }
  return -1;
}

function buildDefaultUatLayout_(sheet) {
  sheet.getRange('B1').setValue('Test Execution Info');
  sheet.getRange('F1').setValue('Execution Summary');
  sheet.getRange('B2:D2').setValues([['Module', '', 'Daily Automation']]);
  sheet.getRange('F2:K2').setValues([['Metric', 'Count', 'Pass Rate', 'Fail Rate', 'Blocked Rate', 'Completion Rate']]);
  sheet.getRange('B3:C3').setValues([['Test Date', '']]);
  sheet.getRange('F3').setValue('Total Test Cases');
  sheet.getRange('B4').setValue('Environment');
  sheet.getRange('F4').setValue('Pass');
  sheet.getRange('F5').setValue('Fail');
  sheet.getRange('F6').setValue('Blocked');
  sheet.getRange('B9:Q9').setValues([[
    'ID', 'Test Case', 'Module', 'Action', '', 'Expected Result', '', '', 'Actual Result', '', '', 'Pass', 'Not Pass', 'Blocked', 'Screenshot', 'Note'
  ]]);
  sheet.getRange('B9:Q9').setFontWeight('bold').setBackground('#e2e8f0');
}

function appendHistory_(ss, testDate, payload) {
  var hist = ss.getSheetByName('Summary_History');
  if (!hist) {
    hist = ss.insertSheet('Summary_History', 0);
    hist.getRange('A1:G1').setValues([['Ngày Test', 'Thời gian chạy', 'Tổng TC', 'Pass', 'Fail', 'Blocked', 'Pass Rate']]);
    hist.getRange('A1:G1').setFontWeight('bold').setBackground('#1e293b').setFontColor('#ffffff');
  }
  var s = payload.summary || {};
  hist.appendRow([
    testDate,
    payload.generatedAt || new Date().toISOString(),
    s.total || 0,
    s.pass || 0,
    s.fail || 0,
    s.blocked || 0,
    s.passRate || 0
  ]);
}
