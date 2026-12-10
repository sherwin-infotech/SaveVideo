# SaveVideo — Free Video & Audio Downloader

SaveVideo is a modular, security-hardened media downloader platform with an independently deployable **React + Vite + Tailwind** frontend and **Node.js + Fastify + TypeScript** backend.

It runs at **https://savevideo.holyspace.live** and is a HolySpace project.

## Architecture

- `frontend/` — React 19, TypeScript (strict), Vite, Tailwind CSS, Lucide icons, Vitest, Playwright
- `backend/` — Node.js, TypeScript (strict), Fastify, Zod, Helmet, CORS, Rate Limiting, Vitest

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
4. Run verification:
   ```bash
   npm run lint
   npm run build
   npm run test:unit
   npm run test:e2e
   ```

## YouTube & Instagram Downloads

The backend includes YouTube and Instagram providers powered by
[yt-dlp](https://github.com/yt-dlp/yt-dlp) (`youtube-dl-exec`) and `ffmpeg-static`, so
those URLs can be inspected and downloaded without a platform API key.

- `npm install` in `backend/` downloads the platform-specific `yt-dlp` and `ffmpeg`
  binaries. If your npm version blocks install scripts, approve them:
  ```bash
  npm --prefix backend install-scripts approve youtube-dl-exec ffmpeg-static esbuild
  ```
- Set `YT_DLP_PATH` in `backend/.env` to use a custom yt-dlp executable.
- If a platform asks the server to "confirm you're not a bot" (YouTube) or requires
  login (private/age-restricted Instagram content), provide cookies via
  `YT_DLP_COOKIES_FROM_BROWSER=chrome` (close Chrome first) or
  `YT_DLP_COOKIES_FILE=/path/to/cookies.txt` (Netscape format). The YouTube provider
  also retries with alternative player clients automatically.
- Instagram reels and video posts are supported; photo-only posts are rejected.
- Downloads are written to a temporary directory first, capped by
  `MAX_FILE_SIZE_BYTES`, then served from a single-use download token.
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
| `/save-video-from-link` | save video from link |

`npm run build` performs four steps:

1. builds the client bundle
2. builds an SSR bundle from `frontend/src/entry-server.tsx`
3. prerenders every route into `frontend/dist/<route>/index.html`
4. writes `frontend/dist/404.html` and `frontend/dist/sitemap.xml`

Each prerendered page ships its own `<title>`, meta description, canonical, Open Graph
tags and JSON-LD (`WebApplication` + `FAQPage` + `BreadcrumbList`), so crawlers do not
need to execute JavaScript. The client hydrates the existing markup.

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


