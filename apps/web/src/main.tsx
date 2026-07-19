import { HeroUIProvider } from "@heroui/react";
import { I18nProvider } from "@react-aria/i18n";
import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './index.css'
import "sonner/dist/styles.css"

// Initialize theme on app start
import { initializeTheme, setupSystemThemeListener } from './utils/themeInitializer'

// Service Worker registration
import * as serviceWorkerRegistration from './utils/serviceWorkerRegistration'

// Error tracking (9B.1) — dynamic import keeps Sentry out of the main bundle
// entirely when no DSN is configured (the default in dev)
const sentryDsn = import.meta.env.VITE_SENTRY_DSN as string | undefined
if (sentryDsn) {
  import('@sentry/react')
    .then((Sentry) => {
      Sentry.init({
        dsn: sentryDsn,
        environment: import.meta.env.MODE,
        tracesSampleRate: 0,
      })
    })
    .catch(() => { /* error tracking must never break the app */ })
}

// Initialize theme immediately to prevent FOUC
initializeTheme()

// Set up system theme preference listener
setupSystemThemeListener()

ReactDOM.createRoot(document.getElementById('root')!).render(
  // <React.StrictMode> // Disabled to prevent duplicate auth requests in development
  <I18nProvider locale="en-IN">
    <HeroUIProvider>
      <App />
    </HeroUIProvider>
  </I18nProvider>
  // </React.StrictMode>,
)

// Register service worker for offline support
if (import.meta.env.PROD) {
  serviceWorkerRegistration.register({
    onSuccess: () => {
      console.log('✅ App is ready for offline use');
    },
    onUpdate: (registration) => {
      console.log('🔄 New version available! Please refresh.');
      // You can show a toast notification here
      if (confirm('A new version is available! Reload to update?')) {
        serviceWorkerRegistration.skipWaiting();
      }
    },
    onOffline: () => {
      console.log('📡 You are offline. Some features may be limited.');
      // You can show an offline indicator here
    },
    onOnline: () => {
      console.log('🌐 You are back online!');
      // You can hide the offline indicator here
    },
  });

  // Setup online/offline listeners
  serviceWorkerRegistration.setupOnlineOfflineListeners({
    onOffline: () => {
      document.body.classList.add('offline');
    },
    onOnline: () => {
      document.body.classList.remove('offline');
    },
  });
}
