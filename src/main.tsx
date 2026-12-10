import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { Capacitor } from '@capacitor/core'
import { registerSW } from 'virtual:pwa-register'
import './index.css'
import App from './App.tsx'

if (!Capacitor.isNativePlatform()) {
  registerSW({
    onNeedRefresh() {
      console.log('[PWA] New content available, refresh recommended.');
    },
    onOfflineReady() {
      console.log('[PWA] App is ready for offline usage.');
    },
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
