// logic.test.mjs — 可在 Node（node tests/logic.test.mjs）或浏览器（tests/test.html）中运行。
import {
  nextDepartures, activeTrips, parseTime, formatClock, nyParts, modeForPosition, countdownText,
  nextDeparturesOn, activeTripsOn, routesForModeOn, nextServiceDay, serviceForDate, addDays, weekdayOf,
} from '../app/logic.js';

const isNode = typeof process !== 'undefined' && !!process.versions?.node;

async function loadSchedule() {
  if (isNode) {
    const { readFile } = await import('node:fs/promises');
    const url = new URL('../app/schedule.json', import.meta.url);
    return JSON.parse(await readFile(url, 'utf8'));
  }
  const res = await fetch(new URL('../app/schedule.json', import.meta.url), { cache: 'no-cache' });
  return res.json();
}

const WD = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };
const t = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; }; // 当前时间（不做跨夜处理）
const clk = (min) => { const m = ((Math.round(min) % 1440) + 1440) % 1440; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };

export async function runTests(log = console.log) {
  const S = await loadSchedule();
  const R = S.routes;
  const results = [];
  const check = (name, cond, detail = '') => { results.push({ name, ok: !!cond, detail }); };
  const firstNext = (key, mode, day, now) => {
    const r = R[key];
    const { upcoming } = nextDepartures(r, r.board_at[mode], day, now, 3);
    return upcoming.length ? clk(upcoming[0].depart) : null;
  };

  // 1. 周三 7:20，学校模式：443 下一班 7:25；343 下一班 7:45
  {
    const a = firstNext('443_to_warehouse', 'school', WD.wed, t('7:20'));
    const b = firstNext('343', 'school', WD.wed, t('7:20'));
    check('1a 周三 7:20 学校：443 下一班 7:25', a === '07:25', `得到 ${a}`);
    check('1b 周三 7:20 学校：343 下一班 7:45（跳过 College Pl 为 null 的 7:28 班）', b === '07:45', `得到 ${b}`);
  }

  // 2. 周三 7:53，家模式：443 运行中，在 Warehouse(7:50) 与 Center for Excellence(7:58) 之间；下一班 Warehouse 发车 8:22
  {
    const r = R['443_to_college'];
    const act = activeTrips(r, WD.wed, t('7:53'));
    const a = act[0];
    const ok = act.length >= 1 && r.stops[a.prevIdx] === 'The Warehouse' && r.stops[a.nextIdx] === 'Center for Excellence'
      && clk(a.prevTime) === '07:50' && clk(a.nextTime) === '07:58';
    check('2a 周三 7:53 家：443 位于 The Warehouse(7:50) 与 Center for Excellence(7:58) 之间', ok,
      a ? `${r.stops[a.prevIdx]} ${clk(a.prevTime)} → ${r.stops[a.nextIdx]} ${clk(a.nextTime)}；文字：${a.text}` : '没有运行中班次');
    const n = firstNext('443_to_college', 'home', WD.wed, t('7:53'));
    check('2b 周三 7:53 家：下一班 Warehouse 发车 8:22', n === '08:22', `得到 ${n}`);
  }

  // 3. 周六 12:00，学校模式：443 下一班 12:05；343 下一班 17:30
  {
    const a = firstNext('443_to_warehouse', 'school', WD.sat, t('12:00'));
    const b = firstNext('343', 'school', WD.sat, t('12:00'));
    check('3a 周六 12:00 学校：443 下一班 12:05', a === '12:05', `得到 ${a}`);
    check('3b 周六 12:00 学校：343 下一班 17:30', b === '17:30', `得到 ${b}`);
  }

  // 4. 周五 23:55，家模式：Loop 下一班 Depart Warehouse 00:10（跨午夜）
  {
    const n = firstNext('warehouse_loop', 'home', WD.fri, t('23:55'));
    check('4 周五 23:55 家：Loop 下一班 Depart Warehouse 00:10', n === '00:10', `得到 ${n}`);
  }

  // 5. 周六 01:00，学校模式：Loop 下一班 College Pl 01:10（属于周五晚的服务）
  {
    const n = firstNext('warehouse_loop', 'school', WD.sat, t('01:00'));
    check('5 周六 01:00 学校：Loop 下一班 College Pl 01:10', n === '01:10', `得到 ${n}`);
  }

  // 6. 周二 18:35 家模式不应出现 18:40（仅周一）；周一 18:35 应出现
  {
    const r = R['443_to_college'];
    const tue = nextDepartures(r, r.board_at.home, WD.tue, t('18:35'), 3).upcoming.map((d) => clk(d.depart));
    const mon = nextDepartures(r, r.board_at.home, WD.mon, t('18:35'), 3).upcoming.map((d) => clk(d.depart));
    check('6a 周二 18:35 家：不出现 18:40', !tue.includes('18:40'), `得到 ${tue.join(', ')}`);
    check('6b 周一 18:35 家：出现 18:40', mon.includes('18:40'), `得到 ${mon.join(', ')}`);
  }

  // —— 额外用例 ——
  {
    // 今天已无车次 → 明天首班
    const r = R['443_to_college'];
    const res = nextDepartures(r, r.board_at.home, WD.fri, t('21:00'), 3);
    check('7 周五 21:00 家：443 今天已无车次，明天（周六）首班 7:48',
      res.upcoming.length === 0 && res.nextFirst && res.nextFirst.dayOffset === 1 && clk(res.nextFirst.depart) === '07:48',
      JSON.stringify(res.nextFirst && { d: res.nextFirst.dayOffset, t: clk(res.nextFirst.depart) }));
  }
  {
    // Loop 03:30：今晚服务已结束，下一班是今天 19:50
    const n = firstNext('warehouse_loop', 'school', WD.sat, t('03:30'));
    check('8 周六 03:30 学校：Loop 下一班 19:50（当天晚上）', n === '19:50', `得到 ${n}`);
  }
  {
    // 周日晚 343 结束后，明天（周一）首班 7:45
    const r = R['343'];
    const res = nextDepartures(r, 0, WD.sun, t('20:00'), 3);
    check('9 周日 20:00 学校：343 明天首班 7:45', res.nextFirst && res.nextFirst.dayOffset === 1 && clk(res.nextFirst.depart) === '07:45',
      JSON.stringify(res.nextFirst && clk(res.nextFirst.depart)));
  }
  {
    // 443X 标记
    const r = R['443_to_warehouse'];
    const up = nextDepartures(r, 0, WD.wed, t('12:35'), 3).upcoming;
    check('10 周三 12:35 学校：下一班 12:40 是 443X 快线', up[0] && clk(up[0].depart) === '12:40' && up[0].express === true,
      up.map((d) => `${clk(d.depart)}${d.express ? 'X' : ''}`).join(', '));
  }
  {
    // 跨夜运行中：周六 00:02，Loop 23:50 班在 Peck Hall(00:00) 与 Arrive Warehouse(00:05) 之间
    const r = R['warehouse_loop'];
    const act = activeTrips(r, WD.sat, t('00:02'));
    const a = act.find((x) => clk(x.start) === '23:50');
    check('11 周六 00:02：Loop 23:50 班在 Peck Hall 与 Arrive Warehouse 之间',
      a && a.prevIdx === 3 && a.nextIdx === 4, a ? a.text : '无');
  }
  {
    // 时区：2026-12-17 12:00 UTC = 纽约 07:00 周四（EST, UTC-5）
    const p = nyParts(new Date(Date.UTC(2026, 11, 17, 12, 0, 0)));
    check('12 时区换算：UTC 12:00 → 纽约 周四 07:00', p.weekday === 4 && Math.round(p.minutes) === 420, JSON.stringify(p));
    // 夏令时：2026-07-01 12:00 UTC = 纽约 08:00（EDT, UTC-4）
    const q = nyParts(new Date(Date.UTC(2026, 6, 1, 12, 0, 0)));
    check('13 夏令时换算：7 月 UTC 12:00 → 纽约 08:00', Math.round(q.minutes) === 480, JSON.stringify(q));
  }
  {
    const places = { school: { lat: 43.0378, lon: -76.1315 }, home: { lat: 43.0491, lon: -76.1580 } };
    check('14 定位：Hendricks Chapel 附近 → 学校', modeForPosition({ lat: 43.0375, lon: -76.1350 }, places) === 'school');
    check('15 定位：Armory Square 附近 → 家', modeForPosition({ lat: 43.0480, lon: -76.1550 }, places) === 'home');
  }
  {
    check('16 parseTime："00:10" → 24:10；"19:50" 不变', parseTime('00:10') === 1450 && parseTime('19:50') === 1190);
    check('17 倒计时：0.5 分钟 → 即将发车；75 分钟 → 1小时15分',
      countdownText(0.5).big === '即将发车' && countdownText(75).big === '1小时15' && countdownText(5.9).big === '5');
    check('18 formatClock：00:10 → 12:10 上午', formatClock(1450).text === '12:10' && formatClock(1450).ampm === '上午');
  }

  // —— 按日期切换（寒假 2026-12-16 ~ 2027-01-08，停运 12-24 ~ 01-03） ——
  const keysOn = (mode, ymd) => routesForModeOn(S, mode, ymd).map((x) => x.key).sort().join(',');
  const nextOn = (key, mode, ymd, hhmm) => {
    const r = nextDeparturesOn(S, key, mode, ymd, t(hhmm), 3);
    return r.upcoming.length ? clk(r.upcoming[0].depart) : r.nextFirst ? `${r.nextFirst.date} ${clk(r.nextFirst.depart)}` : null;
  };
  {
    check('19 日期工具：2026-12-31 + 1 天 = 2027-01-01；2027-01-04 是周一',
      addDays('2026-12-31', 1) === '2027-01-01' && weekdayOf('2027-01-04') === 1 && addDays('2026-12-16', -1) === '2026-12-15');
    check('20 寒假 12/18（五）学校模式只显示 Warehouse Loop', keysOn('school', '2026-12-18') === 'warehouse_loop', keysOn('school', '2026-12-18'));
    check('21 寒假 12/18 07:40 学校：Loop 下一班 07:50', nextOn('warehouse_loop', 'school', '2026-12-18', '07:40') === '07:50', nextOn('warehouse_loop', 'school', '2026-12-18', '07:40'));
    check('22 寒假 12/18 08:00 家：Depart Warehouse 下一班 08:10', nextOn('warehouse_loop', 'home', '2026-12-18', '08:00') === '08:10', nextOn('warehouse_loop', 'home', '2026-12-18', '08:00'));
    const act = activeTripsOn(S, 'warehouse_loop', '2026-12-18', t('08:03'));
    const a = act[0];
    check('23 寒假 12/18 08:03：Loop 在 Peck Hall(8:00) 与 Arrive Warehouse(8:05) 之间',
      a && a.stops[a.prevIdx].startsWith('Peck Hall') && a.stops[a.nextIdx] === 'Arrive Warehouse' && a.stops[1] === 'Forestry / Irving Ave', a ? a.text : '无');
    check('24 寒假 12/19（六）12:00 学校：今天无车，下一班 12/21（一）07:50',
      nextOn('warehouse_loop', 'school', '2026-12-19', '12:00') === '2026-12-21 07:50', nextOn('warehouse_loop', 'school', '2026-12-19', '12:00'));
    check('25 寒假 12/23 21:00 家：跳过停运期，下一班 2027-01-04 08:10',
      nextOn('warehouse_loop', 'home', '2026-12-23', '21:00') === '2027-01-04 08:10', nextOn('warehouse_loop', 'home', '2026-12-23', '21:00'));
    const svc = serviceForDate(S, '2026-12-26');
    const ns = nextServiceDay(S, 'school', '2026-12-26');
    check('26 停运 12/26：没有线路，恢复日 2027-01-04 07:50',
      !!svc.closure && keysOn('school', '2026-12-26') === '' && ns && ns.date === '2027-01-04' && clk(ns.depart) === '07:50', ns && `${ns.date} ${clk(ns.depart)}`);
    check('27 恢复正常 2027-01-09（六）12:00 学校：443 12:05、343 17:30',
      nextOn('443_to_warehouse', 'school', '2027-01-09', '12:00') === '12:05' && nextOn('343', 'school', '2027-01-09', '12:00') === '17:30',
      `${nextOn('443_to_warehouse', 'school', '2027-01-09', '12:00')} / ${nextOn('343', 'school', '2027-01-09', '12:00')}`);
    check('28 寒假第一天 12/16 01:00 学校：前一晚（学期）Loop 01:10 仍显示',
      nextOn('warehouse_loop', 'school', '2026-12-16', '01:00') === '01:10', nextOn('warehouse_loop', 'school', '2026-12-16', '01:00'));
    check('29 学期中 2027-01-13（三）07:20 学校：443 07:25、343 07:45',
      nextOn('443_to_warehouse', 'school', '2027-01-13', '07:20') === '07:25' && nextOn('343', 'school', '2027-01-13', '07:20') === '07:45');
    check('30 寒假 1/8（五）20:00 家：最后一班 20:10；1/8 21:00 下一班是 1/9 学期 Loop 20:10',
      nextOn('warehouse_loop', 'home', '2027-01-08', '20:00') === '20:10' && nextOn('warehouse_loop', 'home', '2027-01-08', '21:00') === '2027-01-09 20:10',
      `${nextOn('warehouse_loop', 'home', '2027-01-08', '20:00')} / ${nextOn('warehouse_loop', 'home', '2027-01-08', '21:00')}`);
  }

  const pass = results.filter((r) => r.ok).length;
  for (const r of results) log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.detail ? `  —  ${r.detail}` : ''}`);
  log(`\n${pass}/${results.length} 通过`);
  return { pass, total: results.length, results };
}

if (isNode) {
  runTests().then(({ pass, total }) => { process.exitCode = pass === total ? 0 : 1; });
}
