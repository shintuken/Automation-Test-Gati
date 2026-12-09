# Gati QA Automation (Playwright + UAT Report + Google Sheets)

Bộ kiểm thử tự động hằng ngày cho cổng game `https://gati.vn`, xuất báo cáo đúng chuẩn template **Gati Games - Portal_UAT_Report_MVP_Version** (CSV mở bằng Excel, HTML tổng hợp, JSON) và hỗ trợ tự động **clone tab theo ngày** đẩy thẳng lên Google Sheets.

## 1. Cấu trúc thư mục
* `tests/01-portal-mainsite.spec.ts` — Trang chủ, Banner, Danh sách game, Filter/Tìm kiếm, Popup Login chưa đăng nhập, Footer.
* `tests/02-login-logout.spec.ts` — Đăng nhập qua 3 điểm vào (Header, Banner, Avatar game) trên popup `acc.fang.vn` & Đăng xuất.
* `tests/03-topup-portal.spec.ts` — Kiểm tra trang `/topup` và popup nạp (`iframe` `shop.vnggames.com`) cho cả 3 game.
* `tests/04-register-and-forgot-otp.spec.ts` — Đăng ký mới (`test<ddmmyy>` / SĐT `0389957209`) & Quên mật khẩu (luôn hỏi xác nhận OTP trước khi chạy).
* `tests/05-ingame-uid-sync.spec.ts` — Vào game canvas (`#layaCanvas`), mở nạp in-game sang `shop.vnggames.com` và đối chiếu khớp UID/ID nhân vật.
* `src/utils/uat-reporter.ts` — Tự động sinh file report hằng ngày trong `reports/<YYYY-MM-DD>/`.
* `google-apps-script/Code.gs` — Code dán vào Google Sheets để **clone tab `Template_Daily` theo ngày** và ghi kết quả tự động.

## 2. Các lệnh chạy hằng ngày
Mở PowerShell tại thư mục dự án:

```powershell
# 1. Chạy bộ kiểm thử hằng ngày không cần OTP (Portal + Login 3 luồng + Trang Nạp)
npm.cmd run test:daily

# 2. Chạy có giao diện trình duyệt Edge để quan sát trực tiếp
npm.cmd run test:daily -- --headed

# 3. Chạy luồng có OTP (Đăng ký + Quên mật khẩu) - sẽ hỏi xác nhận OTP trước khi gửi SMS
npm.cmd run test:otp

# 4. Chạy test Ingame + Đối chiếu UID (mở trình duyệt có giao diện)
npm.cmd run test:ingame

# 5. Xem báo cáo chi tiết có ảnh chụp lỗi của Playwright
npm.cmd run report:html
```

## 3. Thiết lập tự động Clone tab & đẩy Report lên Google Sheets
1. Mở file Google Sheet `Gati Games - Portal_UAT_Report_MVP_Version` của bạn.
2. Tạo/đổi tên 1 tab mẫu chuẩn thành **`Template_Daily`** (chứa sẵn format màu sắc, tiêu đề, công thức của bạn).
3. Trên thanh menu Google Sheets, chọn **Tiện ích mở rộng (Extensions) → Apps Script**.
4. Dán toàn bộ nội dung file `google-apps-script/Code.gs` vào và bấm Lưu.
5. Bấm **Deploy → New deployment → Web app**:
   * **Execute as:** `Me`
   * **Who has access:** `Anyone`
6. Copy đường dẫn Web app vừa tạo, dán vào biến `GSHEET_WEBHOOK_URL=` trong file `.env`.
7. Sau mỗi lần test xong, chạy lệnh sau để tự động **clone tab ngày hôm nay** và ghi toàn bộ kết quả lên Sheet:
   ```powershell
   npm.cmd run report:push-gsheet
   ```
