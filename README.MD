# 🚀 Frontend Build System with FTP Deployment

A modern frontend build tool powered by esbuild, combining SASS, TailwindCSS, and Pug templating with integrated FTP deployment and live reloading.

## 🛠️ Tech Stack

- **esbuild** - Fast JavaScript/CSS bundler
- **SASS** - CSS preprocessor (indented syntax)
- **TailwindCSS** - Utility-first CSS framework
- **Pug** - HTML template engine
- **BrowserSync** - Live reload development server
- **PostCSS** - CSS processing (autoprefixer, cssnano, concentric-css ordering)
- **basic-ftp** - FTP deployment with interactive keyboard shortcuts

## 📋 Requirements

- **Node.js**: v18.0.0 or higher
- **npm**: 10.0.0 or higher
- **Optional**: Python v3.12 (for some dependencies)

## 📦 Installation

```bash
npm install
```

## 🎯 Commands

### Development

```bash
npm start              # Start dev server with live reload on port 3000
npm run dev            # Development build with watch mode (no server)
npm run serve          # Same as npm start
```

### Build

```bash
npm run build          # Production build (minified)
npm run build:font     # Tách & build riêng tệp CSS font (FontAwesome, Material Symbols...) ra dist/css/font.min.css
npm run font           # (Cú pháp viết tắt của npm run build:font)
npm run core           # Build only core JS/CSS bundles (vendor files)
npm run pages          # Build only page-specific bundles
```

### 🔤 Tách riêng File Font CSS (`font.min.css`)

Để tách các bộ icon CSS nặng (FontAwesome, Material Symbols...) thành tệp `dist/css/font.min.css` riêng biệt giúp tải trang tối ưu:

1. Khai báo danh sách các file CSS chứa font trong `config.json`:
   ```json
   {
   	"fontCss": [
   		"plugins/FontAwesome.Pro.6.1.0/css/all.min.css",
   		"node_modules/material-symbols/index.css"
   	],
   	"fontKeep": []
   }
   ```
2. Chạy lệnh: `npm run build:font` hoặc `npm run font`.

### Bật / Tắt WooCommerce (Mặc định: TẮT)

Để giữ dự án nhẹ khi không dùng WooCommerce, hệ thống mặc định **tắt** biên dịch các file WooCommerce. Bạn có thể bật/tắt dễ dàng bằng các lệnh:

```bash
npm run woocommerce on     # Bật biên dịch WooCommerce CSS + JS & tự động build
npm run woocommerce off    # Tắt biên dịch WooCommerce (build nhẹ hơn) & tự động build
```
*(Cũng có thể dùng cú pháp viết tắt: `npm run woo:on` hoặc `npm run woo:off`)*

**Bật / Tắt riêng tính năng JS WooCommerce:**
```bash
npm run woo:js:on          # Bật tất cả JS modules (cart, quickAddToCart, search, checkout...)
npm run woo:js:off         # Tắt tất cả JS modules
```
*(Có thể tùy chỉnh chi tiết từng module trong thuộc tính `"woocommerce_modules"` của file `config.json`)*

**Xóa / Khôi phục file WooCommerce (Để tránh lẫn lộn khi tìm kiếm):**
```bash
npm run woo:clean          # Xóa toàn bộ file SASS & JS WooCommerce khỏi src/ (có tự động sao lưu dự phòng)
npm run woo:restore        # Khôi phục lại đầy đủ file SASS & JS WooCommerce vào src/ khi cần
```




### Utilities (CLI Tool)

Bạn có thể thực hiện mọi thao tác quản lý file chỉ với lệnh tương tác:

```bash
npm run cli --
```

Sau khi chạy lệnh, bạn có thể dùng phím **Mũi tên (Up/Down)** để chọn hành động:
*   📦 **Tạo Module/Section**: Tự động tạo khung Page, thư mục Module và các file Pug/Sass.
    - Hỗ trợ tạo cấu trúc `List & Detail` với lựa chọn tự động đánh số hoặc **nhập tên tuỳ chỉnh**.
    - Các menu **Quick Add** cho phép thêm trực tiếp section vào Module, List, hoặc Detail vô cùng nhanh chóng.
*   🗑️ **Xóa Module/Section**: Xóa sạch Module hoặc tùy chọn xóa từng Section lẻ.
*   🧩 **Tạo Component**: Tạo component dùng chung trong thư mục `global`.
*   ❌ **Xóa Component**: Xóa component trong thư mục `global`.

> **Mẹo (Tạo nhanh không cần mở Menu):** Bạn có thể gõ lệnh trực tiếp trên terminal:
> - `npm run cli -- c <module> [section]`: Thêm nhanh section vào Module thường.
> - `npm run cli -- clist <module> <section>`: Thêm nhanh section vào thư mục List.
> - `npm run cli -- cdetail <module> <section>`: Thêm nhanh section vào thư mục Detail.
> - `npm run cli -- d <module> [section]`: Xóa Module hoặc từng Section cụ thể.

### Sync màu sắc (Tailwind Config -> SASS)

Đồng bộ tự động các mã màu từ `tailwind.config.js` sang file biến SASS `src/components/tailwind/styles-variants.sass`:

```bash
npm run import-colors
```

### Import nhanh màu Figma Tokens (Figma -> Config -> SASS)

Đồng bộ bộ màu copy trực tiếp từ Figma tokens sang cả `tailwind.config.js` và `styles-variants.sass`:

1. Dán bộ màu (dạng `'Primary/1': '#016c51', ...`) vào file [cli/inputs/colors_input.txt](file:///d:/LapTrinh\Thu_Viec\Suocer-Pug\cli\inputs\colors_input.txt)
2. Chạy lệnh:
```bash
npm run import-figma-colors
```
*(Hoặc chọn tùy chọn `🎨 Import Figma Colors (Text to Config + SASS)` trong lệnh `npm run cli`)*


### Convert & Import Fonts (Local CSS / Google Fonts Link)

Chuyển đổi các khối CSS `@font-face` thành SASS và bổ sung vào `_fonts.sass`, hoặc tự động nhận diện liên kết Google Fonts dạng HTML và chèn phiên bản Pug tương ứng vào layout `_default.pug`:

1. Dán mã CSS `@font-face` hoặc thẻ `<link>` Google Fonts vào file [cli/inputs/fonts_input.css](file:///d:/LapTrinh\Thu_Viec\Suocer-Pug\cli\inputs\fonts_input.css)
2. Chạy lệnh:
```bash
npm run convert-fonts
```
3. Lựa chọn cấu hình Primary / Secondary Font cho TailwindCSS và xác nhận cập nhật Pug Layout thông qua giao diện tương tác CLI.

## ⚙️ Configuration

### config.json

Main build configuration for vendor dependencies and minification.

```json
{
	"minify": true, // Enable/disable minification
	"font": ["src/assets/fonts/**"], // Font directories
	"js": [
		// Vendor JS files (concatenated to core.min.js)
		"node_modules/jquery/dist/jquery.min.js",
		"node_modules/@fancyapps/ui/dist/fancybox.umd.js"
	],
	"css": [
		// Vendor CSS files (bundled to core.min.css)
		"node_modules/swiper/swiper-bundle.min.css",
		"node_modules/aos/dist/aos.css"
	]
}
```

**Key settings:**

- `minify`: Set to `false` for faster dev builds, `true` for production
- `js`: Vendor JavaScript files (bundled to `dist/js/core.min.js`)
- `css`: Vendor CSS files (bundled to `dist/css/core.min.css`)
- `font`: Font source directories (copied to `dist/fonts/`)

### config-ftp.json

FTP deployment configuration with interactive keyboard shortcuts.

```json
{
	"connection": {
		"host": "your-ftp-host.com",
		"user": "username",
		"password": "password",
		"secure": false
	},
	"deployment": {
		"basePath": "/public_html/path", // Remote base directory
		"localFolder": "dist", // Local build directory
		"mappings": {
			"styles": {
				"local": "css", // Local: dist/css
				"remote": "styles", // Remote: basePath/styles
				"description": "Deploy CSS files"
			}
			// ... more mappings
		}
	},
	"shortcuts": {
		"u": { "action": "deployScripts" }, // Press 'U' to deploy JS
		"i": { "action": "deployStyles" }, // Press 'I' to deploy CSS
		"d": { "action": "toggleAutoDeploy" } // Press 'D' to toggle auto-deploy
	}
}
```

**Connection settings:**

- `host`: FTP server address
- `user`: FTP username
- `password`: FTP password
- `secure`: Use FTPS (default: false)

**Deployment mappings:**

- `local`: Folder inside `dist/` directory
- `remote`: Target folder on FTP server (relative to `basePath`)
- `exclude`: Files to skip (e.g., `["*.map", "*.log"]`)

**Keyboard shortcuts:**
When server is running, press these keys for instant deployment:

- **U** - Deploy Scripts
- **I** - Deploy Styles
- **M** - Deploy Images
- **F** - Deploy Fonts
- **A** - Deploy All Files
- **D** - Toggle Auto-Deploy Mode

## 📁 Project Structure

```
source-esbuild/
├── src/
│   ├── components/          # SASS components (_core/, _global/, _tailwind/)
│   ├── js/
│   │   └── main.js         # Main JS entry point
│   ├── pages/              # Pug templates
│   └── assets/             # Images, fonts, favicon
├── dist/                   # Build output (git ignored)
│   ├── js/                 # Compiled JavaScript
│   ├── css/                # Compiled CSS
│   ├── img/                # Copied images
│   └── fonts/              # Copied fonts
├── config.json             # Build configuration
├── config-ftp.json         # FTP deployment config
├── pages.json              # Page-specific bundle config
└── esbuild.js              # Main build script
```

## 🔄 Workflow

### Development Mode

1. Run `npm start` to start dev server
2. Edit files in `src/`
3. Browser auto-reloads on changes
4. Press keyboard shortcuts to deploy to FTP

### Production Build

1. Set `"minify": true` in `config.json`
2. Run `npm run build`
3. Files are minified in `dist/`
4. Deploy using `npm start` + keyboard shortcuts

## 🚨 Troubleshooting

- **Build fails**: Check that all paths in `config.json` exist
- **FTP not working**: Verify credentials in `config-ftp.json`
- **Port 3000 in use**: BrowserSync will use next available port
- **Keyboard shortcuts not working**: Make sure `config-ftp.json` exists

## 📝 License

ISC
