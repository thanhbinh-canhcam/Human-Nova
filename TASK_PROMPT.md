# 📋 TASK_PROMPT.md — Phiếu Yêu Cầu Cắt Giao Diện (Thực Chiến & Tinh Gọn)

> **CÁCH DÙNG**:
> 1. Điền thông tin vào các ô bên dưới (dán link Figma Section & link Figma các Component con).
> 2. Nhắn vào khung chat: `"Thực hiện theo TASK_PROMPT.md"`.
> 3. AI sẽ tự động đọc file này, trích xuất thông số Figma và thực thi tuần tự từng bước chuẩn xác!

---

## 1. SECTION TỔNG THỂ (MASTER SECTION)
- **Link Figma Section**: 
- **Tên Section & Vị trí**: `src/components/modules/[Module]/[SectionName]/`
- **Các file code cần tạo / sửa**:
  - [ ] Pug: `[TênSection].pug` (Bắt buộc Zero Tailwind in Pug, dùng class ngữ nghĩa)
  - [ ] SASS: `[TênSection].sass` (Viết styling @apply tại đây)
  - [ ] JS: `src/js/modules/[tên].js` (để trống nếu section không có JS tương tác)
- **Mô tả yêu cầu Section**:
  - Layout tổng quan: `[Ví dụ: Lưới 3 cột, chia 2 bên 60/40, hay layout split...]`
  - Khối tiêu đề (.block-header): `[Có subtitle / title-heading / desc không, căn giữa hay căn trái...]`
  - Background & Spacing: `[Màu nền, padding section-py-80 hay section-py-100...]`

---

## 2. CÁC COMPONENTS CON TRONG SECTION (CHILD COMPONENTS)
*Điền link Figma và mô tả riêng cho từng khối / component con bên trong section:*

### Component 1: [Ví dụ: Card Tin Tức / Card Sản Phẩm / Card Dự Án]
- **Link Figma Component**: 
- **Yêu cầu chi tiết**:
  - Cấu trúc: Thẻ `a.item-[tên].group(href="#")` (nhận hover toàn bộ thẻ)
  - Khối ảnh: `.sub-item-thumb.zoom-img` (tỉ lệ: `class="img-ratio ratio:pt-[H_W]"`)
  - Tiêu đề & Nội dung: `.sub-item-body` ➔ `.sub-item-title`, `.sub-item-desc`
  - Icon / Hành động: `.sub-item-action` ➔ dùng mover icon `+move-twice-gg` hoặc `+BtnOption`
  - Hiệu ứng hover: `[Mô tả: zoom ảnh, đổi màu chữ, trượt icon...]`

### Component 2: [Ví dụ: Slider / Carousel / Danh Sách Năm Milestone]
- **Link Figma Component**: 
- **Yêu cầu chi tiết**:
  - Loại: [ ] Swiper Column Auto | [ ] Swiper Center-Scale | [ ] Milestone Dual Swiper
  - Cấu hình: `[Số slide desktop/mobile, autoplay, loop...]`
  - Navigation: Nút prev/next (Mobile <1200px đưa về chân slide, không đè lên hình)

### Component 3: [Ví dụ: Bộ Lọc Tab / Form / Modal Popup / Nội Dung CMS]
- **Link Figma Component**: 
- **Yêu cầu chi tiết**:
  - Loại: [ ] GSAP Tabs | [ ] Tabslet | [ ] Form Popup | [ ] Bài viết CMS (.prose)
  - Mô tả hoạt động: `[Nếu là bài viết CMS ➔ Bắt buộc dùng .prose theo tailwind.config.js]`

---

## 3. LƯU Ý KỸ THUẬT NHANH (QUICK CHECKLIST)
- **Chia Layout Cột**: [ ] CSS Grid (cột đều) | [ ] Hệ 12 cột (.row + .col-*) | [ ] % Calc (cột lệch)
- **Tái sử dụng Global**: Ưu tiên gọi `Title.sass`, `Card.sass`, `Button.sass`, mixin `+move-twice-*`, `+PugImg`.
- **Chống đụng class Tailwind**: Không đặt tên class SASS trùng với tiện ích Tailwind (.prose, .shadow, .flex...).
- **Nghiệm thu bắt buộc**: Chạy `npm run lint:ui` = 0 lỗi & `npm run build` pass thành công.
- **Mock Check Đối Soát Thiết Kế**: [ ] Có (luôn chụp mockup để đối soát cho giống thiết kế) | [ ] Không yêu cầu (bỏ qua bước mock check)
