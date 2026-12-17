# 交接文档（给下一个对话）

## 项目一句话
SU 校车倒计时 PWA（343 / 443 / Warehouse Loop），纯静态网页，已部署到 **https://dodozhong.github.io/bus-countdown/**。原始需求见 `CLAUDE_CODE_TASK.md`，详细过程见 `WORKLOG.md`，给用户的总结见 `REPORT.md`。

## 已完成
- `app/logic.js`：纯函数（下一班、车辆位置插值、纽约时区、跨夜 +24h、monday_only、按 JSON key 选平日/周末）。
- `app/app.js`：定位判断学校/家、手动切换（localStorage）、15 秒刷新、实时追踪按钮、`?demo=星期,HH:MM` 调试参数。
- `app/index.html`、`style.css`（深色模式、大字）、`manifest.webmanifest`、`sw.js`（全部网络优先）、`icons/`（SVG + 180/192/512 PNG，Edge 无头渲染）。
- `tests/logic.test.mjs` + `tests/test.html`：22/22 通过；CI 用 Node 22 部署前自动跑。
- GitHub：公开仓库 `dodozhong/bus-countdown`，`.github/workflows/pages.yml`（build → deploy 两个 job），Pages 已上线。

## 环境要点
- 本机**没有 Node**；本地测试用 `.claude/launch.json` 里的 `bus-static`（`python -m http.server 8765`，根目录为项目根）→ 打开 `http://localhost:8765/tests/test.html`。
- PNG 图标重新生成：改 `app/icons/icon.svg` 后，用 Edge `--headless=new --screenshot` 渲染（命令见 WORKLOG 第 5 节思路）。
- git 身份只在本仓库设置（dodozhong + noreply）。

## 遇到的困难 / 未决问题
1. 第一次 Pages 部署因 GitHub 端竞态失败，已通过拆分 job 解决。
2. Service worker 在内置浏览器访问线上网址时注册失败（本地正常）。待用户在 iPhone 上验证离线；如果 iPhone 上也失败，检查 `sw.js` 作用域与 GitHub Pages 响应头。
3. 坐标来自 OSM，College Place 用的是街道中心点，非站牌精确位置（对判断影响很小）。

## 实时追踪按钮（第二轮）
- 用户要求点按钮**直接打开 GoCentroBus App**，不要经过 App Store；**不要网页版按钮**（已删）。
- GoCentroBus（bundle `com.alesig.centro`）无公开 URL scheme、无 universal link。已做 `app/setup.html` 让用户在 iPhone 上试候选 scheme 或用快捷指令 `shortcuts://run-shortcut?name=GoCentro`。
- **待用户反馈哪个可用**：若某个 scheme 可用，把它写成 `app/app.js` 里 `CONFIG.gocentroAppUrl` 的默认值，并去掉设置提示。

## 下一步计划（用户提过的后续优化）
1. **假期 / 停运日期**：在 `schedule.json` 加字段（例如 `"service_exceptions": [{"date": "2026-12-25", "routes": ["343"], "type": "no_service"}]` 或指定改用某种时刻表），`logic.js` 的 `tripsForDay` 按纽约日期查询；需要把 `nyParts().ymd` 传入逻辑函数，并补测试。
2. 图标可按用户反馈再调整（更醒目的配色 / 加文字）。
3. 用户在 iPhone 实测后的 UI 反馈（进度条站名拥挤、字体大小等）。
4. 时刻表更新流程：用户给新 PDF → 更新 `data/schedule.json` 与 `app/schedule.json` → 跑测试 → push。
