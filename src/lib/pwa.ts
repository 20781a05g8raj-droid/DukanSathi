import { useEffect, useState } from 'react';

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

let capturedPrompt: BeforeInstallPromptEvent | null = null;
let capturedInstalled = false;
const promptListeners = new Set<() => void>();

function notifyPromptListeners() {
  for (const cb of promptListeners) cb();
}

// Capture beforeinstallprompt globally at module load so early events before React mount are never missed
if (typeof window !== 'undefined') {
  capturedInstalled =
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true;

  window.addEventListener('beforeinstallprompt', (e: Event) => {
    e.preventDefault();
    capturedPrompt = e as BeforeInstallPromptEvent;
    notifyPromptListeners();
  });

  window.addEventListener('appinstalled', () => {
    capturedInstalled = true;
    capturedPrompt = null;
    notifyPromptListeners();
  });
}

export function registerServiceWorker(): void {
  if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
    const register = () => {
      navigator.serviceWorker
        .register('/sw.js', { scope: '/' })
        .catch(() => {});
    };
    if (document.readyState === 'complete') {
      register();
    } else {
      window.addEventListener('load', register, { once: true });
    }
  }
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(
    capturedPrompt
  );
  const [isInstalled, setIsInstalled] = useState(capturedInstalled);
  const [isIOS, setIsIOS] = useState(false);
  const [isAndroid, setIsAndroid] = useState(false);
  const [isInAppBrowser, setIsInAppBrowser] = useState(false);

  useEffect(() => {
    const syncState = () => {
      const standalone =
        window.matchMedia('(display-mode: standalone)').matches ||
        (window.navigator as unknown as { standalone?: boolean }).standalone === true;
      setIsInstalled(capturedInstalled || standalone);
      setDeferredPrompt(capturedPrompt);
    };

    const ua = window.navigator.userAgent || '';
    const lower = ua.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(lower));
    setIsAndroid(/android/.test(lower));
    setIsInAppBrowser(
      /fban|fbav|fb_iab|instagram|whatsapp|messenger|telegram|micromessenger|line\/|; wv\)/i.test(ua)
    );
    syncState();

    promptListeners.add(syncState);
    return () => {
      promptListeners.delete(syncState);
    };
  }, []);

  const install = async () => {
    if (!capturedPrompt) return false;
    await capturedPrompt.prompt();
    const { outcome } = await capturedPrompt.userChoice;
    if (outcome === 'accepted') {
      capturedInstalled = true;
      capturedPrompt = null;
      notifyPromptListeners();
      return true;
    }
    return false;
  };

  return {
    isInstallable: Boolean(deferredPrompt),
    isInstalled,
    isIOS,
    isAndroid,
    isInAppBrowser,
    install,
  };
}

export function useOnlineStatus(): boolean {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  return isOnline;
}
