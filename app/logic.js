// logic.js — 纯函数模块：时刻表计算（下一班 / 车辆位置）。
// 不读 DOM、不读当前时间；所有输入都由调用方传入，方便测试。
// 所有时刻、站名、班次都来自 schedule.json，这里不写死任何时刻。

export const TIME_ZONE = 'America/New_York';

// 凌晨 00:00–03:59 的时刻属于前一天晚上的服务（+24h）。
export const OVERNIGHT_CUTOFF_MIN = 4 * 60;

const DAY_NAMES = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
export const WEEKDAY_ZH = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

/** "HH:MM" → 当天分钟数；凌晨（< 04:00）按 +24h 处理。null → null */
export function parseTime(s) {
  if (s == null) return null;
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(s).trim());
  if (!m) return null;
  let min = Number(m[1]) * 60 + Number(m[2]);
  if (min < OVERNIGHT_CUTOFF_MIN) min += 24 * 60;
  return min;
}

/** 分钟数 → "H:MM"（12 小时制显示，例如 7:45、12:05、0:10 → 12:10） */
export function formatClock(min) {
  let m = Math.round(min);
  m = ((m % 1440) + 1440) % 1440;
  const h24 = Math.floor(m / 60);
  const mm = String(m % 60).padStart(2, '0');
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  const ampm = h24 < 12 ? '上午' : '下午';
  return { text: `${h12}:${mm}`, ampm, h24 };
}

/** 取某个 Date 在纽约的本地时间（不依赖手机时区） */
export function nyParts(date) {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: TIME_ZONE,
    hourCycle: 'h23',
    weekday: 'short',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  });
  const p = {};
  for (const { type, value } of fmt.formatToParts(date)) p[type] = value;
  const wd = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.weekday);
  const hour = Number(p.hour) % 24;
  return {
    weekday: wd, // 0=周日 … 6=周六
    minutes: hour * 60 + Number(p.minute) + Number(p.second) / 60,
    ymd: `${p.year}-${p.month}-${p.day}`,
  };
}

/** 根据星期几选时刻表类型。按 JSON 里实际存在的 key 判断，不按线路名写死。 */
export function dayTypeFor(route, weekday) {
  const keys = Object.keys(route.trips || {});
  const has = (k) => keys.includes(k);
  if (has('everyday')) return 'everyday';
  if (weekday >= 1 && weekday <= 5) return has('weekday') ? 'weekday' : null;
  if (weekday === 6) return has('saturday') ? 'saturday' : has('weekend') ? 'weekend' : null;
  if (weekday === 0) return has('sunday') ? 'sunday' : has('weekend') ? 'weekend' : null;
  return null;
}

/** 班次的 days 限制，例如 "monday_only" */
export function tripRunsOn(trip, weekday) {
  if (!trip.days) return true;
  const m = /^([a-z]+)_only$/.exec(trip.days);
  if (m) return DAY_NAMES[weekday] === m[1];
  return true;
}

/**
 * 展开某条线路在 [dayOffset] 天的所有班次。
 * 返回的每个班次 times 都是“相对今天 0 点”的绝对分钟数（昨天的为负 + 跨夜部分）。
 */
export function tripsForDay(route, weekday, dayOffset) {
  const wd = (((weekday + dayOffset) % 7) + 7) % 7;
  const type = dayTypeFor(route, wd);
  if (!type) return [];
  const base = dayOffset * 1440;
  return (route.trips[type] || [])
    .filter((t) => tripRunsOn(t, wd))
    .map((t) => ({
      route: t.route,
      note: t.note || null,
      days: t.days || null,
      dayOffset,
      times: t.times.map((s) => {
        const v = parseTime(s);
        return v == null ? null : base + v;
      }),
    }));
}

function firstIdx(times) { return times.findIndex((v) => v != null); }
function lastIdx(times) {
  for (let i = times.length - 1; i >= 0; i--) if (times[i] != null) return i;
  return -1;
}

/** 是否为快线（route 字段以 X 结尾，例如 443X） */
export function isExpress(trip) { return /X$/i.test(trip.route || ''); }

/**
 * 接下来几班：在上车站 boardIdx 的发车时间 > now 的班次。
 * 只看“今天的服务”（昨天的跨夜车 + 今天的车）；今天没有了就找下一个有车的日子的首班。
 * now 单位：今天 0 点起的分钟数（可带小数）。
 */
export function nextDepartures(route, boardIdx, weekday, now, count = 3) {
  const candidates = [...tripsForDay(route, weekday, -1), ...tripsForDay(route, weekday, 0)]
    .filter((t) => t.times[boardIdx] != null && t.times[boardIdx] > now)
    .sort((a, b) => a.times[boardIdx] - b.times[boardIdx]);

  const upcoming = candidates.slice(0, count).map((t) => ({
    route: t.route,
    express: isExpress(t),
    note: t.note,
    depart: t.times[boardIdx],
    minutesUntil: t.times[boardIdx] - now,
    clock: formatClock(t.times[boardIdx]),
  }));

  let nextFirst = null;
  if (upcoming.length === 0) {
    for (let d = 1; d <= 7; d++) {
      const trips = tripsForDay(route, weekday, d)
        .filter((t) => t.times[boardIdx] != null)
        .sort((a, b) => a.times[boardIdx] - b.times[boardIdx]);
      if (trips.length) {
        const t = trips[0];
        nextFirst = {
          dayOffset: d,
          weekday: (weekday + d) % 7,
          route: t.route,
          depart: t.times[boardIdx],
          clock: formatClock(t.times[boardIdx]),
        };
        break;
      }
    }
  }
  return { upcoming, nextFirst };
}

/**
 * 车辆位置（按时刻表推算）：找出此刻正在运行的班次（首站时刻 ≤ now ≤ 末站时刻），
 * 用相邻两个有时刻的站做线性插值。
 */
export function activeTrips(route, weekday, now) {
  const trips = [...tripsForDay(route, weekday, -1), ...tripsForDay(route, weekday, 0)];
  const out = [];
  for (const t of trips) {
    const fi = firstIdx(t.times), li = lastIdx(t.times);
    if (fi < 0) continue;
    const start = t.times[fi], end = t.times[li];
    if (now < start || now > end) continue;

    // prev = 最后一个时刻 ≤ now 的站；next = 第一个时刻 > now 的站
    let prev = fi;
    for (let i = fi; i <= li; i++) if (t.times[i] != null && t.times[i] <= now) prev = i;
    let next = null;
    for (let i = prev + 1; i <= li; i++) if (t.times[i] != null) { next = i; break; }

    const stops = route.stops;
    let fraction = 0, position = prev, minutesToNext = null;
    if (next != null) {
      const span = t.times[next] - t.times[prev];
      fraction = span > 0 ? (now - t.times[prev]) / span : 0;
      position = prev + (next - prev) * fraction;
      minutesToNext = t.times[next] - now;
    }
    const sincePrev = now - t.times[prev];

    let text;
    if (next == null) {
      text = `已到达终点 ${stops[prev]}`;
    } else if (sincePrev < 1) {
      text = prev === fi
        ? `刚从 ${stops[prev]} 发车，下一站 ${stops[next]}（${formatClock(t.times[next]).text}）`
        : `正在 ${stops[prev]}，下一站 ${stops[next]}（${formatClock(t.times[next]).text}）`;
    } else if (sincePrev < 2) {
      text = `刚从 ${stops[prev]} 发车，下一站 ${stops[next]}（${formatClock(t.times[next]).text}）`;
    } else {
      const m = Math.max(1, Math.round(minutesToNext));
      text = `在 ${stops[prev]} 和 ${stops[next]} 之间，约 ${m} 分钟到 ${stops[next]}`;
    }

    out.push({
      route: t.route,
      express: isExpress(t),
      dayOffset: t.dayOffset,
      start, end,
      prevIdx: prev,
      nextIdx: next,
      prevTime: t.times[prev],
      nextTime: next != null ? t.times[next] : null,
      fraction,
      position,
      minutesToNext,
      servedIdx: t.times.map((v, i) => v != null),
      text,
    });
  }
  out.sort((a, b) => a.start - b.start);
  return out;
}

/** 下一班什么时候从首站出发（没有运行中班次时用） */
export function nextTripStart(route, weekday, now) {
  const trips = [...tripsForDay(route, weekday, -1), ...tripsForDay(route, weekday, 0), ...tripsForDay(route, weekday, 1)]
    .map((t) => ({ t, fi: firstIdx(t.times) }))
    .filter(({ t, fi }) => fi >= 0 && t.times[fi] > now)
    .sort((a, b) => a.t.times[a.fi] - b.t.times[b.fi]);
  if (!trips.length) return null;
  const { t, fi } = trips[0];
  return { route: t.route, stop: route.stops[fi], depart: t.times[fi], clock: formatClock(t.times[fi]), dayOffset: t.times[fi] >= 1440 + OVERNIGHT_CUTOFF_MIN ? 1 : 0 };
}

// ===== 按日期切换时刻表（periods / closures） =====
// schedule.periods：日期段（含首尾）内用该段自己的 routes 完全替换顶层 routes；段里没有的线路 = 不运行。
// schedule.closures：日期段内全部停运。

/** "YYYY-MM-DD" 加 n 天 */
export function addDays(ymd, n) {
  const [y, m, d] = ymd.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return t.toISOString().slice(0, 10);
}

/** "YYYY-MM-DD" → 0=周日 … 6=周六 */
export function weekdayOf(ymd) {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

const inRange = (ymd, r) => ymd >= r.start && ymd <= r.end;

/** 某天的服务状态：{ closure, period, routes } */
export function serviceForDate(schedule, ymd) {
  const closure = (schedule.closures || []).find((c) => inRange(ymd, c)) || null;
  const period = (schedule.periods || []).find((p) => inRange(ymd, p)) || null;
  const routes = closure ? {} : (period ? period.routes || {} : schedule.routes || {});
  return { closure, period, routes };
}

/** 某天在某模式下要显示的线路 [{key, route, boardIdx}] */
export function routesForModeOn(schedule, mode, ymd) {
  return Object.entries(serviceForDate(schedule, ymd).routes)
    .filter(([, r]) => r.board_at && r.board_at[mode] != null)
    .map(([key, route]) => ({ key, route, boardIdx: route.board_at[mode] }));
}

/** 某条线路在“今天 + dayOffset”那天的班次（时间相对今天 0 点）；那天不运行则 [] */
function tripsOn(schedule, key, ymd, dayOffset) {
  const route = serviceForDate(schedule, addDays(ymd, dayOffset)).routes[key];
  if (!route) return [];
  return tripsForDay(route, weekdayOf(ymd), dayOffset).map((t) => ({ ...t, stops: route.stops, board_at: route.board_at }));
}

const LOOKAHEAD_DAYS = 45;

/** 带日期版本的“接下来几班” */
export function nextDeparturesOn(schedule, key, mode, ymd, now, count = 3) {
  const candidates = [...tripsOn(schedule, key, ymd, -1), ...tripsOn(schedule, key, ymd, 0)]
    .map((t) => ({ t, b: t.board_at?.[mode] }))
    .filter(({ t, b }) => b != null && t.times[b] != null && t.times[b] > now)
    .sort((x, y) => x.t.times[x.b] - y.t.times[y.b]);

  const upcoming = candidates.slice(0, count).map(({ t, b }) => ({
    route: t.route,
    express: isExpress(t),
    note: t.note,
    depart: t.times[b],
    minutesUntil: t.times[b] - now,
    clock: formatClock(t.times[b]),
  }));

  let nextFirst = null;
  if (upcoming.length === 0) nextFirst = firstDepartureAfterToday(schedule, key, mode, ymd);
  return { upcoming, nextFirst };
}

/** 从明天起，找某线路在某模式下的第一班 */
export function firstDepartureAfterToday(schedule, key, mode, ymd) {
  for (let d = 1; d <= LOOKAHEAD_DAYS; d++) {
    const trips = tripsOn(schedule, key, ymd, d)
      .map((t) => ({ t, b: t.board_at?.[mode] }))
      .filter(({ t, b }) => b != null && t.times[b] != null)
      .sort((x, y) => x.t.times[x.b] - y.t.times[y.b]);
    if (trips.length) {
      const { t, b } = trips[0];
      const date = addDays(ymd, d);
      return {
        dayOffset: d,
        date,
        weekday: weekdayOf(date),
        route: t.route,
        depart: t.times[b],
        clock: formatClock(t.times[b]),
      };
    }
  }
  return null;
}

/** 带日期版本的“车在哪”。每条结果带 stops（不同时期站点可能不同） */
export function activeTripsOn(schedule, key, ymd, now) {
  const out = [];
  for (const dayOffset of [-1, 0]) {
    const date = addDays(ymd, dayOffset);
    const route = serviceForDate(schedule, date).routes[key];
    if (!route) continue;
    // 复用单线路版本：构造只含那一天班次的视图
    for (const a of activeTrips(route, weekdayOf(ymd), now)) {
      // activeTrips 同时看了 -1/0 两天，这里只保留属于 dayOffset 那天的
      if (a.dayOffset === dayOffset) out.push({ ...a, stops: route.stops });
    }
  }
  return out.sort((a, b) => a.start - b.start);
}

/** 带日期版本：没有运行中班次时，下一班从首站出发的时间（今天或明天） */
export function nextTripStartOn(schedule, key, ymd, now) {
  let best = null;
  for (const d of [-1, 0, 1]) {
    for (const t of tripsOn(schedule, key, ymd, d)) {
      const fi = t.times.findIndex((v) => v != null);
      if (fi < 0 || t.times[fi] <= now) continue;
      if (!best || t.times[fi] < best.depart) {
        best = { route: t.route, stop: t.stops[fi], depart: t.times[fi], clock: formatClock(t.times[fi]), dayOffset: t.times[fi] >= 1440 + OVERNIGHT_CUTOFF_MIN ? 1 : 0 };
      }
    }
  }
  return best;
}

/** 某模式下从明天起最早恢复服务的日子（今天停运 / 今天没有线路时用） */
export function nextServiceDay(schedule, mode, ymd) {
  let best = null;
  for (const { key } of collectKeys(schedule, mode)) {
    const f = firstDepartureAfterToday(schedule, key, mode, ymd);
    if (f && (!best || f.dayOffset < best.dayOffset || (f.dayOffset === best.dayOffset && f.depart < best.depart))) {
      best = { ...f, key };
    }
  }
  return best;
}

function collectKeys(schedule, mode) {
  const keys = new Map();
  const add = (routes) => { for (const [k, r] of Object.entries(routes || {})) if (r.board_at?.[mode] != null) keys.set(k, true); };
  add(schedule.routes);
  for (const p of schedule.periods || []) add(p.routes);
  return [...keys.keys()].map((key) => ({ key }));
}

/** 两点距离（米），haversine */
export function distanceMeters(a, b) {
  const R = 6371000, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLon = (b.lon - a.lon) * rad;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

/** 根据坐标判断模式：离哪个点近就是哪个模式 */
export function modeForPosition(pos, places) {
  let best = null, bestD = Infinity;
  for (const [mode, p] of Object.entries(places)) {
    const d = distanceMeters(pos, p);
    if (d < bestD) { bestD = d; best = mode; }
  }
  return best;
}

/** 倒计时文字 */
export function countdownText(minutesUntil) {
  if (minutesUntil < 1) return { big: '即将发车', unit: '' };
  const m = Math.floor(minutesUntil);
  if (m < 60) return { big: String(m), unit: '分钟' };
  const h = Math.floor(m / 60), r = m % 60;
  return { big: r ? `${h}小时${r}` : `${h}小时`, unit: r ? '分' : '' };
}
