const CACHE = 'forja-secretaria-push-v1';
const ENABLED = '/_forja/secretaria-push-enabled';
const inFlight = new Set();

self.addEventListener('push', event => {
  let data;
  try { data = event.data?.json()?.data; } catch { return; }
  if (data?.forjaKind !== 'secretaria_aviso' || typeof data.event !== 'string' ||
      !/^[a-f0-9]{64}$/.test(data.event) || inFlight.has(data.event)) return;
  const id = data.event;
  inFlight.add(id);
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const key = '/_forja/secretaria-push-events/' + id;
    if (!await cache.match(ENABLED) || await cache.match(key)) return;
    await self.registration.showNotification('FORJA Escola', {
      body:'Há um novo aviso no painel da Secretaria.',
      tag:'forja-aviso-' + id, renotify:false,
    });
    await cache.put(key, new Response('ok'));
    const records = (await cache.keys()).filter(item => new URL(item.url).pathname.startsWith('/_forja/secretaria-push-events/'));
    for (const record of records.slice(0, Math.max(0, records.length-256))) await cache.delete(record);
    const pages = await self.clients.matchAll({type:'window',includeUncontrolled:true});
    for (const page of pages) page.postMessage({type:'forja-secretaria-push-refresh'});
  })().finally(()=>inFlight.delete(id)));
});

self.addEventListener('notificationclick', event => {
  if (!event.notification.tag.startsWith('forja-aviso-')) return;
  event.notification.close();
  event.waitUntil((async()=>{
    const pages = await self.clients.matchAll({type:'window',includeUncontrolled:true});
    const portal = pages.find(page => ['/', '/index.html'].includes(new URL(page.url).pathname));
    if (portal) {
      await portal.focus();
      portal.postMessage({type:'forja-secretaria-push-open'});
    } else {
      await self.clients.openWindow('/?avisos=1');
    }
  })());
});
