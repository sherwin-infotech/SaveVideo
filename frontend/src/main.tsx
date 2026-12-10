import { StrictMode } from 'react';
import { createRoot, hydrateRoot } from 'react-dom/client';
import App from './App';
import './index.css';

const container = document.getElementById('root');

if (!container) {
  throw new Error('Root element #root was not found.');
}

const tree = (
  <StrictMode>
    <App />
  </StrictMode>
);

// Prerendered pages arrive with markup already in #root; hydrate those.
// During development the container is empty, so mount normally.
if (container.firstElementChild) {
  hydrateRoot(container, tree);
} else {
  createRoot(container).render(tree);
}
