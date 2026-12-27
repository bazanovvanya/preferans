// Всё лежит в кэше телефона; сеть нужна только при установке и обновлении.
const V = 'pref-6';
const FILES = ['./', 'index.html', 'style.css', 'manifest.webmanifest', 'js/ui.js', 'js/settings.js', 'js/pulka.js', 'js/claim.js', 'js/engine.js', 'js/solver.js', 'js/ai.js', 'js/worker.js', 'icons/180.png', 'icons/192.png', 'icons/512.png'];
addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => skipWaiting())));
addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('pref-') && x !== V).map(x => caches.delete(x)))).then(() => clients.claim())));
addEventListener('fetch', e => { if (e.request.method === 'GET') e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(r => r || fetch(e.request))); });
