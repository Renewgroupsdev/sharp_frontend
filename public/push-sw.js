/* SHARP desktop notifications (Web Push). Shows a notification when the server pushes one, even with every SHARP tab closed,
   and opens the right page or chat when it is clicked. */

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

self.addEventListener('push', event => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch (e) { data = { body: event.data ? event.data.text() : '' }; }

  event.waitUntil((async () => {
    // Someone looking at SHARP right now already sees it in the app (toast, chat badge): no pop-up on top of it.
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (wins.some(w => w.visibilityState === 'visible' && w.focused)) return;

    await self.registration.showNotification(data.title || 'SHARP', {
      body: data.body || '',
      icon: 'favicon.ico',
      badge: 'favicon.ico',
      tag: data.tag || undefined, // the same chat replaces its earlier notification instead of stacking
      renotify: !!data.tag,
      data: { url: data.url || '' },
    });
  })());
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const path = (event.notification.data && event.notification.data.url) || '';
  // The app is served under a base path (the service worker's scope), so the page is the path relative to it.
  const target = new URL(path.replace(/^\//, ''), self.registration.scope).href;

  event.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const open = wins.find(w => w.url.startsWith(self.registration.scope));
    if (open) {
      await open.focus();
      open.postMessage({ type: 'sharp-open', url: path || '/' }); // the app navigates without a reload
      return;
    }
    await self.clients.openWindow(target);
  })());
});
