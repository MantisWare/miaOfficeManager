import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { ErrorBoundary, reportRendererFailure } from './components/ErrorBoundary';
import { EngineDotsProvider } from '@/hooks/useEngineDots';
import brandMarkLight from '@brandkit/logo/mark/mark-light.svg?url';
import brandMarkDark from '@brandkit/logo/mark/mark-dark.svg?url';
import brandFavicon from '@brandkit/web/favicon.svg?url';
import './design/global.css';
import './design/theme';
import './i18n';

// The code arrived and runs: main's boot watchdog reads this flag from the
// page on screen, so a page already replaced cannot answer for a new one
// (bootWatchdog.ts).
(window as Window & { __cthStarted?: boolean }).__cthStarted = true;

const favicon = document.createElement('link');
favicon.rel = 'icon';
favicon.type = 'image/svg+xml';
favicon.href = brandFavicon;
document.head.appendChild(favicon);

const splashMark = document.querySelector('#cth-splash .mk');
if (splashMark) {
  for (const [theme, src] of [['light', brandMarkLight], ['dark', brandMarkDark]]) {
    const img = document.createElement('img');
    img.src = src;
    img.alt = '';
    img.className = `cth-lockup-${theme}`;
    img.width = img.height = 56;
    splashMark.appendChild(img);
  }
}

// Errors outside a render (an event handler, a timer, a promise) are failure
// reports too (docs/designs/auto-report-failures.md).
window.addEventListener('error', (e) => reportRendererFailure('renderer-error', e.error));
window.addEventListener('unhandledrejection', (e) => reportRendererFailure('renderer-error', e.reason));

const root = document.getElementById('root');
if (!root) throw new Error('No root element');

createRoot(root).render(
  <StrictMode>
    <ErrorBoundary>
      <EngineDotsProvider>
        <App />
      </EngineDotsProvider>
    </ErrorBoundary>
  </StrictMode>
);
