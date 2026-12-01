export const environment = {
  production: false,
  envName: 'local',
  /** Front-end prototype: data lives in browser localStorage; no API base URL is needed yet. */
  /** SHARP backend REST API (backend/api) - the same one the Super Admin dashboard and the mobile app use. */
  /** Relative: `ng serve` proxies /api and /broadcasting to the API (proxy.conf.json), so the HttpOnly sign-in cookie is same-site. */
  apiBaseUrl: '/api/web',
  frontendBaseUrl: '',
  storagePrefix: 'sharp_ng_',
  /** Live chat: the Laravel Reverb WebSocket server (php artisan reverb:start). Values match REVERB_* in the API .env. */
  realtime: { key: '31d41adc06f51168bcb4', host: '192.168.0.210', port: 8080, secure: false, authEndpoint: '/broadcasting/auth' },
};
