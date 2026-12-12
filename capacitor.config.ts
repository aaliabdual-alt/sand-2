import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.sind.finance',
  appName: 'سند',
  webDir: 'out',
  server: { androidScheme: 'https' },
  android: { allowMixedContent: false },
}

export default config
