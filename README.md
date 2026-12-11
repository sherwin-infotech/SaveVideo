# SaveVideo — Free Video & Audio Downloader

SaveVideo is a modular, security-hardened media downloader platform with an independently deployable **React + Vite + Tailwind** frontend and **Node.js + Fastify + TypeScript** backend.

It runs at **https://savevideo.holyspace.live** and is a HolySpace project.

## Architecture

- `frontend/` — React 19, TypeScript (strict), Vite (SSR prerendered), Tailwind CSS, Lucide icons, Vitest, Playwright
- `backend/` — Node.js, TypeScript (strict), Fastify, Zod, Helmet, CORS, Rate Limiting, `youtube-dl-exec` / `ffmpeg-static`, Vitest

```mermaid
flowchart TD
    User["User Browser\n(http://localhost:5173)"]
    FE["Frontend (React + Vite)\nHomePage / LandingPage / DownloaderWorkspace"]
    API["Fastify API (http://127.0.0.1:4000)\nHelmet / CORS / RateLimit / Zod"]
    Guard["NetworkSecurityGuard & UrlValidator\nScheme / SSRF / DNS / Redirects / Ports"]
    Det["PlatformDetector & ProviderRegistry"]

    P1["DirectMediaProvider\n(MP4, WebM, Audio, Images, HLS/DASH)"]
    P2["OpenMediaProvider\n(Wikimedia, Internet Archive, Pexels)"]
    P3["YouTube, Instagram & TikTok Providers\n(ytDlpRunner + YouTubeAuthorizedProvider)"]
    P4["MockMediaProvider\n(Demo Samples)"]

    Assets["TemporaryAssetManager & DownloadDeliveryService\nSingle-Use Token + Range Streaming + TTL Cleanup"]

    User --> FE
    FE -->|POST /api/v1/media/inspect| API
    FE -->|POST /api/v1/media/jobs + poll| API
    FE -->|POST /api/v1/media/jobs/:id/cancel| API
    FE -->|GET /api/v1/media/download/:assetId| API

    API --> Guard --> Det
    Det --> P1
    Det --> P2
    Det --> P3
    Det --> P4

    P1 --> Assets
    P2 --> Assets
    P3 --> Assets
    P4 --> Assets
```

### Key Folders

- `backend/src/providers/` — Platform adapters (`directMediaProvider.ts`, `openMediaProvider.ts`, `youtubeDownloadProvider.ts`, `instagramDownloadProvider.ts`, `tiktokDownloadProvider.ts`, `mockMediaProvider.ts`, `parsers/`).
- `backend/src/services/` — Core pipeline (`urlValidator.ts`, `networkSecurityGuard.ts`, `platformDetector.ts`, `providerRegistry.ts`, `mediaMetadataService.ts`, `mediaProcessingService.ts`, `downloadJobService.ts`, `temporaryAssetManager.ts`, `downloadDeliveryService.ts`, `tempDirectorySweeper.ts`).
- `backend/src/routes/mediaRoutes.ts` — Versioned API endpoints (`/api/v1/health`, `/api/v1/media/providers`, `/api/v1/media/inspect`, `/api/v1/media/prepare`, `/api/v1/media/jobs`, `/api/v1/media/jobs/:jobId`, `/api/v1/media/jobs/:jobId/cancel`, `/api/v1/media/download/:assetId`).
- `frontend/src/components/downloader/DownloaderWorkspace.tsx` — Main URL input, format selector, preview, and download flow.
- `frontend/src/pages/` — `HomePage.tsx`, `LandingPage.tsx`, `NotFoundPage.tsx` (prerendered via `entry-server.tsx`).

## Quick Start

1. Install dependencies in both packages:
   ```bash
   npm run install:all
   ```
2. Copy environment templates:
   - `backend/.env.example` -> `backend/.env`
   - `frontend/.env.example` -> `frontend/.env`
3. Start backend and frontend in separate terminals:
   ```bash
   npm run dev:backend
   npm run dev:frontend
   ```
   - Open **http://localhost:5173/** in your browser (use `localhost`, not `127.0.0.1`, if Vite binds to IPv6 `::`).
   - Backend API health check: **http://127.0.0.1:4000/api/v1/health**
4. Run verification:
   ```bash
   npm run lint
   npm run build
   npm run test:unit
   npm run test:e2e
   ```

## YouTube, Instagram & TikTok Downloads

The backend includes YouTube, Instagram and TikTok providers powered by
[yt-dlp](https://github.com/yt-dlp/yt-dlp) (`youtube-dl-exec`) and `ffmpeg-static`, so
those URLs can be inspected and downloaded without a platform API key.

- `npm install` in `backend/` downloads the platform-specific `yt-dlp` and `ffmpeg`
  binaries. If your npm version blocks install scripts, approve them:
  ```bash
  npm --prefix backend install-scripts approve youtube-dl-exec ffmpeg-static esbuild
  ```
- Set `YT_DLP_PATH` in `backend/.env` to use a custom yt-dlp executable.
- CI installs the backend with `YOUTUBE_DL_SKIP_DOWNLOAD=1` (set in
  `.github/workflows/ci.yml`). Unit tests stub the yt-dlp runner and Playwright uses
  the mock provider, so no binary is needed there, and skipping avoids the
  unauthenticated GitHub API rate limit that shared runner IPs hit. A local
  `npm install` still downloads the binary.
- If a platform asks the server to "confirm you're not a bot" (YouTube) or requires
  login (private/age-restricted Instagram content), provide cookies via
  `YT_DLP_COOKIES_FROM_BROWSER=chrome` (close Chrome first) or
  `YT_DLP_COOKIES_FILE=/path/to/cookies.txt` (Netscape format). The YouTube provider
  also retries with alternative player clients automatically.
- Instagram reels and video posts are supported; photo-only posts are rejected.
- TikTok videos, short `vm.tiktok.com` links and audio are supported; photo slideshows
  are rejected.
- Downloads are written to a temporary directory first, capped by
  `MAX_FILE_SIZE_BYTES`, then served from a single-use download token.
- Progress and cancellation: the frontend starts a job (`POST /api/v1/media/jobs`),
  polls it for percentage and stage, and can abort it
  (`POST /api/v1/media/jobs/:jobId/cancel`). The legacy `POST /api/v1/media/prepare`
  endpoint remains for simple API clients.
- `yt-dlp` runs under an inactivity watchdog (`PROCESSING_TIMEOUT_MS`). It is killed
  when it emits no output for that long, so stalled CDNs fail instead of hanging.
  Stale `savevideo-*` temp directories older than an hour are swept at startup.
- Only download content you own or are otherwise authorized to save.

## Pages and SEO

Landing pages are defined in `frontend/src/lib/site.ts` (a `RouteContent` entry per
route). Adding a page means adding an entry there — the sitemap, prerender output,
footer links and metadata all follow automatically.

| Route | Primary query |
| --- | --- |
| `/` | save video |
| `/instagram-reel-downloader` | save instagram reel |
| `/instagram-audio-downloader` | save reel audio / instagram mp3 |
| `/youtube-video-downloader` | save youtube video |
| `/youtube-shorts-downloader` | save youtube shorts |
| `/tiktok-video-downloader` | save tiktok video |
| `/save-video-from-link` | save video from link |

`npm run build` performs four steps:

1. builds the client bundle
2. builds an SSR bundle from `frontend/src/entry-server.tsx`
3. prerenders every route into `frontend/dist/<route>/index.html`
4. writes `frontend/dist/404.html` and `frontend/dist/sitemap.xml`

Each prerendered page ships its own `<title>`, meta description, canonical, Open Graph
and Twitter tags (including `og-image.png`), and JSON-LD (`WebApplication` + `FAQPage` +
`HowTo` + `BreadcrumbList`), so crawlers do not need to execute JavaScript. The client
hydrates the existing markup.

### Hosting notes

- Serve `frontend/dist/` as static files with directory indexes; links use trailing
  slashes (`/instagram-reel-downloader/`).
- Map unknown paths to `404.html` with a real `404` status. Netlify, Vercel and
  Cloudflare Pages do this automatically. On nginx:
  ```nginx
  error_page 404 /404.html;
  location / { try_files $uri $uri/ =404; }
  ```
- `vite preview` always answers `200` for unknown paths; that is a preview-only
  behaviour, not the production setup.
- Point the frontend at the API with `VITE_API_BASE_URL`, or reverse-proxy `/api` to
  the backend on the same host.
- Load landing-page metadata from the URL, never from platform logos: use platform
  names only descriptively (for example, "Instagram Reel Downloader").

## Repository and Git accounts

This project lives at `github.com/sherwin-infotech/SaveVideo` and is pushed as the
`sherwin-infotech` account. The machine also keeps a personal `srisri-t` account, so
Git Credential Manager stores both and the repository itself decides which one to use.

```powershell
git remote -v
# origin  https://github.com/sherwin-infotech/SaveVideo.git (fetch)
# origin  https://github.com/sherwin-infotech/SaveVideo.git (push)

git config --local --get-regexp "^user\.|^credential\."
# user.name                        sherwin-infotech
# user.email                       328986941+sherwin-infotech@users.noreply.github.com
# credential.https://github.com.username  sherwin-infotech
```

The `credential.https://github.com.username` line is the important one. Without it,
GCM falls back to whichever GitHub account it stored last; with it, every push from
this folder authenticates as `sherwin-infotech`. Credentials stay in Windows
Credential Manager, so no token is ever kept in the repository.

For a new repository under the same account:

```powershell
git remote set-url origin https://github.com/sherwin-infotech/<Repo>.git
git config --local user.name "sherwin-infotech"
git config --local user.email "<numeric-id>+sherwin-infotech@users.noreply.github.com"
git config --local credential.https://github.com.username "sherwin-infotech"
```

Add the account once with `git credential-manager github login --username
sherwin-infotech --browser`, then list what is stored with `git
credential-manager github list`. To remove a single stale entry from the Windows
store, use `cmdkey /delete:"git:https://github.com"` after checking the exact target
with `cmdkey /list`; deleting the wrong target removes a working account.


