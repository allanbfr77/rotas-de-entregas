/* Rotas de Entregas — abas, compartilhar print, instalação */
'use strict';
function goTab(t) {
  $$('.tab').forEach(s => s.hidden = s.id !== 'tab-' + t);
  $$('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === t));
  window.scrollTo(0, 0);
  if (t === 'rotas') { const vis = $$('#tab-rotas .scr').find(s => !s.hidden); goScr(vis ? vis.id.slice(2) : 'inicio'); }
  if (t === 'fin') renderFin();
  if (t === 'km') renderKm();
  if (t === 'docs') renderDocs();
  try { sessionStorage.setItem('aba', t); } catch (e) { }
}
$$('.tabs button').forEach(b => b.onclick = () => goTab(b.dataset.tab));

// Prints compartilhados do WhatsApp/galeria (o service worker guarda e abre o app com ?share=1)
async function lerCompartilhados() {
  if (!new URLSearchParams(location.search).has('share') || !('caches' in window)) return false;
  history.replaceState(null, '', location.pathname);
  try {
    const c = await caches.open('share-inbox');
    const keys = await c.keys(); const files = [];
    for (const k of keys) { const r = await c.match(k); const b = await r.blob(); files.push(new File([b], k.url.split('/').pop(), { type: b.type || 'image/png' })); await c.delete(k); }
    if (files.length) { goTab('rotas'); lerPrints(files); return true; }
  } catch (e) { }
  return false;
}

if ('serviceWorker' in navigator && location.protocol !== 'file:' && !APP_NATIVO) navigator.serviceWorker.register('sw.js').catch(() => { });
if (navigator.storage?.persist) navigator.storage.persist().catch(() => { });

(async () => {
  let aba = 'rotas'; try { aba = sessionStorage.getItem('aba') || 'rotas'; } catch (e) { }
  goTab(aba);
  retomarKm();
  await lerCompartilhados();
})();
