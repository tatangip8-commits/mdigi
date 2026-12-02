/* ==========================================================================
   MDIGI.MY.ID — SERVICE WORKER WEB PUSH & NOTIFICATION CLICK HANDLER
   Dimuat otomatis oleh Workbox Service Worker melalui importScripts.
   Mendukung:
   - Event `push` (Web Push VAPID saat aplikasi ditutup / layar HP terkunci)
   - Event `notificationclick` (fokus ke jendela aplikasi & navigasi ke tab)
   ========================================================================== */

self.addEventListener('push', function (event) {
  let payload = {
    title: 'mdigi.my.id — Notifikasi Operasional',
    body: 'Ada pembaruan aktivitas operasional terbaru pada aplikasi Anda.',
    url: '/',
    tab: '',
    tag: 'mdigi-push-alert',
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
  };

  try {
    if (event.data) {
      const text = event.data.text();
      if (text) {
        const parsed = JSON.parse(text);
        if (parsed && typeof parsed === 'object') {
          payload = Object.assign(payload, parsed);
        }
      }
    }
  } catch (e) {
    try {
      const fallbackText = event.data && event.data.text();
      if (fallbackText) payload.body = fallbackText;
    } catch (e2) {}
  }

  const options = {
    body: String(payload.body || ''),
    icon: payload.icon || '/pwa-192x192.png',
    badge: payload.badge || '/pwa-192x192.png',
    tag: payload.tag || 'mdigi-push-alert',
    renotify: true,
    requireInteraction: Boolean(payload.urgent),
    data: {
      url: payload.url || '/',
      tab: payload.tab || '',
      tenantId: payload.tenantId || '',
    },
  };

  event.waitUntil(self.registration.showNotification(String(payload.title || 'mdigi.my.id'), options));
});

self.addEventListener('notificationclick', function (event) {
  event.notification.close();
  const notifData = (event.notification && event.notification.data) || {};
  const targetUrl =
    typeof notifData.url === 'string' && notifData.url.startsWith('/') && !notifData.url.startsWith('//')
      ? notifData.url
      : '/';
  const targetTab = typeof notifData.tab === 'string' ? notifData.tab : '';
  const targetTenantId = typeof notifData.tenantId === 'string' ? notifData.tenantId : '';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (clientList) {
      for (let i = 0; i < clientList.length; i++) {
        const client = clientList[i];
        if (client && 'focus' in client) {
          try {
            client.postMessage({
              type: 'MDIGI_NOTIF_CLICK',
              tab: targetTab,
              tenantId: targetTenantId,
              url: targetUrl,
            });
          } catch (e) {}
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});
