/* Rotas de Entregas — núcleo: dados, utilidades, mapa/endereços */
'use strict';
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const sleep = ms => new Promise(r => setTimeout(r, ms));

/* ---------- Dados guardados no celular ---------- */
const KEY = 'rotas-entregas-v1';
const GEO_V = 5; // muda quando a busca de endereço melhora (descarta resultados antigos)
const DEF = {
  places: [],            // {id, nome, end, lat, lon, bairro}
  fixos: {},             // pontos ajustados à mão no mapa: endereço → {lat, lon} (não são apagados)
  ini: 'gps', fim: 'ultima',
  route: null,           // {id, date, stops:[...], ini:{}, fim:{}, km, min, geom, ordered}
  routesDone: [],        // resumo das rotas encerradas {date, n, km}
  fin: [],               // {id, date, ts, tipo:'ganho'|'gasto', app, cat, valor, qtd, obs}
  meta: 200,
  km: { active: false, paused: false, day: null, last: null, segs: [], days: {} },
  geoCache: {}
};
let S = load();
if (S.geoV !== GEO_V) { S.geoCache = {}; S.geoV = GEO_V; }
function load() {
  try { const s = JSON.parse(localStorage.getItem(KEY) || 'null'); if (s) return { ...structuredClone(DEF), ...s, km: { ...DEF.km, ...(s.km || {}) } }; } catch (e) { }
  return structuredClone(DEF);
}
let saveT = 0;
function save(now) {
  clearTimeout(saveT);
  const w = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { toast('Não consegui salvar no celular'); } };
  now ? w() : (saveT = setTimeout(w, 250));
}
window.addEventListener('pagehide', () => save(true));

/* ---------- Datas e números ---------- */
const pad2 = n => String(n).padStart(2, '0');
const dayKey = (d = new Date()) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const parseDay = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const DIAS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const fmtDiaLongo = d => `${cap(DIAS[d.getDay()])}, ${d.getDate()} de ${MESES[d.getMonth()]}`;
const fmtDiaCurto = d => `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}`;
const fmtHora = ts => { const d = new Date(ts); return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`; };
const brl = v => (v < 0 ? '-' : '') + 'R$ ' + Math.abs(v).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const kmTxt = (km, d = 1) => km.toFixed(d).replace('.', ',') + ' km';
const parseMoney = s => { s = String(s).trim().replace(/[^\d,.-]/g, ''); if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.'); const v = parseFloat(s); return isFinite(v) ? v : NaN; };
const horasTxt = h => { const m = Math.round(h * 60); return `${Math.floor(m / 60)}h${pad2(m % 60)}`; };

/* ---------- Distância ---------- */
function hav(a, b) {
  const R = 6371, r = Math.PI / 180, dl = (b.lat - a.lat) * r, dn = (b.lon - a.lon) * r;
  const x = Math.sin(dl / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dn / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}
const hasLL = p => p && isFinite(p.lat) && isFinite(p.lon);
const FATOR_RUA = 1.35; // linha reta → caminho por ruas (média urbana)

/* ---------- Interface: aviso e janelas ---------- */
let toastT = 0;
function toast(t, ms = 2600) { const el = $('#toast'); el.textContent = t; el.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('show'), ms); }

// Abre uma janela com um formulário. Resolve com os valores (objeto) ou null se cancelar.
function dialog(html, { onOpen, ok = 'Salvar', danger } = {}) {
  return new Promise(res => {
    const dlg = $('#dlg'), f = $('#dlg-form');
    f.innerHTML = html + `<div class="grid2 dlg-acts"><button type="button" class="btn sec" value="x">Cancelar</button><button class="btn ${danger ? 'pri dark' : 'pri'}" value="ok" style="min-height:52px;font-size:16px">${esc(ok)}</button></div>`;
    let done = false;
    const end = v => { if (done) return; done = true; dlg.close(); res(v); };
    f.onsubmit = e => {
      e.preventDefault();
      const fd = new FormData(f), o = {};
      for (const [k, v] of fd) o[k] = v;
      $$('[data-val]', f).forEach(el => o[el.dataset.val] = el.dataset.v);
      end(o);
    };
    $('button[value=x]', f).onclick = () => end(null);
    dlg.oncancel = e => { e.preventDefault(); end(null); };
    dlg.showModal();
    onOpen && onOpen(f);
    const first = $('input:not([type=hidden]),textarea', f); first && setTimeout(() => first.focus(), 50);
  });
}
const confirmar = (titulo, txt, ok = 'Sim') => dialog(`<h3>${esc(titulo)}</h3><p style="margin:0">${esc(txt)}</p>`, { ok, danger: true }).then(v => !!v);

/* ---------- Teclado do celular: janela cabe acima dele ---------- */
(() => {
  const vv = window.visualViewport; if (!vv) return;
  const upd = () => {
    const r = document.documentElement.style;
    r.setProperty('--vvh', vv.height + 'px'); r.setProperty('--vvt', vv.offsetTop + 'px');
    document.documentElement.classList.toggle('kb', vv.height < window.innerHeight * 0.8);
  };
  vv.addEventListener('resize', upd); vv.addEventListener('scroll', upd); upd();
})();
// campo tocado dentro da janela: rola até ele ficar visível
document.addEventListener('focusin', e => {
  if (!e.target.closest('dialog') || !e.target.matches('input,textarea,select')) return;
  setTimeout(() => e.target.scrollIntoView({ block: 'center', behavior: 'smooth' }), 300);
});

/* ---------- Endereços: limpar, localizar no mapa ---------- */
const RJ_BOX = { s: -23.40, n: -20.75, w: -44.95, e: -40.90 }; // estado do RJ
const RIO_BOX = { s: -23.10, n: -22.55, w: -43.85, e: -42.75 }; // Grande Rio (capital, Niterói, Baixada)
const inRJ = p => p.lat > RJ_BOX.s && p.lat < RJ_BOX.n && p.lon > RJ_BOX.w && p.lon < RJ_BOX.e;

const CIDADES = ['Rio de Janeiro', 'Niterói', 'São Gonçalo', 'Duque de Caxias', 'Nova Iguaçu', 'São João de Meriti', 'Belford Roxo', 'Nilópolis', 'Mesquita', 'Queimados', 'Itaboraí', 'Maricá', 'Magé', 'Japeri', 'Seropédica', 'Itaguaí', 'Guapimirim', 'Petrópolis'];
const semAcento = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
const RE_TIPO_RUA = /^(rua|r\.|avenida|av\.?|estrada|estr\.?|travessa|trav\.?|tv\.?|pra[çc]a|p[çc]a\.?|alameda|al\.?|rodovia|rod\.?|largo|lgo\.?|ladeira|lad\.?|beco|vila|servid[ãa]o|caminho|via|condom[ií]nio)\b/i;
const RE_COMPL = /^(ap(to|artamento)?|apt|bl(oco)?|casa|sala|loja|lote|lt|qd|quadra|andar|fundos|frente|cobertura|cob|cond(om[ií]nio)?|torre|edif[ií]cio|ed|portaria|port|kit|kitnet|sobrado|lj|sl|conj(unto)?|perto|pr[oó]x(imo)?|em frente|ao lado|ref(er[eê]ncia)?)\b/i;

const expandEnd = a => a
  .replace(/^R\.\s*/i, 'Rua ').replace(/^Av\.?\s+/i, 'Avenida ').replace(/^Estr\.?\s+/i, 'Estrada ')
  .replace(/^Tv\.?\s+|^Trav\.?\s+/i, 'Travessa ').replace(/^P[çc]a\.?\s+/i, 'Praça ').replace(/^Al\.?\s+/i, 'Alameda ').replace(/^Lgo\.?\s+/i, 'Largo ').replace(/^Lad\.?\s+/i, 'Ladeira ');

// Separa o endereço em rua, número, bairro e cidade. Ignora complemento (apto, bloco…), CEP e lixo do print.
function partesEnd(a) {
  let s = ' ' + expandEnd(String(a).trim()) + ' ';
  const cep = (s.match(/\b\d{5}-?\d{3}\b/) || [''])[0];
  s = s.replace(/\bCEP[:\s]*/i, ' ').replace(/\b\d{5}-?\d{3}\b/, ' ')
    .replace(/\bs\s*\/\s*n\b|\bsn\b|\bsem n[úu]mero\b/gi, ' , ')            // sem número
    .replace(/[,\s]n[º°o]?\s*\.?\s*(\d{1,5})\b/gi, ', $1')                   // N 420, nº 420, n. 420
    .replace(/\s+[-–—]\s+/g, ' , ').replace(/[()]/g, ' ').replace(/\s\/\s*\S{0,3}\s/g, ' , ');
  const segs = s.split(',').map(x => x.replace(/\s{2,}/g, ' ').trim()).filter(x => x && !/^[\W_]+$/.test(x));
  let rua = '', numero = '', bairro = '', cidade = '';
  for (let i = 0; i < segs.length; i++) {
    let g = segs[i];
    if (!rua) {
      const m = g.match(/^(.*?[A-Za-zÀ-ÿ.])\s+(\d{1,5}[A-Za-z]?)$/); // "Rua X 300"
      if (m && RE_TIPO_RUA.test(m[1])) { rua = m[1]; numero = m[2]; continue; }
      if (RE_TIPO_RUA.test(g) || i === 0) { rua = g; continue; }
    }
    if (RE_COMPL.test(g)) continue;
    if (/^\d{1,5}[A-Za-z]?$/.test(g)) { if (!numero) numero = g; continue; }  // número (ou resto de complemento)
    if (/^(rj|rio)$/i.test(g)) continue;
    const g2 = g.replace(/\s*[-/]?\s*\b(rj|brasil)\b\.?$/i, '').trim();
    const cid = CIDADES.find(c => semAcento(c) === semAcento(g2));
    if (cid) { cidade = cid; continue; }
    if (/[A-Za-zÀ-ÿ]{3,}/.test(g2) && !/\d{3,}/.test(g2)) bairro = g2.replace(/(\s+[A-Za-zÀ-ÿ]{1,2})+$/, '').replace(/^\d{1,2}\s+/, '').trim(); // tira lixo do print no fim ("2 URCA TP Yv" → "URCA")            // último nome que sobrou = bairro
  }
  return { rua: rua.replace(/\s+\d{1,5}[A-Za-z]?$/, '').trim(), numero, bairro, cidade: cidade || 'Rio de Janeiro', cep };
}
// Endereço limpo (sem complemento) para mostrar/abrir no Waze
function limparEnd(a, comCep = false) { const p = partesEnd(a); return [p.rua + (p.numero ? ', ' + p.numero : ''), p.bairro, comCep && p.cep ? 'CEP ' + p.cep : ''].filter(Boolean).join(' - '); }
// Chave do endereço para lembrar pontos ajustados à mão
const chaveEnd = p => semAcento([p.rua, p.numero, p.bairro].join('|'));
const comCidade = a => /rio de janeiro|niter[oó]i|s[aã]o gon[cç]alo|duque de caxias|nova igua[cç]u|\b[- ,]rj\b/i.test(a) ? a : a + ', Rio de Janeiro, RJ';

let geoQueue = Promise.resolve(), lastNom = 0;
const bairroDe = a => a.suburb || a.neighbourhood || a.city_district || a.quarter || a.residential || '';
async function nominatim(q, box = RIO_BOX) {
  const wait = Math.max(0, 1100 - (Date.now() - lastNom)); if (wait) await sleep(wait);
  lastNom = Date.now();
  const u = 'https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&countrycodes=br&addressdetails=1&accept-language=pt-BR&bounded=1'
    + `&viewbox=${box.w},${box.n},${box.e},${box.s}&q=` + encodeURIComponent(q);
  const r = await fetch(u, { headers: { 'Accept': 'application/json' } });
  if (!r.ok) throw new Error('nominatim ' + r.status);
  return (await r.json()).map(x => { const a = x.address || {}; return { lat: +x.lat, lon: +x.lon, bairro: bairroDe(a), cidade: a.city || a.town || a.municipality || '', rua: a.road || '', exato: !!a.house_number, tipo: x.addresstype || x.type }; });
}
async function photon(q) {
  const u = 'https://photon.komoot.io/api/?limit=5&lat=-22.9&lon=-43.3&q=' + encodeURIComponent(q);
  const r = await fetch(u); if (!r.ok) throw new Error('photon ' + r.status);
  const j = await r.json();
  return (j.features || []).map(f => { const p = f.properties || {}; return { lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0], bairro: p.district || p.locality || '', cidade: p.city || '', rua: p.street || p.name || '', exato: !!p.housenumber, tipo: p.osm_value }; })
    .filter(c => c.lat > RIO_BOX.s && c.lat < RIO_BOX.n && c.lon > RIO_BOX.w && c.lon < RIO_BOX.e);
}
/* ---------- TomTom (opcional: só com a chave grátis do usuário, guardada no celular) ----------
   Acha endereço pelo número, rota com trânsito e mapa. Sem chave, ou se falhar, usa os serviços abertos. */
const TT = 'https://api.tomtom.com';
const ttKey = () => (S.ttKey || '').trim();
let ttFalhou = 0; // marca quando a TomTom recusou (chave errada ou cota): volta pro aberto por 10 min
const ttOk = () => !!ttKey() && Date.now() - ttFalhou > 600000;
async function tomtomGeo(q, perto) {
  const c = perto || { lat: -22.92, lon: -43.35 }; // perto do bairro, quando se sabe qual é
  const u = `${TT}/search/2/geocode/${encodeURIComponent(q)}.json?key=${encodeURIComponent(ttKey())}&countrySet=BR&language=pt-BR&limit=8&lat=${c.lat}&lon=${c.lon}`;
  const r = await fetch(u);
  if (r.status === 403 || r.status === 401 || r.status === 429) { ttFalhou = Date.now(); throw new Error('tomtom ' + r.status); }
  if (!r.ok) throw new Error('tomtom ' + r.status);
  return ((await r.json()).results || []).map(x => {
    const a = x.address || {};
    return { lat: x.position.lat, lon: x.position.lon, bairro: a.municipalitySubdivision || '', cidade: a.municipality || '', rua: a.streetName || '',
      exato: (x.type === 'Point Address' || x.type === 'Address Range') && !!a.streetNumber, tipo: x.type === 'Geography' ? 'suburb' : x.type, fonte: 'tomtom' };
  }).filter(c => c.lat > RIO_BOX.s && c.lat < RIO_BOX.n && c.lon > RIO_BOX.w && c.lon < RIO_BOX.e);
}
// Correios (ViaCEP, grátis): CEP → rua, bairro, cidade. Guardado.
async function viaCep(cep) {
  const k = 'cep:' + cep.replace(/\D/g, '');
  if (k in S.geoCache) return S.geoCache[k];
  try {
    const r = await fetch(`https://viacep.com.br/ws/${cep.replace(/\D/g, '')}/json/`); const j = await r.json();
    const res = j.erro ? null : { rua: j.logradouro || '', bairro: j.bairro || '', cidade: j.localidade || '' };
    S.geoCache[k] = res; save(); return res;
  } catch (e) { return null; }
}
// Busca nas fontes e junta tudo: quem escolhe é a nota (rua, tipo da via, bairro, número).
// TomTom com número exato na rua certa já basta; senão compara com o mapa aberto também.
async function buscar(q, perto) {
  let c = [];
  if (ttOk()) { try { c = await tomtomGeo(q, perto); } catch (e) { } }
  const qp = partesEnd(q);
  const bom = c.some(x => x.exato && ruaParecida(qp.rua, x.rua) && (!tipoVia(qp.rua) || tipoVia(qp.rua) === tipoVia(x.rua)) && (!qp.bairro || mesmoNome(x.bairro, qp.bairro)));
  if (!bom) { try { c = c.concat(await nominatim(q)); } catch (e) { } }
  if (!c.length) { try { c = await photon(q); } catch (e) { } }
  return c;
}
const mesmoNome = (a, b) => { a = semAcento(a); b = semAcento(b); return !!a && !!b && (a === b || a.includes(b) || b.includes(a)); };
const RAIO_BAIRRO = 4; // km: tolerância em volta do centro do bairro

// Centro do bairro (guardado), usado para conferir se o resultado faz sentido
async function centroBairro(bairro, cidade) {
  if (!bairro) return null;
  const key = 'bairro:' + semAcento(bairro + ' ' + cidade);
  if (key in S.geoCache) return S.geoCache[key];
  const c = await buscar(`${bairro}, ${cidade}, RJ`);
  const best = c.find(x => mesmoNome(x.bairro, bairro) || ['suburb', 'neighbourhood', 'quarter', 'city_district', 'borough', 'island', 'locality', 'residential', 'administrative'].includes(x.tipo)) || null;
  const res = best ? { lat: best.lat, lon: best.lon } : null;
  S.geoCache[key] = res; save();
  return res;
}
// Nome da rua parecido? (sem acento, sem "Rua/Av", aceita abreviação: "Alm." = "Almirante")
const PEQ = new Set(['da', 'de', 'do', 'das', 'dos', 'e']);
function distEd(a, b) { // quantas letras trocar/tirar/pôr pra uma palavra virar a outra
  if (Math.abs(a.length - b.length) > 2) return 9;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}
function ruaParecida(a, b) {
  const tk = x => semAcento(String(x).replace(RE_TIPO_RUA, '')).split(' ').filter(t => t.length > 1 && !PEQ.has(t));
  const A = tk(a), B = tk(b); if (!A.length || !B.length) return false;
  // aceita abreviação e erro pequeno de leitura do print ("Gafree" = "Gaffree", "Corea" = "Correa")
  const bate = t => B.some(u => u === t || (t.length >= 3 && u.startsWith(t)) || (u.length >= 3 && t.startsWith(u)) || (Math.min(t.length, u.length) >= 4 && distEd(t, u) <= (Math.min(t.length, u.length) >= 5 ? 2 : 1)));
  return A.filter(bate).length / A.length >= 0.6;
}
// Nota de cada resultado: a rua tem que bater; bairro e distância do centro do bairro confirmam.
// Tipo da via normalizado (Rua, Avenida, Travessa...): "Rua São Sebastião" não é "Avenida São Sebastião"
const TIPOS = [['avenida', /^av(enida)?\b/], ['rua', /^r(ua)?\b/], ['travessa', /^(travessa|trav|tv)\b/], ['estrada', /^estr(ada)?\b/],
  ['praca', /^p(raca|ca)\b/], ['alameda', /^al(ameda)?\b/], ['rodovia', /^rod(ovia)?\b/], ['largo', /^(largo|lgo)\b/], ['ladeira', /^lad(eira)?\b/], ['beco', /^beco\b/], ['vila', /^vila\b/], ['caminho', /^caminho\b/]];
const tipoVia = r => { const t = semAcento(String(r || '')); const f = TIPOS.find(([, re]) => re.test(t)); return f ? f[0] : ''; };
function nota(c, p, centro) {
  if (!ruaParecida(p.rua, c.rua)) return -99;
  let n = 2;
  const tp = tipoVia(p.rua), tc = tipoVia(c.rua);
  if (tp && tc && tp !== tc) n -= 4;   // tipo de via diferente: só serve se não houver outra
  if (p.bairro && mesmoNome(c.bairro, p.bairro)) n += 4;
  if (centro) { const d = hav(centro, c); if (d <= RAIO_BAIRRO) n += 3; else if (d > 10) return -99; }
  else if (p.bairro && c.bairro && !mesmoNome(c.bairro, p.bairro)) n -= 1;
  if (c.exato) n += 2;
  if (c.cidade && !mesmoNome(c.cidade, p.cidade)) n -= 3;
  return n;
}
// Localiza um endereço. Só aceita resultado com a mesma rua, no bairro escrito (ou perto dele).
// Se não achar a rua, usa o centro do bairro e marca como aproximado.
function geocode(addr, dicaBairro = '') {
  const job = geoQueue.then(async () => {
    const p = partesEnd(addr);
    // CEP no endereço: confirma rua e bairro pelos Correios (corrige erro de leitura do print)
    if (p.cep) {
      const c = await viaCep(p.cep);
      if (c && c.rua && (!p.rua || ruaParecida(p.rua, c.rua) || ruaParecida(c.rua, p.rua))) { p.rua = c.rua; if (c.bairro) p.bairro = c.bairro; if (c.cidade) p.cidade = c.cidade; }
      else if (c && !c.rua && c.bairro && !p.bairro) p.bairro = c.bairro; // CEP geral da cidade/bairro
    }
    if (!p.bairro && dicaBairro) p.bairro = dicaBairro; // veio sem bairro: usa o das outras entregas
    const fx = S.fixos[chaveEnd(p)];
    if (fx) return { lat: fx.lat, lon: fx.lon, bairro: p.bairro, exato: true, manual: true }; // ajustado por você
    const key = semAcento([p.rua, p.numero, p.bairro, p.cidade].join('|'));
    if (S.geoCache[key]) return S.geoCache[key];
    if (!p.rua) return null;
    const centro = await centroBairro(p.bairro, p.cidade);
    const B = p.bairro ? p.bairro + ', ' : '';
    const tries = [];
    if (p.numero) tries.push(`${p.rua}, ${p.numero}, ${B}${p.cidade}`);
    if (p.numero && p.bairro) tries.push(`${p.rua}, ${p.numero}, ${p.cidade}`);
    tries.push(`${p.rua}, ${B}${p.cidade}`);
    if (p.bairro) tries.push(`${p.rua}, ${p.cidade}`);
    let best = null, bn = 1;
    for (const q of tries) {
      for (const c of await buscar(q, centro)) { const n = nota(c, p, centro); if (n > bn) { bn = n; best = c; } }
      if (best && (best.exato || !p.numero)) break;   // achou o número (ou não tem número): para
    }
    let res = null;
    if (best) res = { lat: best.lat, lon: best.lon, bairro: best.bairro || p.bairro, exato: best.exato && !!p.numero };
    else if (centro) res = { lat: centro.lat, lon: centro.lon, bairro: p.bairro, exato: false, aprox: true };
    if (res && !res.aprox) res = await naRua(res, p.rua);
    if (res) { S.geoCache[key] = res; save(); }
    return res;
  });
  geoQueue = job.catch(() => { });
  return job;
}

/* ---------- Caminho por ruas (OSRM, mapa aberto) ---------- */
const OSRM = 'https://router.project-osrm.org';
const ll = p => `${p.lon.toFixed(6)},${p.lat.toFixed(6)}`;
async function osrmTable(pts) {
  const r = await fetch(`${OSRM}/table/v1/driving/${pts.map(ll).join(';')}?annotations=distance,duration`);
  if (!r.ok) throw new Error('osrm'); const j = await r.json(); if (j.code !== 'Ok') throw new Error(j.code);
  return { dist: j.distances.map(r => r.map(v => (v ?? 1e9) / 1000)), dur: j.durations };
}
async function osrmRoute(pts) {
  const r = await fetch(`${OSRM}/route/v1/driving/${pts.map(ll).join(';')}?overview=full&geometries=geojson`);
  if (!r.ok) throw new Error('osrm'); const j = await r.json(); if (j.code !== 'Ok') throw new Error(j.code);
  const rt = j.routes[0];
  return { km: rt.distance / 1000, min: rt.duration / 60, geom: rt.geometry.coordinates.map(c => [c[1], c[0]]), legs: rt.legs.map(l => l.distance / 1000) };
}
// Gruda o ponto na rua mais próxima por onde carro/moto passa (a busca às vezes cai no meio do
// quarteirão, num beco ou numa área só de pedestres). Só move até 150 m; sem internet, deixa como está.
async function naRua(p, rua = '') {
  try {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 6000);
    const r = await fetch(`${OSRM}/nearest/v1/driving/${ll(p)}?number=4`, { signal: ctl.signal });
    clearTimeout(t);
    const j = await r.json(), ws = j.code === 'Ok' && j.waypoints || [];
    // prefere a rua do endereço (evita grudar na rua da esquina); senão, a mais próxima
    const w = (rua && ws.find(w => w.name && ruaParecida(w.name, rua) && w.distance <= 150)) || ws[0];
    if (w && w.distance <= 150) return { ...p, lat: w.location[1], lon: w.location[0], rua: w.name || '' };
  } catch (e) { }
  return p;
}
// Rota pela TomTom na ordem dada, com o trânsito de agora. Mesmo formato do osrmRoute.
async function tomtomRoute(pts) {
  const locs = pts.map(p => `${p.lat.toFixed(6)},${p.lon.toFixed(6)}`).join(':');
  const r = await fetch(`${TT}/routing/1/calculateRoute/${locs}/json?key=${encodeURIComponent(ttKey())}&traffic=true&departAt=now&routeType=fastest&travelMode=car`);
  if (r.status === 403 || r.status === 401 || r.status === 429) { ttFalhou = Date.now(); throw new Error('tomtom ' + r.status); }
  if (!r.ok) throw new Error('tomtom ' + r.status);
  const rt = (await r.json()).routes[0];
  return { km: rt.summary.lengthInMeters / 1000, min: rt.summary.travelTimeInSeconds / 60, transito: true,
    geom: rt.legs.flatMap(l => l.points.map(p => [p.latitude, p.longitude])), legs: rt.legs.map(l => l.summary.lengthInMeters / 1000) };
}
// Distância por ruas entre 2 pontos (usada no KM quando o sinal cai). Sem internet: linha reta × fator.
async function distRuas(a, b) {
  const reta = hav(a, b);
  if (reta < 0.15) return { km: reta, metodo: 'reta' };
  try {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 8000);
    const r = await fetch(`${OSRM}/route/v1/driving/${ll(a)};${ll(b)}?overview=false`, { signal: ctl.signal });
    clearTimeout(t);
    const j = await r.json();
    if (j.code === 'Ok') return { km: j.routes[0].distance / 1000, metodo: 'ruas' };
  } catch (e) { }
  return { km: reta * FATOR_RUA, metodo: 'estimado' };
}

/* ---------- Ordem das paradas ----------
   m[i][j] = custo de i→j. 0 = começo (fixo). fimFixo: último índice é o fim (fixo). */
function melhorOrdem(m, fimFixo) {
  const n = m.length, mid = [];
  for (let i = 1; i < (fimFixo ? n - 1 : n); i++) mid.push(i);
  const custo = p => { let c = 0, prev = 0; for (const i of p) { c += m[prev][i]; prev = i; } if (fimFixo) c += m[prev][n - 1]; return c; };
  if (mid.length <= 1) return mid;
  if (mid.length <= 8) { // testa todas as ordens
    let best = null, bc = Infinity;
    const perm = (arr, l) => {
      if (l === arr.length) { const c = custo(arr); if (c < bc) { bc = c; best = arr.slice(); } return; }
      for (let i = l; i < arr.length; i++) { [arr[l], arr[i]] = [arr[i], arr[l]]; perm(arr, l + 1); [arr[l], arr[i]] = [arr[i], arr[l]]; }
    };
    perm(mid.slice(), 0); return best;
  }
  // vizinho mais próximo + melhorias (2-opt e mover uma parada)
  let left = mid.slice(), p = [], cur = 0;
  while (left.length) { let bi = 0; left.forEach((j, k) => { if (m[cur][j] < m[cur][left[bi]]) bi = k; }); cur = left.splice(bi, 1)[0]; p.push(cur); }
  let bc = custo(p), imp = true, g = 0;
  while (imp && g++ < 60) {
    imp = false;
    for (let i = 0; i < p.length - 1; i++) for (let k = i + 1; k < p.length; k++) {
      const q = [...p.slice(0, i), ...p.slice(i, k + 1).reverse(), ...p.slice(k + 1)], c = custo(q);
      if (c < bc - 1e-9) { p = q; bc = c; imp = true; }
    }
    for (let i = 0; i < p.length; i++) for (let k = 0; k < p.length; k++) {
      if (i === k) continue; const q = p.slice(); const [x] = q.splice(i, 1); q.splice(k, 0, x); const c = custo(q);
      if (c < bc - 1e-9) { p = q; bc = c; imp = true; }
    }
  }
  return p;
}

/* ---------- GPS de uma vez ---------- */
function posicaoAtual(timeout = 15000) {
  return new Promise((res, rej) => {
    if (!navigator.geolocation) return rej(new Error('sem gps'));
    navigator.geolocation.getCurrentPosition(p => res({ lat: p.coords.latitude, lon: p.coords.longitude, acc: p.coords.accuracy }), rej, { enableHighAccuracy: true, timeout, maximumAge: 30000 });
  });
}

/* ---------- Apps de entrega ---------- */
// Cores de identificação. Pra usar o logo de verdade, coloque o arquivo em logos/<id>.png
const APPS = [
  { id: 'ifood', nome: 'iFood', bg: '#ea1d2c', fg: '#fff', txt: 'iFood' },
  { id: 'uber', nome: 'Uber', bg: '#000', fg: '#fff', txt: 'Uber' },
  { id: '99', nome: '99', bg: '#ffdd00', fg: '#000', txt: '99' },
  { id: 'euentrego', nome: 'Eu Entrego', bg: '#0b5cff', fg: '#fff', txt: 'EE' },
  { id: 'particular', nome: 'Particular', bg: '#3f3f46', fg: '#fff', txt: 'Part.' }
];
const appById = id => APPS.find(a => a.id === id) || APPS[APPS.length - 1];
const logoHTML = (id, size = 40) => {
  const a = appById(id);
  return `<span class="logo" style="width:${size}px;height:${size}px;background:${a.bg};color:${a.fg}"><img src="logos/${a.id}.png" alt="" onerror="this.remove()">${esc(a.txt)}</span>`;
};
