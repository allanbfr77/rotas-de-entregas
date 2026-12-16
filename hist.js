/* Rotas de Entregas — histórico das rotas encerradas */
'use strict';
const durTxt = ms => horasTxt(ms / 3600e3);

function renderHist() {
  const L = S.routesDone.slice().reverse(); // mais recente primeiro
  $('#hist-sub').textContent = L.length ? `${L.length} rota${L.length > 1 ? 's' : ''} guardada${L.length > 1 ? 's' : ''}` : 'Nenhuma rota encerrada ainda';
  $('#b-limpar-hist').hidden = !L.length;

  const feitas = L.reduce((a, r) => a + (r.feitas || 0), 0);
  const km = L.reduce((a, r) => a + (r.km || 0), 0);
  const comTempo = L.filter(r => r.inicio && r.fim && r.feitas);
  const msPorEntrega = comTempo.length ? comTempo.reduce((a, r) => a + (r.fim - r.inicio), 0) / comTempo.reduce((a, r) => a + r.feitas, 0) : 0;
  $('#hist-stats').innerHTML = L.length ? [
    ['Rotas', String(L.length)],
    ['Entregas feitas', String(feitas)],
    ['Km das rotas', kmTxt(km)],
    ['Tempo por entrega', msPorEntrega ? durTxt(msPorEntrega) : '—']
  ].map(([a, b]) => `<div class="stat"><span>${a}</span><b>${b}</b></div>`).join('') : '';

  $('#hist-list').innerHTML = L.length ? L.map(r => {
    const d = parseDay(r.date);
    const hora = r.inicio ? `${fmtHora(r.inicio)}${r.fim ? ' às ' + fmtHora(r.fim) : ''}` : '';
    const dur = r.inicio && r.fim ? r.fim - r.inicio : 0;
    const tiles = [
      ['Entregas', `${r.feitas ?? 0} de ${r.n ?? 0}`],
      ['Duração', dur ? durTxt(dur) : '—'],
      ['Km da rota', r.km != null ? kmTxt(r.km) : '—'],
      [r.kmGPS != null ? 'Km rodados (GPS)' : 'Média por entrega', r.kmGPS != null ? kmTxt(r.kmGPS) : (dur && r.feitas ? durTxt(dur / r.feitas) : '—')]
    ];
    const stops = (r.stops || []).map((s, i) => `<div class="li" style="padding:8px 0">
        <span class="n ${s.done ? 'ok' : ''}" style="width:30px;height:30px;font-size:13px">${s.done ? '✓' : i + 1}</span>
        <div class="col grow"><span class="t" style="font-size:15px">${esc(s.end)}</span><span class="d">${esc([s.bairro, s.done ? (s.doneAt ? 'entregue às ' + fmtHora(s.doneAt) : 'entregue') : 'não entregue'].filter(Boolean).join(' · '))}</span></div>
      </div>`).join('');
    return `<details class="hcard">
      <summary>
        <span class="col grow g4"><b>${esc(fmtDiaLongo(d))}${hora ? ' · ' + hora : ''}</b>
        <span class="small muted">${r.feitas ?? 0} de ${r.n ?? 0} entregas${r.km != null ? ' · ' + kmTxt(r.km) : ''}${dur ? ' · ' + durTxt(dur) : ''}</span></span>
        <svg viewBox="0 0 24 24" class="chev"><path d="M6 9l6 6 6-6"/></svg>
      </summary>
      <div class="col g10" style="padding-top:12px">
        ${r.ini ? `<span class="small muted">De <b style="color:var(--ink)">${esc(r.ini)}</b> até <b style="color:var(--ink)">${esc(r.fimNome || '')}</b></span>` : ''}
        <div class="stats">${tiles.map(([a, b]) => `<div class="stat"><span>${a}</span><b>${b}</b></div>`).join('')}</div>
        ${stops ? `<div class="col">${stops}</div>` : ''}
      </div>
    </details>`;
  }).join('') : '<p class="empty">Quando você encerrar uma rota, ela aparece aqui com as entregas, horários e km.</p>';
}

$('#b-limpar-hist').onclick = async () => {
  const n = S.routesDone.length; if (!n) return;
  if (!(await confirmar('Limpar histórico?', `Apaga as ${n} rota(s) guardada(s). Não dá pra desfazer. Ganhos e km das outras abas não mudam.`, 'Apagar tudo'))) return;
  S.routesDone = []; save(true); renderHist(); toast('Histórico apagado');
};
