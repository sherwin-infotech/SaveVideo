import * as React from 'react';
import { Layout } from '@/components/layout/Layout';
import { getRoute } from '@/lib/site';
import { useDocumentHead } from '@/lib/useDocumentHead';
import { HomePage } from '@/pages/HomePage';
import { LandingPage } from '@/pages/LandingPage';
import { NotFoundPage } from '@/pages/NotFoundPage';

export interface AppProps {
  /** Overrides the browser pathname. Used by the prerenderer. */
  path?: string;
}

export function App({ path }: AppProps): React.ReactElement {
  const pathname = path ?? (typeof window === 'undefined' ? '/' : window.location.pathname);
  const route = getRoute(pathname);

  useDocumentHead(route);

  return (
    <Layout>
      {!route ? (
        <NotFoundPage />
      ) : route.path === '/' ? (
        <HomePage />
      ) : (
        <LandingPage route={route} />
      )}
    </Layout>
  );
}

export default App;
