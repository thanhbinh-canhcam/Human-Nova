---
name: tailwind-suocer
description: Unified Tailwind CSS v3 fluid utilities (setVw-*, rem:, ratio:pt-*), 14 transition curves, SASS unit functions, and unified @screen responsive separation in Suocer-Pug.
---

# Tailwind CSS v3, Fluid Sizing & Responsive (@screen)

> **Cache-First Lookup**: Read `.cache/context/tokens-index.md` (`npm run tokens:index`) for all active color, `.heading-*`, `.body-*`, `.title-*`, and spacing tokens instead of opening `tailwind.config.js`.

## 1. Styling Hierarchy (Tier 1 ➔ Tier 3) & Custom Fluid Utilities

Inspect `tokens-index.md` / `tailwind.config.js` and `src/components/tailwind/styles-variants.sass` (`$colors-primary`, `$colors-secondary`) before authoring styles:

1. **Tier 1 (Config Tokens — Highest Priority)**:
   - **Typography (Text ONLY)**: `.heading-72`, `.heading-1`..`.heading-7`, `.body-0`..`.body-5`. Never compose ad-hoc `font-size`/`font-weight` when a token matches.
   - **Icons ONLY**: `.title-14`..`.title-64` strictly for icon fonts/spans — NEVER for text/headings.
   - **Spacing & Gaps**: `.section-p{''|y|x|t|b|l|r}-{100|80|60}`, `.section-m*-{100|80|60}`, `.p-base`, `.py-base`, `.px-base`, `.pt-base`, `.pb-base`, `.pl-base`, `.pr-base` (and `m-` equivalents), `.gap-base`, `.gap-x-base`, `.gap-y-base`. For **Gap > 30px**, prioritize `.gap-base` (add `lg:gap-12` / `xl:gap-16` only for extra-wide desktop spreads).
   - **Static scale (`1..240px`)**: Divide Figma `px` by `4` (`h-25` = 100px, `p-6` = 24px, `gap-4` = 16px, `sq-8` = 32px), `rounded-1..20`.
   - **Flex Helpers**: `.flex-center`, `.flex-x-center`, `.flex-y-center`, `.flex-column`, `.flex-column-center`, `.flex-column-y-center`, `.flex-between-row`, `.flex-between-column`, `.flex-between-center-row`, `.flex-between-center-column`, `.flex-wrap-center`, `.flex-column-wrap-center`.
   - **Position & Square**: `.absolute-center`, `.absolute-x-center`, `.absolute-y-center`, `.absolute-full`, `sq-{n}`, `.container-fluid`, `.overflow-overlay`, `.filter-white`.
2. **Tier 2 (`rem:` / `calc(...rem)`)**: For non-preset values (1px borders, fixed SVG/coords). Responsive overrides (`md:`, `lg:`, `xl:`, `2xl:`) MUST use `rem:` (`lg:rem:mt-[30px]`, `xl:rem:gap-[40px]`). **BANNED**: bare `px` after breakpoints (`lg:mt-[30px]`).
3. **Tier 3 (`setVw-{prop}-[min/max]`)**: Smooth `768px -> 1920px` monotonic scaling instead of chaining multiple media queries (`setVw-h-[320/560]`, `setVw-p-[20/48]`).
4. **Even Number Rule**: Round odd Figma dimensions/spacings UP to the nearest even number (e.g., `37px` ➔ `38px` or nearest token).

| Utility Syntax | Example | Purpose |
| :--- | :--- | :--- |
| `setVw-{prop}-[min/max]` | `@apply setVw-h-[320/560] setVw-p-[20/48]` | Smooth scaling for `w, h, size, p, px, py, m, mt, mb, gap, rounded, text, top, left` |
| `rem:{utility}-[{N}px]` | `@apply rem:mt-[34px] rem:max-w-[800px] lg:rem:gap-[44px]` | Fluid `calc((px / 19.2) * var(--vw, 1vw))` (**MANDATORY** for `min/max-w/h-[Npx]` & breakpoint overrides) |
| `ratio:pt-[{H}_{W}]` | `class="img-ratio ratio:pt-[240_380]"` | Aspect-ratio padding-top `(H / W) * 100%` |

- **SASS Mixins (`src/components/_core/_mixins.sass`)**:
  - Units: `strip-unit($n)`, `r($size)` / `rr($size)` (`calc((size / 19.2) * var(--vw, 1vw))`), `re($size)`, `setVw($min, $max)`, `setClamp($min, $max)`, `=setVw($prop, $min, $max)`.
  - Effects: `=hover-line`, `=menuUnderLine`, `=hover-underline`, `=line($n)` (prefer `@apply line-clamp-*`), `=scroll(...)`, `=header-Dropmenu`, `=LanguageVertical`, `=HeaderLanguage`, `=language-Drop`, `+move-twice-gg` / `+move-twice-fa`.

## 2. Transition & Cubic-Bezier Tokens (No `transition-all duration-300`)

- **Duration (`100..1000`, step `100ms`)**: `.transition-{N}` / `.ease-{N}`, `.ease-in-out-{N}`, `.linear-{N}`, `.td-{N}`.
- **14 Named Curves (`300ms`)**: `.transition-smooth`, `.transition-snappy`, `.transition-back-out`, `.transition-elastic-out`, `.transition-back-in`, `.transition-{in|out|in-out}-{quad|cubic|quart}`.

| UI Context | Recommended Token | Reason |
| :--- | :--- | :--- |
| Card, dropdown, accordion, general hover | `.transition-smooth` | `0.4, 0, 0.2, 1` material ease mượt |
| Button, tab trigger, nav link, action arrow | `.transition-snappy` / `.transition-out-cubic` | Khởi tốc nhanh, phản hồi click/hover tức thì |
| Hiệu ứng phức tạp, chuyển cảnh đa bước | `.transition-in-out-cubic` / `.transition-in-out-quart` | Tăng/giảm tốc mượt rõ nét cho motion phức tạp |
| Popup modal, badge, floating icon | `.transition-back-out` / `.transition-elastic-out` | Hiệu ứng overshoot/elastic nổi khối (đóng modal: `.transition-back-in`) |
| Overlay, backdrop, hero image/reveal chậm | `.ease-in-out-500` / `.ease-in-out-400` | Fade/scale êm, không gắt |
| Progress bar, ticker, spinner, rotate đều | `.linear-300` / `.linear-500` | Vận tốc tuyến tính đồng đều |

## 3. Clustered `@apply`, Hover, Layout & Unified `@screen`

- **Small Clustered `@apply`**: Split utilities into short concern-grouped lines (`<= 5–6` tokens/line): Layout/Position ➔ Sizing/Spacing ➔ Visual/Border ➔ Typography/Color ➔ Transition. Never mash > 6–7 mixed properties or dump raw CSS (`position: relative`, `font-size: r(60)`, `margin-left: auto`) when `@apply` tokens apply.
- **BANNED `group-hover:` & `.zoom-img` Duplication**: Always write explicit `.group:hover &, &:hover` (`_core/animation.sass:L5-L8`); attach `.zoom-img` in Pug without rewriting zoom CSS.
- **Aspect Ratio & Media (`+PugImg`)**: In Pug, ALWAYS use `class="img-ratio ratio:pt-[{H}_{W}]"` (never `.ratio:pt-[...]` dot shorthand) with `+PugImg(...)`. `.img-ratio` already handles `overflow: hidden`, `height: 0`, and absolute cover `img` — never write manual `aspect-ratio` or `padding-top` rules.
- **3-Case Layout & 12-Column Grid**:
  1. **Equal-Width Columns**: Tailwind CSS Grid (`@apply grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-base`).
  2. **12-Column Grid (`src/components/_core/_column.sass`)**: `.row` + `.col-{bp}-{num}`; control gutter via `--gutter-x` (`.row.gutter-60`, `.row[class="[--gutter-x:...]"]`, or `--gutter-x: #{r(45)}` under `@screen xl`). **BANNED**: `:first-child { pl-0 }` / `:last-child { pr-0 }`.
  3. **Asymmetric / Custom Splits**: MUST use `%` calc (`@apply w-full xl:w-[calc(840/1600*100%)]`). **BANNED**: `w-[840px]`, `rem:w-[840px]`, `lg:w-[450px]` on layout columns (exceptions: small icons, avatars, `sq-*`).
- **Breakpoints**: `xs` 320px · `sm` 576px · `md` 768px · `lg` 1024px · `xl` 1200px · `2xl` 1440px.
- **Unified `@screen` Block Per Breakpoint (Root-Level Only)**: Place **1 unified `@screen <bp>` block per section/component at root level** (below Mobile-First base rules — NEVER nested inside child selectors or scattered piecemeal). Use `@screen` ONLY for genuine structural shifts (`flex-column` ➔ `flex-row`, `grid` ➔ `absolute`, `%` splits), never for numeric step-scaling.

```sass
.section-split
	.block-split
		@apply flex-column gap-base
	.col-left, .col-right
		@apply w-full
	@screen xl
		.block-split
			@apply flex-between-row
		.col-left
			@apply w-[calc(840/1600*100%)]
		.col-right
			@apply w-[calc(720/1600*100%)]
```
