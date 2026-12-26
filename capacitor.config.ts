import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.sanad.app',
  appName: 'سند',
  webDir: 'out',
  backgroundColor: '#dc0a32',
  server: {
    androidScheme: 'https',
    cleartext: false,
  },
  android: {
    allowMixedContent: false,
    backgroundColor: '#dc0a32',
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 900,
      launchAutoHide: true,
      backgroundColor: '#dc0a32',
      showSpinner: false,
      androidScaleType: 'CENTER_CROP',
    },
  },
}

export default config
