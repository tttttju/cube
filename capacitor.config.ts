import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'io.github.tttttju.prismcube',
  appName: '棱镜魔方',
  webDir: 'dist',
  android: {
    backgroundColor: '#060a13',
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 750,
      launchAutoHide: true,
      launchFadeOutDuration: 280,
      backgroundColor: '#060a13',
      showSpinner: false,
      splashFullScreen: true,
      splashImmersive: true,
    },
    StatusBar: {
      overlaysWebView: true,
      style: 'DARK',
      backgroundColor: '#060a13',
    },
  },
};

export default config;
