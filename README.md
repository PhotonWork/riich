# 雀研

本机四人立直麻将训练桌。规则由 RiichiEnv 处理，三家陪练和教练运行 Miai 2612。对局和推理都在浏览器内进行。

## 在 macOS 上打开

克隆仓库或解压完整源码后，保留 `public` 和 `dist` 目录。双击 `启动雀研.command`，也可在项目目录运行 `python3 serve.py`。它用本机的 Python 3 启动静态文件服务并打开 [练习桌](http://127.0.0.1:5180/)。需要保留终端窗口，结束时按 Control + C。应用已包含编译产物和完整模型，无需联网或注册。默认端口只监听本机。

- 从主页开始对局或进入「我的牌谱」。对局中返回主页可以继续本场，终局后可查看个人顺位与成绩。
- 点击手牌切出，摸入的牌在右侧单独摆放。需要响应时可点吃、碰、杠、过等按钮。空格或 Esc 也能过。
- 右侧反馈显示上一次主动选择、Miai 的前两选及各自选择率。手切与摸切分别计算。开启「不鸣牌」会自动跳过普通鸣牌机会，仍会询问和牌。
- 「新对局」可选东南战、东风战和争一、均衡、避四打法。三家与教练使用同一个打法，各自只能看到自己的手牌和公共信息。
- 音效由 Web Audio 实时合成。浏览器首次交互后启用。吃、碰、杠、立直、荣和、自摸都有独立提示音。浏览器提供中文本机语音时可同时报读，设置中可切换仅音效、试听、调音量和出牌速度。
- 在「对局记录」中点一场，再点某次选择，可以回看行动前的牌桌。支持只看恶手和导出 JSON。完整完赛包包含 MJAI 牌谱、玩家视角事件与决策记录。未完赛记录仅保存已记录的玩家视角与分析。
- 保存位置为当前浏览器、当前网址的 IndexedDB。刷新后返回主页，已保存的进度可回看，不能跨刷新续打。隐私模式、清除网站数据或换用其他浏览器可能导致找不到记录。重要记录请导出。

- 新记录只持久化牌谱与行动判断摘要，不保存候选牌及选择率。首次读取旧记录会为其建立索引并保留原始内容。平时主页只读摘要，回看某一步时，按该座位在当时可见的事件重算。无进行中对局时，离开回看会释放推理线程。

## 统计口径

完赛场数和平均顺位按整场结算。累计小局包括未完赛记录中已结束的局。和了、放铳、立直和副露均按小局去重，立直须成立，暗杠不算副露。平均起手向听按每局最初 13 张手牌计算，取标准形、七对子和国士无双最小值。

参考 [Miai 官方复盘判断](https://github.com/nanomena/miai-riichi-viewer/blob/main/riichi_runtime/game/review.py#L542) 和 [立直处理](https://github.com/nanomena/miai-riichi-viewer/blob/main/riichi_runtime/game/review.py#L411)。以实选动作的模型选择率严格低于 1% 判恶手。选择率表示模型偏好，不代表和率、期望点数或实际失误概率。

分母为有完整评分的主动选择，包括切牌、立直、鸣牌、手动过与和牌等。自动跳过、强制动作、未能匹配、被其他响应覆盖而未生效的鸣牌不计。立直时先汇总所有立直候选，再条件化比较具体切牌。并列按有多少候选严格超过实选来定名次。统计按有效决策总量加权。与上传牌谱后的官方报告可能因过滤范围、打法、模型版本与数值精度不同而有差异。

## 开发

前端采用 React、TypeScript 和 Vite。建议 Node.js 24、pnpm 11。在源码目录运行以下命令。开发前请关闭双击启动的服务以释放 5180 端口。

```sh
pnpm install
pnpm test
pnpm build
pnpm dev
```

`src/game/driver.ts` 负责分座位推理和回合控制，`src/game/review.ts` 负责排名和评分，`src/game/history.ts` 负责存储。修改后需要重新构建 dist 才会在双击版中生效。

## 来源和许可

- 改编自 [Miai Practice](https://github.com/hippo101211-sketch/miai-practice/tree/03bfa3cef6c2ff354e84e11c725221271927f519)，保留其 RiichiEnv、Mikiri 的 WebAssembly 构建和牌面资源，重做牌桌及训练流程，加入中文、音效、恶手统计、记录与回看。
- [Miai Mahjong by nanomena](https://riichi.miai.moe/)，Copyright (c) 2026 nanomena。[原始权重](https://github.com/nanomena/mikiri/releases/tag/v2612) 未改动。SHA-256 为 `00c647edef44bccef45b5df36ee5f2181fc6070bd26253968461dcb3892bae04`。分发须保留 [Miai Model License 1.0](public/licenses/MODEL-LICENSE.txt) 与署名。
- 其他授权请见 [NOTICE](public/licenses/NOTICE.txt)。请仅用于独立牌桌训练，不用于线上对人实时辅助。
