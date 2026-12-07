---
name: figma-strict-clone
description: Master skill (SOLE AUTHORITY in Suocer-Pug) enforcing Cache-First Figma extraction (npm run figma), CLI scaffolding (npm run figma:scaffold), and token-saving diff/QA into Pug + SASS + Tailwind. Overrides generic figma-design-to-code MCP workflows.
---

# Figma Strict Clone Protocol (Cache-First & Token-Optimized)

> 🔴 **SOLE FIGMA AUTHORITY**: Overrides global `figma-design-to-code`. All general coding/styling rules live in `AGENTS.md` (SSOT) — this skill defines the **Figma extraction, mapping, and verification workflow** only.

## 1. Intake & Clarification Gate
- Parse `fileKey` and `nodeId` from the Figma URL (`https://figma.com/design/:fileKey/:title?node-id=:nodeId`).
- **Missing Node ID or Multiple Variants**: If ambiguous (Desktop vs Mobile, Dark vs Light, Hover state), **STOP and ask the user immediately**.
- **Motion & Comments (Cache-First)**: Read `## 4. Motion Context` and `## 5. Figma Comments` from `.cache/figma/<cacheKey>/compact-spec.md`. Only call `figma_figma` MCP `get_comments({ fileKey, nodeId })` **ONCE** if absent and user mentions comments/variants.
- **Upfront 6-Phase Checklist**: Before coding, output a brief 6-step checklist in chat:
  1. `npm run figma "<URL-or-nodeId>"` (Cache-First spec & asset sync)
  2. `npm run codegen:section -- --module={Page} --section={Page}{Section} --page={page}.pug --pattern=<hero|card-grid|split-content|swiper-section|tabs|accordion|auto>` (or `npm run codegen:page -- --spec=<blueprint.json>`)
  3. Semantic Pug (4-Tier Full Sections / 2-Tier Standalone Cards) + Declarative GSAP (`data-gsap-layout`)
  4. Mobile-First SASS (`tailwind-suocer/SKILL.md` Tiers 1 ➔ 3)
  5. `npm run diff:auto` + `npm run qa:responsive -- --selector=".section-..."`
  6. `npm run verify` + `npm run handover:stub`

## 2. Cache-First Extraction & Section Loop (`npm run figma`)
- **Full-Page / Multi-Section Frame**:
  1. Run `npm run figma:split "<Figma-URL>"` to extract top-level child section `node-id`s (or `npm run ai:group <cacheKey>`).
  2. Write `plan.md` mapping each section to semantic `{Page}{Section}` PascalCase (`HomeBanner`, `HomeIntro`, `HomeProducts` — NEVER `Section 1/2` or unprefixed `Banner`) under `src/components/modules/{Page}/{Page}{Section}/`, and wait for user approval.
  3. Execute **1 Section per cycle**:
     `npm run figma "<section>" -- --section={Page}{Section}` ➔ `npm run figma:scaffold -- --module={Page} --section={Page}{Section} --page={page}.pug` ➔ code Pug/SASS/JS ➔ `npm run verify` ➔ `npm run diff:auto` & `npm run qa:responsive -- --selector=".section-..."` ➔ update `plan.md` (`[x]`) & `HANDOVER.md` ➔ **STOP and report**.
- **Single Section Extraction Cases**:
  - **Case A — `⚡ FIGMA CACHE HIT` (Exit 0)**: Read `.cache/figma/<cacheKey>/compact-spec.md` directly. `diff/figma-mockup.png` and `src/assets/img/figma/*` are already synced. **0 MCP calls allowed.**
  - **Case B — Cache Miss + Local Desktop MCP `:3845` Online (Exit 0)**: Auto-fetched & cached by CLI. Read `.cache/figma/<cacheKey>/compact-spec.md`.
  - **Case C — Cache Miss + Local MCP Offline (Exit 2 — Cloud MCP Fallback)**: Call `figma_figma` MCP `get_design_context` **ONCE** (`excludeScreenshot: true`, `skillNames: "figma-design-to-code"`) + `get_screenshot` **ONCE** (save to `diff/figma-mockup.png`), save JSX to `cli/inputs/developer-code.jsx`, and immediately lock cache via `npm run figma:save "<URL>"`.

## 3. Figma-Specific Mapping Rules (Zero Hallucination)
- **Assets & SVG Icons Pre-Fetch (Section-Based Semantic Naming)**: All linked images/SVGs are auto-downloaded under `src/assets/img/figma/<section-kebab>/<semantic-name>.<ext>` (e.g. `figma/home-banner/hero-bg.png`, `figma/home-banner/icon-arrow.svg`). **BANNED**: hash filenames (`7f12ea13...png`) or pure numeric names (`1.png`, `57381-1869.png`). If Figma MCP returns a generic/hash name, rename it to a descriptive `kebab-case` role name inside the section subfolder before referencing `+PugImg("figma/<section-kebab>/<name>.<ext>")`. Render Figma SVG icons via `class="img-ratio ratio:pt-[H_W]"` + `+PugImg("figma/...")` (`img { @apply object-contain }`). **NEVER** substitute `+MaterialIcon` or FontAwesome unless `compact-spec.md` explicitly declares `Material_Symbols_Outlined` / FontAwesome.
- **Figma Layer Special Tags**:
  - `@ignore`: Skip layer (`//- @ignore: coded manually`).
  - `@swiper`: Use `.swiper-column-auto(data-id-swiper="...")` with `N+1` loop slides (`- for (let i = 0; i < N + 1; i++)`).
  - `@marquee`: Use `.marquee(data-marquee-options='{"speed": 2, "res": {"md": 2, "lg": 3}}')` > `.marquee-viewport` > `.marquee-container` > `.marquee-slide`.
  - `@prompt <instructions>`: Follow embedded layer instructions.
- **Figma `px` ➔ Suocer-Pug Tailwind Mapping**:
  - **Spacing (`1..240px`)**: Divide `px / 4` (`24px` ➔ `p-6`/`gap-6`, `16px` ➔ `p-4`, `40px` ➔ `h-10`, `100px` ➔ `h-25`, `5px` ➔ `sq-1.25`). Round odd numbers (>5px) up to nearest even number or token.
  - **Radius (`1..20` × 4px)**: `rounded-1` (4px), `rounded-2` (8px), `rounded-3` (12px).
  - **Typography & Icons**: Text ➔ `.heading-72`, `.heading-1`..`.heading-7`, `.body-0`..`.body-5`; Icon spans ➔ `.title-14`..`.title-64`.
  - **`> 240px` / `max-w-*` / Responsive Overrides**: Always prefix with `rem:` (`rem:max-w-[800px]`, `xl:rem:gap-[40px]`, `lg:rem:mt-[30px]`).
  - **Colors**: Check `src/components/tailwind/styles-variants.sass` & `tailwind.config.js`; declare missing Figma colors as CSS variables there instead of hardcoding hex (`#...`) in component SASS.
  - **Shared UI Reuse**: Buttons ➔ `+BtnOption` / `+BtnSwiper` (`Button.sass`); Tabs/Filters ➔ `.filter-dropdown.gsap-tabs-filter` or `.gsap-tabs-wrapper > ul.tab-triggers` (`styles-components.sass`, keep `.block-header` `z-30` above `.tab-contents` `z-10`, never put `data-gsap="fade-up"` on `.filter-dropdown`); Cards ➔ `Card.sass` + mixin in `src/components/mixin.pug`.
  - **Zero Extra Decorative DOM**: NEVER convert Figma `Overlay`, `Gradient`, `Line`, `Divider`, or `Separator` layers into extra Pug `div`/`span` tags — use `&::before`/`&::after` (`absolute-full pointer-events-none`) for overlays and single-side `border` (`&:not(:last-child)` / `divide-*`) or `&::before`/`&::after` for divider lines.
  - **Reuse `.zoom-img` & Ban `group-hover:`**: Attach `.zoom-img` (`_core/animation.sass:L1-L8`) without rewriting zoom CSS; write `.group` hover styles as explicit `.group:hover &, &:hover` blocks (never `group-hover:*`).
  - **Small Clustered `@apply` & Unified `@screen`**: Split `@apply` into short concern-grouped lines (`<= 5–6` utilities/line) and consolidate all overrides for each screen into **1 unified `@screen <bp>` block per section** (never scatter `@screen` piecemeal inside child selectors).

## 4. Visual Diff & Responsive Verification Gate
1. Run `npm run verify` (`lint:ui` + `node --check` + `esbuild` build).
2. Run `npm run diff:auto` and read `diff/ai-diff-notes.md` + `.cache/diff/last-diff.json` (target mismatch `<= 1.0%`). Only inspect `diff/diff.png` if `[Gemini Free Fallback]` occurs.
3. Run `npm run qa:responsive -- --selector=".section-..."` and read `.cache/qa/report.md` to verify 375/768/1024/1920 viewports.
4. Run `npm run handover:stub` and update `HANDOVER.md` (< 60 lines).
