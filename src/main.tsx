import React from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/cal-sans';
import '@fontsource-variable/inter';
import '@fontsource-variable/martian-mono';
import { Analytics } from '@vercel/analytics/react';
import App from './App';
import PublikGate from './components/publik/PublikGate';
import { PUBLIK } from './services/publik';
import './index.css';
import { registerMotion } from './lib/motion';

registerMotion();

const container = document.getElementById('root');
if (!container) throw new Error('Root element #root not found');

createRoot(container).render(
  <React.StrictMode>
    {PUBLIK ? (
      <PublikGate>
        <App />
      </PublikGate>
    ) : (
      <App />
    )}
    <Analytics />
  </React.StrictMode>
);

// The phone's status bar takes the colour of the app bar, and follows the
// app's own light/dark choice rather than the system's.
const themeMeta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
const syncThemeColor = () => {
  if (themeMeta) themeMeta.content = getComputedStyle(document.documentElement).getPropertyValue('--paper-2').trim() || '#FFFFFF';
};
new MutationObserver(syncThemeColor).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
syncThemeColor();

// Offline shell, in a real build only: in dev it would cache the dev server.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // No offline shell this time; the app works as before.
    });
  });
}
