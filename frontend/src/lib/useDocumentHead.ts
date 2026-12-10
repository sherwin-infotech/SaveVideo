import * as React from 'react';
import { canonicalUrl, type RouteContent } from '@/lib/site';

function upsertMeta(name: string, content: string): void {
  let tag = document.head.querySelector<HTMLMetaElement>(`meta[name="${name}"]`);
  if (!tag) {
    tag = document.createElement('meta');
    tag.setAttribute('name', name);
    document.head.appendChild(tag);
  }
  tag.setAttribute('content', content);
}

function upsertCanonical(href: string): void {
  let tag = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!tag) {
    tag = document.createElement('link');
    tag.setAttribute('rel', 'canonical');
    document.head.appendChild(tag);
  }
  tag.setAttribute('href', href);
}

/**
 * Keeps the document title, description and canonical in sync with the active
 * route during client-side rendering (development and hydration).
 * Production HTML already ships the same tags, so this is a no-op there.
 */
export function useDocumentHead(route: RouteContent | undefined): void {
  React.useEffect(() => {
    if (!route) {
      document.title = 'Page not found | SaveVideo';
      return;
    }
    document.title = route.title;
    upsertMeta('description', route.description);
    upsertCanonical(canonicalUrl(route.path));
  }, [route]);
}
