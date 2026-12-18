/* Rotas de Entregas — aba KM: registro de km por GPS, cobrindo as quedas de sinal
   Como funciona:
   - Com sinal: soma a distância entre um ponto do GPS e o seguinte (ignorando tremidas < 15 m e saltos impossíveis).
   - Sinal caiu (ou o celular fechou o app / desligou a tela): guarda o último ponto bom.
     Quando o sinal volta, calcula o caminho pelas ruas entre o ponto onde caiu e o ponto onde voltou (OSRM).
     Sem internet nessa hora: usa a linha reta × 1,35 (média de quanto as ruas dão de volta) e marca como "estimado". */
'use strict';
const GAP_MS = 30000;      // sem ponto bom por 30 s = sinal perdido
const ACC_MAX = 60;        // precisão pior que 60 m: ponto ignorado
const MIN_MOVE = 0.015;    // 15 m: abaixo disso é tremida do GPS
const VEL_MAX = 160;       // km/h: acima disso é salto de GPS
const MOV_SEG_MAX = 20;    // s: trecho entre dois pontos conta no máximo isso como tempo andando (o resto foi parado)

function kmDiaObj(k) { return S.km.days[k] || (S.km.days[k] = { kmGPS: 0, kmEst: 0, kmManual: 0, secs: 0, gaps: [], horasManual: null }); }
function kmDia(k) {
  const d = S.km.days[k] || { kmGPS: 0, kmEst: 0, kmManual: 0, secs: 0, gaps: [] };
  let secs = d.secs || 0;
  if (S.km.active && !S.km.paused && S.km.day === k && S.km.segStart) secs += (Date.now() - S.km.segStart) / 1000;
  const horasGPS = secs / 3600;
  return { km: (d.kmGPS || 0) + (d.kmEst || 0) + (d.kmManual || 0), kmGPS: d.kmGPS || 0, kmMov: d.kmMov || 0, movSecs: d.movSecs || 0, kmEst: d.kmEst || 0, kmManual: d.kmManual || 0, horasGPS, horas: d.horasManual ?? horasGPS, gaps: d.gaps || [], secs };
}

let watchId = null, lastFixTs = 0, gpsAcc = null, wake = null, pendGap = false;

function fecharSegmento() {
  if (S.km.segStart) { kmDiaObj(S.km.day).secs += (Date.now() - S.km.segStart) / 1000; S.km.segStart = null; }
}
// virou o dia com a jornada ligada: fecha o tempo no dia anterior e continua no novo
function checarVirada() {
  const hoje = dayKey();
  if (!S.km.active || S.km.day === hoje) return;
  if (S.km.segStart) {
    const meiaNoite = parseDay(hoje).getTime();
    kmDiaObj(S.km.day).secs += Math.max(0, (meiaNoite - S.km.segStart) / 1000);
    S.km.segStart = S.km.paused ? null : meiaNoite;
  }
  S.km.day = hoje; save();
}

/* No app Android (instalado pelo APK) o GPS continua em segundo plano: com o Waze aberto ou a tela
   bloqueada, até encerrar a jornada. O Android mostra a notificação fixa "Contando km" enquanto isso.
   No navegador, só conta com o app aberto na tela. */
const APP_NATIVO = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
const plugNativo = nome => APP_NATIVO ? (window.Capacitor.registerPlugin ? window.Capacitor.registerPlugin(nome) : window.Capacitor.Plugins[nome]) : null;
const BGGeo = plugNativo('BackgroundGeolocation');
let iniciandoGPS = false;

async function iniciarGPS() {
  if (watchId != null || iniciandoGPS) return;
  if (BGGeo) {
    iniciandoGPS = true;
    try {
      // Android 13+: a notificação fixa precisa de permissão
      const LN = plugNativo('LocalNotifications');
      if (LN) { try { const st = await LN.checkPermissions(); if (st.display !== 'granted') await LN.requestPermissions(); } catch (e) { } }
      watchId = await BGGeo.addWatcher({
        backgroundTitle: 'Rotas de Entregas: contando km',
        backgroundMessage: 'Jornada ligada. Toque para abrir o app.',
        requestPermissions: true, stale: false, distanceFilter: 10
      }, (loc, err) => {
        if (err) {
          if (err.code === 'NOT_AUTHORIZED') {
            confirmar('Precisa da localização', 'Sem a permissão de localização o km não conta. Abrir as configurações do app?', 'Abrir configurações').then(ok => ok && BGGeo.openSettings());
          }
          renderGps(); return;
        }
        if (loc) onFix({ coords: { latitude: loc.latitude, longitude: loc.longitude, accuracy: loc.accuracy }, timestamp: loc.time || Date.now() });
      });
    } catch (e) { toast('Não deu pra ligar o GPS: ' + (e.message || e), 5000); }
    iniciandoGPS = false;
    return;
  }
  if (!navigator.geolocation) { toast('Este celular não tem GPS disponível no navegador'); return; }
  watchId = navigator.geolocation.watchPosition(onFix, onErr, { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 });
}
function pararGPS() {
  if (watchId == null) return;
  if (BGGeo) BGGeo.removeWatcher({ id: watchId }); else navigator.geolocation.clearWatch(watchId);
  watchId = null;
}
function onErr(e) {
  if (e.code === 1) { toast('Permissão de localização negada. Libere nas configurações do celular.', 5000); }
  renderGps();
}

async function onFix(pos) {
  checarVirada();
  const c = pos.coords, p = { lat: c.latitude, lon: c.longitude, ts: pos.timestamp || Date.now(), acc: c.accuracy };
  gpsAcc = c.accuracy;
  if (c.accuracy > ACC_MAX) { renderGps(); return; }   // ponto ruim: não conta, e não "zera" a falta de sinal
  lastFixTs = Date.now();
  const last = S.km.last;
  if (!last) { S.km.last = p; save(); renderGps(); return; }
  const dt = p.ts - last.ts, d = hav(last, p);
  if (dt > GAP_MS && d > 0.1) {
    // sinal voltou depois de um tempo: calcula o trecho que ficou sem GPS
    if (pendGap) return; pendGap = true;
    S.km.last = p; save();
    const r = await distRuas(last, p);
    const dia = kmDiaObj(S.km.day);
    dia.kmEst += r.km;
    dia.gaps.push({ t0: last.ts, t1: p.ts, km: r.km, metodo: r.metodo, reta: d });
    pendGap = false; save(); renderKm();
    if (r.km > 0.2) toast(`Sinal voltou: +${kmTxt(r.km)} ${r.metodo === 'ruas' ? 'pelas ruas' : 'estimados'}`);
    return;
  }
  if (d < MIN_MOVE) { if (dt > GAP_MS) { S.km.last = { ...last, ts: p.ts }; } renderGps(); return; } // parado
  if (dt > 0 && d / (dt / 3600e3) > VEL_MAX) { renderGps(); return; } // salto
  const dia = kmDiaObj(S.km.day);
  dia.kmGPS += d;
  // velocidade média só com o tempo andando (sem contar paradas em restaurante, sinal, cliente)
  dia.movSecs = (dia.movSecs || 0) + Math.min(Math.max(0, dt) / 1000, MOV_SEG_MAX); dia.kmMov = (dia.kmMov || 0) + d;
  S.km.last = p; save();
  renderKmLive();
}

async function iniciarJornada() {
  S.km.active = true; S.km.paused = false; S.km.day = dayKey(); S.km.segStart = Date.now(); S.km.last = null;
  save(); iniciarGPS(); pedirTela(); renderKm(); toast('Jornada iniciada');
}
function pausarJornada() { fecharSegmento(); S.km.paused = true; S.km.last = null; pararGPS(); soltarTela(); save(); renderKm(); toast('Jornada pausada: o km parou de contar'); }
function continuarJornada() { checarVirada(); S.km.paused = false; S.km.segStart = Date.now(); S.km.last = null; save(); iniciarGPS(); pedirTela(); renderKm(); }
async function encerrarJornada() {
  if (!(await confirmar('Encerrar a jornada?', 'O km e o tempo de hoje ficam guardados.', 'Encerrar'))) return;
  fecharSegmento(); S.km.active = false; S.km.paused = false; S.km.last = null; pararGPS(); soltarTela(); save(); renderKm(); toast('Jornada encerrada');
}

/* tela ligada (ajuda o GPS a não ser cortado pelo celular) */
async function pedirTela() {
  if (!$('#km-tela').checked || !('wakeLock' in navigator) || !S.km.active || S.km.paused) return;
  try { wake = await navigator.wakeLock.request('screen'); } catch (e) { }
}
function soltarTela() { try { wake && wake.release(); } catch (e) { } wake = null; }
if (APP_NATIVO) { $('#km-tela').closest('label').hidden = true; $('#km-aviso-web').hidden = true; } // no app o GPS segue com a tela apagada
$('#km-tela').checked = !!S.kmTela;
$('#km-tela').onchange = e => { S.kmTela = e.target.checked; save(); e.target.checked ? pedirTela() : soltarTela(); };
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { pedirTela(); checarVirada(); renderKmLive(); } });

/* ---------- Tela ---------- */
function renderGps() {
  const el = $('#gps-line'), t = $('#gps-txt');
  el.className = 'gps-line';
  if (!S.km.active || S.km.paused) { t.textContent = S.km.paused ? 'GPS pausado' : 'GPS desligado'; return; }
  const semSinal = Date.now() - lastFixTs;
  if (!lastFixTs) { el.classList.add('weak'); t.textContent = S.km.last ? `Esperando o sinal voltar (último ponto às ${fmtHora(S.km.last.ts)})` : 'Procurando sinal…'; return; }
  if (semSinal > GAP_MS) { el.classList.add('lost'); t.textContent = `Sem sinal desde ${fmtHora(lastFixTs)}. O trecho vai ser calculado quando voltar.`; return; }
  if (gpsAcc > 25) { el.classList.add('weak'); t.textContent = `Sinal fraco (±${Math.round(gpsAcc)} m)`; return; }
  el.classList.add('on'); t.textContent = `GPS ok (±${Math.round(gpsAcc || 0)} m)`;
}
function renderKmLive() {
  const d = kmDia(dayKey());
  $('#km-total').textContent = kmTxt(d.km);
  const st = $('#km-status');
  st.textContent = !S.km.active ? 'Jornada parada' : S.km.paused ? 'Jornada pausada' : 'Jornada em andamento';
  $('#km-sub').textContent = `hoje · ${horasTxt(d.horasGPS)} de jornada`;
  const vel = d.movSecs > 180 ? d.kmMov / (d.movSecs / 3600) : 0;
  $('#km-stats').innerHTML = [
    ['Tempo de jornada', horasTxt(d.horasGPS)],
    ['Km com GPS', kmTxt(d.kmGPS)],
    ['Km calculados (sem sinal)', kmTxt(d.kmEst)],
    ['Velocidade média andando', vel ? vel.toFixed(0) + ' km/h' : '—']
  ].map(([a, b]) => `<div class="stat"><span>${a}</span><b>${b}</b></div>`).join('');
  renderGps();
}
function renderKm() {
  renderKmLive();
  $('#km-btns').innerHTML = !S.km.active
    ? `<button class="btn pri" style="grid-column:1/-1" id="kb-ini">Iniciar jornada</button>`
    : S.km.paused
      ? `<button class="btn pri" id="kb-cont">Continuar</button><button class="btn sec" id="kb-fim">Encerrar</button>`
      : `<button class="btn sec" id="kb-pausa">Pausar</button><button class="btn pri dark" id="kb-fim">Encerrar</button>`;
  const b = id => $(id); b('#kb-ini') && (b('#kb-ini').onclick = iniciarJornada); b('#kb-cont') && (b('#kb-cont').onclick = continuarJornada);
  b('#kb-pausa') && (b('#kb-pausa').onclick = pausarJornada); b('#kb-fim') && (b('#kb-fim').onclick = encerrarJornada);
  const d = kmDia(dayKey());
  $('#km-gaps').innerHTML = d.gaps.length ? d.gaps.slice().reverse().map(g => `<div class="gap"><span class="grow">${fmtHora(g.t0)} → ${fmtHora(g.t1)}<br><span class="small muted">${g.metodo === 'ruas' ? 'Calculado pelas ruas' : g.metodo === 'estimado' ? 'Estimado (estava sem internet)' : 'Linha reta (trecho curto)'}</span></span><b>+${kmTxt(g.km, 2)}</b></div>`).join('') : '<p class="empty">Nenhuma queda de sinal hoje.</p>';
  const dias = Object.keys(S.km.days).filter(k => k !== dayKey()).sort().reverse().slice(0, 14);
  $('#km-hist').innerHTML = dias.length ? dias.map(k => { const x = kmDia(k); return `<div class="gap"><span class="grow">${fmtDiaLongo(parseDay(k))}<br><span class="small muted">${horasTxt(x.horas)} rodadas${x.kmEst ? ` · ${kmTxt(x.kmEst)} calculados sem sinal` : ''}${x.kmManual ? ` · ${kmTxt(x.kmManual)} na mão` : ''}</span></span><b>${kmTxt(x.km)}</b></div>`; }).join('') : '<p class="empty">Ainda sem dias anteriores.</p>';
}
$('#b-km-manual').onclick = async () => {
  const v = await dialog(`<h3>Lançar km na mão</h3><p class="muted small" style="margin:0">Use se esqueceu de iniciar a jornada. Dica: anote o hodômetro da moto no começo e no fim do dia.</p>
    <label class="lbl" for="k-d">Dia</label><input id="k-d" name="date" type="date" value="${dayKey()}" max="${dayKey()}">
    <label class="lbl" for="k-v">Km a somar</label><input id="k-v" name="km" inputmode="decimal" placeholder="Ex.: 35,5" required>`, { ok: 'Somar km' });
  if (!v) return;
  const km = parseMoney(v.km); if (!(km > 0)) { toast('Km inválido'); return; }
  kmDiaObj(v.date || dayKey()).kmManual += km; save(); renderKm(); toast(`+${kmTxt(km)} lançados`);
};

// Retoma a jornada se o app foi fechado com ela ligada: o primeiro ponto do GPS fecha o trecho perdido.
function retomarKm() {
  checarVirada();
  if (S.km.active && !S.km.paused) { iniciarGPS(); pedirTela(); }
  setInterval(() => { checarVirada(); if (!$('#tab-km').hidden) renderKmLive(); }, 5000);
  // financeiro aberto com a jornada ligada: atualiza a sobra por hora sozinho (sem precisar trocar de aba)
  setInterval(() => { if (!$('#tab-fin').hidden && !$('#dlg').open && jornadaNoPeriodo()) renderFin(); }, 60000);
}
