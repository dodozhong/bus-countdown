# 报告：下一班校车倒计时

## 网址
**https://dodozhong.github.io/bus-countdown/**（已部署，curl 验证返回 200，schedule.json 可正常获取）

代码仓库：https://github.com/dodozhong/bus-countdown

## iPhone 使用方法
1. 用 **Safari** 打开上面的网址
2. 点底部 **分享** 按钮 → **添加到主屏幕**（图标是橙底黄色巴士）
3. 第一次打开时 **允许定位**
4. 顶部可以手动切换「学校 / 家」；手动选过后会记住，点「恢复自动定位」可改回自动

## 测试结果
- **34/34 通过**：本地浏览器跑一次，GitHub Actions（Node 22）每次部署前再跑一次。
- 任务要求的 6 个用例全部通过，另外加了跨夜、明天首班、443X、时区/夏令时、定位判断等用例。
- 想自己看某个时间的效果：在网址后加 `?demo=日期,时间`，例如 `?demo=2026-12-18,08:03`。

## 我做的决定和假设
- **坐标**：用 OpenStreetMap 核实后改为 College Place `43.0378, -76.1315`，Warehouse `43.0491, -76.1580`（和原值分别相差约 190 m、60 m）。写在 `app/app.js` 顶部的 `CONFIG`。
- **线路显示**：每种模式显示哪些线路直接读 `schedule.json` 里的 `board_at`，没有写死。
- **跨夜规则**：凌晨 0–4 点的时刻一律按 +24 小时处理（所有线路通用，实际上只有 Loop 有）。
- **Service worker**：所有文件都用“网络优先”，更新马上生效，离线时用缓存。
- **图标**：没有图片转换工具，用 Edge 无头模式把 SVG 渲染成 PNG。
- **PDF 没有提交**到 GitHub（`.gitignore` 排除）。
- 时间显示用 12 小时制 + “上午/下午”。

## 以后怎么更新时刻表
替换 `app/schedule.json`（保持同样的格式）→ 然后：
```
git add app/schedule.json
git commit -m "更新时刻表"
git push
```
约 1 分钟后网站自动更新。也可以直接把新时刻表发给 Claude 让它改。

## 需要你检查的地方
1. **在 iPhone 上打开一次**，确认定位能切换模式、图标正常显示。
2. **离线缓存**：service worker 在本地测试正常，但在我的内置浏览器访问线上网址时注册失败（判断是浏览器限制）。可以在 iPhone 上添加到主屏幕后，开飞行模式打开试试；打不开也不影响正常使用。
3. **“实时追踪”按钮通过快捷指令打开 GoCentroBus**（GoCentroBus 没有可用的直接链接，5 个候选都试过不行）。依赖 iPhone「快捷指令」里一个名为 `GoCentro` 的指令（操作：打开 App → GoCentroBus）。**不要改名或删除它**；换手机要重新建一个。
4. **寒假已接入**（12/16–1/8 寒假时刻表，12/24–1/3 停运，1/9 恢复）。寒假只显示 Warehouse Shuttle（工作日白天）；343 / 443 按“寒假停运”处理，**请在 GoCentroBus 里确认**。以后的假期按同样方式在 `schedule.json` 的 `periods` / `closures` 里加日期段即可。
5. 如果时刻表数据本身有误，请对照 `data/timetable_check.md` 检查。
