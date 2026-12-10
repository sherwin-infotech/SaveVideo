import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const dist = join(here, '..', 'dist');

const serverEntry = pathToFileURL(join(dist, 'server', 'entry-server.js')).href;
const { render, renderNotFound, ROUTES, SITE_URL } = await import(serverEntry);

const manifestPath = join(dist, '.vite', 'manifest.json');
const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
const entry = manifest['index.html'] ?? manifest['src/main.tsx'];

if (!entry || !entry.file) {
  throw new Error('Client entry was not found in the Vite manifest.');
}

const scriptSrc = `/${entry.file}`;
const cssHrefs = (entry.css ?? []).map((file) => `/${file}`);

function documentFor({ head, html }) {
  return `<!doctype html>
<html lang="en" class="dark">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    ${head}
    <meta name="theme-color" content="#070B14" />
    <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link
      href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@600;700;800&display=swap"
      rel="stylesheet"
    />
    ${cssHrefs.map((href) => `<link rel="stylesheet" href="${href}" />`).join('\n    ')}
  </head>
  <body class="bg-[#070B14] text-slate-100 antialiased selection:bg-indigo-500/30 selection:text-indigo-200">
    <div id="root">${html}</div>
    <script type="module" src="${scriptSrc}"></script>
  </body>
</html>
`;
}

for (const route of ROUTES) {
  const rendered = render(route.path);
  const page = documentFor(rendered);
  const outFile =
    route.path === '/'
      ? join(dist, 'index.html')
      : join(dist, route.path.replace(/^\//, ''), 'index.html');

  await mkdir(dirname(outFile), { recursive: true });
  await writeFile(outFile, page, 'utf8');
  console.log(`  prerendered ${route.path}`);
}

// Static hosts serve this for unknown paths.
const notFound = renderNotFound();
await writeFile(join(dist, '404.html'), documentFor(notFound), 'utf8');

const lastmod = new Date().toISOString().slice(0, 10);
const sitemapUrls = ROUTES.map((route) => {
  const loc = route.path === '/' ? `${SITE_URL}/` : `${SITE_URL}${route.path}/`;
  const priority = route.path === '/' ? '1.0' : '0.8';
  return [
    '  <url>',
    `    <loc>${loc}</loc>`,
    `    <lastmod>${lastmod}</lastmod>`,
    '    <changefreq>weekly</changefreq>',
    `    <priority>${priority}</priority>`,
    '  </url>',
  ].join('\n');
}).join('\n');

await writeFile(
  join(dist, 'sitemap.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${sitemapUrls}\n</urlset>\n`,
  'utf8',
);

// Server bundle and manifest are build intermediates, not deploy artifacts.
await rm(join(dist, 'server'), { recursive: true, force: true });

console.log(`  wrote 404.html and sitemap.xml (${ROUTES.length} routes)`);
