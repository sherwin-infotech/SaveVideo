import { renderToString } from 'react-dom/server';
import App from './App';
import {
  HOME_ROUTE,
  ROUTES,
  SITE_NAME,
  SITE_URL,
  canonicalUrl,
  getRoute,
  type RouteContent,
} from './lib/site';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildStructuredData(route: RouteContent): string {
  const canonical = canonicalUrl(route.path);
  const graph: Record<string, unknown>[] = [
    {
      '@type': 'WebApplication',
      name: SITE_NAME,
      url: canonical,
      applicationCategory: 'MultimediaApplication',
      operatingSystem: 'Any',
      browserRequirements: 'Requires JavaScript',
      description: route.description,
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
      publisher: {
        '@type': 'Organization',
        name: 'HolySpace',
        url: 'https://holyspace.live',
      },
    },
    {
      '@type': 'FAQPage',
      mainEntity: route.faqs.map((faq) => ({
        '@type': 'Question',
        name: faq.question,
        acceptedAnswer: { '@type': 'Answer', text: faq.answer },
      })),
    },
  ];

  const breadcrumbs: Record<string, unknown>[] = [
    { '@type': 'ListItem', position: 1, name: SITE_NAME, item: `${SITE_URL}/` },
  ];
  if (route.path !== '/') {
    breadcrumbs.push({
      '@type': 'ListItem',
      position: 2,
      name: `${route.h1} ${route.h1Accent}`,
      item: canonical,
    });
  }
  graph.push({ '@type': 'BreadcrumbList', itemListElement: breadcrumbs });

  return JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }).replace(
    /</g,
    '\\u003c',
  );
}

function buildHead(route: RouteContent): string {
  const canonical = canonicalUrl(route.path);
  const title = escapeHtml(route.title);
  const description = escapeHtml(route.description);

  return [
    `<title>${title}</title>`,
    `<meta name="description" content="${description}" />`,
    `<link rel="canonical" href="${canonical}" />`,
    `<meta name="robots" content="index, follow, max-image-preview:large" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="${SITE_NAME}" />`,
    `<meta property="og:title" content="${title}" />`,
    `<meta property="og:description" content="${description}" />`,
    `<meta property="og:url" content="${canonical}" />`,
    `<meta name="twitter:card" content="summary" />`,
    `<meta name="twitter:title" content="${title}" />`,
    `<meta name="twitter:description" content="${description}" />`,
    `<script type="application/ld+json">${buildStructuredData(route)}</script>`,
  ].join('\n    ');
}

export function render(pathname: string): { html: string; head: string } {
  const route = getRoute(pathname) ?? HOME_ROUTE;
  const html = renderToString(<App path={route.path} />);
  return { html, head: buildHead(route) };
}

export function renderNotFound(): { html: string; head: string } {
  const html = renderToString(<App path="/__not-found" />);
  const head = [
    `<title>Page not found | ${SITE_NAME}</title>`,
    `<meta name="robots" content="noindex, follow" />`,
  ].join('\n    ');
  return { html, head };
}

export { ROUTES, SITE_URL };
