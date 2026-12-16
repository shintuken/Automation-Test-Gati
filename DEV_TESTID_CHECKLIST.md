# Checklist `data-testid` Đề Xuất Cho Team Dev Gati 2.0

Gắn sẵn các thuộc tính `data-testid` cố định giúp bộ test tự động chạy ổn định **100%** khi thay đổi giao diện, text nút hoặc bố cục responsive (không phụ thuộc CSS class hay thứ tự DOM).

---

## Cách gắn trong React / HTML
```tsx
<button data-testid="header-login-btn" onClick={handleLogin}>
  Đăng nhập
</button>
```
*(Nếu dùng UI library như Radix/Shadcn, truyền trực tiếp prop `data-testid="..."` vào component gốc của nút/ô nhập/modal).*

---

## Bảng Danh Sách `data-testid` Cốt Lõi

| Nhóm | Phần tử UI | `data-testid` đề xuất | Ghi chú |
|---|---|---|---|
| **Promo Modal** | Dialog quảng cáo trang chủ | `promo-modal` | Popup bật sau khi load |
| **Promo Modal** | Nút đóng popup | `promo-modal-close-btn` | Để automation tắt popup trước khi thao tác |
| **Header** | Nút Đăng nhập | `header-login-btn` | Áp dụng cả Desktop & Mobile drawer |
| **Header** | Avatar / Menu người dùng | `header-user-avatar` | Trigger mở sidebar/dropdown user |
| **Header** | Link / nút Nạp game | `header-topup-link` | |
| **Header** | Nút Đăng xuất | `logout-btn` | |
| **Logout Confirm** | Popup xác nhận đăng xuất (nếu có) | `logout-confirm-modal` | |
| **Logout Confirm** | Nút xác nhận "Đồng ý / Đăng xuất" | `logout-confirm-btn` | |
| **Games Catalog** | Ô tìm kiếm game | `games-search-input` | Trên trang `/games` |
| **Games Catalog** | Tab thể loại | `games-category-tab-<slug>` | VD: `games-category-tab-all`, `games-category-tab-mmo` |
| **Games Catalog** | Card game | `game-card-<slug>` | VD: `game-card-tam-quoc-phan-cong` |
| **Games Catalog** | Nút Chơi ngay trên card | `game-play-btn-<slug>` | |
| **Game Player** | Màn chặn chưa đăng nhập | `game-login-gate` | Trang `/games/<slug>` |
| **Game Player** | Modal cảnh báo < 18 tuổi | `under18-block-modal` | Kèm nút `under18-ack-btn` |
| **Top-up** | Card chọn game nạp (`/top-up`) | `topup-game-btn-<slug>` | |
| **Top-up Detail** | Select Máy chủ / Nhân vật | `topup-server-select`, `topup-character-select` | Trang `/top-up/<slug>` |
| **Profile** | Nút Chỉnh sửa hồ sơ | `profile-edit-btn` | Trang `/profile` |
| **Profile** | Input Họ và tên | `profile-display-name-input` | |
| **Profile** | Trigger chọn Ngày sinh | `profile-dob-trigger` | |
| **Profile** | Nút Lưu thay đổi | `profile-save-btn` | |
| **Profile** | Nút Xóa tài khoản & Xác nhận | `profile-delete-btn`, `profile-delete-confirm-btn` | |
| **Profile** | Input nhập OTP xóa tài khoản | `profile-delete-otp-input` | |
| **Parent Form** | Form người giám hộ (< 16t) | `parent-name-input`, `parent-phone-input`, `parent-confirm-btn` | Kèm nút quan hệ `parent-relation-cha` |
| **SSO Popup** | Nút Google Sign-In (`stag-acc.fang.vn`) | `google-signin-btn` (hoặc `aria-label="Đăng nhập bằng Google"`) | Hiện nút Google bên staging chưa có accessible label |
