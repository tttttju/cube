import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style } from '@capacitor/status-bar';

export interface NativeLifecycleCallbacks {
  onPause: () => void;
  onResume: () => void;
  onBackButton: () => void;
}

export function isNativeApp(): boolean {
  return Capacitor.isNativePlatform();
}

export function isNativeAndroidApp(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

export function exitNativeApp(): void {
  if (Capacitor.isNativePlatform()) {
    App.exitApp().catch(() => {});
  }
}

/**
 * Initialize Android / Capacitor native immersive UI, lifecycle pause/resume, and back-button handling.
 * Safe no-op on desktop & mobile browsers (while still wiring standard Page Visibility pause/resume!).
 */
export function initNativeBridge(callbacks: NativeLifecycleCallbacks): void {
  // Universal browser + WebView page visibility pause/resume (saves tablet battery when screen locks!)
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      callbacks.onPause();
    } else {
      callbacks.onResume();
    }
  });

  if (!Capacitor.isNativePlatform()) return;

  // Configure dark edge-to-edge / immersive fullscreen tablet status bar
  StatusBar.setOverlaysWebView({ overlay: true }).catch(() => {});
  StatusBar.setStyle({ style: Style.Dark }).catch(() => {});
  StatusBar.setBackgroundColor({ color: '#060a13' }).catch(() => {});
  StatusBar.hide().catch(() => {});

  // Dismiss native splash screen cleanly once initial frame is ready
  requestAnimationFrame(() => {
    SplashScreen.hide({ fadeOutDuration: 240 }).catch(() => {});
  });

  // Native foreground/background lifecycle
  App.addListener('appStateChange', ({ isActive }) => {
    if (isActive) {
      StatusBar.hide().catch(() => {});
      callbacks.onResume();
    } else {
      callbacks.onPause();
    }
  }).catch(() => {});

  // Intercept Android system back gesture / button
  App.addListener('backButton', () => {
    callbacks.onBackButton();
  }).catch(() => {});
}
