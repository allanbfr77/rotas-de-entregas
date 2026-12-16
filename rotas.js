/* Rotas de Entregas — aba Rotas: prints, endereços, ordem, mapa, Waze */
'use strict';

/* ---------- Navegação entre telas da aba ---------- */
function goScr(id) {
  $$('#tab-rotas .scr').forEach(s => s.hidden = s.id !== 's-' + id);
  window.scrollTo(0, 0);
  if (id === 'inicio') renderInicio();
  if (id === 'conferir') renderConferir();
  if (id === 'pontos') renderPontos();
  if (id === 'rota') renderRota();
  if (id === 'hist') renderHist();
}
document.addEventListener('click', e => { const b = e.target.closest('[data-go]'); if (b) goScr(b.dataset.go); });

/* ---------- Lista de endereços em conferência ---------- */
let pend = [];   // {id, end, origem, on, geo:'wait'|'ok'|'erro', lat, lon, bairro, exato}

function addEnderecos(lista, origem) {
  let n = 0;
  for (const end of lista) {
    const k = norm(end);
    if (pend.some(p => norm(p.end) === k)) continue;
    const p = { id: uid(), end: limparEnd(end, true) || end, origem, on: true, geo: 'wait' };
    pend.push(p); n++;
  }
  pend.filter(p => p.geo === 'wait').forEach(p => localizar(p)); // depois de todos entrarem, pra saber o bairro da maioria
  return n;
}
// Bairro que mais aparece nos endereços da lista: usado quando um endereço veio sem bairro
// (ex.: "Av. São Sebastião, 83" sozinho cairia na Mangueira; com as outras entregas na Urca, busca na Urca).
function bairroDaMaioria() {
  const cont = {};
  const conta = (b, peso) => { if (!b) return; const k = semAcento(b); cont[k] = cont[k] || { b, n: 0 }; cont[k].n += peso; };
  for (const p of pend) {
    conta(partesEnd(p.end).bairro, 1);
    if (p.geo === 'ok' && !p.aprox) conta(p.bairro, 1.5); // bairro confirmado no mapa vale mais
  }
  const top = Object.values(cont).sort((a, b) => b.n - a.n)[0];
  return top ? top.b : '';
}
const norm = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');
async function localizar(p) {
  p.geo = 'wait'; renderConferirSoft();
  const P = partesEnd(p.end), dica = bairroDaMaioria();
  let r = await geocode(p.end, P.bairro ? '' : dica).catch(() => null);
  // Não achou a rua no bairro escrito, ou caiu longe das outras entregas: o "bairro" pode ser o resto do nome
  // da rua que o print quebrou em 2 linhas ("Rua Almirante Gomes" + "Pereira"). Tenta assim, no bairro da maioria.
  if (P.bairro && dica && semAcento(P.bairro) !== semAcento(dica) && (!r || r.aprox || longeDoBairro(r, dica))) {
    const num = P.numero ? ', ' + P.numero : '';
    for (const q of [`${P.rua} ${P.bairro}${num}`, `${P.rua}${num}`]) {
      const r2 = await geocode(q, dica).catch(() => null);
      if (r2 && !r2.aprox) { r = r2; p.end = `${q} - ${dica}`; break; }
    }
  }
  delete p.aprox; delete p.exato; delete p.manual;
  if (r) Object.assign(p, r, { geo: 'ok' }); else { p.geo = 'erro'; p.lat = p.lon = NaN; }
  renderConferirSoft();
}

/* ---------- Achar endereços num texto (do print ou colado) ---------- */
const TIPO = '(?:rua|r\\.|av\\.?|avenida|estrada|estr\\.?|travessa|trav\\.?|tv\\.?|pra[çc]a|p[çc]a\\.?|alameda|al\\.|rodovia|rod\\.|largo|lgo\\.?|ladeira|lad\\.?|beco|vila|servid[ãa]o|caminho|condom[ií]nio|cond\\.)';
const RE_RUA = new RegExp('\\b' + TIPO + '\\s+[A-Za-zÀ-ÿ0-9]', 'i');
const RE_CEP = /\b\d{5}-?\d{3}\b/;
const RE_ROTULO = /^(pagamento|pedido|cliente|telefone|tel|valor|total|troco|obs|observa|entregador|hor[áa]rio|status|taxa|itens?|forma)\b/i;

function extrairEnderecos(txt) {
  const L = txt.replace(/\r/g, '').split('\n').map(s => s.replace(/[|_~*<>]/g, ' ').replace(/\s{2,}/g, ' ').trim()).filter(Boolean);
  const out = [];
  for (let i = 0; i < L.length; i++) {
    const m = L[i].match(RE_RUA); if (!m) continue;
    let a = L[i].slice(m.index);
    // junta linhas seguintes que continuam o endereço (número, bairro, CEP, cidade)
    for (let k = 1; k <= 2 && i + k < L.length; k++) {
      const nx = L[i + k];
      if (RE_RUA.test(nx) || RE_ROTULO.test(nx) || nx.length > 60) break;
      const temNum = /,?\s*(n[º°o]\.?\s*)?\d+/.test(a);
      if (!temNum && /^(n[º°o]\.?\s*)?\d+/.test(nx)) { a += ', ' + nx; i++; continue; }
      if (RE_CEP.test(nx) || /rio de janeiro|niter[oó]i|\brj\b/i.test(nx) || /^[-–]\s*\S/.test(nx) || /^[A-ZÀ-Ý][A-Za-zÀ-ÿ\s.]{2,30}$/.test(nx)) { a += ' - ' + nx.replace(/^[-–]\s*/, ''); i++; continue; }
      break;
    }
    a = arrumarEnd(a);
    if (a.length >= 8 && /[A-Za-zÀ-ÿ]{3,}/.test(a)) out.push(a);
  }
  return [...new Map(out.map(a => [norm(a), a])).values()];
}
function arrumarEnd(a) {
  return a
    .replace(/\bn[º°o]\.?\s*(\d)/gi, '$1')                    // nº 300 → 300
    .replace(/^([^,\d]+?[A-Za-zÀ-ÿ.])\s+(\d{1,5}[A-Za-z]?)\b/, '$1, $2') // Rua X 300 → Rua X, 300
    .replace(/\s*[–—]\s*/g, ' - ')
    .replace(/\s*-\s*-\s*/g, ' - ')
    .replace(/[\s,.;:-]+$/, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/* ---------- Leitor de texto (OCR) no celular ---------- */
let ocrWorker = null;
function carregarScript(src) {
  return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('script')); document.head.appendChild(s); });
}
let ocrProg = () => { };
async function getOCR() {
  if (ocrWorker) return ocrWorker;
  if (!window.Tesseract) await carregarScript('https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js');
  ocrWorker = await Tesseract.createWorker('por', 1, { logger: m => { if (m.status === 'recognizing text') ocrProg(m.progress); } });
  return ocrWorker;
}
// Deixa o print mais fácil de ler: maior, cinza, fundo claro.
async function prepararImagem(file) {
  const bmp = await createImageBitmap(file);
  const esc2 = bmp.width < 1400 ? Math.min(2, 1400 / bmp.width) : 1;
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * esc2); c.height = Math.round(bmp.height * esc2);
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(bmp, 0, 0, c.width, c.height);
  const d = g.getImageData(0, 0, c.width, c.height), px = d.data;
  let soma = 0;
  for (let i = 0; i < px.length; i += 4) { const y = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2]; px[i] = y; soma += y; }
  const escuro = soma / (px.length / 4) < 110; // modo escuro → inverte
  for (let i = 0; i < px.length; i += 4) { let y = px[i]; if (escuro) y = 255 - y; y = Math.max(0, Math.min(255, (y - 128) * 1.35 + 128)); px[i] = px[i + 1] = px[i + 2] = y; }
  g.putImageData(d, 0, 0);
  return c;
}
async function lerPrints(files) {
  files = [...files].filter(f => f.type.startsWith('image/'));
  if (!files.length) return;
  goScr('ler');
  const th = $('#thumbs'); th.innerHTML = '';
  const els = files.map(f => { const d = document.createElement('div'); d.className = 'thumb'; d.innerHTML = `<img alt="Print"><span>Na fila</span>`; d.firstChild.src = URL.createObjectURL(f); th.appendChild(d); return d; });
  const btn = $('#b-ver-end'); btn.disabled = true;
  const antes = pend.length; let achados = 0;
  const setP = (i, p) => { const tot = (i + p) / files.length; $('#ler-bar').style.width = (tot * 100).toFixed(0) + '%'; $('#ler-pct').textContent = (tot * 100).toFixed(0) + '%'; };
  try {
    $('#ler-txt').textContent = 'Preparando o leitor…';
    const w = await getOCR();
    $('#ler-aviso').hidden = true;
    for (let i = 0; i < files.length; i++) {
      els[i].className = 'thumb lendo'; els[i].lastChild.textContent = 'Lendo…';
      $('#ler-txt').textContent = `Lendo print ${i + 1} de ${files.length}`;
      ocrProg = p => setP(i, p);
      try {
        const img = await prepararImagem(files[i]);
        const { data } = await w.recognize(img);
        const ends = extrairEnderecos(data.text);
        const n = addEnderecos(ends, `print ${i + 1}`);
        achados += n;
        els[i].className = ends.length ? 'thumb ok' : 'thumb erro';
        els[i].lastChild.textContent = ends.length ? `${ends.length} endereço${ends.length > 1 ? 's' : ''}` : 'Nenhum endereço';
      } catch (e) { els[i].className = 'thumb erro'; els[i].lastChild.textContent = 'Não consegui ler'; }
      setP(i + 1, 0);
    }
    $('#ler-txt').textContent = achados ? 'Pronto!' : 'Não achei endereços';
  } catch (e) {
    $('#ler-txt').textContent = 'Não consegui abrir o leitor. Precisa de internet na primeira vez.';
  }
  const tot = pend.length;
  btn.textContent = tot ? `Ver endereços encontrados (${tot})` : 'Digitar os endereços';
  btn.disabled = false;
  if (tot > antes) toast(`${tot - antes} endereço(s) novo(s)`);
}
['#f-prints', '#f-prints2', '#f-prints3'].forEach(s => $(s).addEventListener('change', e => { lerPrints(e.target.files); e.target.value = ''; }));
$('#b-ver-end').onclick = () => goScr('conferir');

/* ---------- Digitar / colar ---------- */
async function digitar(titulo = 'Digitar endereço') {
  const v = await dialog(`<h3>${titulo}</h3><label class="lbl" for="d-end">Comece a digitar: número e pedaço da rua</label>
    <input id="d-end" name="end" placeholder="Ex.: 50 candi" required autocomplete="off" autocapitalize="off" spellcheck="false">
    <div id="d-sug" class="sug"></div>`, { ok: 'Adicionar', onOpen: f => autocompletar($('#d-end', f), $('#d-sug', f)) });
  return v && v.end.trim() ? arrumarEnd(v.end.trim()) : null;
}

/* ---------- Autocompletar endereço (Photon: grátis, sem chave) ----------
   "50 candi" → "Rua Cândido Gaffrée, 50 - Urca - CEP 22291-080". O CEP certo do trecho vem dos Correios. */
function pertoDeQuem() {
  const v = pend.filter(p => p.geo === 'ok' && hasLL(p));
  if (v.length) return { lat: v.reduce((a, p) => a + p.lat, 0) / v.length, lon: v.reduce((a, p) => a + p.lon, 0) / v.length };
  if (S.km.last && Date.now() - S.km.last.ts < 1800e3) return S.km.last;
  return { lat: -22.93, lon: -43.25 };
}
async function sugestoes(txt, signal) {
  const num = (txt.match(/\b(\d{1,5})\b/) || [])[1] || '';
  const q = txt.replace(/\b\d{1,5}\b/, ' ').replace(/[,-]/g, ' ').replace(/\s+/g, ' ').trim();
  if (q.replace(/[^A-Za-zÀ-ÿ]/g, '').length < 3) return [];
  const c = pertoDeQuem();
  const u = `https://photon.komoot.io/api/?limit=12&layer=street&lat=${c.lat}&lon=${c.lon}&bbox=${RIO_BOX.w},${RIO_BOX.s},${RIO_BOX.e},${RIO_BOX.n}&q=` + encodeURIComponent(q);
  const j = await (await fetch(u, { signal })).json();
  const vistos = new Map();
  for (const f of j.features || []) {
    const p = f.properties || {}; if (!p.name) continue;
    const bairro = p.district || p.locality || '', cidade = p.city || '';
    const k = semAcento(p.name + '|' + bairro);
    if (!vistos.has(k)) vistos.set(k, { rua: p.name, bairro, cidade, ceps: new Set(), lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0] });
    if (p.postcode) vistos.get(k).ceps.add(p.postcode);
  }
  return [...vistos.values()].slice(0, 6).map(x => ({ ...x, num, cep: x.ceps.size === 1 ? [...x.ceps][0] : '' }));
}
// CEP do trecho da rua pelo número (Correios: "de 0188 a 0528 - lado par", "até 0223 - lado ímpar", "de 1001 ao fim")
function cepServe(compl, n) {
  if (!compl) return true;
  const t = semAcento(compl);
  if (n % 2 === 0 && /lado impar/.test(t)) return false;
  if (n % 2 === 1 && /lado par/.test(t)) return false;
  const nums = (t.match(/\d+/g) || []).map(Number);
  if (/^ate\b/.test(t)) return n <= Math.max(...nums);
  if (/ao fim/.test(t)) return n >= Math.min(...nums);
  if (/^de\b/.test(t) && nums.length >= 2) return n >= Math.min(...nums) && n <= Math.max(...nums);
  return true;
}
async function cepDoNumero(s) {
  try {
    const nome = s.rua.replace(RE_TIPO_RUA, '').trim();
    const L = await (await fetch(`https://viacep.com.br/ws/RJ/${encodeURIComponent(s.cidade || 'Rio de Janeiro')}/${encodeURIComponent(nome)}/json/`)).json();
    const daRua = (Array.isArray(L) ? L : []).filter(x => ruaParecida(s.rua, x.logradouro) && (!s.bairro || mesmoNome(x.bairro, s.bairro)));
    const n = parseInt(s.num, 10);
    const ok = n ? daRua.filter(x => cepServe(x.complemento, n)) : daRua;
    return (ok.length === 1 ? ok[0] : daRua.length === 1 ? daRua[0] : null)?.cep || '';
  } catch (e) { return ''; }
}
const textoSug = s => [s.rua + (s.num ? ', ' + s.num : ''), s.bairro, s.cep ? 'CEP ' + s.cep : ''].filter(Boolean).join(' - ');
function autocompletar(inp, box) {
  let t = 0, ctl = null, lista = [];
  const mostrar = () => {
    box.innerHTML = lista.map((s, i) => `<button type="button" class="sug-i" data-i="${i}"><b>${esc(s.rua)}${s.num ? ', ' + esc(s.num) : ''}</b><small>${esc([s.bairro, s.cidade !== 'Rio de Janeiro' ? s.cidade : '', s.cep ? 'CEP ' + s.cep : ''].filter(Boolean).join(' · '))}</small></button>`).join('');
  };
  inp.addEventListener('input', () => {
    clearTimeout(t); if (ctl) ctl.abort();
    if (inp.dataset.escolhido === inp.value) return;
    t = setTimeout(async () => {
      ctl = new AbortController();
      try { lista = await sugestoes(inp.value, ctl.signal); mostrar(); } catch (e) { }
    }, 300);
  });
  box.addEventListener('click', async e => {
    const b = e.target.closest('.sug-i'); if (!b) return;
    const s = lista[+b.dataset.i];
    inp.value = textoSug(s); inp.dataset.escolhido = inp.value; box.innerHTML = '';
    if (!s.num) { inp.value = s.rua + ', '; inp.focus(); toast('Agora digite o número'); return; } // falta o número
    box.innerHTML = `<div class="sug-ok">✓ ${esc(inp.value)}</div>`;
    const cep = await cepDoNumero(s); if (cep) { s.cep = cep; inp.value = textoSug(s); inp.dataset.escolhido = inp.value; }
    box.innerHTML = `<div class="sug-ok">✓ ${esc(inp.value)}<small>Confira e toque em ${esc($('button[value=ok]', inp.form).textContent)}</small></div>`;
  });
}
$('#b-digitar').onclick = async () => { const a = await digitar(); if (a) { addEnderecos([a], 'digitado'); goScr('conferir'); } };
$('#b-add-dig').onclick = async () => { const a = await digitar(); if (a) { addEnderecos([a], 'digitado'); renderConferir(); } };
$('#b-colar').onclick = async () => {
  const v = await dialog(`<h3>Colar texto</h3><p class="muted small" style="margin:0">Cole a mensagem com os endereços (do WhatsApp, por exemplo). Um endereço por linha também funciona.</p><textarea name="t" required></textarea>`, { ok: 'Achar endereços' });
  if (!v) return;
  let ends = extrairEnderecos(v.t);
  if (!ends.length) ends = v.t.split('\n').map(s => s.trim()).filter(s => s.length > 6).map(arrumarEnd);
  const n = addEnderecos(ends, 'colado');
  toast(n ? `${n} endereço(s) encontrado(s)` : 'Não achei endereços nesse texto');
  if (n) goScr('conferir');
};

/* ---------- Tela Conferir ---------- */
function descPonto(which) {
  const v = S[which];
  if (v === 'gps') return { lbl: which === 'ini' ? 'Começa em · GPS' : 'Termina em · GPS', end: 'Minha localização agora' };
  if (v === 'ultima') return { lbl: 'Termina em', end: 'Na última entrega' };
  const p = S.places.find(x => x.id === v);
  if (!p) { S[which] = which === 'ini' ? 'gps' : 'ultima'; return descPonto(which); }
  return { lbl: (which === 'ini' ? 'Começa em · ' : 'Termina em · ') + p.nome, end: p.end };
}
// Distância de cada endereço até o meio dos outros: denuncia endereço achado no lugar errado
// Resultado a mais de 5 km da mediana das outras entregas (que estão no bairro da maioria)
function longeDoBairro(r, dica) {
  const v = pend.filter(x => x.geo === 'ok' && hasLL(x) && semAcento(x.bairro || '') === semAcento(dica));
  if (!v.length) return false;
  const med = k => { const a = v.map(x => x[k]).sort((a, b) => a - b); return a[Math.floor(a.length / 2)]; };
  return hav(r, { lat: med('lat'), lon: med('lon') }) > 5;
}
function longeDosOutros(p) {
  const outros = pend.filter(x => x !== p && x.on && x.geo === 'ok' && hasLL(x));
  if (!hasLL(p) || outros.length < 2) return 0;
  const escrito = partesEnd(p.end).bairro;
  if (escrito && !p.aprox && mesmoNome(p.bairro || '', escrito)) return 0; // achou no bairro escrito: está certo, só é longe
  const med = k => { const v = outros.map(x => x[k]).sort((a, b) => a - b); return v[Math.floor(v.length / 2)]; };
  const c = { lat: med('lat'), lon: med('lon') }, d = hav(p, c);
  const espalhado = outros.map(x => hav(x, c)).sort((a, b) => a - b)[Math.floor(outros.length / 2)];
  return d > Math.min(15, Math.max(5, espalhado * 4)) ? d : 0; // outras juntinhas: avisa a partir de 5 km
}
function statusEnd(p) {
  if (p.geo === 'wait') return '<span class="st-wait">Procurando no mapa…</span>';
  if (p.geo === 'erro') return '<span class="st-bad">Não achei no mapa. Toque no lápis pra corrigir</span>';
  const longe = longeDosOutros(p);
  if (longe) return `<span class="st-bad">Ficou a ${Math.round(longe)} km das outras entregas. Confira o endereço</span>`;
  if (p.manual) return '<span class="st-ok">Ponto ajustado por você ✓</span>';
  if (p.aprox) return `<span class="st-warn">Rua não achada: usei o centro de ${esc(p.bairro)}. Toque no alfinete e marque o lugar</span>`;
  if (p.exato) return '<span class="st-ok">Achado no número ✓</span>';
  if (partesEnd(p.end).numero) return '<span class="st-warn">Rua certa, número aproximado. O Waze acha o número; pra marcar a porta, toque no alfinete</span>';
  return '<span class="st-ok">Achado no mapa</span>';
}
// Mapa pra arrastar o alfinete até a porta certa. O ponto fica guardado pra sempre nesse endereço.
async function ajustarNoMapa(p) {
  const P = partesEnd(p.end);
  let pos = hasLL(p) ? { lat: p.lat, lon: p.lon } : (await centroBairro(P.bairro, P.cidade).catch(() => null)) || { lat: -22.9068, lon: -43.1729 };
  let mm = null;
  const v = await dialog(`<h3>Ajustar no mapa</h3>
    <p class="muted small" style="margin:0">${esc(limparEnd(p.end))}</p>
    <div id="aj-map" style="height:min(55dvh,380px);border-radius:14px;overflow:hidden;border:2px solid var(--line)"></div>
    <p class="muted small" style="margin:0">Arraste o mapa ou toque no lugar certo da entrega.</p>
    <input type="hidden" name="lat" value="${pos.lat}"><input type="hidden" name="lon" value="${pos.lon}">`, {
    ok: 'Guardar ponto',
    onOpen: f => {
      mm = L.map('aj-map', { zoomControl: true, attributionControl: false }).setView([pos.lat, pos.lon], hasLL(p) && !p.aprox ? 18 : 16);
      fundoMapa(mm);
      const mk = L.marker([pos.lat, pos.lon], { draggable: true }).addTo(mm);
      const set = ll => { mk.setLatLng(ll); f.lat.value = ll.lat; f.lon.value = ll.lng; };
      mk.on('dragend', () => set(mk.getLatLng()));
      mm.on('click', e => set(e.latlng));
      setTimeout(() => mm.invalidateSize(), 150);
    }
  });
  if (mm) mm.remove();
  if (!v) return null;
  const r = { lat: +v.lat, lon: +v.lon };
  S.fixos[chaveEnd({ ...P, bairro: P.bairro || p.bairro || '' })] = r;
  if (!P.bairro && p.bairro) S.fixos[chaveEnd(P)] = r; // vale também sem o bairro escrito
  save(true);
  return r;
}
function renderConferir() {
  const a = descPonto('ini'), b = descPonto('fim');
  $('#ini-lbl').textContent = a.lbl; $('#ini-end').textContent = a.end;
  $('#fim-lbl').textContent = b.lbl; $('#fim-end').textContent = b.end;
  const nP = new Set(pend.map(p => p.origem).filter(o => o.startsWith('print'))).size;
  $('#conf-sub').textContent = pend.length ? `${pend.length} endereço${pend.length > 1 ? 's' : ''}` + (nP ? ` em ${nP} print${nP > 1 ? 's' : ''}` : '') : 'Nenhum endereço ainda';
  $('#conf-list').innerHTML = pend.length ? pend.map(p => `
    <div class="card" data-id="${p.id}">
      <input type="checkbox" ${p.on ? 'checked' : ''} aria-label="Incluir na rota" data-k="on">
      <div class="col g4 grow">
        <span class="end">${esc(p.end)}</span>
        <span class="small muted">${esc([p.bairro, p.origem].filter(Boolean).join(' · '))}</span>
        ${statusEnd(p)}
      </div>
      <div class="col g6">
        <button class="sq-btn" data-k="ed" aria-label="Editar endereço"><svg viewBox="0 0 24 24"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4z"/></svg></button>
        <button class="sq-btn" data-k="aj" aria-label="Ajustar o ponto no mapa"><svg viewBox="0 0 24 24"><path d="M12 21s-7-6.2-7-12a7 7 0 0114 0c0 5.8-7 12-7 12z"/><circle cx="12" cy="9" r="2.5"/></svg></button>
        <button class="sq-btn" data-k="rm" aria-label="Remover endereço"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
      </div>
    </div>`).join('') : '<p class="empty">Leia um print ou digite um endereço pra começar.</p>';
  const n = pend.filter(p => p.on).length;
  $('#b-montar').textContent = n ? `Montar rota com ${n} parada${n > 1 ? 's' : ''}` : 'Montar rota';
  $('#b-montar').disabled = !n;
}
function renderConferirSoft() { if (!$('#s-conferir').hidden) renderConferir(); }
$('#conf-list').addEventListener('click', async e => {
  const card = e.target.closest('.card'); if (!card) return;
  const p = pend.find(x => x.id === card.dataset.id); const k = e.target.closest('[data-k]')?.dataset.k;
  if (k === 'on') { p.on = e.target.checked; renderConferir(); }
  if (k === 'rm') { pend = pend.filter(x => x !== p); renderConferir(); }
  if (k === 'ed') {
    const v = await dialog(`<h3>Corrigir endereço</h3><label class="lbl" for="d-e">Endereço com número e bairro</label><input id="d-e" name="end" value="${esc(p.end)}" required autocomplete="off" spellcheck="false"><div id="d-sug" class="sug"></div>`, { ok: 'Salvar', onOpen: f => autocompletar($('#d-e', f), $('#d-sug', f)) });
    if (v && v.end.trim()) { p.end = limparEnd(arrumarEnd(v.end.trim()), true) || v.end.trim(); localizar(p); }
  }
  if (k === 'aj') {
    const r = await ajustarNoMapa(p);
    if (r) { Object.assign(p, r, { geo: 'ok', exato: true, manual: true, aprox: false }); renderConferir(); toast('Ponto guardado: da próxima vez esse endereço já cai aqui'); }
  }
});
$$('.ab-row').forEach(b => b.onclick = () => { abaPonto = b.dataset.ponto; goScr('pontos'); });

/* ---------- Tela Começo e fim ---------- */
let abaPonto = 'ini';
function renderPontos() {
  $$('#s-pontos .seg button').forEach(b => b.classList.toggle('on', b.dataset.aba === abaPonto));
  const sel = S[abaPonto];
  const ops = [{ id: 'gps', nome: 'Minha localização agora', det: 'Usa o GPS do celular' },
  ...S.places.map(p => ({ id: p.id, nome: p.nome, det: p.end + (p.bairro ? ' · ' + p.bairro : ''), del: true }))];
  if (abaPonto === 'fim') ops.push({ id: 'ultima', nome: 'Na última entrega', det: 'Não volta pra nenhum lugar' });
  $('#pontos-list').innerHTML = ops.map(o => `<div class="row"><button class="opt ${o.id === sel ? 'on' : ''}" data-id="${o.id}"><span class="rd"></span><span class="col grow"><b>${esc(o.nome)}</b><small>${esc(o.det)}</small></span></button>${o.del ? `<button class="sq-btn" data-del="${o.id}" aria-label="Apagar ${esc(o.nome)}"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button>` : ''}</div>`).join('');
}
$$('#s-pontos .seg button').forEach(b => b.onclick = () => { abaPonto = b.dataset.aba; renderPontos(); });
$('#pontos-list').addEventListener('click', async e => {
  const d = e.target.closest('[data-del]');
  if (d) {
    const p = S.places.find(x => x.id === d.dataset.del);
    if (await confirmar('Apagar lugar?', `"${p.nome}" sai da lista de lugares salvos.`, 'Apagar')) {
      S.places = S.places.filter(x => x !== p); save(); renderPontos();
    }
    return;
  }
  const o = e.target.closest('.opt'); if (!o) return;
  S[abaPonto] = o.dataset.id; save(); renderPontos();
});
async function salvarLugar(nome, end) {
  toast('Procurando no mapa…');
  const r = await geocode(end);
  if (!r) { toast('Não achei esse endereço no mapa. Confira o número e o bairro.', 4000); return null; }
  const p = { id: uid(), nome: nome || 'Lugar', end: arrumarEnd(end), ...r };
  S.places.push(p); save(); return p;
}
$('#f-busca').addEventListener('submit', async e => {
  e.preventDefault();
  const q = $('#busca').value.trim(); if (!q) return;
  const ant = S.places.find(p => p.temp); if (ant) S.places = S.places.filter(p => p !== ant);
  const p = await salvarLugar('Endereço buscado', q);
  if (p) { p.temp = true; S[abaPonto] = p.id; $('#busca').value = ''; save(); renderPontos(); toast('Pronto, endereço escolhido'); }
});
async function dlgLugar(end = '') {
  const v = await dialog(`<h3>Salvar lugar</h3>
    <label class="lbl" for="l-n">Nome</label><input id="l-n" name="nome" placeholder="Casa, Coleta, Loja…" required>
    <label class="lbl" for="l-e">Endereço com número e bairro</label><input id="l-e" name="end" value="${esc(end)}" required>`, { ok: 'Salvar' });
  if (!v) return;
  const p = await salvarLugar(v.nome.trim(), v.end.trim());
  if (p) { S[abaPonto] = p.id; save(); renderPontos(); toast(`"${p.nome}" salvo`); }
}
$('#b-salvar-lugar').onclick = () => dlgLugar();
$('#f-print-lugar').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  toast('Lendo o print…', 8000);
  try {
    const w = await getOCR(); ocrProg = () => { };
    const { data } = await w.recognize(await prepararImagem(f));
    const ends = extrairEnderecos(data.text);
    if (!ends.length) toast('Não achei endereço nesse print');
    dlgLugar(ends[0] || '');
  } catch (err) { toast('Não consegui ler o print'); }
});

/* ---------- Montar a rota ---------- */
async function resolverPonto(which) {
  const v = S[which];
  if (v === 'ultima') return null;
  if (v === 'gps') {
    try { const p = await posicaoAtual(); return { nome: 'Minha localização', end: 'Onde você estava', lat: p.lat, lon: p.lon, tipo: 'gps' }; }
    catch (e) { throw new Error('Não consegui pegar o GPS. Ligue a localização ou escolha um lugar salvo pro ' + (which === 'ini' ? 'começo' : 'fim') + '.'); }
  }
  const p = S.places.find(x => x.id === v);
  return { nome: p.nome, end: p.end, lat: p.lat, lon: p.lon, tipo: 'lugar' };
}
function matrizReta(pts) { return pts.map(a => pts.map(b => hav(a, b) * FATOR_RUA)); }

async function calcularRota(ini, stops, fim) {
  const ok = stops.filter(hasLL), sem = stops.filter(s => !hasLL(s));
  const pts = [ini, ...ok, ...(fim ? [fim] : [])];
  let m;
  // Custo de cada trecho = minutos + km pelas ruas (respeitando mão e contramão).
  // Assim a ordem escolhida é a de menor tempo e menor km juntos.
  try { const T = await osrmTable(pts); m = T.dist.map((r, i) => r.map((km, j) => km + (T.dur[i][j] ?? 1e9) / 60)); }
  catch (e) { m = matrizReta(pts); }
  const ord = melhorOrdem(m, !!fim);
  const ordered = ord.map(i => ok[i - 1]);
  const seq = [ini, ...ordered, ...(fim ? [fim] : [])];
  let geo;
  try { geo = ttOk() ? await tomtomRoute(seq).catch(() => osrmRoute(seq)) : await osrmRoute(seq); }
  catch (e) {
    const legs = seq.slice(1).map((p, i) => hav(seq[i], p) * FATOR_RUA);
    const km = legs.reduce((a, b) => a + b, 0);
    geo = { km, min: km / 22 * 60, geom: seq.map(p => [p.lat, p.lon]), legs, aprox: true };
  }
  ordered.forEach((s, i) => s.leg = geo.legs[i]);
  return { stops: [...ordered, ...sem], km: geo.km, min: geo.min, geom: geo.geom, aprox: !!geo.aprox, transito: !!geo.transito, fimLeg: fim ? geo.legs[geo.legs.length - 1] : 0 };
}

$('#b-montar').onclick = async () => {
  const sel = pend.filter(p => p.on);
  if (!sel.length) return;
  const msg = $('#conf-msg'); msg.className = 'msg'; msg.textContent = 'Montando a rota…';
  const btn = $('#b-montar'); btn.disabled = true;
  try {
    if (sel.some(p => p.geo === 'wait')) { msg.textContent = 'Esperando terminar de achar os endereços no mapa…'; await geoQueue; }
    const ini = await resolverPonto('ini');
    const fim = await resolverPonto('fim');
    const stops = sel.map(p => ({ id: p.id, end: p.end, bairro: p.bairro || '', lat: p.lat, lon: p.lon, exato: !!p.exato, aprox: !!p.aprox, done: false }));
    const r = await calcularRota(ini, stops, fim);
    S.route = { id: uid(), date: dayKey(), criadaEm: Date.now(), kmIni: kmDia(dayKey()).km, ini, fim, ...r };
    save();
    pend = [];
    msg.textContent = '';
    const sem = r.stops.filter(s => !hasLL(s)).length;
    if (sem) toast(`${sem} endereço(s) sem mapa ficaram no fim da lista`, 4000);
    goScr('rota');
  } catch (e) {
    msg.className = 'msg err'; msg.textContent = e.message || 'Não consegui montar a rota. Tente de novo.';
  } finally { btn.disabled = false; renderConferirSoft(); }
};

/* ---------- Tela da rota ---------- */
let map = null, mapLayer = null, mapPts = [];
function enquadrar() {
  if (!map || $('#s-rota').hidden) return;
  map.invalidateSize();
  if (mapPts.length > 1) map.fitBounds(mapPts, { padding: [36, 36], maxZoom: 16 });
  else if (mapPts.length) map.setView(mapPts[0], 15);
}
new ResizeObserver(() => enquadrar()).observe($('#map'));
const wazeURL = s => hasLL(s) && s.exato !== false ? `https://waze.com/ul?ll=${s.lat},${s.lon}&navigate=yes` : `https://waze.com/ul?q=${encodeURIComponent(comCidade(expandEnd(limparEnd(s.end))))}&navigate=yes`;
function mkIcon(txt, bg, ring) {
  return L.divIcon({ className: '', html: `<div class="mk" style="background:${bg}">${txt}</div>`, iconSize: [30, 30], iconAnchor: [15, 15] });
}
const CASA = '<svg viewBox="0 0 24 24" style="width:14px;height:14px;stroke:#fff;stroke-width:2.6"><path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/></svg>';
// Fundo do mapa: estilo limpo parecido com o Google (OpenFreeMap, grátis e sem chave, dados do OpenStreetMap).
// Se o celular não conseguir desenhar (sem WebGL ou sem internet pro estilo), usa o mapa padrão do OpenStreetMap.
const carregarCSS = href => { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = href; document.head.appendChild(l); };
async function fundoMapa(m) {
  if (ttOk()) { // mapa da TomTom (com a chave do usuário)
    L.tileLayer(`${TT}/map/1/tile/basic/main/{z}/{x}/{y}.png?key=${encodeURIComponent(ttKey())}&tileSize=512&language=pt-BR&view=Unified`,
      { tileSize: 512, zoomOffset: -1, minZoom: 1, maxZoom: 21, attribution: '© TomTom © OpenStreetMap' }).addTo(m);
    return;
  }
  const padrao = () => L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(m);
  try {
    if (!window.maplibregl) {
      carregarCSS('https://cdn.jsdelivr.net/npm/maplibre-gl@5.24.2/dist/maplibre-gl.css');
      await carregarScript('https://cdn.jsdelivr.net/npm/maplibre-gl@5.24.2/dist/maplibre-gl.js');
      await carregarScript('https://cdn.jsdelivr.net/npm/@maplibre/maplibre-gl-leaflet@0.1.4/leaflet-maplibre-gl.js');
    }
    const c = document.createElement('canvas');
    if (!(c.getContext('webgl2') || c.getContext('webgl'))) throw new Error('sem webgl');
    L.maplibreGL({ style: 'https://tiles.openfreemap.org/styles/liberty', attribution: '© OpenFreeMap © OpenStreetMap' }).addTo(m);
  } catch (e) { padrao(); }
}
function desenharMapa() {
  const R = S.route; if (!R || !window.L) return;
  if (!map) {
    map = L.map('map', { zoomControl: false, attributionControl: true });
    fundoMapa(map);
  }
  if (mapLayer) mapLayer.remove();
  mapLayer = L.layerGroup().addTo(map);
  const nx = paradaAtual(R);
  if (R.geom?.length > 1) L.polyline(R.geom, { color: '#276ef1', weight: 5, opacity: .9, dashArray: R.aprox ? '6 10' : null }).addTo(mapLayer);
  const pts = [];
  if (hasLL(R.ini)) { L.marker([R.ini.lat, R.ini.lon], { icon: mkIcon('A', '#276ef1') }).addTo(mapLayer); pts.push([R.ini.lat, R.ini.lon]); }
  R.stops.forEach((s, i) => { if (!hasLL(s)) return; L.marker([s.lat, s.lon], { icon: mkIcon(s.done ? '✓' : i + 1, s.done ? '#05944f' : i === nx ? '#276ef1' : '#000') }).addTo(mapLayer); pts.push([s.lat, s.lon]); });
  if (R.fim && hasLL(R.fim)) { L.marker([R.fim.lat, R.fim.lon], { icon: mkIcon(CASA, '#000') }).addTo(mapLayer); pts.push([R.fim.lat, R.fim.lon]); }
  mapPts = pts;
  enquadrar();
  setTimeout(enquadrar, 300);
}
let selId = null; // parada escolhida pelo usuário (fora da ordem)
const paradaAtual = R => { const i = R.stops.findIndex(s => s.id === selId && !s.done); return i >= 0 ? i : R.stops.findIndex(s => !s.done); };
function renderRota() {
  const R = S.route;
  if (!R) { goScr('inicio'); return; }
  const n = R.stops.length, prox = R.stops.findIndex(s => !s.done), nx = paradaAtual(R);
  $('#rota-sum').textContent = `${kmTxt(R.km)} · ~${Math.round(R.min)} min${R.aprox ? ' (aprox.)' : R.transito ? ' com trânsito' : ''}`;
  if (nx >= 0) {
    const s = R.stops[nx];
    $('#prox').innerHTML = `<div class="prox"><div class="col g4"><small>${nx === prox ? 'Próxima parada' : 'Parada escolhida'} · ${nx + 1} de ${n}</small><b>${esc(s.end)}</b><small>${esc([s.bairro, s.leg ? kmTxt(s.leg) + ' da anterior' : (hasLL(s) ? '' : 'Sem mapa: o Waze busca pelo texto')].filter(Boolean).join(' · '))}</small></div>
      <div class="grid2"><a class="btn w" href="${esc(wazeURL(s))}" target="_blank" rel="noopener"><svg viewBox="0 0 24 24"><path d="M3 11l18-8-8 18-2-8z"/></svg>Abrir no Waze</a><button class="btn o" data-done="${nx}">Entregue ✓</button></div>${nx !== prox ? `<button class="btn" style="color:#fff;min-height:40px;font-size:14px;text-decoration:underline" data-sel="">Voltar pra próxima da ordem (${prox + 1})</button>` : ''}</div>`;
  } else {
    $('#prox').innerHTML = `<div class="prox fim"><div class="col g4"><small>${n} de ${n} entregues</small><b>Rota concluída!</b>${R.fim ? `<small>Falta voltar: ${esc(R.fim.nome)}</small>` : ''}</div>
      <div class="grid2">${R.fim ? `<a class="btn w" href="${esc(wazeURL({ ...R.fim, exato: true }))}" target="_blank" rel="noopener">Ir pro fim no Waze</a>` : ''}<button class="btn o" id="b-concluir" ${R.fim ? '' : 'style="grid-column:1/-1"'}>Encerrar rota</button></div></div>`;
    $('#b-concluir').onclick = encerrarRota;
  }
  const abRow = (pin, t, d, which) => `<div class="li ab">${pin}<span class="t grow"><b>${t}</b> · ${esc(d)}</span>${which ? `<button class="link" style="border:0;background:none;min-height:44px" data-ponto2="${which}">Mudar</button>` : ''}</div>`;
  const pinA = '<span style="width:36px;display:grid;place-items:center"><span class="pin a" style="width:26px;height:26px;font-size:12px">A</span></span>';
  const pinH = `<span style="width:36px;display:grid;place-items:center"><span class="pin h" style="width:26px;height:26px">${CASA}</span></span>`;
  $('#rota-list').innerHTML =
    abRow(pinA, 'Começa', R.ini.tipo === 'gps' ? 'Minha localização' : `${R.ini.nome}, ${R.ini.end}`, null) +
    R.stops.map((s, i) => `<div class="li ${s.done ? 'done' : ''} ${i === nx ? 'sel' : ''}">
      <span class="n ${s.done ? 'ok' : i === nx ? 'nx' : ''}">${s.done ? '✓' : i + 1}</span>
      <button class="col grow pick" ${s.done ? 'disabled' : `data-sel="${esc(s.id)}"`} aria-label="Escolher parada ${i + 1}"><span class="t">${esc(s.end)}</span><span class="d">${esc(s.done ? [s.bairro, 'entregue ' + fmtHora(s.doneAt)].filter(Boolean).join(' · ') : [s.bairro, s.aprox ? 'local aproximado' : '', i === nx ? (i === prox ? 'próxima' : 'escolhida') : (s.leg ? kmTxt(s.leg) : ''), hasLL(s) ? '' : 'sem mapa'].filter(Boolean).join(' · '))}</span></button>
      ${s.done ? `<button class="btn ghost" style="min-height:44px;padding:0 8px" data-undo="${i}">Desfazer</button>` : `<span class="mv"><a class="sq-btn wz" href="${esc(wazeURL(s))}" target="_blank" rel="noopener" aria-label="Abrir parada ${i + 1} no Waze"><svg viewBox="0 0 24 24"><path d="M3 11l18-8-8 18-2-8z"/></svg></a><button class="sq-btn" data-up="${i}" aria-label="Subir parada ${i + 1}"><svg viewBox="0 0 24 24"><path d="M12 19V5M5 12l7-7 7 7"/></svg></button><button class="sq-btn" data-dn="${i}" aria-label="Descer parada ${i + 1}"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12l7 7 7-7"/></svg></button></span>`}
    </div>`).join('') +
    (R.fim ? abRow(pinH, 'Termina', R.fim.tipo === 'gps' ? 'Onde você começou' : `${R.fim.nome}, ${R.fim.end}`, null) : abRow(pinH, 'Termina', 'na última entrega', null));
  // Google Maps com o que falta
  const rest = R.stops.filter(s => !s.done);
  // Endereço com número que o mapa aberto não achou exato: manda o texto, pro Google achar o número certo
  const pt = s => hasLL(s) && (s.exato || s.tipo || !partesEnd(s.end || '').numero) ? `${s.lat},${s.lon}` : comCidade(expandEnd(limparEnd(s.end)));
  const dest = R.fim ? R.fim : rest[rest.length - 1];
  const wps = (R.fim ? rest : rest.slice(0, -1)).slice(0, 9);
  $('#b-maps').href = dest ? 'https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=' + encodeURIComponent(pt(dest)) + (wps.length ? '&waypoints=' + encodeURIComponent(wps.map(pt).join('|')) : '') : '#';
  desenharMapa();
}
$('#s-rota').addEventListener('click', async e => {
  const R = S.route; if (!R) return;
  const t = e.target.closest('[data-done],[data-undo],[data-up],[data-dn],[data-sel]'); if (!t) return;
  if (t.dataset.sel != null) { selId = t.dataset.sel || null; renderRota(); $('#prox').scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
  if (t.dataset.done != null) { const s = R.stops[+t.dataset.done]; s.done = true; s.doneAt = Date.now(); selId = null; toast('Entrega marcada ✓'); }
  if (t.dataset.undo != null) { const s = R.stops[+t.dataset.undo]; s.done = false; delete s.doneAt; }
  const mv = (i, j) => { if (j < 0 || j >= R.stops.length || R.stops[j].done) return; [R.stops[i], R.stops[j]] = [R.stops[j], R.stops[i]]; R.manual = true; };
  if (t.dataset.up != null) mv(+t.dataset.up, +t.dataset.up - 1);
  if (t.dataset.dn != null) mv(+t.dataset.dn, +t.dataset.dn + 1);
  save(); renderRota(); renderInicio();
  if (t.dataset.up != null || t.dataset.dn != null) atualizarTrajeto();
});
// Depois de mudar a ordem na mão: recalcula só o desenho e os km, sem mudar a ordem.
let trajT = 0;
function atualizarTrajeto() {
  clearTimeout(trajT);
  trajT = setTimeout(async () => {
    const R = S.route; if (!R) return;
    const seq = [R.ini, ...R.stops.filter(hasLL), ...(R.fim ? [R.fim] : [])];
    try {
      const g = ttOk() ? await tomtomRoute(seq).catch(() => osrmRoute(seq)) : await osrmRoute(seq); R.km = g.km; R.min = g.min; R.geom = g.geom; R.aprox = false; R.transito = !!g.transito;
      R.stops.filter(hasLL).forEach((s, i) => s.leg = g.legs[i]);
    } catch (e) {
      R.geom = seq.map(p => [p.lat, p.lon]); R.aprox = true;
      R.km = seq.slice(1).reduce((a, p, i) => a + hav(seq[i], p) * FATOR_RUA, 0); R.min = R.km / 22 * 60;
    }
    save(); if (!$('#s-rota').hidden) renderRota();
  }, 500);
}
// Reorganizar: parte de onde você está agora (ou da última entrega feita) e reordena o que falta.
$('#b-reorg').onclick = async () => {
  const R = S.route; if (!R) return;
  const feitas = R.stops.filter(s => s.done), rest = R.stops.filter(s => !s.done);
  if (rest.length < 2) { toast('Não tem o que reorganizar'); return; }
  toast('Reorganizando…');
  let ini;
  try { const p = await posicaoAtual(8000); ini = { lat: p.lat, lon: p.lon }; } catch (e) { const ult = [...feitas].reverse().find(hasLL); ini = ult || R.ini; }
  const r = await calcularRota(ini, rest, R.fim);
  R.stops = [...feitas, ...r.stops]; R.manual = false;
  save(); atualizarTrajeto(); renderRota(); toast('Ordem atualizada');
};
$('#b-add-parada').onclick = async () => {
  const a = await digitar('Nova parada'); if (!a) return;
  const R = S.route; toast('Procurando no mapa…');
  const g = await geocode(a);
  const s = { id: uid(), end: a, bairro: g?.bairro || '', lat: g ? g.lat : NaN, lon: g ? g.lon : NaN, exato: !!g?.exato, done: false };
  R.stops.push(s); save();
  if (!g) toast('Não achei no mapa, ficou no fim. O Waze busca pelo texto.', 4000);
  $('#b-reorg').click();
};
async function encerrarRota() {
  const R = S.route; if (!R) return;
  const feitas = R.stops.filter(s => s.done).length;
  if (feitas < R.stops.length && !(await confirmar('Encerrar a rota?', `Faltam ${R.stops.length - feitas} entrega(s). A rota vai pro histórico.`, 'Encerrar'))) return;
  S.routesDone.push(resumoRota(R));
  S.routesDone = S.routesDone.slice(-300);
  S.route = null; save(); goScr('inicio');
}
$('#b-fim-rota').onclick = encerrarRota;
// Tudo que fica guardado de uma rota encerrada
function resumoRota(R) {
  const fim = Date.now();
  const kmGPS = R.kmIni != null && R.date === dayKey() ? Math.max(0, kmDia(dayKey()).km - R.kmIni) : null;
  return {
    id: R.id, date: R.date, inicio: R.criadaEm || null, fim,
    ini: R.ini ? (R.ini.tipo === 'gps' ? 'Minha localização' : R.ini.nome) : '',
    fimNome: R.fim ? (R.fim.tipo === 'gps' ? 'Minha localização' : R.fim.nome) : 'Última entrega',
    n: R.stops.length, feitas: R.stops.filter(s => s.done).length,
    km: R.km, min: R.min, kmGPS,
    stops: R.stops.map(s => ({ end: s.end, bairro: s.bairro || '', done: !!s.done, doneAt: s.doneAt || null }))
  };
}

/* ---------- Início ---------- */
function renderInicio() {
  $('#hoje-data').textContent = fmtDiaLongo(new Date());
  const R = S.route;
  if (R) {
    const n = R.stops.length, f = R.stops.filter(s => s.done).length, nx = R.stops.find(s => !s.done);
    $('#rota-hoje').innerHTML = `<button class="rh" data-go="rota"><div class="row-sb"><span class="big">${f} de ${n}</span><span class="small muted">entregues · ${kmTxt(R.km)}</span></div>
      <div class="bar-p"><div style="width:${n ? f / n * 100 : 0}%"></div></div>
      <span>${nx ? `Próxima: <b>${esc(nx.end)}</b>` : '<b>Todas entregues!</b>'}</span>
      <span class="btn pri" style="min-height:52px;font-size:16px">Continuar rota</span></button>`;
  } else {
    $('#rota-hoje').innerHTML = `<p class="empty">Nenhuma rota em andamento. Leia um print pra começar.</p>`;
  }
  const ontem = dayKey(addDays(new Date(), -1));
  const ro = S.routesDone.filter(r => r.date === ontem);
  const ontemTxt = ro.length ? `<span>Ontem · ${ro.reduce((a, r) => a + r.feitas, 0)} entregas</span><span>${kmTxt(ro.reduce((a, r) => a + r.km, 0))}</span>` : '';
  $('#rota-ontem').innerHTML = ontemTxt;
  const nh = S.routesDone.length;
  $('#b-hist').textContent = nh ? `Histórico de rotas (${nh}) →` : 'Histórico de rotas →';
}

/* ---------- Chave da TomTom ---------- */
function renderTomTom() { $('#b-tomtom').textContent = ttKey() ? 'Mapa TomTom: ligado ✓' : 'Mapa TomTom: desligado (ligar)'; }
$('#b-tomtom').onclick = async () => {
  const v = await dialog(`<h3>Mapa TomTom</h3>
    <p class="muted small">Com a chave grátis da TomTom, o app acha o endereço pelo número, calcula a rota com o trânsito de agora e usa o mapa da TomTom. Sem chave, usa o mapa gratuito.</p>
    <label class="col g4"><span class="small"><b>Chave (API Key)</b></span><input name="k" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Cole a chave aqui" value="${esc(ttKey())}"></label>
    <p class="muted small">A chave fica guardada só neste celular. Pra desligar, apague e salve.</p>`, { ok: 'Salvar' });
  if (!v) return;
  const k = (v.k || '').trim(), antes = ttKey();
  if (k) {
    S.ttKey = k; ttFalhou = 0; toast('Testando a chave…');
    try { const c = await tomtomGeo('Avenida Rio Branco, 1, Centro, Rio de Janeiro'); if (!c.length) throw new Error('vazio'); }
    catch (e) { S.ttKey = antes; toast(String(e.message).includes('40') ? 'Chave recusada pela TomTom. Confira se copiou inteira.' : 'Não deu pra testar a chave (sem internet?). Tente de novo.', 5000); return; }
  } else S.ttKey = '';
  if (S.ttKey !== antes) { // endereços já buscados são refeitos com a fonte nova; mapa recarrega
    for (const key of Object.keys(S.geoCache)) if (!key.startsWith('bairro:')) delete S.geoCache[key];
    if (map) { map.remove(); map = null; mapLayer = null; }
  }
  save(true); renderTomTom(); toast(S.ttKey ? 'TomTom ligada ✓' : 'TomTom desligada: usando o mapa gratuito');
};
renderTomTom();
