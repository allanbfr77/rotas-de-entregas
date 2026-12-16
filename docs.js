/* Rotas de Entregas — documentos (CNH e documento da moto) guardados no celular pra mostrar rápido */
'use strict';
const DOCS = [
  { id: 'cnh', nome: 'CNH', desc: 'Carteira de motorista' },
  { id: 'moto', nome: 'Documento da moto', desc: 'CRLV' }
];

/* ---------- Banco no celular (IndexedDB: aguenta foto e PDF grandes) ---------- */
let docsDB = null;
function abrirDocsDB() {
  if (docsDB) return docsDB;
  docsDB = new Promise((res, rej) => {
    const r = indexedDB.open('rotas-docs', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('files', { keyPath: 'id' });
    r.onsuccess = () => res(r.result);
    r.onerror = () => { docsDB = null; rej(r.error); };
  });
  return docsDB;
}
async function docsTx(modo, fn) {
  const db = await abrirDocsDB();
  return new Promise((res, rej) => {
    const tx = db.transaction('files', modo), st = tx.objectStore('files');
    let out; const r = fn(st); if (r) r.onsuccess = () => out = r.result;
    tx.oncomplete = () => res(out); tx.onerror = tx.onabort = () => rej(tx.error);
  });
}
const docsTodos = () => docsTx('readonly', st => st.getAll()).then(L => (L || []).sort((a, b) => a.ts - b.ts));
const docsApagar = id => docsTx('readwrite', st => st.delete(id));

/* ---------- PDF: vira imagens na hora de guardar (depois abre sem internet) ---------- */
async function getPdfJs() {
  if (!window.pdfjsLib) await carregarScript('https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js');
  pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js';
  return pdfjsLib;
}
async function pdfParaImagens(blob, max = 6) {
  const lib = await getPdfJs();
  const pdf = await lib.getDocument({ data: new Uint8Array(await blob.arrayBuffer()) }).promise;
  const out = [];
  for (let i = 1; i <= Math.min(pdf.numPages, max); i++) {
    const pg = await pdf.getPage(i);
    const v0 = pg.getViewport({ scale: 1 });
    const vp = pg.getViewport({ scale: Math.min(3, 1800 / Math.max(v0.width, v0.height)) });
    const c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
    const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
    await pg.render({ canvasContext: ctx, viewport: vp }).promise;
    out.push(await new Promise(r => c.toBlob(r, 'image/jpeg', 0.88)));
  }
  pdf.destroy();
  return out;
}

/* ---------- Tela ---------- */
let docsUrls = [];
const docsUrl = b => { const u = URL.createObjectURL(b); docsUrls.push(u); return u; };
const imgsDe = f => f.pages && f.pages.length ? f.pages : [f.blob];

async function renderDocs() {
  docsUrls.forEach(u => URL.revokeObjectURL(u)); docsUrls = [];
  let L = [];
  try { L = await docsTodos(); } catch (e) { $('#docs-list').innerHTML = '<p class="empty">Este celular não deixou guardar arquivos no app.</p>'; return; }
  $('#docs-list').innerHTML = DOCS.map(d => {
    const fs = L.filter(f => f.doc === d.id);
    const thumbs = fs.map(f => `<button class="doc-th" data-ver="${f.id}" aria-label="Abrir ${esc(d.nome)}">
        <img src="${docsUrl(imgsDe(f)[0])}" alt="">${f.type === 'application/pdf' ? '<span>PDF</span>' : ''}</button>`).join('');
    return `<div class="doc-card">
      <div class="row-sb"><span class="col"><b>${esc(d.nome)}</b><small class="muted">${esc(d.desc)}</small></span>
        ${fs.length ? `<button class="btn ghost sm" data-edit="${d.id}" style="min-height:44px">Editar</button>` : ''}</div>
      ${fs.length ? `<div class="doc-ths">${thumbs}</div>
        <button class="btn pri dark" data-ver-doc="${d.id}">Mostrar ${esc(d.nome)}</button>`
        : `<div class="grid2"><label class="btn dash" for="f-doc-${d.id}-img">+ Foto</label><label class="btn dash" for="f-doc-${d.id}-pdf">+ PDF</label></div><small class="muted">Pode ser foto ou PDF, o que você tiver.</small>`}
      <input type="file" id="f-doc-${d.id}-img" data-doc="${d.id}" accept="image/*" multiple hidden>
      <input type="file" id="f-doc-${d.id}-pdf" data-doc="${d.id}" accept="application/pdf,.pdf" multiple hidden>
    </div>`;
  }).join('');
  $$('#docs-list input[type=file]').forEach(i => i.onchange = () => { const fs = [...i.files]; i.value = ''; addDocs(i.dataset.doc, fs); });
  $$('#docs-list [data-ver]').forEach(b => b.onclick = () => verDoc(L.find(f => f.id === b.dataset.ver).doc, b.dataset.ver));
  $$('#docs-list [data-ver-doc]').forEach(b => b.onclick = () => verDoc(b.dataset.verDoc));
  $$('#docs-list [data-edit]').forEach(b => b.onclick = () => editarDoc(b.dataset.edit));
}

async function addDocs(doc, files) {
  files = files.filter(f => f && f.size);
  if (!files.length) return;
  toast(files.length > 1 ? 'Guardando arquivos…' : 'Guardando…', 20000);
  let ok = 0, ts = Date.now();
  for (const f of files) {
    const pdf = f.type === 'application/pdf' || /\.pdf$/i.test(f.name);
    if (!pdf && !/^image\//.test(f.type)) { toast('Use foto ou PDF'); continue; }
    try {
      const rec = { id: uid(), doc, ts: ts++, name: f.name || '', type: pdf ? 'application/pdf' : f.type, blob: new Blob([f], { type: pdf ? 'application/pdf' : f.type }) };
      if (pdf) rec.pages = await pdfParaImagens(rec.blob);
      await docsTx('readwrite', st => st.put(rec)); ok++;
    } catch (e) {
      toast(pdf ? 'Não consegui abrir o PDF. Precisa de internet na primeira vez.' : 'Não consegui guardar o arquivo', 4000);
    }
  }
  if (ok) toast(ok > 1 ? `${ok} arquivos guardados` : 'Guardado no celular');
  renderDocs();
}

async function editarDoc(doc) {
  const d = DOCS.find(x => x.id === doc);
  const fs = (await docsTodos()).filter(f => f.doc === doc);
  const urls = [];
  await dialog(`<h3>${esc(d.nome)}</h3>
    <div class="col">${fs.map((f, i) => { const u = URL.createObjectURL(imgsDe(f)[0]); urls.push(u); return `<div class="fl">
      <img src="${u}" alt="" class="doc-mini"><span class="col grow"><b>${f.type === 'application/pdf' ? 'PDF' : 'Foto'} ${i + 1}</b>
      <small class="muted">${esc(fmtDiaCurto(new Date(f.ts)))}${f.pages && f.pages.length > 1 ? ' · ' + f.pages.length + ' páginas' : ''}</small></span>
      <button type="button" class="sq-btn x" data-del="${f.id}" aria-label="Apagar"><svg viewBox="0 0 24 24"><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/></svg></button></div>`; }).join('')}</div>
    <div class="grid2"><label class="btn dash" for="f-doc-${doc}-img">+ Foto</label><label class="btn dash" for="f-doc-${doc}-pdf">+ PDF</label></div>`, {
    ok: 'Pronto',
    onOpen: f => {
      $$('[data-del]', f).forEach(b => b.onclick = async () => {
        await docsApagar(b.dataset.del); b.closest('.fl').remove(); toast('Apagado'); renderDocs();
      });
      // o input fica na tela de trás: fecha a janela pra escolher o arquivo
      $$('label[for]', f).forEach(l => l.onclick = () => setTimeout(() => $('button[value=x]', f).click(), 0));
    }
  });
  urls.forEach(u => URL.revokeObjectURL(u));
  renderDocs();
}

/* ---------- Mostrar em tela cheia (dá pra dar zoom com dois dedos) ---------- */
async function verDoc(doc, desde) {
  const d = DOCS.find(x => x.id === doc);
  const fs = (await docsTodos()).filter(f => f.doc === doc);
  if (desde) fs.sort((a, b) => (b.id === desde) - (a.id === desde));
  const imgs = fs.flatMap(imgsDe);
  if (!imgs.length) return;
  const urls = imgs.map(b => URL.createObjectURL(b));
  const v = $('#doc-viewer');
  $('#dv-tit').textContent = d.nome;
  $('#dv-imgs').innerHTML = urls.map(u => `<img src="${u}" alt="${esc(d.nome)}">`).join('');
  const sh = $('#dv-share');
  const arqs = fs.map(f => new File([f.blob], f.name || `${d.id}.${f.type === 'application/pdf' ? 'pdf' : 'jpg'}`, { type: f.type }));
  sh.hidden = !(navigator.canShare && navigator.canShare({ files: arqs }));
  sh.onclick = () => navigator.share({ files: arqs, title: d.nome }).catch(() => { });
  v.onclose = () => { urls.forEach(u => URL.revokeObjectURL(u)); $('#dv-imgs').innerHTML = ''; };
  v.showModal(); v.scrollTop = 0;
}
$('#dv-fechar').onclick = () => $('#doc-viewer').close();
