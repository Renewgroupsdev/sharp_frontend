export const environment = {
  production: true,
  envName: 'production',
  /** SHARP backend REST API (backend/api), same origin when deployed alongside the portal. */
  apiBaseUrl: 'https://zelorainfotech.com/sharp/backend/api/web',
  frontendBaseUrl: 'https://zelorainfotech.com/sharp/frontend',
  storagePrefix: 'sharp_ng_',
  /** Reverb is disabled in production (live updates use Firebase); these values are never used to connect. */
  realtime: { key: '31d41adc06f51168bcb4', host: 'zelorainfotech.com', port: 443, secure: true, authEndpoint: 'https://zelorainfotech.com/sharp/backend/broadcasting/auth' },
};
