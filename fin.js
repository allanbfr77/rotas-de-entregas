/* Rotas de Entregas — aba Financeiro: ganhos por app, gastos, lucro, meta */
'use strict';
const CATS = ['Combustível', 'Manutenção', 'Alimentação', 'Celular / internet', 'Aluguel da moto', 'Outros'];
let finPer = 'dia', finRef = new Date();

function periodo() {
  const r = new Date(finRef.getFullYear(), finRef.getMonth(), finRef.getDate());
  if (finPer === 'dia') return { a: r, b: r };
  if (finPer === 'semana') { const dow = (r.getDay() + 6) % 7; const a = addDays(r, -dow); return { a, b: addDays(a, 6) }; }
  return { a: new Date(r.getFullYear(), r.getMonth(), 1), b: new Date(r.getFullYear(), r.getMonth() + 1, 0) };
}
function diasDo(p) { const out = []; for (let d = new Date(p.a); d <= p.b; d = addDays(d, 1)) out.push(dayKey(d)); return out; }
function rotuloPeriodo(p) {
  const hoje = dayKey(), k = dayKey(p.a);
  if (finPer === 'dia') return k === hoje ? 'Hoje' : k === dayKey(addDays(new Date(), -1)) ? 'Ontem' : fmtDiaLongo(p.a);
  if (finPer === 'semana') return diasDo(p).includes(hoje) ? 'Esta semana' : `Semana de ${fmtDiaCurto(p.a)} a ${fmtDiaCurto(p.b)}`;
  return cap(MESES[p.a.getMonth()]) + (p.a.getFullYear() !== new Date().getFullYear() ? ' de ' + p.a.getFullYear() : '');
}
const ganhoTipo = () => S.metaTipo || 'bruto';

// jornada ligada num dia do período: as horas seguem subindo, então a sobra por hora cai devagar
let finDias = [];
const jornadaNoPeriodo = () => S.km.active && !S.km.paused && finDias.includes(S.km.day);
function resumo(dias) {
  finDias = dias;
  const set = new Set(dias);
  const L = S.fin.filter(f => set.has(f.date));
  const ganhos = L.filter(f => f.tipo === 'ganho').reduce((a, f) => a + f.valor, 0);
  const gastos = L.filter(f => f.tipo === 'gasto').reduce((a, f) => a + f.valor, 0);
  const qtd = L.filter(f => f.tipo === 'ganho').reduce((a, f) => a + (f.qtd || 0), 0);
  let horas = 0, km = 0;
  dias.forEach(k => { const d = kmDia(k); horas += d.horas; km += d.km; });
  const porApp = {};
  L.filter(f => f.tipo === 'ganho').forEach(f => porApp[f.app] = (porApp[f.app] || 0) + f.valor);
  const diasTrab = new Set(L.filter(f => f.tipo === 'ganho').map(f => f.date)).size;
  return { L, ganhos, gastos, lucro: ganhos - gastos, qtd, horas, km, porApp, diasTrab };
}

function renderFin() {
  const p = periodo(), dias = diasDo(p), r = resumo(dias);
  $$('#fin-seg button').forEach(b => b.classList.toggle('on', b.dataset.per === finPer));
  $('#fin-per-txt').textContent = rotuloPeriodo(p);
  $('#fin-periodo-lbl').textContent = rotuloPeriodo(p);
  $('#fin-lucro').textContent = brl(r.lucro);
  $('#fin-lucro-sub').textContent = `de lucro · ${brl(r.ganhos)} ganhos − ${brl(r.gastos)} gastos`;
  $('#fin-next').disabled = dias.includes(dayKey()) || p.a > new Date();

  // Meta
  const base = ganhoTipo() === 'lucro' ? r.lucro : r.ganhos, nomeBase = ganhoTipo() === 'lucro' ? 'lucro' : 'ganhos';
  if (finPer === 'dia') {
    const falta = S.meta - base, pct = S.meta > 0 ? Math.max(0, Math.min(100, base / S.meta * 100)) : 0;
    const hoje = dias[0] === dayKey();
    $('#meta-card').innerHTML = `<div class="meta ${falta <= 0 ? 'ok' : ''}">
      <span class="small">Meta diária · ${brl(S.meta)} de ${nomeBase}</span>
      <b class="big">${falta <= 0 ? (hoje ? 'Meta de hoje batida! ' : 'Meta batida! ') + (falta < 0 ? brl(-falta) + ' a mais' : '') : `Faltam ${brl(falta)} pra bater a meta${hoje ? ' de hoje' : ''}`}</b>
      <div class="bar-p"><div style="width:${pct}%"></div></div></div>`;
  } else {
    const metaP = S.meta * Math.max(r.diasTrab, 1);
    $('#meta-card').innerHTML = `<div class="meta ${base >= metaP && r.diasTrab ? 'ok' : ''}"><span class="small">${r.diasTrab} dia(s) trabalhado(s) · meta ${brl(S.meta)} por dia</span>
      <b class="big">Média de ${brl(r.diasTrab ? base / r.diasTrab : 0)} de ${nomeBase} por dia</b>
      <div class="bar-p"><div style="width:${metaP ? Math.min(100, base / metaP * 100) : 0}%"></div></div></div>`;
  }

  const porHora = r.horas > 0.05 ? brl(r.lucro / r.horas) : '—';
  const porKm = r.km > 0.5 ? brl(r.lucro / r.km) : '—';
  $('#fin-stats').innerHTML = [
    ['Sobra por hora rodada', porHora, r.horas > 0.05 ? horasTxt(r.horas) + ' rodadas' + (jornadaNoPeriodo() ? ' · jornada contando' : '') : (finPer === 'dia' ? 'Toque pra informar as horas' : 'Sem horas registradas'), 'horas'],
    ['Corridas e entregas', String(r.qtd), r.qtd ? brl(r.ganhos / r.qtd) + ' cada, em média' : 'Nenhuma lançada'],
    ['Km rodados', kmTxt(r.km), 'da aba KM'],
    ['Sobra por km', porKm, 'lucro ÷ km']
  ].map(([t, v, s, k]) => `<${k ? 'button' : 'div'} class="stat" ${k ? `data-stat="${k}" style="background:#fff;text-align:left;font:inherit;color:inherit;cursor:pointer"` : ''}><span>${t}</span><b>${v}</b><span>${s}</span></${k ? 'button' : 'div'}>`).join('');

  const maxA = Math.max(...Object.values(r.porApp), 1);
  const apps = APPS.filter(a => r.porApp[a.id]).sort((a, b) => r.porApp[b.id] - r.porApp[a.id]);
  $('#fin-apps').innerHTML = apps.length ? apps.map(a => `<div class="app-row">${logoHTML(a.id)}<div class="col g4"><div class="row-sb"><b>${esc(a.nome)}</b><b>${brl(r.porApp[a.id])}</b></div><div class="bar-p"><div style="width:${r.porApp[a.id] / maxA * 100}%"></div></div></div></div>`).join('') : '<p class="empty">Nenhum ganho nesse período.</p>';

  const L = r.L.slice().sort((a, b) => b.ts - a.ts);
  $('#fin-list').innerHTML = L.length ? L.map(f => {
    const ic = f.tipo === 'ganho' ? logoHTML(f.app, 36) : `<span class="logo" style="width:36px;height:36px;background:#f4f4f4;color:#b42318">−</span>`;
    const tit = f.tipo === 'ganho' ? `${appById(f.app).nome}${f.qtd ? ` · ${f.qtd} ${f.qtd > 1 ? 'corridas' : 'corrida'}` : ''}` : f.cat;
    const quando = finPer === 'dia' ? fmtHora(f.ts) : fmtDiaCurto(parseDay(f.date));
    return `<div class="fl">${ic}<div class="col grow"><b>${esc(tit)}</b><span class="small muted">${esc([quando, f.obs].filter(Boolean).join(' · '))}</span></div><span class="v ${f.tipo === 'gasto' ? 'neg' : ''}">${f.tipo === 'gasto' ? '−' : ''}${brl(f.valor)}</span><button class="sq-btn x" data-fdel="${f.id}" aria-label="Apagar lançamento"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>`;
  }).join('') : '<p class="empty">Nada lançado nesse período.</p>';
}

$$('#fin-seg button').forEach(b => b.onclick = () => { finPer = b.dataset.per; finRef = new Date(); renderFin(); });
$('#fin-prev').onclick = () => { finRef = finPer === 'dia' ? addDays(finRef, -1) : finPer === 'semana' ? addDays(finRef, -7) : new Date(finRef.getFullYear(), finRef.getMonth() - 1, 1); renderFin(); };
$('#fin-next').onclick = () => { finRef = finPer === 'dia' ? addDays(finRef, 1) : finPer === 'semana' ? addDays(finRef, 7) : new Date(finRef.getFullYear(), finRef.getMonth() + 1, 1); renderFin(); };

const diaPadrao = () => finPer === 'dia' ? dayKey(finRef) : dayKey();
function tsDoDia(k) { return k === dayKey() ? Date.now() : parseDay(k).getTime() + 12 * 3600e3; }

$('#b-ganho').onclick = async () => {
  const ult = S.fin.filter(f => f.tipo === 'ganho').slice(-1)[0]?.app || 'ifood';
  const v = await dialog(`<h3>Novo ganho</h3>
    <span class="lbl">App</span>
    <div class="apps-pick" id="pick">${APPS.map(a => `<button type="button" data-app="${a.id}" class="${a.id === ult ? 'on' : ''}">${logoHTML(a.id, 34)}${esc(a.nome)}</button>`).join('')}</div>
    <span data-val="app" data-v="${ult}" hidden></span>
    <div class="grid2"><div class="col g6"><label class="lbl" for="g-v">Valor (R$)</label><input id="g-v" name="valor" inputmode="decimal" placeholder="0,00" required></div>
    <div class="col g6"><label class="lbl" for="g-q">Corridas</label><input id="g-q" name="qtd" inputmode="numeric" value="1"></div></div>
    <label class="lbl" for="g-d">Dia</label><input id="g-d" name="date" type="date" value="${diaPadrao()}" max="${dayKey()}">
    <label class="lbl" for="g-o">Observação (opcional)</label><input id="g-o" name="obs" placeholder="Gorjeta, bônus…">`, {
    ok: 'Salvar ganho', onOpen: f => {
      $('#pick', f).onclick = e => { const b = e.target.closest('[data-app]'); if (!b) return; $$('#pick button', f).forEach(x => x.classList.toggle('on', x === b)); $('[data-val=app]', f).dataset.v = b.dataset.app; };
    }
  });
  if (!v) return;
  const valor = parseMoney(v.valor);
  if (!(valor > 0)) { toast('Valor inválido'); return; }
  const date = v.date || dayKey();
  S.fin.push({ id: uid(), date, ts: tsDoDia(date), tipo: 'ganho', app: v.app, valor, qtd: Math.max(0, parseInt(v.qtd) || 0), obs: v.obs.trim() });
  save(); renderFin(); toast(`${brl(valor)} lançado`);
};
$('#b-gasto').onclick = async () => {
  const v = await dialog(`<h3>Novo gasto</h3>
    <label class="lbl" for="x-c">Tipo</label><select id="x-c" name="cat">${CATS.map(c => `<option>${c}</option>`).join('')}</select>
    <label class="lbl" for="x-v">Valor (R$)</label><input id="x-v" name="valor" inputmode="decimal" placeholder="0,00" required>
    <label class="lbl" for="x-d">Dia</label><input id="x-d" name="date" type="date" value="${diaPadrao()}" max="${dayKey()}">
    <label class="lbl" for="x-o">Observação (opcional)</label><input id="x-o" name="obs" placeholder="Posto, oficina…">`, { ok: 'Salvar gasto' });
  if (!v) return;
  const valor = parseMoney(v.valor);
  if (!(valor > 0)) { toast('Valor inválido'); return; }
  const date = v.date || dayKey();
  S.fin.push({ id: uid(), date, ts: tsDoDia(date), tipo: 'gasto', cat: v.cat, valor, obs: v.obs.trim() });
  save(); renderFin(); toast(`Gasto de ${brl(valor)} lançado`);
};
$('#fin-list').addEventListener('click', async e => {
  const b = e.target.closest('[data-fdel]'); if (!b) return;
  const f = S.fin.find(x => x.id === b.dataset.fdel);
  if (await confirmar('Apagar lançamento?', `${f.tipo === 'ganho' ? appById(f.app).nome : f.cat} · ${brl(f.valor)}`, 'Apagar')) { S.fin = S.fin.filter(x => x !== f); save(); renderFin(); }
});
$('#fin-stats').addEventListener('click', async e => {
  if (!e.target.closest('[data-stat=horas]') || finPer !== 'dia') return;
  const k = dayKey(finRef), d = kmDia(k);
  const v = await dialog(`<h3>Horas rodadas</h3><p class="muted small" style="margin:0">${d.horasGPS > 0.05 ? `A jornada da aba KM marcou ${horasTxt(d.horasGPS)}. Se quiser, troque pelo valor certo.` : 'Sem jornada marcada na aba KM nesse dia. Informe quantas horas você rodou.'}</p>
    <label class="lbl" for="h-h">Horas (ex.: 8,5 ou 8:30)</label><input id="h-h" name="h" inputmode="decimal" value="${d.horas > 0.05 ? horasTxt(d.horas).replace('h', ':') : ''}">`, { ok: 'Salvar' });
  if (!v) return;
  const s = v.h.trim(); let h = NaN;
  if (s.includes(':')) { const [a, b] = s.split(':').map(Number); h = a + (b || 0) / 60; } else h = parseMoney(s);
  kmDiaObj(k).horasManual = isFinite(h) && h > 0 ? h : null; save(); renderFin(); renderKm();
});
$('#b-meta').onclick = async () => {
  const v = await dialog(`<h3>Meta diária</h3><label class="lbl" for="m-v">Valor por dia (R$)</label><input id="m-v" name="meta" inputmode="decimal" value="${String(S.meta).replace('.', ',')}" required>
    <label class="lbl" for="m-t">A meta conta</label><select id="m-t" name="tipo"><option value="bruto" ${ganhoTipo() === 'bruto' ? 'selected' : ''}>Ganhos (sem tirar os gastos)</option><option value="lucro" ${ganhoTipo() === 'lucro' ? 'selected' : ''}>Lucro (ganhos menos gastos)</option></select>`, { ok: 'Salvar meta' });
  if (!v) return;
  const m = parseMoney(v.meta); if (!(m > 0)) { toast('Valor inválido'); return; }
  S.meta = m; S.metaTipo = v.tipo; save(); renderFin(); toast('Meta atualizada');
};
