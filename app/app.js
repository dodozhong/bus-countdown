// app.js — 页面逻辑：定位、模式切换、渲染。计算全部交给 logic.js。
import {
  nyParts, nextDepartures, activeTrips, nextTripStart, modeForPosition,
  countdownText, formatClock, WEEKDAY_ZH,
} from './logic.js';

// ===== 配置（以后改这里即可） =====
const CONFIG = {
  // 两个上车点的坐标（OpenStreetMap 核实，2026-12）
  places: {
    school: { lat: 43.0378, lon: -76.1315, name: 'College Place' },
    home: { lat: 43.0491, lon: -76.1580, name: 'The Warehouse' },
  },
  refreshMs: 15000,
  // 哪些线路属于 Centro（显示“实时追踪”按钮）：班次 route 字段为纯数字（可带 X）
  centroRoutePattern: /^\d+X?$/i,
  // 默认链接（App Store）；用户可在 setup.html 里换成能直接打开 App 的链接（存 localStorage）
  gocentroAppUrl: 'https://apps.apple.com/us/app/gocentrobus/id1172871081',
  gocentroLinkKey: 'busCountdown.gocentroLink',
};

const MODE_ZH = { school: '学校', home: '家' };
const STORE_MANUAL = 'busCountdown.manualMode';
const STORE_LAST = 'busCountdown.lastMode';

const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* 隐私模式等 */ } },
};

const state = {
  schedule: null,
  mode: 'school',
  source: 'default', // manual | gps | last | default
  geoNote: '',
};

const $ = (sel) => document.querySelector(sel);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ===== 模式 =====
function initMode() {
  const manual = store.get(STORE_MANUAL);
  if (manual === 'school' || manual === 'home') {
    state.mode = manual; state.source = 'manual';
  } else {
    const last = store.get(STORE_LAST);
    state.mode = last === 'home' ? 'home' : 'school';
    state.source = last ? 'last' : 'default';
    locate();
  }
}

function locate() {
  if (!('geolocation' in navigator)) { state.geoNote = '此浏览器不支持定位'; render(); return; }
  state.geoNote = '正在定位…';
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      if (store.get(STORE_MANUAL)) return; // 期间用户手动选了，手动优先
      const mode = modeForPosition({ lat: pos.coords.latitude, lon: pos.coords.longitude }, CONFIG.places);
      state.mode = mode; state.source = 'gps'; state.geoNote = '';
      store.set(STORE_LAST, mode);
      render();
    },
    (err) => {
      state.geoNote = err.code === 1 ? '定位被拒绝' : '定位失败';
      render();
    },
    { enableHighAccuracy: false, timeout: 10000, maximumAge: 5 * 60 * 1000 },
  );
  render();
}

function setManual(mode) {
  store.set(STORE_MANUAL, mode);
  store.set(STORE_LAST, mode);
  state.mode = mode; state.source = 'manual'; state.geoNote = '';
  render();
}

function clearManual() {
  store.set(STORE_MANUAL, null);
  state.source = 'last';
  locate();
}

// ===== 渲染 =====
function routesForMode(mode) {
  const routes = state.schedule?.routes || {};
  return Object.entries(routes)
    .filter(([, r]) => r.board_at && r.board_at[mode] != null)
    .map(([key, r]) => ({ key, route: r, boardIdx: r.board_at[mode] }));
}

function isCentro(route) {
  for (const list of Object.values(route.trips || {})) {
    if (list.length) return CONFIG.centroRoutePattern.test(list[0].route || '');
  }
  return false;
}

function shortLabel(route) {
  return esc(route.label);
}

function clockHtml(min) {
  const c = formatClock(min);
  return `<span class="clock">${c.text}</span><span class="ampm">${c.ampm}</span>`;
}

function renderStatus() {
  const map = {
    manual: '手动选择',
    gps: '根据定位自动判断',
    last: '使用上次的选择',
    default: '默认：学校',
  };
  let txt = map[state.source];
  if (state.geoNote) txt += ` · ${state.geoNote}`;
  $('#status').innerHTML = `${esc(txt)}${state.source === 'manual' ? ' · <button class="link" id="autoBtn" type="button">恢复自动定位</button>' : ''}`;
  const btn = $('#autoBtn'); if (btn) btn.onclick = clearManual;
  document.querySelectorAll('.seg button').forEach((b) => {
    b.setAttribute('aria-pressed', b.dataset.mode === state.mode ? 'true' : 'false');
  });
}

function progressHtml(route, a) {
  const n = route.stops.length;
  const pct = n > 1 ? (a.position / (n - 1)) * 100 : 0;
  const dots = route.stops.map((name, i) => {
    const cls = [
      'stop',
      a.servedIdx[i] ? '' : 'skip',
      i <= a.prevIdx ? 'passed' : '',
      i === a.nextIdx ? 'next' : '',
    ].join(' ');
    const left = n > 1 ? (i / (n - 1)) * 100 : 0;
    return `<li class="${cls}" style="left:${left}%"><span class="dot"></span><span class="sname">${esc(name)}</span></li>`;
  }).join('');
  return `<div class="track" role="img" aria-label="${esc(a.text)}">
      <div class="rail"><div class="fill" style="width:${pct}%"></div></div>
      <ol class="stops">${dots}</ol>
      <div class="bus" style="left:${pct}%">🚌</div>
    </div>`;
}

function renderWhere(day, now) {
  const items = routesForMode(state.mode);
  const html = items.map(({ key, route }) => {
    const act = activeTrips(route, day, now);
    if (!act.length) {
      const nx = nextTripStart(route, day, now);
      const tail = nx
        ? `下一班 ${nx.dayOffset ? '明天 ' : ''}${formatClock(nx.depart).ampm} ${formatClock(nx.depart).text} 从 ${esc(nx.stop)} 出发`
        : '近期没有班次';
      return `<article class="card where idle"><h3>${shortLabel(route)}</h3><p class="muted">目前没有运行中的班次 · ${tail}</p></article>`;
    }
    return act.map((a) => `<article class="card where">
        <h3>${shortLabel(route)} ${a.express ? '<span class="tag">443X 快线</span>' : ''}</h3>
        <p class="pos">${esc(a.text)}</p>
        ${progressHtml(route, a)}
      </article>`).join('');
  }).join('');
  $('#where').innerHTML = html || '<p class="muted">没有相关线路</p>';
}

function renderNext(day, now) {
  const items = routesForMode(state.mode);
  const html = items.map(({ key, route, boardIdx }) => {
    const { upcoming, nextFirst } = nextDepartures(route, boardIdx, day, now, 3);
    const rows = upcoming.map((d, i) => {
      const cd = countdownText(d.minutesUntil);
      return `<li class="dep ${i === 0 ? 'first' : ''} ${d.minutesUntil < 1 ? 'now' : ''}">
          <div class="when">${clockHtml(d.depart)} ${d.express ? '<span class="tag">443X 快线</span>' : ''}</div>
          <div class="cd"><span class="big">${cd.big}</span><span class="unit">${cd.unit}</span></div>
        </li>`;
    }).join('');
    let empty = '';
    if (!upcoming.length) {
      if (nextFirst) {
        const dayWord = nextFirst.dayOffset === 1 ? '明天' : WEEKDAY_ZH[nextFirst.weekday];
        empty = `<p class="none">今天已无车次，${dayWord}首班 <b>${formatClock(nextFirst.depart).text}</b> ${formatClock(nextFirst.depart).ampm}</p>`;
      } else {
        empty = '<p class="none">近一周没有班次</p>';
      }
    }
    const appLink = store.get(CONFIG.gocentroLinkKey) || CONFIG.gocentroAppUrl;
    const isStore = appLink === CONFIG.gocentroAppUrl;
    const rt = isCentro(route)
      ? `<div class="rt">
          <a class="btn" href="${esc(appLink)}" ${isStore ? 'target="_blank" rel="noopener"' : ''}>实时追踪 · GoCentroBus</a>
        </div>
        ${isStore ? '<a class="setup" href="setup.html">跳到 App Store 而不是直接打开 App？点这里设置</a>' : ''}`
      : '';
    return `<article class="card next">
        <header><h3>${shortLabel(route)}</h3><p class="board">在 <b>${esc(route.stops[boardIdx])}</b> 上车</p></header>
        ${rows ? `<ul class="deps">${rows}</ul>` : ''}${empty}
        ${rt}
      </article>`;
  }).join('');
  $('#next').innerHTML = html || '<p class="muted">没有相关线路</p>';
}

// 调试用：?demo=3,07:53 表示“周三 7:53（纽约时间）”。0=周日 … 6=周六
function demoTime() {
  const m = /^([0-6]),(\d{1,2}):(\d{2})$/.exec(new URLSearchParams(location.search).get('demo') || '');
  if (!m) return null;
  return { weekday: Number(m[1]), minutes: Number(m[2]) * 60 + Number(m[3]), demo: true };
}

function render() {
  renderStatus();
  if (!state.schedule) return;
  const ny = demoTime() || nyParts(new Date());
  // 显示用的纽约时间
  const c = formatClock(ny.minutes);
  $('#nowline').textContent = `${ny.demo ? '【演示】' : ''}纽约时间 ${WEEKDAY_ZH[ny.weekday]} ${c.ampm} ${c.text}`;
  $('#modeTitle').textContent = state.mode === 'school' ? '在学校 · College Place 出发' : '在家 · The Warehouse 出发';
  renderWhere(ny.weekday, ny.minutes);
  renderNext(ny.weekday, ny.minutes);
}

async function loadSchedule() {
  try {
    const res = await fetch('schedule.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    state.schedule = await res.json();
    $('#version').textContent = `时刻表版本 ${state.schedule.version || '未知'}`;
    $('#error').hidden = true;
  } catch (e) {
    $('#error').hidden = false;
    $('#error').textContent = `时刻表加载失败：${e.message}。请检查网络后刷新。`;
  }
}

async function main() {
  document.querySelectorAll('.seg button').forEach((b) => { b.onclick = () => setManual(b.dataset.mode); });
  initMode();
  await loadSchedule();
  render();
  setInterval(render, CONFIG.refreshMs);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); });
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
}

main();
