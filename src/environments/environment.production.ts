export const environment = {
  production: true,
  envName: 'production',
  /** SHARP backend REST API (backend/api), same origin when deployed alongside the portal. */
  apiBaseUrl: 'https://zelorainfotech.com/sharp/backend/api/web',
  frontendBaseUrl: 'https://zelorainfotech.com/sharp/frontend',
  storagePrefix: 'sharp_ng_',
  /** Live chat: Reverb behind the web server's HTTPS proxy (wss://zelorainfotech.com/app). Key matches REVERB_APP_KEY on the server; see sharp-api/deploy/reverb-production.md. */
  realtime: { key: 'ff8d32779fb5f92545c6', host: 'zelorainfotech.com', port: 443, secure: true, authEndpoint: '/sharp/backend/broadcasting/auth' },
};
