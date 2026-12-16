const sections = [
  {
    title: '1. BO LENH TEST GATI V1 (gati.vn)',
    rows: [
      ['npm.cmd run all', 'Chay tron bo 6 buoc (otp -> login -> profile -> social -> ingame -> report & push)'],
      ['npm.cmd run otp', 'Dang ky tai khoan moi (test<ddmmyy>) + Quen mat khau (can 2 OTP)'],
      ['npm.cmd run login', 'Check Mainsite + Login 3 luong + Trang Nap /topup (tu dong 100%, 0 OTP)'],
      ['npm.cmd run profile', 'Dang ky <16t + Phu huynh + Check 18+ (3 game) + Sua ho so + Xoa tai khoan (3 OTP)'],
      ['npm.cmd run social', 'Dang nhap Google & Apple ID + Dang xuat (go "skip" + Enter de bo qua)'],
      ['npm.cmd run ingame', 'Choi & doi chieu UID nap ca 3 game (bam nut xanh hoac Enter de so khop)'],
      ['npm.cmd run ingame:3qpk', 'Chi test ingame Tam Quoc Phan Cong'],
      ['npm.cmd run ingame:kvpv', 'Chi test ingame Kiem Vu Phong Van'],
      ['npm.cmd run ingame:tmtt', 'Chi test ingame Than Ma Tu Tien'],
    ],
  },
  {
    title: '2. BO LENH TEST GATI V2 (h5.itbee-gitlab.com)',
    rows: [
      ['npm.cmd run v2:smoke', 'Test Trang chu (dong Promo Modal), /games (filter/tim kiem), Login Gate, /top-up & Footer'],
    ],
  },
  {
    title: '3. BAO CAO & TIEN ICH',
    rows: [
      ['npm.cmd run quicklogin', 'Mo Edge dang nhap nhanh acc moi nhat va GIU MO trinh duyet (khong test/report)'],
      ['npm.cmd run report', 'Mo file Excel (.xlsx) cua hom nay (co san anh bang chung)'],
      ['npm.cmd run push', 'Day bao cao hom nay len Google Sheets'],
      ['npm.cmd run report:html', 'Mo giao dien HTML Report chi tiet cua Playwright'],
      ['npm.cmd run help', 'Hien thi lai bang huong dan cac lenh nay (hoac: npm.cmd run /help)'],
    ],
  },
];

console.log('\n==================================================================================');
console.log('                 GATI QA AUTOMATION - DANH SACH LENH TEST NHANH');
console.log('==================================================================================');
console.log('Thu muc du an: C:\\Users\\Admin\\.gemini\\antigravity\\scratch\\gati-qa-automation');
console.log('Luu y: Nho dong file Excel uat-report-*.xlsx truoc khi chay test moi!');

for (const sec of sections) {
  console.log(`\n${sec.title}`);
  console.log('-'.repeat(82));
  for (const [cmd, desc] of sec.rows) {
    console.log(`  ${cmd.padEnd(28)} : ${desc}`);
  }
}

console.log('\n==================================================================================\n');
