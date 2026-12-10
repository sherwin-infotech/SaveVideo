# Deployment & CI/CD Reference

## 1. Hosting Architecture

SaveVideo is split into two independently deployable packages:

| Package | Recommended Host | Reason |
|---|---|---|
| `frontend/` | **Vercel** | Outputs static + SSR-prerendered HTML (`frontend/dist/`), `404.html`, and `sitemap.xml`. |
| `backend/` | **Render / Railway / Fly.io / VPS** | Requires `yt-dlp` & `ffmpeg-static` binaries, local temp disk staging (`TemporaryAssetManager`), in-memory single-use download tokens, and streaming responses (not suited for stateless serverless functions). |

## 2. Vercel Deployment (`frontend/`)

1. Import the GitHub repository into Vercel.
2. Set **Root Directory** to `frontend`.
3. **Build Command**: `npm run build`
4. **Output Directory**: `dist`
5. Add Environment Variable in Vercel:
   - `VITE_API_BASE_URL` = `https://your-backend-domain.com`
6. On the backend host, set `CORS_ORIGIN` to include your Vercel production & preview URLs (comma-separated).
7. `frontend/vercel.json` is included for `trailingSlash: true` and security headers so prerendered routes (`/instagram-reel-downloader/`, etc.) and `404.html` resolve cleanly.

## 3. GitHub Actions CI (`.github/workflows/ci.yml`)

Runs automatically on every `push` to `main` and every `pull_request` targeting `main`:

1. **`backend` job**: installs dependencies (`npm --prefix backend ci`), runs TypeScript lint (`tsc --noEmit`), compiles (`tsc -p tsconfig.json`), and executes Vitest (`vitest run`).
2. **`frontend` job**: installs dependencies (`npm --prefix frontend ci`), runs TypeScript lint (`tsc -b --noEmit`), builds & prerenders (`npm run build`), and executes Vitest (`vitest run`).
3. **`e2e` job** (`needs: [backend, frontend]`): installs Playwright Chromium and runs `npm --prefix frontend run test:e2e` against both live servers, uploading `playwright-report/` if any check fails.
