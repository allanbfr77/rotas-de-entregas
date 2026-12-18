/* Service worker: app funciona sem internet e recebe prints compartilhados */
const V = 'rotas-v19';
const FILES = ['./', 'index.html', 'style.css', 'core.js', 'rotas.js', 'hist.js', 'fin.js', 'km.js', 'docs.js', 'main.js', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png'];
const CDN = ['https://cdn.jsdelivr.net/', 'https://fonts.googleapis.com/', 'https://fonts.gstatic.com/'];

self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V && k !== 'share-inbox' && k !== V + '-cdn').map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  // Compartilhar → Rotas de Entregas
  if (e.request.method === 'POST' && url.pathname.endsWith('/share')) {
    e.respondWith((async () => {
      const fd = await e.request.formData();
      const c = await caches.open('share-inbox');
      let i = 0;
      for (const f of fd.getAll('prints')) { if (f && f.size) await c.put(new Request(`share/${Date.now()}-${i++}.png`), new Response(f, { headers: { 'Content-Type': f.type || 'image/png' } })); }
      return Response.redirect('./?share=1', 303);
    })());
    return;
  }
  if (e.request.method !== 'GET') return;
  // arquivos do app
  if (url.origin === location.origin) {
    // com internet: versão mais nova; sem internet: a guardada
    e.respondWith(caches.open(V).then(c => fetch(e.request).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; })
      .catch(() => c.match(e.request, { ignoreSearch: true }))));
    return;
  }
  // bibliotecas e fontes (inclui o leitor de texto): guarda depois da primeira vez
  if (CDN.some(p => e.request.url.startsWith(p))) {
    e.respondWith(caches.open(V + '-cdn').then(async c => {
      const hit = await c.match(e.request); if (hit) return hit;
      const r = await fetch(e.request); if (r.ok || r.type === 'opaque') c.put(e.request, r.clone()); return r;
    }));
  }
  // mapas, endereços e rotas: sempre pela internet
});
