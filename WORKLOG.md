# 工作日志（WORKLOG）

日期：2026-12-17（夜间无人值守运行）。按时间顺序记录每一步：做了什么、为什么、结果。

## 1. 环境检查
- `gh auth status`：已登录 GitHub 账号 `dodozhong`，scopes 含 `repo`、`workflow`。
- `node`：**未安装**。`git` 2.56、Python 3.14（无 Pillow）、Microsoft Edge 可用。
- 决定：测试同时支持 Node 和浏览器；本地用内置浏览器跑 `tests/test.html`，另外在 GitHub Actions 里用 Node 再跑一遍。

## 2. 读取数据
- 读了 `data/schedule.json`（4 条线路：`343`、`443_to_warehouse`、`443_to_college`、`warehouse_loop`）和 `data/timetable_check.md`。
- 注意到：`443_to_college` 平日数据里 13:05（443X）排在 13:10 前面，但 12:58 La Casita 那班排在它之后 → 代码里**统一按上车站时间排序**，不依赖 JSON 顺序。
- 没有修改 `data/` 和 `loop_schedule/` 里的任何文件。

## 3. 核实外部信息
- Centro 网页版 Bus Tracker：用子代理查 centro.org，transit-tools 页面的 Bus Tracker 链接指向 **`https://www.centro.org/bus-tracker`**（返回 200；实时地图由 JS 渲染，未能在抓取中看到实时数据）。
- 坐标：用 OpenStreetMap Nominatim 查询：
  - The Warehouse（350 W Fayette St）→ `43.0491, -76.1580`（原值 43.0487, -76.1573，相差约 60 m）。
  - College Place（街道）→ `43.0378, -76.1315`（原值 43.0379, -76.1338，相差约 190 m）。
  - 采用 OSM 值。两点相距约 2.4 km，对“离哪个近”的判断不敏感。

## 4. 编写代码（`app/`）
- `logic.js`：纯函数模块，不碰 DOM、不读当前时间。关键设计：
  - `parseTime`：`HH:MM` → 分钟；**凌晨 00:00–03:59 统一 +24h**。对所有线路通用（其他线路本来就没有凌晨时刻），所以代码里不写死线路名。
  - 时间轴：以“今天 0 点”为原点。同时展开**昨天**（偏移 −1440，用于凌晨仍在跑的跨夜车）和**今天**的班次，统一比较。例如周六 01:00 = 60 分钟，周五晚的 01:10 班 = −1440 + 1510 = 70 → 是下一班。
  - `dayTypeFor`：根据 JSON 里实际存在的 key 选时刻表（有 `everyday` 就用它；周六优先 `saturday`，没有就用 `weekend`；周日同理）→ 343 用 weekday/saturday/sunday，443 用 weekday/weekend，Loop 用 everyday，**全部由数据决定**。
  - `tripRunsOn`：通用解析 `"<星期>_only"`（如 `monday_only`）。
  - `nextDepartures`：上车站时刻为 null 的班次不列入；今天没车时往后找 1–7 天的首班（“明天首班 / 周X首班”）。
  - `activeTrips`：首站 ≤ 现在 ≤ 末站的班次，按相邻两个有时刻的站线性插值，生成“刚从 X 发车，下一站 Y（7:58）”或“在 X 和 Y 之间，约 N 分钟到 Y”。
  - `nyParts`：用 `Intl.DateTimeFormat(timeZone: 'America/New_York')` 取纽约时间，不依赖手机时区。
- `app.js`：定位 / 模式 / 渲染。
  - 每种模式显示哪些线路：**直接读每条线路的 `board_at[mode]`**，正好等于任务表格（学校：343、443→Warehouse、Loop；家：443→College、Loop）。
  - 手动选择存 localStorage（读写包在 try/catch），优先于定位；提供“恢复自动定位”链接。定位失败 → 用上次选择 → 默认学校。
  - “实时追踪”按钮：班次 `route` 字段是数字（343/443/443X）才显示；Loop 的 route 是 `Loop`，不显示。
  - 每 15 秒刷新；切回前台时立即刷新。
  - 加了调试参数 `?demo=星期,HH:MM`（0=周日），例如 `?demo=3,07:53`，页面会标“【演示】”。
- `index.html` / `style.css`：手机优先、大字倒计时（第一班 44px）、深色模式、中文界面、站名保留英文。
- PWA：`manifest.webmanifest`、`apple-mobile-web-app-capable` 等 meta、`sw.js`。
  - 决定：service worker 对**所有**同源请求都用“网络优先、失败用缓存”（不只是 schedule.json）。原因：保证你更新代码或时刻表后马上生效，同时离线仍能打开。

## 5. 巴士图标
- 画了 `app/icons/icon.svg`：满版橙色背景 + 正面黄色巴士（黑色挡风玻璃、车灯、车轮），小尺寸也醒目。
- 没有 Pillow / ImageMagick，改用 **Edge 无头模式截图**把 SVG 渲染成 PNG：`apple-touch-icon.png`（180）、`icon-192.png`、`icon-512.png`，已检查尺寸正确并目视确认。

## 6. 测试
- `tests/logic.test.mjs`（Node / 浏览器通用）+ `tests/test.html`。
- 本地：`python -m http.server 8765`，内置浏览器打开 `/tests/test.html` → **22/22 通过**（首次运行即全部通过）。
- 覆盖任务要求的 6 个用例（拆成 10 条断言），外加：今天无车→明天首班、Loop 03:30、周日→周一首班、443X 标记、跨夜运行中位置、时区与夏令时换算、定位判断、倒计时文字等。
- 在 iPhone 尺寸（375×812）下目视检查了页面：周三 7:53 家模式进度条、周五 23:58 Loop 跨夜进度条；微调了进度条边距，避免公交车图标压住文字。

## 7. 部署
- `git init -b main`，`.gitignore` 排除 PDF（`loop_schedule/`）、`.claude/`、系统文件。
- 本仓库 git 身份：`dodozhong` + GitHub noreply 邮箱（只设在本仓库，不改全局）。
- `gh repo create bus-countdown --public` → https://github.com/dodozhong/bus-countdown
- `gh api -X POST repos/dodozhong/bus-countdown/pages -f build_type=workflow` 开启 Pages（Actions 模式）。
- 第 1 次部署**失败**：产物已上传，但 `deploy-pages` 在 0.5 秒后取不到产物（GitHub 端竞态）。修复：按官方模板把 workflow 拆成 `build` / `deploy` 两个 job。第 2 次**成功**。
- CI 中 Node 22 运行 `node tests/logic.test.mjs` → 22/22 通过（测试不过就不部署）。
- `curl` 验证：`/`、`/schedule.json`、`/icons/apple-touch-icon.png`、`/manifest.webmanifest`、`/logic.js` 均返回 **200**，schedule.json 内容正确。

## 8. 发现的问题
- Service worker 在 localhost 注册成功并接管页面；但在内置浏览器打开线上网址时注册报 “unknown error when fetching the script”（sw.js 本身 200、MIME 正确）。判断是内置浏览器对外部网站的限制，**需在 iPhone Safari 上确认**。不影响主功能，只影响离线打开。

## 9. 收尾
- 写 `REPORT.md`、`HANDOFF.md`，提交并推送。

---

# 2026-12-17 第二轮：用户反馈「实时追踪」跳到 App Store

## 10. 调查 GoCentroBus 能否直接打开
- iTunes Lookup API：bundle id `com.alesig.centro`，开发商 Alesig，最新版本 1.20（2024-09）。
- `centro.org/.well-known/apple-app-site-association` → 404，**没有通用链接（universal link）**。
- 网上搜索：**没有公开的 URL scheme**。无法在不下载安装包的情况下确认（下载第三方安装包不安全，未做）。

## 11. 方案
- 新增 `app/setup.html`「实时追踪设置」页：
  - 方法一：5 个候选 scheme（`gocentrobus://`、`com.alesig.centro://`、`centro://`、`gocentro://`、`alesigcentro://`），每个都有「试一试」「用这个」。**均未验证**。
  - 方法二：iOS 快捷指令 `shortcuts://run-shortcut?name=GoCentro`（用户建一个「打开 App → GoCentroBus」的快捷指令），保证能直接打开 App。
  - 自定义链接 / 恢复默认。
  - 选择存在 localStorage `busCountdown.gocentroLink`。注意：主屏幕 App 与 Safari 存储分开，要在主屏幕 App 里设置。
- 主页按钮读取该设置；未设置时仍是 App Store，并在下方显示「点这里设置」的提示。
- 按用户要求**删除了「网页版」按钮**（及 `centroWebTrackerUrl` 配置）。
- service worker 缓存版本升到 v2，加入 setup.html。
- 本地验证：选择快捷指令后，主页按钮 href 变为 `shortcuts://run-shortcut?name=GoCentro`，提示消失。

---

# 2026-12-17 第三轮：确定用快捷指令

## 12. 用户实测结果
- 5 个候选 scheme **全部无法打开** GoCentroBus。
- **快捷指令方法可用**（用户已在 iPhone 上建好名为 `GoCentro` 的快捷指令）。

## 13. 改动
- `CONFIG.gocentroAppUrl` 默认值改为 `shortcuts://run-shortcut?name=GoCentro`，按钮直接用它。
- 删除 `app/setup.html`、按钮下方的设置提示、页脚的「实时追踪设置」链接、localStorage 覆盖逻辑和 `.setup` 样式。
- service worker 缓存版本升到 v3。

---

# 2026-12-17 第四轮：寒假时刻表调查

## 14. 来源
- 用户指定页面：parking.syr.edu/transportation/shuttle-information/campus-shuttle-schedules/（内置浏览器读取）。
- 经用户同意，下载 8 个寒假 PDF 到 `data/winter_2026/`（均来自 parking.syr.edu，HTTP 200，application/pdf）：Centro #44、Blue、Orange、Comstock/Colvin、South Campus 工作日/周末、Warehouse、Euclid。

## 15. 发现
- 寒假时刻表从 12/16 开始；12/24–1/3 全部停运（页面写 1/1，PDF 写 1/3，周末差异不影响）；1/9 恢复正常。
- Warehouse Shuttle 寒假只在工作日白天跑：College Place 7:50a–7:50p、Depart Warehouse 8:10a–8:10p，每 40 分钟一班。第 2 站改为 Forestry / Irving Ave；回程 BBB 按需停靠。
- 寒假列表里没有 343 / 443，推测停运，待用户确认。
- 总结写在 `data/winter_2026/SUMMARY.md`，**网页尚未修改**，等用户确认。

---

# 2026-12-17 第五轮：寒假时刻表接进网页

## 16. 数据（`app/schedule.json`，版本 `2026-12-17-winter`）
- 新增 `periods`：`winter_2026_27`（2026-12-16 ~ 2027-01-08），期间**完全替换**顶层 routes；只含 `warehouse_loop`（寒假版：工作日 19 班，7:50a 起每 40 分钟，第 2 站 Forestry / Irving Ave，BBB 按需 = null）。用 Python 按 PDF 的站间分钟数生成，首末班与 PDF 核对一致。
- 新增 `closures`：2026-12-24 ~ 2027-01-03 全部停运。
- 343 / 443 不在寒假 period 里 → 寒假不显示（按推测停运处理，提示里写明“以 GoCentroBus 为准”）。
- `data/schedule.json` **未修改**（保持原始学期数据）；`app/schedule.json` 是网页实际使用的版本。

## 17. 代码
- `logic.js` 新增按日期的函数：`serviceForDate`、`routesForModeOn`、`nextDeparturesOn`、`firstDepartureAfterToday`（往后找最多 45 天，可跨过停运期）、`activeTripsOn`、`nextTripStartOn`、`nextServiceDay`、`addDays`、`weekdayOf`。昨天、今天、明天各自按自己的日期选时刻表（例如寒假第一天凌晨仍显示前一晚学期 Loop 的跨夜车）。原来按线路的函数保留。
- `app.js` 改用按日期的函数；顶部加提示条（寒假：蓝色；停运：红色，含 Safety Escort 说明）；停运日显示“今天没有车。1/4（周一）恢复，首班 7:50”。
- 调试参数改为 `?demo=YYYY-MM-DD,HH:MM`。
- 标题不再被挤成两行；service worker 缓存版本升到 v4。

## 18. 测试
- 新增 12 条（19–30）：寒假工作日、位置插值、寒假周末→周一、跨过停运期、停运日恢复时间、1/9 恢复学期、寒假首日凌晨、寒假最后一天晚上等。**34/34 通过**。
- 在 iPhone 尺寸下目视检查了 12/18 08:03、12/19 周六、12/26 停运三种情况。

---

# 2026-12-17 第六轮：README

## 19. 新增 `README.md`
- 内容：网页介绍（往返 Downtown 与学校的 343 / 443 / Warehouse Loop）、网址、iPhone 添加到主屏幕步骤、功能说明、如何更新时刻表、非官方声明。
- 只改文档，不影响网页；推送后 GitHub 仓库首页会显示它。
