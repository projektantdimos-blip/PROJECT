/* Service worker для push-уведомлений CRM. Ничего не кеширует — только показывает
   уведомления, пришедшие с моста (см. bridge/app/push.py, chat.js и crm.js). */
self.addEventListener('install', function (e) { self.skipWaiting(); });
self.addEventListener('activate', function (e) { e.waitUntil(self.clients.claim()); });

  // Один сигнал на пару push + опрос. В окно передаём только отпечаток, без текста и ссылки.
  function soundKey(item) {
    const s = [String(item.title || "").replace(/^🔥 /,""),item.body,item.url].join("\n");
    let h = 0;
    for (let i=0; i<s.length; i++) h = (Math.imul(h,31)+s.charCodeAt(i)) | 0;
    return h;
  }

self.addEventListener('push', function (event) {
  var data = {};
  try { data = event.data ? event.data.json() : {}; } catch (e) {}
  var title = data.title || 'Проекты DS';
  var url = data.url || './index.html#/chat';
  event.waitUntil(Promise.all([
    self.registration.showNotification(title, Object.assign({
      body: data.body || '',
      icon: 'icon-512.png',
      badge: 'icon-180.png',
      tag: data.tag || 'ds-chat',
      renotify: true,
      silent: !!data.silent,
      data: { url: url }
    }, data.silent ? {} : {vibrate:[200,100,200,100,300]})).then(function () {
    // Подтверждение теста возвращаем только после успешного showNotification.
    return self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
      if (data.tag === 'ds-test') {
        list.forEach(function (c) { c.postMessage({type:'ds-push-test'}); });
      } else if (!data.silent && list.length) {
        (list.find(function(c){return c.focused;}) || list[0]).postMessage({type:'push-sound',key:soundKey(data)});
      }
    });
    })
  ]));
});

self.addEventListener('notificationclick', function (event) {
  event.notification.close();
  var url = (event.notification.data && event.notification.data.url) || './index.html';
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
    for (var i = 0; i < list.length; i++) {
      var c = list[i];
      if ('focus' in c) { if ('navigate' in c) c.navigate(url); return c.focus(); }
    }
    if (self.clients.openWindow) return self.clients.openWindow(url);
  }));
});
