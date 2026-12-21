import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App';
import { isTauriEnv } from './lib/api';
import './styles/index.css';

// Tag OS platform, runtime, and reduced-effects mode on <html>
(() => {
  const ua = typeof navigator !== 'undefined' ? `${navigator.userAgent} ${navigator.platform}` : '';
  if (/win/i.test(ua)) {
    document.documentElement.dataset.platform = 'windows';
  } else if (/mac/i.test(ua)) {
    document.documentElement.dataset.platform = 'macos';
  } else {
    document.documentElement.dataset.platform = 'other';
  }

  const inTauri = isTauriEnv();
  document.documentElement.dataset.runtime = inTauri ? 'tauri' : 'browser';
  const searchParams = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
  if (
    !inTauri &&
    ((typeof navigator !== 'undefined' && navigator.webdriver) || searchParams?.get('lite') === '1')
  ) {
    document.documentElement.dataset.reducedEffects = 'true';
  }
})();

// Disable native WebView context menu ("Reload / 重新加载") outside editable text fields
window.addEventListener('contextmenu', (e) => {
  const target = e.target as HTMLElement | null;
  if (
    target &&
    (target.tagName === 'INPUT' ||
      target.tagName === 'TEXTAREA' ||
      target.isContentEditable)
  ) {
    return;
  }
  e.preventDefault();
});

// Block accidental browser reload shortcuts (F5 / Cmd+R / Ctrl+R) in packaged desktop app
if (isTauriEnv()) {
  window.addEventListener('keydown', (e) => {
    const key = e.key.toLowerCase();
    if (e.key === 'F5' || ((e.metaKey || e.ctrlKey) && key === 'r')) {
      e.preventDefault();
    }
  });
}


// Pause ambient animations when WebView is hidden/minimized (0% background GPU guardrail)
if (typeof document !== 'undefined') {
  const syncPageVisibility = () => {
    document.documentElement.dataset.pageHidden = document.hidden ? 'true' : 'false';
  };
  syncPageVisibility();
  document.addEventListener('visibilitychange', syncPageVisibility);
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
