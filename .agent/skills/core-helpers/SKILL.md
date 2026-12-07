---
name: core-helpers
description: Standardized usage of core utilities, UI components, Swiper Featured Center (.swiper-featured-center), History Slider, and layout helpers in the Suocer-Pug codebase.
---

# Core Helpers & UI Utilities Cheat Sheet

> **Cache-First Lookup**: Read `.cache/context/api-index.md` (`npm run api:index`) for full mixin signatures and `src/js/` helper exports before opening raw JS/Pug files.

## 1. Native Asset Registry (Always Reuse First)

| UI Requirement | Source | Standard Usage Pattern |
| :--- | :--- | :--- |
| **Image / Video** | `mixin.pug` | `.sub-item-thumb.zoom-img(class="img-ratio ratio:pt-[H_W]")` + `+PugImg("name.jpg")` |
| **Zoom Image & Group Hover** | `_core/animation.sass:L1-L8` | Attach `.zoom-img` (never rewrite zoom CSS); write `.group` hover effects via `.group:hover &, &:hover` *(Banned: `group-hover:*` in `@apply`)* |
| **Overlays & Divider Lines** | SASS Pseudo / Border | Use `&::before`/`&::after` (`absolute-full pointer-events-none`) for overlays; single-side `border` (`&:not(:last-child)` / `divide-*`) or `&::before`/`&::after` for text separators *(Banned: empty `.overlay`/`.line`/`.divider` divs)* |
| **CTA Button** | `mixin.pug` + `Button.sass` | `+BtnOption({ text: "Xem thêm", option: "primary", icon: true })` |
| **Swiper Nav / Pagination** | `mixin.pug` + `swiper.js` | `+BtnSwiper({ direction: 'prev', idSwiper: 'my-id' })` · `+Pagination()` |
| **Standard Carousel** | `LibrayJS/swiper.js` | `.swiper-column-auto(data-id-swiper="my-id")` + `.swiper-loop`, `.autoplay`, `.auto-height`, `.progressbar`, `.allow-mouseWheel`, `data-time="3500"`. *(Banned: `.swiper-dynamic-config`, `data-swiper-options` JSON)* |
| **Center-Scale Slider** | `_slide.sass` + `helper.js` | `.swiper-featured-center` (GPU `clip-path` & `transform`, zero text reflow) |
| **History / Milestone Slider** | `LibrayJS/swiper.js` | `section.section-History` > `.thumb-years.swiper` + `.main-history.swiper` (`initHistorySlider`) |
| **Banner / Product Sliders** | `LibrayJS/swiper.js` | `.section-banner-video` (`.btn-video-control`), `.product-slider-standard`, `.product-slider-grid` |
| **Ticker / Marquee / Embla** | `embla.js` & `marquee.js` | `emblaInit(options, '.my-embla')` (`data-id-embla`) or `.marquee` *(Banned: `data-embla-options` JSON)* |
| **Custom Complex Slider** | `src/js/modules/{name}.js` | Create a dedicated module file (`Swiper`/`createSwiper`/`EmblaCarousel`, bind `data-id-swiper`/`data-id-embla`) & import in `main.js`. |
| **Declarative GSAP** | `gsap-init.js` & `animations.js` | `data-gsap-layout`, `data-gsap="split-chars"` / `"fade-up"`, `data-gsap-stagger="0.1"` |
| **Popup / Dropdown / Toast** | `component-ui.js` & `toast.js` | `a(href="#id" data-toggle="popup-form")` + `.popup-wrapper#id` · `.filter-dropdown > .filter-toggle + .filter-menu` · `window.toast` |
| **Accordion / FAQ** | `helper.js` | `.wrap-item-toggle` (`[data-toggle-layout]`) > `.item-toggle` > `.title + .content` |
| **Height / Width / BG / Bleed** | `helper.js` | `[data-height-options='{"var":"--my-h","source":"child"}']` · `[data-bg-options]` · `[data-stick-options='{"position":"left","stickAbove":1200}']` · `[data-hover-height=".target"]` |
| **CountUp / Scroll / Lightbox** | `helper.js`, `lenis`, `fancybox` | `span[data-countup-options='{"number":1500}']` · `menuSpy()` · `[data-lenis-scroll-to="#id"]` · `[data-lenis-prevent]` · `a(href="img.jpg" data-fancybox="gallery")` |
| **WPML & Submenu Accordion** | `Header.pug` + `mixin.pug` | `+HeaderLanguage` + `.header-language` (`headerLanguage()`) · `li.menu-item-has-children > .nav-link-parent > a` + `ul.sub-menu` (`ToggleMenuMobile()`) |

> 🚨 **`--vw` Sync Rule**: Live DOM measurements (`getBoundingClientRect()`, `offsetHeight`, `--header-height`, `stickElementToEdge`, `setHeightEl`) are ALREADY rendered CSS `px` — **NEVER** wrap in `pxToRem()`. Output `${px}px` directly and update on `ResizeObserver`/`resize`. Reserve `pxToRem()` strictly for fixed `1920px` design constants.

## 2. `.swiper-featured-center` & `initHistorySlider`

- **`.swiper-featured-center` CSS Vars (Figma `px`)**: `--fc-container: 1600`, `--fc-active-w: 1080`, `--fc-img-h: 604`, `--fc-side-w: 680`, `--fc-side-h: 564`, `--fc-side-y: 84`, `--fc-align-y: 0`, `--fc-crop: 1`, `--fc-gap: 32`, `--fc-spv: 1.15`, `--fc-space: 16`.
  - Pug: `.my-slider.swiper-featured-center(data-initial-slide="1" data-speed="550")` > `.swiper > .swiper-wrapper > .swiper-slide` + `.swiper-featured-overlay` (`+BtnSwiper`).
  - SASS: `.swiper-slide > * { opacity: calc(1 - .6 * var(--fc-t1)); transition: opacity .55s ease, transform .55s ease, clip-path .55s ease }`.
- **History Slider**: `section.section-History > .container` containing `.thumb-years.swiper` (`.year-item`) + `.main-history.swiper` (`.history-card`).
- **Header Hover Bridge**: Always add `&::before { content: ""; @apply absolute -top-3 left-0 w-full h-3 }` on `ul.sub-menu` and `.header-language-list`.

## 3. Semantic DOM, Component Naming & JS Splitting

- **Zero Tailwind in Pug & Anti-Collision**: `.pug` MUST contain 100% semantic classes (put all `@apply` in `.sass`). NEVER name semantic classes identically to Tailwind utilities/plugins (`.prose`, `.shadow`, `.space-y-*`, `.flex`, `.grid`, `.items-*`, `.text-center`). Prefer concise names (`.header-actions`, `.header-phone` over `.site-header__phone-label`).
- **4-Tier Hierarchy (Full Sections Only)**: Use `section.section-[name]` ➔ `.block-[name]` (`.block-header`, `.block-content`, `.block-list`) ➔ `a.item-[short].group` ➔ `.sub-item-[name]` (`.sub-item-thumb`, `.sub-item-body`, `.sub-item-title`, `.sub-item-action`) **only when building a full page section**. Keep `item-[short]` concise (e.g., `.item-category`, `.item-news` — NEVER `.item-home-category-card`).
- **Standalone / Reusable Cards (`common/Card.sass` + `mixin.pug`)**: For a standalone or reusable card (not a full section), use concise 2-tier naming (e.g., `a.category-card.group` ➔ `.card-thumb`, `.card-body`, `.card-title`, or `a.item-[short].group` ➔ `.sub-item-*` matching `Card.sass`) without artificial `section-*` / `block-*` wrappers. Put reusable Card Pug as a `mixin` in `src/components/mixin.pug` (no standalone `.pug` in `common/`).
- **Global Typography, Buttons & CMS**: Preserve `common/Title.sass` (`.block-header`/`.block-title` + `.text-center`/`.is-light`, `.subtitle`, `.title-heading`, `.desc`), `common/Button.sass`, and `src/components/mixin.pug` (`+BtnOption`, `+BtnSwiper`, `+Pagination`, `+FormGroup`, `+PugImg`). CMS/WYSIWYG content MUST use `.prose` (`tailwind.config.js:L318-L394`).
- **Dummy Links (`lenis-setup.js`)**: Use `href="#"` or `href="javascript:void(0)"`. **BANNED**: `href="#!"` (breaks `document.querySelector('#!')` in `lenis-setup.js`).
- **Responsive Swiper Nav**: Desktop (`@screen xl`, >=1200px) follows Figma coordinates; Mobile (<1200px) MUST be `@apply static mt-base flex-center gap-3 w-full` below the slide.
- **JS Splitting**: Keep simple toggles/tabs/handlers in `main.js`; isolate ONLY complex/heavy logic into `src/js/modules/{feature}.js`. Ask user before inventing new JS/UI structures.
