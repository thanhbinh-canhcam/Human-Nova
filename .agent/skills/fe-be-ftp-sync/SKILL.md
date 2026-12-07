---
name: fe-be-ftp-sync
description: Global dual FE (Pug/SASS/JS) + BE (WordPress PHP in ../BE) synchronization and FTP deployment workflow for multi-project use. Trigger whenever editing Pug/UI structure or JS/CSS in a workspace that has a sibling ../BE WordPress theme.
---

# FE ↔ BE Sync & FTP Deployment Skill (Global)

> **Purpose**: Reusable across any `source-pug` / `esbuild` FE + WordPress `../BE` project. Whenever a sibling `../BE` directory exists alongside `FE/`, keep WordPress PHP templates synchronized with Pug/SASS/JS changes and handle FTP deployment safely.

## 1. Pre-Edit Sync & PHP Check (Mandatory Before Editing BE)

Before editing any PHP file in `../BE`, always check hosting PHP config and pull the latest BE code from hosting first:
- **Check hosting PHP config**: `npm run be:php-check -- --url https://your-domain.com` (once cached in `.cache/be/config.json`, subsequent runs only need `npm run be:php-check`).
- **Pull latest BE code**: `npm run be:pull` (supports `--dry-run`, `--file <relPath>`, `--force`; protects dirty local files and backs up overwritten files to `.cache/be/backups/`).
- **Combined prep**: `npm run be:prep` runs `be:php-check` + `be:pull` sequentially.

## 2. Detection & Mapping

Before editing any UI/JS in `FE/`, check if `../BE` exists (`Test-Path ..\BE`). If it does not exist, skip this skill. If it exists, map the target `FE` component to its `BE` counterpart:

| FE Source (`FE/src/components/...`) | BE Target (`../BE/...`) |
| :--- | :--- |
| `global/Header/Header.pug` | `../BE/header.php` |
| `global/Footer/Footer.pug` | `../BE/footer.php` |
| `modules/{Module}/{Section}/{Section}.pug` | `../BE/template-parts/{module}/section-*.php` |
| `mixin.pug` (`+Card*`) | `../BE/template-parts/cards/*.php` |
| `pages/{page}.pug` | `../BE/templates/template-*.php`, `archive-*.php`, or `single-*.php` |

If `cli/scripts/syncBeFtp.js` exists in the project, run `npm run be:map -- <ComponentOrPugName>` to locate the exact `.php` file(s).

## 2. Dual-Edit Rules (FE + BE)

1. **DOM / Class / Attribute Parity**: Whenever you add, rename, or remove HTML wrappers, semantic classes, or `data-*` attributes in `.pug` (or change JS selectors in `src/js/`), search `../BE/` for the matching template and update its HTML/classes to match.
2. **Preserve PHP & ACF Logic**: Never delete or break WordPress hooks, `WP_Query` loops, `get_field()` / `get_sub_field()` / `have_rows()`, escaping (`esc_html`, `esc_url`, `esc_attr`), or CF7 shortcodes (`do_shortcode`). Only update the surrounding HTML/class structure.
3. **Plan Gate**: If total modified files across `FE/` + `BE/` are `>= 3` for a new feature or refactor, present `plan.md` first (unless fixing an immediate bug requested by the user).

## 3. Verification Gate

1. **FE**: Run `node --check` on any modified `.js` file and `npm run build` in `FE/`.
2. **BE**: If `php` CLI is available, run `php -l <modified-file.php>` to verify zero PHP syntax errors.

## 4. FTP Deployment (`config-ftp.json`)

- **Secrets Safety**: **NEVER** read, print, or dump `config-ftp.json` or `.env` contents.
- **FE Assets (`dist/`)**: Run `npm run deploy` (`node esbuild.js deploy`) in `FE/` when the user asks to deploy or confirms pushing built CSS/JS/fonts/images to the WordPress theme's assets folder.
- **BE PHP Files (`../BE/*.php`)**: `npm run deploy` in `FE/` only uploads `FE/dist/`, not `../BE/*.php`.
 	- **If `deploy:be` / `cli/scripts/syncBeFtp.js` exists in the project** (`deploy:be` automatically runs `php -l` syntax gate before FTP upload):
  		- Preview single file: `npm run deploy:be -- --dry-run --file <relPath>`
  		- Preview all Git-changed `.php` files: `npm run deploy:be -- --dry-run --changed`
  		- Upload BE only: `npm run deploy:be -- --file <relPath>` or `npm run deploy:be -- --changed`
  		- Upload FE + BE together: `npm run deploy:all`
 	- **If the project does not have `syncBeFtp.js` yet**:
  		- Remind the user to upload the modified `.php` file(s) via VS Code SFTP/FTP (`uploadOnSave`) or offer to add `cli/scripts/syncBeFtp.js` using `basic-ftp` + `config-ftp.json` (`deployment.basePath`).
