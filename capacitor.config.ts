import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.sind.finance',
  appName: 'سند',
  webDir: 'out',
  backgroundColor: '#dc0a32',
  server: { androidScheme: 'https' },
  android: {
    allowMixedContent: false,
    backgroundColor: '#dc0a32',
  },
}

export default config
