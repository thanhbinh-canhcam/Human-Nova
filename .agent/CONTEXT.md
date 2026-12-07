# CONTEXT.md — Workspace Area Map

> Read the matching section before editing `src/components/*` or `src/js/`. Rules live in `AGENTS.md`.
> **Token-Saving Indexes (`npm run context:index`)**: Read `.cache/context/{tokens-index,api-index,page-map,assets-index}.md` before opening `tailwind.config.js`, `mixin.pug`, or `src/assets/`.

## 1. `src/components/common/`
- `Button.sass` — Base button variants (`+BtnOption` / `+BtnSwiper` in `mixin.pug`).
- `Card.sass` — Card classes (`a.card`, `a.item-card.group` > `.sub-item-thumb.zoom-img` + `.sub-item-body` > `.sub-item-title`, `.sub-item-desc`, `.sub-item-action` > `.sub-item-icon`).
- `Title.sass` — Section header (`.block-header` / `.block-title`, `.text-center`, `.is-light`, `.subtitle`, `.title-heading`, `.desc`).
- `Toast.sass` — Toast styles (paired with `src/js/modules/toast.js`).

## 2. `src/components/global/`
- `Header/`, `Footer/`, `Breadcrumb/`, `PageBanner/` — Site-wide layout chrome.
- `Sidebar/` (`initSidebar()`), `DropFilter/` (`initDropFilter()`), `FormPoup/` (`initPopup()` + `form.js`), `BtnCta/` — Shared UI widgets.

## 3. `src/components/modules/`
- Structure: `modules/{Module}/{Module}{Purpose}/{Module}{Purpose}.{pug|sass}` (PascalCase, e.g. `HomeBanner`).
- Scaffold via `npm run figma:scaffold` or `npm run createComponent`.
- QA after Figma slice: `npm run diff:auto` (`diff/ai-diff-notes.md`) and `npm run qa:responsive -- --selector=".section-..."` (`.cache/qa/report.md`).

## 4. `src/js/`
- `main.js` — App entry point; initializes global & module behaviors.
- `helper.js` — Accordion (`.wrap-item-toggle`, `[data-toggle-layout]`), `data-height-options`, `data-bg-options`, `stickElementToEdge()`, `clickScrollToDiv()`, `menuSpy()`, `[data-countup-options]`, `buttonToTop()`.
- `component-ui.js` — `initPopup()`, `initDropFilter()`, `initSidebar()`, `toggleBtnLoading()`.
- `animations.js` + `LibrayJS/gsap-init.js` — Declarative GSAP (`data-gsap-layout`, `split-chars`, `split-words`, `fade-up`, `data-gsap-stagger`, `.img-parallax*`).
- `LibrayJS/swiper.js` — `.swiper-column-auto` (+ `.swiper-loop`, `.autoplay`, `.auto-height`, `.progressbar`), `.swiper-featured-center`, `initHistorySlider`, `.section-banner-video`, `.product-slider-*`, `data-id-swiper`.
- `LibrayJS/` — `embla.js` (`emblaInit(options, selector)`), `marquee.js`, `lenis-setup.js`, `lazy-fancybox.js`, `aos.js`, `tooltip.js`, `gumshoe-init.js`, `paralax.js`.
- `modules/` — `lazyload.js` (`lozad`), `form.js`, `toast.js`, `wrapHtml.js`. Create custom slider JS in `src/js/modules/{name}.js` & import in `main.js`.

## 5. Do Not Read (Context & Token Exclusion Map)
- **Generated / Cache**: `dist/`, `.cache/`, `.agent/cache/`, `diff/`, `graphify-out/`
- **Vendor / Static**: `plugins/`, `src/assets/` (use `.cache/context/assets-index.md`)
- **Large Files**: `tailwind.config.js` (use `.cache/context/tokens-index.md`), `src/components/mixin.pug` (use `.cache/context/api-index.md`), `esbuild.js` (only when editing build/deploy)
- **Inactive / Reference**: `cli/templates/`, `cli/inputs/`, `src/js/woocommerce/` (when `woocommerce: false`), `README.MD`
