---
name: pixel-perfect
description: Token-first visual diffing (npm run diff:auto), 4-viewport responsive QA (npm run qa:responsive), and fallback Chrome DevTools overlay tweaking.
---

# Pixel Perfect & Responsive QA Workflow Skill

## 1. Automated Pixelmatch + AI Diff Gate (Step 1 — Zero Vision Tokens)

After building (`npm run build` / `npm run verify`) with `diff/figma-mockup.png` synced by `npm run figma`:

```bash
npm run diff:auto
```

- `diff:auto` automatically launches headless Chrome/Edge at the Figma frame's dimensions, captures `diff/browser-screenshot.png`, runs `pixelmatch` (`diff/diff.png` + `.cache/diff/last-diff.json`), and invokes `npm run ai:diff` (`diff/ai-diff-notes.md`) when `GEMINI_API_KEY` is configured.
- **Vision-Token Gate**: Always read `.cache/diff/last-diff.json` and `diff/ai-diff-notes.md` **FIRST**. Never load `diff/*.png` directly into context unless `ai:diff` reports `[Gemini Free Fallback]` or the text notes are insufficient.

## 2. Automated 4-Viewport Responsive QA (Step 2 — Zero DevTools Loop)

Instead of manually calling Chrome DevTools MCP (`emulate` ➔ `evaluate_script` ➔ `take_screenshot` ➔ `read_file`) across 4 viewports:

```bash
npm run qa:responsive -- --selector=".section-your-name"
```

- Inspects `375x812`, `768x1024`, `1024x768`, and `1920x1080` in one headless pass.
- Auto-scrolls to `--selector`, forces lazy images (`lozad`), detects horizontal overflow (`scrollWidth > clientWidth`), off-center blocks (`centerX` delta), collapsed `.swiper`/`.img-ratio`, and console JS errors.
- Read `.cache/qa/report.md` (and `.cache/qa/report.json`) to apply SASS fixes directly.

## 3. Fallback: Live DevTools Overlay & CSS Tweaking (Only if Mismatch > 1.0% Persists)

Use Chrome DevTools MCP live tweaking **only** when text reports from Step 1 & Step 2 are insufficient to bring mismatch `<= 1.0%`:

1. **Inject 50% Figma Overlay** via `evaluate_script`:
   ```javascript
   (function(imgUrl) {
     let el = document.getElementById('pixel-perfect-overlay');
     if (!el) {
       el = document.createElement('img');
       el.id = 'pixel-perfect-overlay';
       document.body.appendChild(el);
     }
     el.src = imgUrl;
     el.style.cssText = 'position:absolute;top:0;left:50%;transform:translateX(-50%);opacity:0.5;z-index:999999;pointer-events:none;max-width:100%;';
   })('/diff/figma-mockup.png');
   ```
2. Test CSS adjustments in DevTools, then port validated rules back into `.sass` using Suocer-Pug tokens (`@apply`, `rem:`, `setVw-*`) and re-run `npm run diff:auto` + `npm run verify`.
