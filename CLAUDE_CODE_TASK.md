# 任务：做一个“下一班校车倒计时”网页 App（无人值守，一次跑完）

我（用户）已经去睡觉了。**整个过程不要向我提问、不要等确认。** 遇到需要决定的地方，选最合理的做法，记到 `REPORT.md` 里，继续往下做。只在 `TrackBusTime` 文件夹内工作，不要删除或修改 `loop_schedule/` 里的 PDF 和 `data/` 里的原始文件。

## 0. 文件位置

- 工作目录：`TrackBusTime/`（就是你现在所在的文件夹）
- 时刻表数据（已核对，直接用）：`data/schedule.json`
- 原始 PDF（仅供参考）：`loop_schedule/*.pdf`
- 网页代码放在：`app/`

## 1. 产品要求

用户在 iPhone Safari 里打开网页（会“添加到主屏幕”），**不需要推送**，打开就能看到：

1. **自动判断我在哪**：用浏览器定位（Geolocation API），比较离 College Place 近还是离 The Warehouse 近：
   - 离 College Place 近 → **“在学校”模式**，显示从 College Place 出发的车。
   - 离 Warehouse 近 → **“在家”模式**，显示从 Warehouse 出发的车（我住处不在 Warehouse，但我走到 Warehouse 上车）。
   - 坐标写在一个配置常量里，方便以后改。初始值（近似，可用网络核实后微调）：
     - College Place (SU, Stop 1683)：`43.0379, -76.1338`
     - The Warehouse (350 W Fayette St)：`43.0487, -76.1573`
   - 页面顶部要有**手动切换按钮**（学校 / 家），手动选择优先于定位，并用 localStorage 记住（读写包在 try/catch 里）。定位失败或被拒绝时，用上次的选择，默认“学校”。

2. **上半部分：车现在大概在哪**（按时刻表推算，不是 GPS）
   - 对当前模式相关的线路，找出**此刻正在运行中**的班次（当前时间介于该班次首站与末站时间之间）。
   - 用相邻两站的时刻做插值，显示类似：“443 → College Pl：刚从 The Warehouse 发车，下一站 Center for Excellence（7:58）”，或“在 Syracuse Stage 和 College Pl 之间，约 3 分钟到 College Pl”。
   - 做一个简单的横向站点进度条/站点列表，高亮车辆位置。
   - 明确标注“按时刻表推算，实际以实时追踪为准”。

3. **下半部分：接下来几班车**
   - 每条相关线路显示接下来 2–3 班：线路名、在我上车站的发车时间、**还有几分钟**（大字）。
   - 每 15 秒刷新一次倒计时；不足 1 分钟显示“即将发车”。
   - 当天已无车次时，显示“今天已无车次，明天首班 X:XX”。

4. **实时追踪按钮**：343 和 443 旁边放“实时追踪”按钮，打开 Centro 官方 App **GoCentroBus**：
   - App Store 链接：`https://apps.apple.com/us/app/gocentrobus/id1172871081`（iPhone 上已安装时，App Store 页面会显示“打开”）。
   - 再放一个备用链接，指向 Centro 网页版 Bus Tracker（自己在 centro.org 上找到正确网址；找不到就用 `https://www.centro.org/how-to-ride/transit-tools`）。
   - Warehouse Loop 是 SU 的 'Cuse Trolley，不属于 Centro，不放这个按钮。

## 2. 每种模式显示哪些线路（数据里的 `board_at` 已标好上车站的下标）

| 模式 | 线路（schedule.json 的 key） | 上车站 |
|---|---|---|
| 学校 | `343` | stops[0] College Pl |
| 学校 | `443_to_warehouse` | stops[0] College Pl |
| 学校 | `warehouse_loop` | stops[0] College Pl |
| 家 | `443_to_college` | stops[1] The Warehouse |
| 家 | `warehouse_loop` | stops[5] Depart Warehouse |

在上车站时间为 `null` 的班次（这班车不经过该站），不要列入“接下来几班”，但仍可用于“车在哪”的推算。

## 3. 时间与日期规则（只区分周中/周末，不管学期、假期）

- 时区固定按 `America/New_York` 计算（用 `Intl.DateTimeFormat` 取纽约本地时间，不要依赖手机时区）。
- `343`：周一至周五用 `weekday`，周六用 `saturday`，周日用 `sunday`。
- `443_to_warehouse` / `443_to_college`：周一至周五用 `weekday`，周六、周日用 `weekend`。
- `443_to_college` 里带 `"days": "monday_only"` 的班次只在周一显示。
- `443X` 班次照常显示，标一个小标签“443X 快线”。
- `warehouse_loop`：每天都用 `everyday`。**00:00–03:59 的时刻属于前一天晚上的服务**：判断“下一班”时，把凌晨的时刻按 +24 小时处理，并把凌晨 0–4 点的“当前时间”也视为前一天的 24–28 点。其他线路没有跨午夜的班次。
- 数据格式见 `schedule.json` 顶部的 `time_format`：`HH:MM`，24 小时制；`null` 表示不停靠或时刻表未列出。

## 4. 技术要求

- 纯静态网页：`app/index.html` + 一个 JS 文件 + 一个 CSS 文件，不用框架、不需要构建步骤。运行时用 `fetch('schedule.json')` 加载数据，并把 `data/schedule.json` 复制到 `app/schedule.json`。
- 以后我会直接替换 `schedule.json` 来更新时刻表，所以**所有线路、站名、班次都必须从 JSON 读取，代码里不要写死任何时刻**。
- PWA：加 `manifest.webmanifest`、`apple-touch-icon`（自己画一个简单的公交车图标，用 SVG 生成 PNG；没有转换工具就只用 SVG 并在报告里说明），以及 `<meta name="apple-mobile-web-app-capable">`。可以加一个简单的 service worker 做离线缓存，但 `schedule.json` 要用“网络优先”策略，确保更新后能马上生效。
- 设计：手机优先，大字倒计时，支持深色模式，界面用中文（站名保留英文）。
- 把计算“下一班 / 车辆位置”的逻辑放在一个纯函数模块里（例如 `app/logic.js`），方便测试。

## 5. 测试（必须做）

- 写 `tests/logic.test.mjs`。如果有 Node，就用 `node tests/logic.test.mjs` 运行；没有 Node 就写一个 `tests/test.html`，在浏览器里跑。至少覆盖以下用例（时间均为纽约时间）：
  1. 周三 7:20，学校模式：443 下一班 7:25；343 下一班 7:45。
  2. 周三 7:53，家模式：443 正在运行，位置在 The Warehouse（7:50）和 Center for Excellence（7:58）之间；下一班从 Warehouse 发车的是 8:22。
  3. 周六 12:00，学校模式：443 下一班 12:05；343 下一班 17:30。
  4. 周五 23:55，家模式：Loop 下一班 Depart Warehouse 是 00:10（跨午夜）。
  5. 周六 01:00，学校模式：Loop 下一班从 College Pl 发车是 01:10（视为周五晚的服务）。
  6. 周二 18:35，家模式：不应出现 18:40（仅周一）那班；周一 18:35 则应出现。
- 测试全部通过后再部署。没通过就修代码，直到通过；实在修不好的，写进报告。

## 6. 部署到 GitHub Pages

1. 运行 `gh auth status` 检查 GitHub CLI 是否已登录。
2. 已登录的话：
   - 在 `TrackBusTime/` 下初始化 git（加 `.gitignore`，排除 PDF 以外的大文件和系统文件；PDF 可以不提交）。
   - 创建**公开**仓库 `bus-countdown`（如果已存在就直接用）。
   - 用 GitHub Pages 发布 `app/` 目录。推荐的做法：加一个 GitHub Actions workflow，用 `actions/upload-pages-artifact` + `actions/deploy-pages` 部署 `app/`；或者用 `gh api` 把 Pages 的来源设为某个分支。选一种能成功的。
   - 等部署完成后，用 `curl` 确认网址返回 200，并且能取到 `schedule.json`。
3. 未登录、或者部署失败的话：不要尝试交互式登录。把代码在本地提交好，在 `REPORT.md` 里写清楚我早上需要手动执行的命令（一步一步）。

## 7. 收尾：写 `REPORT.md`

用中文写，简短，包括：

- 网页网址（或者未部署的原因，以及早上要执行的命令）
- iPhone 使用方法：用 Safari 打开 → 分享 → 添加到主屏幕 → 第一次打开时允许定位
- 测试结果
- 你自己做的决定和假设（比如坐标是否核实过、Bus Tracker 用的是哪个网址）
- 以后怎么更新时刻表：替换 `app/schedule.json` → `git commit` → `git push`
- 没完成或需要我检查的地方
