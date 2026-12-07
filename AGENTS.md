# Agent Guide for source-esbuild (Core SSOT)

> **Modular Rules**: This file holds only always-on core invariants. Load the matching `.agent/skills/*/SKILL.md` on demand when working in that domain.

## Build & CLI Commands

- **Dev / Build**: `npm start` / `npm run serve` (`:7979`), `npm run dev`, `npm run build`, `npm run pages`, `npm run build:font` / `font`, `npm run deploy` (FTP).
- **Scaffolding & Woo**: `npm run cli`, `createFile`, `createComponent`, `deleteFile`, `deleteComponent`; `npm run woo:on|off` (default OFF), `woo:js:on|off`, `woo:clean|restore`.
- **Tokens & Context**: `npm run import-colors`, `import-figma-colors`, `convert-fonts`, `setup:tokens`, `context:index` (`tokens:index`, `api:index`, `page:map`, `assets:index`).
- **Figma, BE & QA**: `npm run check-mcp`, `npm run figma "<URL>"` (`figma:save`, `figma:split`, `figma:to-blueprint`, `codegen:section`, `codegen:page`), `npm run diff:auto`, `qa:responsive`, `qa:html`, `assets:audit`, `pug:html`, `be:map`, `sync:diff-be`, `deploy:be`, `deploy:all`, `lint:ui` (`lint:ui:fix`), `npm run verify`.

## Architecture & Stack Purity

- **Stack**: `esbuild.js` + `Pug` + indented `.sass` + `Tailwind CSS v3` (`tailwind.config.js`) + `Vanilla JS / jQuery`.
- **Paths**: `src/components/` (`_core/`, `_global/`, `_tailwind/`, `common/`, `modules/{Page}/{Page}{Section}/`), `src/js/main.js`, `src/pages/{page}.pug`, `dist/`, `HANDOVER.md`, `.agent/hooks.json`.
- **ABSOLUTE BAN**: NEVER introduce React, Next.js, Vue, Svelte, JSX/TSX, TypeScript, Webpack/Vite, or standalone `index.html` folders (`demo-animation-figma` is deprecated).
- **Code Style**: ES6+ (`async`/`await`) + jQuery compat; Tabs (`\t`) indentation in Pug/SASS/JS/JSON; Concentric CSS via PostCSS; `logBeautiful()` for CLI logs; keep `lastSuccessfulBuild` & `config-ftp.json` intact.

## Context Engineering, Gates & Protocols

- **Progressive Disclosure & Cache**: Read the matching section in `.agent/CONTEXT.md` and `.cache/context/*.md` (`tokens-index.md`, `api-index.md`, `page-map.md`, `assets-index.md`) instead of raw API/MCP payloads or 975-line `tailwind.config.js`.
- **Do Not Read (Token-Saving Exclusions)**: Skip `dist/`, `.cache/`, `.agent/cache/`, `plugins/`, `src/assets/`, `cli/templates/`, `cli/inputs/`, `diff/`, `src/js/woocommerce/` (when `woocommerce: false`), `esbuild.js` (2,197 lines), and `README.MD` unless the task directly modifies build/deploy, plugins, or WooCommerce.
- **Plan & Handover**: For tasks touching `>= 3` files or shared architecture, write `plan.md` and wait for approval. Execute `TASK_PROMPT.md` sequentially (Scope ➔ Pug ➔ SASS ➔ JS ➔ QA), or skip reading it if `HANDOVER.md` marks it unchanged/idle.
- **Verification Gate**: Always run `npm run verify` (enforces `.agent/scripts/lint_ui_rules.py` Rules 1–27 + `node --check` + `esbuild`); update `HANDOVER.md` via `npm run handover:stub` / `.agent/handoff-template.md`.
- **MCP Failure & Loop Prevention**: On MCP failure, retry at most once then abort with exact tool & error (never fabricate Figma data). Never read the same file/section or call the same MCP tool with identical params > 2x in a row.

## Always-On UI & Code Guardrails

1. **Zero Tailwind in Pug & Anti-Collision**: `.pug` MUST use 100% semantic classes (all `@apply` in `.sass`); never name classes `.prose`, `.shadow`, `.space-y-*`, `.flex`, `.grid`, `.items-*`, `.text-center`.
2. **Concise Naming (Section vs Card)**: Full sections use 4-tier BEM (`section.section-[name]` ➔ `.block-*` ➔ `a.item-[short].group` ➔ `.sub-item-*`; keep `item-[short]` concise like `.item-category`). Standalone/reusable cards use 2-tier concise naming (`a.category-card.group` or mixin in `src/components/mixin.pug`).
3. **Minimal Semantic DOM & Safe Links**: BANNED: empty decorative `div`/`span` (`.overlay`, `.line`, `.divider`, `.separator` — use `&::before`/`&::after` or `border`) and `href="#!"` (use `href="#"` or `href="javascript:void(0)"` so `lenis-setup.js` doesn't break).
4. **Reuse Core Assets First**: Reuse `Title.sass`, `Button.sass`, `Card.sass`, `mixin.pug`, `.prose`, `.zoom-img` (no `group-hover:*`), Tier 1 tokens (`.heading-*`, `.body-*`, `.title-*` icons-only, `.gap-base`, `.section-p*-*`), `rem:` overrides, and native JS helpers.

## On-Demand Skill Index

| Domain / Task | Load Before Editing |
| :--- | :--- |
| **SASS, Tailwind Tiers, `@screen`, Layout & Mixins** | `.agent/skills/tailwind-suocer/SKILL.md` |
| **DOM/BEM Rules, Mixins, Swiper/Embla/Lenis & JS Splitting** | `.agent/skills/core-helpers/SKILL.md` |
| **Declarative GSAP, Tabs (`initGsapTabs`) & Parallax** | `.agent/skills/gsap-patterns/SKILL.md` |
| **Figma Extraction (`npm run figma`), Codegen & Mapping** | `.agent/skills/figma-strict-clone/SKILL.md` |
| **Visual Pixelmatch Diff (`diff:auto`) & Responsive QA** | `.agent/skills/pixel-perfect/SKILL.md` |
| **WordPress BE Sync (`../BE`) & FTP Deploy** | `.agent/skills/fe-be-ftp-sync/SKILL.md` |
| **Local BrowserSync `:7979` & Production Deploy** | `.agent/skills/dev-deploy/SKILL.md` |
| **Git Commits, Sync & Safe Rollback** | `.agent/skills/git-workflow/SKILL.md` |
