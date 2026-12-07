---
name: dev-deploy
description: Local BrowserSync preview server on port 7979 (npm start / npm run serve) and production build or FTP deployment (npm run build / npm run deploy).
---

# Dev Preview & Production FTP Deploy

## Local Dev Server (BrowserSync `:7979`)
- `npm start` or `npm run serve` — Start BrowserSync live-reload server at `http://localhost:7979` (auto-reloads on Pug, SASS, JS changes).
- `npm run dev` — Development build with watch mode.

## Production Build & FTP Deployment
- `npm run build` — Full production build (minified CSS/JS into `dist/`).
- `npm run pages` — Build page-specific bundles only.
- `npm run deploy` — Production build + auto-upload via FTP (`config-ftp.json`, tracked via `lastSuccessfulBuild`).
