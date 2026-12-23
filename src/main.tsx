import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/manrope/500.css';
import '@fontsource/manrope/600.css';
import '@fontsource/manrope/700.css';
import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@fontsource/jetbrains-mono/400.css';
import '@fontsource/jetbrains-mono/500.css';
import './styles/paper.css';
import './styles/tokens.css';
import './styles/global.css';
import './styles/workspace.css';
import Landing from './features/landing/Landing';

const App = lazy(() => import('./app/App'));
const landing = window.location.pathname === '/';

if (!landing && 'serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // Service worker registration failed silently in unsupported contexts
    });
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {landing ? <Landing /> : (
      <Suspense fallback={<p role="status">Opening QUIVRA…</p>}>
        <App />
      </Suspense>
    )}
  </StrictMode>,
);
