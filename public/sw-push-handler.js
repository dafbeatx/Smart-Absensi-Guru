// public/sw-push-handler.js
// Unified Web Push, Deep-Link Notification Click & Reminder Handler for Smart Absensi Guru (SAGA)
// Imported automatically into dist/sw.js (Workbox) and public/sw.js (Dev/Fallback) with double-registration guard.

(function initSagaPushHandlers(swGlobal) {
  if (swGlobal.__sagaPushHandlersInstalled) {
    return;
  }
  swGlobal.__sagaPushHandlersInstalled = true;

  var DANGEROUS_URL_REGEX = /^(javascript|data|vbscript|file|blob)\s*:/i;

  function stripSwControls(str, stripSpaces) {
    var out = '';
    for (var i = 0; i < str.length; i++) {
      var code = str.charCodeAt(i);
      if (code <= 31 || code === 127) continue;
      if (stripSpaces && code === 32) continue;
      out += str.charAt(i);
    }
    return out;
  }

  function sanitizeSwNavigationUrl(rawUrl) {
    try {
      var fallback = '/?tab=BERANDA';
      if (!rawUrl || typeof rawUrl !== 'string') return fallback;

      var cleaned = stripSwControls(rawUrl, false).trim();
      if (!cleaned) return fallback;

      var compact = stripSwControls(cleaned, true);
      if (DANGEROUS_URL_REGEX.test(compact)) return fallback;

      var origin = swGlobal.location && swGlobal.location.origin ? swGlobal.location.origin : '';
      if (origin && cleaned.indexOf(origin) === 0) {
        cleaned = cleaned.slice(origin.length) || '/';
      }

      if (cleaned.charAt(0) !== '/' || cleaned.indexOf('//') === 0 || cleaned.indexOf('/\\') === 0) {
        return fallback;
      }

      return cleaned;
    } catch {
      return '/?tab=BERANDA';
    }
  }

  function resolveSwAssetUrl(rawAsset, fallbackPath) {
    try {
      var origin = swGlobal.location && swGlobal.location.origin ? swGlobal.location.origin : '';
      if (rawAsset && typeof rawAsset === 'string') {
        var trimmed = rawAsset.trim();
        if (!DANGEROUS_URL_REGEX.test(trimmed)) {
          if (trimmed.indexOf('https://') === 0 || trimmed.indexOf('http://') === 0) {
            return trimmed;
          }
          if (trimmed.charAt(0) === '/') {
            return origin ? origin + trimmed : trimmed;
          }
        }
      }
      return origin ? origin + fallbackPath : fallbackPath;
    } catch {
      return fallbackPath;
    }
  }

  // Track scheduled local reminders per tag to avoid stacking duplicates
  var activeReminderTimers = Object.create(null);

  // 1. Incoming Web Push Handler (FCM / APNs)
  swGlobal.addEventListener('push', function (event) {
    var payload = {};
    try {
      if (event.data) {
        payload = event.data.json();
      }
    } catch {
      try {
        payload = { body: event.data ? event.data.text() : '' };
      } catch {
        payload = {};
      }
    }

    var title = (payload && typeof payload.title === 'string' && payload.title.trim()) || 'Smart Absensi Guru';
    var body = (payload && typeof payload.body === 'string' && payload.body.trim()) || 'Ada pemberitahuan baru dari sekolah.';
    var severity = payload && payload.severity ? String(payload.severity).toUpperCase() : 'INFO';
    var isCritical = severity === 'CRITICAL';
    var sanitizedUrl = sanitizeSwNavigationUrl(payload.action_url || payload.url || '/?tab=BERANDA');
    var resolvedIcon = resolveSwAssetUrl(payload.icon, '/school-logo.png');
    var resolvedBadge = resolveSwAssetUrl(payload.badge, '/favicon.png');

    var safeActions = Array.isArray(payload.actions)
      ? payload.actions.slice(0, 2).map(function (a) {
          return {
            action: String((a && a.action) || 'open_app'),
            title: String((a && a.title) || 'Buka Aplikasi'),
          };
        })
      : [
          { action: 'open_app', title: 'Buka Aplikasi' },
          { action: 'close', title: 'Tutup' },
        ];

    var options = {
      body: body,
      icon: resolvedIcon,
      badge: resolvedBadge,
      tag: payload.tag || 'saga_push_' + Date.now(),
      renotify: isCritical,
      requireInteraction: isCritical,
      vibrate: isCritical ? [250, 100, 250, 100, 250] : [180, 90, 180],
      data: {
        id: payload.tag || null,
        url: sanitizedUrl,
        action_url: sanitizedUrl,
        actionType: payload.actionType || null,
        actionDate: payload.actionDate || null,
        actionTargetId: payload.actionTargetId || null,
        severity: severity,
        eventType: payload.eventType || 'SYSTEM',
      },
      actions: safeActions,
    };

    var showPromise = swGlobal.registration.showNotification(title, options).then(function () {
      return swGlobal.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (clientList) {
        for (var i = 0; i < clientList.length; i++) {
          try {
            clientList[i].postMessage({
              type: 'SAGA_PUSH_RECEIVED',
              payload: {
                id: payload.tag || ('push_' + Date.now()),
                title: title,
                body: body,
                url: sanitizedUrl,
                severity: severity,
                eventType: payload.eventType || 'SYSTEM',
                createdAt: new Date().toISOString(),
                deltaOnly: true,
              },
            });
          } catch {
            // ignore client messaging errors
          }
        }
      });
    });

    event.waitUntil(showPromise);
  });

  // 2. Notification Click Handler (Deep-Link Focus & Zero Duplicate Tabs)
  swGlobal.addEventListener('notificationclick', function (event) {
    event.notification.close();

    if (event.action === 'close') {
      return;
    }

    var data = event.notification.data || {};
    var rawUrl = data.action_url || data.url || '/?tab=BERANDA';
    if (event.action === 'open_leaves') {
      rawUrl = '/?tab=LEAVES';
    } else if (event.action === 'open_attendance') {
      rawUrl = '/?tab=TEACHERS';
    } else if (event.action === 'checkout_now') {
      rawUrl = '/?action=checkout';
    }

    var sanitizedPath = sanitizeSwNavigationUrl(rawUrl);
    var origin = swGlobal.location && swGlobal.location.origin ? swGlobal.location.origin : '';
    var targetHref = origin ? new URL(sanitizedPath, origin).href : sanitizedPath;

    var clickPromise = swGlobal.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then(function (clientList) {
        var matchingClient = null;
        var fallbackClient = null;

        for (var i = 0; i < clientList.length; i++) {
          var client = clientList[i];
          if (!client || !client.url) continue;
          if (origin && client.url.indexOf(origin) !== 0) continue;

          if (client.url === targetHref) {
            matchingClient = client;
            break;
          }
          if (!fallbackClient) {
            fallbackClient = client;
          }
        }

        var chosenClient = matchingClient || fallbackClient;
        if (chosenClient) {
          try {
            chosenClient.postMessage({
              type: 'SAGA_NOTIFICATION_CLICK',
              url: sanitizedPath,
              actionType: data.actionType || null,
              actionDate: data.actionDate || null,
              actionTargetId: data.actionTargetId || null,
            });
          } catch {
            // ignore
          }

          var focusPromise = 'focus' in chosenClient ? chosenClient.focus() : Promise.resolve(chosenClient);
          if (chosenClient.url !== targetHref && 'navigate' in chosenClient) {
            return Promise.resolve(chosenClient.navigate(targetHref))
              .catch(function () {
                return chosenClient;
              })
              .then(function () {
                return focusPromise;
              });
          }
          return focusPromise;
        }

        if (swGlobal.clients.openWindow) {
          return swGlobal.clients.openWindow(targetHref);
        }
        return undefined;
      });

    event.waitUntil(clickPromise);
  });

  // 3. Scheduled Local Attendance Reminder Handler & SW Lifecycle Messages
  swGlobal.addEventListener('message', function (event) {
    var msg = event && event.data;
    if (!msg || typeof msg !== 'object') return;

    if (msg.type === 'SKIP_WAITING' && swGlobal.skipWaiting) {
      swGlobal.skipWaiting();
      return;
    }

    if (msg.type === 'SCHEDULE_ATTENDANCE_REMINDER') {
      var tag = String(msg.tag || 'checkout-reminder');
      var rawDelay = Number(msg.delayMs);

      if (activeReminderTimers[tag]) {
        clearTimeout(activeReminderTimers[tag]);
        delete activeReminderTimers[tag];
      }

      // Service Worker adalah ephemeral thread: jangan pernah memotong delay berjam-jam
      // menjadi timer singkat (bug 30 detik lama). Pengingat harian jangka panjang ditangani
      // oleh Cron server (/api/cron-attendance-alerts) dan timer foreground yang aktif.
      if (!Number.isFinite(rawDelay) || rawDelay < 0 || rawDelay > 60000) {
        return;
      }

      var title = typeof msg.title === 'string' && msg.title.trim() ? msg.title.trim() : 'Waktu Pulang Sekolah Tiba';
      var body = typeof msg.body === 'string' && msg.body.trim()
        ? msg.body.trim()
        : 'Jangan lupa scan QR / Absen Pulang sebelum meninggalkan area sekolah.';
      var safeUrl = sanitizeSwNavigationUrl(msg.url || '/?action=checkout');

      var fireReminder = function () {
        delete activeReminderTimers[tag];
        swGlobal.registration
          .showNotification(title, {
            body: body,
            icon: resolveSwAssetUrl('/school-logo.png', '/school-logo.png'),
            badge: resolveSwAssetUrl('/favicon.png', '/favicon.png'),
            vibrate: [200, 100, 200, 100, 200],
            tag: tag,
            requireInteraction: true,
            data: { url: safeUrl, action_url: safeUrl },
            actions: [
              { action: 'checkout_now', title: 'Absen Pulang Sekarang' },
              { action: 'close', title: 'Tutup' },
            ],
          })
          .catch(function () {});
      };

      if (rawDelay <= 1000) {
        fireReminder();
      } else {
        activeReminderTimers[tag] = setTimeout(fireReminder, rawDelay);
      }
    }
  });
})(self);
