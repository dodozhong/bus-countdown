# 🚌 下一班校车倒计时 · SU Bus Countdown

一个给 Syracuse University 学生用的手机网页：打开就能看到**下一班车还有几分钟**。

适用于往返 **Downtown（市中心）和学校** 的公交车：

| 线路 | 说明 |
|---|---|
| **343** | Centro 公交，从学校 College Place 发车 |
| **443 / 443X** | Centro 公交，学校 ⇄ Downtown 双向（443X 是快线） |
| **Warehouse Loop** | 学校班车（'Cuse Trolley），College Place ⇄ Downtown 的 The Warehouse |

## 👉 网址

**https://dodozhong.github.io/bus-countdown/**

免费使用，不用下载、不用注册。

## 怎么用

### iPhone（推荐添加到主屏幕，像 App 一样用）
1. 用 **Safari** 打开上面的网址
2. 点底部的「分享」按钮 → 选「**添加到主屏幕**」
3. 主屏幕上会出现一个黄色巴士图标，以后点它就能打开
4. 第一次打开时允许定位

### Android / 电脑
直接用浏览器打开网址即可（Android Chrome 也可以「添加到主屏幕」）。

## 能看到什么

- **自动判断你在哪**：在学校附近就显示「从学校出发」的车，在 Downtown 就显示「回学校」的车；顶部也可以手动切换。
- **倒计时**：每条线路接下来的 2–3 班，大字显示还有几分钟，每 15 秒自动刷新。
- **车大概在哪**：按时刻表推算车现在在哪两站之间（不是 GPS，实际以 Centro 的实时追踪为准）。
- **假期自动切换**：寒假等特殊时刻表、停运日会按日期自动生效，顶部会有提示。
- **实时追踪**：343 / 443 旁边的按钮可以打开 GoCentroBus App（需要在 iPhone「快捷指令」里建一个名为 `GoCentro` 的「打开 App → GoCentroBus」指令）。

所有时间按纽约时间计算。时刻表来自 [SU Parking & Transportation](https://parking.syr.edu/transportation/shuttle-information/campus-shuttle-schedules/) 和 Centro。

## 更新时刻表

时刻表都在 [`app/schedule.json`](app/schedule.json)。修改后推送到 `main`，GitHub Actions 会先跑测试，通过后自动部署，约 1 分钟生效。

---

*非官方项目，与 Syracuse University 或 Centro 无关。如时刻有出入，请以官方信息为准。*
