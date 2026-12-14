# Gati QA Automation (Playwright + Excel UAT Report + Google Sheets)

Bộ kiểm thử tự động hằng ngày cho cổng game `https://gati.vn`, tự động xuất báo cáo **Excel (.xlsx) kèm ảnh bằng chứng nhúng trực tiếp** đúng chuẩn template **Gati Games - Portal_UAT_Report_MVP_Version**, kèm HTML/CSV/JSON và hỗ trợ **clone tab theo ngày** đẩy thẳng lên Google Sheets.

## 1. Các lệnh chạy hằng ngày (ngắn gọn, dễ nhớ)
Mở PowerShell tại thư mục dự án (`C:\Users\Admin\.gemini\antigravity\scratch\gati-qa-automation`):

| Lệnh | Chức năng |
| :--- | :--- |
| `npm.cmd run all` | **Chạy trọn bộ theo đúng thứ tự:** Đăng ký mới + Quên mật khẩu (`otp`) → Login từng tab bằng tài khoản vừa tạo (`login`) → Mở 3 game để bạn chơi & tool so sánh UID (`ingame`) → Xuất Excel + đẩy Google Sheet (nếu có cấu hình). |
| `npm.cmd run otp` | Chạy trực tiếp **Đăng ký mới** (`test<ddmmyy>` tự thêm hậu tố `a..h` nếu trùng, MK `thanh1234`) → **Quên mật khẩu** (đổi về MK `thanh123`), không hỏi xác nhận `y/n` trước. |
| `npm.cmd run login` | Chạy kiểm tra **Portal Mainsite + Login 3 điểm vào + Trang Nạp `/topup`** (tự động dùng tài khoản mới nhất vừa đăng ký, nếu chưa có sẽ dùng tài khoản mặc định `test071226`). |
| `npm.cmd run ingame` | Tự động đăng nhập & mở lần lượt **3 game** (*Tam Quốc Phản Công*, *Kiếm Vũ Phong Vân*, *Thần Ma Tu Tiên*). Bạn tự thao tác mở trang nạp (`shop.vnggames.com`) + bảng ID nhân vật rồi bấm **Enter** trên terminal để tool tự chụp ảnh bằng chứng và so sánh 2 UID bằng OCR/Clipboard. |
| `npm.cmd run report` | Mở ngay **file Excel `.xlsx` mới nhất** (có sẵn ảnh bằng chứng nhúng trong cột `Screenshot`) và in đường dẫn các file báo cáo. |
| `npm.cmd run report:html` | Mở báo cáo chi tiết tương tác của Playwright (kèm video/trace). |
| `npm.cmd run push` | Đẩy báo cáo ngày hôm nay lên Google Sheets (tự động clone tab theo ngày). |

> **Lưu ý trên Windows PowerShell:** Luôn dùng `npm.cmd` thay vì `npm` để không bị lỗi chính sách `ExecutionPolicy`.

## 2. Cách xuất file Excel kèm ảnh bằng chứng (Screenshots)
Mỗi khi bạn chạy bất kỳ lệnh test nào (`otp`, `login`, `ingame`, hoặc `all`), hệ thống **tự động gộp kết quả trong ngày** và xuất ra thư mục `reports/<YYYY-MM-DD>/`:

* **`uat-report-<YYYY-MM-DD>.xlsx`** — **File Excel chính thức** (đã định dạng bảng, tô màu PASS/FAIL, và **nhúng sẵn ảnh thumbnail bằng chứng** cho cả ca PASS lẫn FAIL trong cột `Screenshot`).
* **`screenshots/`** — Thư mục chứa toàn bộ ảnh bằng chứng gốc độ phân giải đầy đủ (ảnh trang nạp `shop.vnggames.com`, ảnh bảng UID trong game, ảnh màn hình PASS/FAIL).
* **`uat-report-<YYYY-MM-DD>.html`** — Bản xem nhanh trên trình duyệt kèm ảnh bằng chứng.
* **`uat-report-<YYYY-MM-DD>.csv` & `.json`** — Dữ liệu thô dùng để đẩy lên Google Sheets.

Chỉ cần gõ:
```powershell
npm.cmd run report
```
File Excel `.xlsx` của ngày mới nhất sẽ tự động mở lên để bạn kiểm tra hoặc gửi báo cáo ngay.

## 3. Cấu trúc thư mục
* `tests/01-portal-mainsite.spec.ts` — Trang chủ, Banner, Danh sách game, Filter/Tìm kiếm, Popup Login chưa đăng nhập, Footer.
* `tests/02-login-logout.spec.ts` — Đăng nhập qua 3 điểm vào (Header, Banner, Avatar game) trên popup `acc.fang.vn` & Đăng xuất.
* `tests/03-topup-portal.spec.ts` — Kiểm tra trang `/topup` và popup nạp (`iframe` `shop.vnggames.com`) cho cả 3 game.
* `tests/04-register-and-forgot-otp.spec.ts` — Đăng ký mới (`thanh1234`) & Quên mật khẩu (đổi về `thanh123`).
* `tests/05-ingame-uid-sync.spec.ts` — Human-in-the-loop: mở game cho bạn thao tác, sau đó chụp ảnh & đối chiếu UID giữa `shop.vnggames.com` và màn hình game.
* `src/utils/uat-reporter.ts` — Reporter gộp kết quả theo ngày, lưu ảnh bằng chứng và xuất Excel `.xlsx` bằng `exceljs`.
* `google-apps-script/Code.gs` — Code dán vào Google Sheets để **clone tab `Template_Daily` theo ngày**.

## 4. Thiết lập tự động đẩy Report lên Google Sheets
1. Mở file Google Sheet đích: https://docs.google.com/spreadsheets/d/1z0aHzryH5my0YWuLc_guMWhTs7uVSv-TmtX50KVbrV4/edit
2. Tạo/đổi tên 1 tab mẫu chuẩn thành **`Template_Daily`**.
3. Chọn **Tiện ích mở rộng (Extensions) → Apps Script**, dán toàn bộ nội dung file `google-apps-script/Code.gs` vào và Lưu.
4. Chọn **Deploy → New deployment → Web app** (*Execute as: Me*, *Who has access: Anyone*).
5. Copy Web app URL dán vào biến `GSHEET_WEBHOOK_URL=` trong file `.env`.
6. Từ đó trở đi, mỗi khi chạy `npm.cmd run all` (hoặc `npm.cmd run push`), báo cáo sẽ tự động **clone tab theo ngày** và ghi thẳng lên Google Sheet này.
