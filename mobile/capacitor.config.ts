import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.ghsvilela.cpak',
  appName: 'CPAK',
  webDir: 'www',
  backgroundColor: '#080a0f',
  server: {
    androidScheme: 'http',
    cleartext: true,
    allowNavigation: ['*'],
  },
  android: {
    allowMixedContent: true,
  },
  plugins: {
    SystemBars: {
      // CPAK is always dark, so always use light system bar icons.
      style: 'DARK',
      // Both the bundled connect page and the frontend use viewport-fit=cover.
      initialViewportFitValueHint: 'cover',
    },
  },
};

export default config;
