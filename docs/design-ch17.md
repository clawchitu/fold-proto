# 《折信》卷五《回信》首章「应」设计稿（2026-11-03，建造中）

依据：`design-vol5.md` §1 / §1.1 / §2（十七 左岸信）/ §4 应行 / §5；`design-ch16.md` 的做法（规则表 → 每关啊哈 + 反转一句 + 显眼的路为什么死 → `hunt.js` 谓词 → `play.js` 实走 → 一眼测试 → `check.js` 绿）。

**状态（11/03）**：§1 没有新 tile——关卡旗 `reply: true`：`G` 只标她的开局格（脚下是纸），`s.her` 是她现在在哪。引擎 ebba423（`echo()` / `herCause()` / `isWin` 两格），工具一轮接齐（`check.js` / `gen.js` 状态里带 `hc, hr`、`needsReply` / `waits` / `needsWait`、`PAR_MAX_CH[17]`；`play.js` 两个人；`glance.js` `&` + REPLY 段；`hunt.js` 五个谓词）。渲染：`main.js` 她的 sprite（`.char.her`，你的镜像、提信）、每步 `echo`、乘影 / 被压 / 化水 / 鹤载同一段代码；`a11y.js` 只报例外（她等着 = toast，她到你这页 = `herHere`）。**关卡：见 §3。**

---

## 1. 机制：她答你的步

**一句话：你走成一步，她在她那页走你那步的镜像；合着的书里，她走和你同一叠步。她前面不是地，她就等着不动——只有她等的那一步，距离才变。相遇 = 合着同一叠，或开着同一格。**

| 规则 | `logic.js` | 工具 | 备注 |
|---|---|---|---|
| 她在哪 | `create()`：`level.reply` → `s.reply`、`s.her` = `G` 格；`restart()` 复位 | `check.js` / `gen.js` 状态键追加 `hc, hr`（只在 reply 关：老 96 关零变化） | `G` 在 reply 关是纸，不是终点 |
| 应 | `echo(s, from, to, mode, sh)`：开 / 立 → 她的目标 `(her.c − dc, her.r + dr)`，必须在 `openNeighbours(her)` 里（折痕、页边、缺口、石头、门、水、平放的 A 全算"不是地"，影子罩着的缺口算地）；合 → 同一叠步 `(dq, dr)`，`foldOpen` 为真才走，按 `land()` 落在哪一面 | `C.stepTo` 是唯一让她动的地方；`waits` = 解里她答不上的步 | 你撞墙她不动：只应走成的步（`design-vol5.md` §7 的选择） |
| 等 | `echo` 返回 `waited: true`，她原地 | `lv.waits` 门；`needsWait` | 这是全章唯一改距离的办法 |
| 合页对她 | `ride()` / `carried()` / `crushCause()` / `meltCause()` 对 `s.her` 跑同一段：`herCause(s, a)` → herStone / herGlue / herMelt / herOff | `sweep` 每 5° 骑她；`flipOf` 压她 / 载她；化水下她 = null | 石背不对称照旧：右页的她在左石上面是安全的——"她头顶是石头"只在她走到左页之后 |
| 胜负 | `isWin`：同一行且（合：同叠 ｜ 开：同格） | `hOf` 瞄准她现在的格 | 一步里两人换格不算相遇（整步之后才判） |
| 她不是刹车 | `roll()` 只看 `s.char` | 十七章 tile 不含 `r`（十八「渡」再扩 `roll(s, fig)`） | 三折 `flapIn/Out` 不动她：十七章只两页 |

`needsReply`：卷一到卷四的读者模型（她站在 G 上不动）找不到路、路更贵、或在真板上重放失败。注意一关的"不动模型"的路碰巧也能活，`needsReply` 诚实地为假——那就用 `needsWait` 入库（17-1 的情况）。

## 2. 看起来

- 她：你的镜像——同一个圆，墨色淡三成，手里一枚小白信（`style.css .char.her`），眼睛在另一侧；起步比你晚一帧（`placeHer(false)` 在 `echo` 之后）。等 = 不动、无声；toast `herWaits`。
- 被压 / 落水 / 影子滑走：和你同一个 `fall` 动画、同一声，两人都退回开局（`check.js`：死 = 开局状态）。
- 纸：`paper.ch17` 回信笺（她那页写过字，`design-vol5.md` §3）；皮肤本身待卷五统一做（`document.body.dataset.paper` 目前 vol ≥ 2 都是 `letter`）。

## 3. 关卡（反转链 `design-vol5.md` §1.1）

（建造中——见 HANDOFF；入库时填：每关 aha / 反转一句 / 显眼的路为什么死 / 一眼结果。）

### 3.1 门禁

`check.js`：`lv.waits` ≥ 声明；`needs` 里 `needsReply` 或 `needsWait`；`PAR_MAX_CH[17] = { mid: 4, hard: 5 }`；章 par ≤ 24。

### 3.2 砍掉的 / 换掉的 / 待决的

### 3.3 一眼测试

## 4. 文案

- `chHead.17` 十七 · 应 / 17 · Answer / 十七 · 応 / 17장 · 응답；`ch.17.line` 「背过身走一步。」；`paper.ch17` 回信笺。
- toasts：`herWaits` 「她等着：前面不是路」、`herCrushed`、`herGlue`、`herMelted`、`herFell`、`herHere` 「她在你这页了」（a11y 的唯一主动播报）。
- `letter.17` 左岸「信回来了。／你走一步，我也走一步——走的是你那步的影子。／朝我走，我们还是隔着这么远。／背过身走一步。」 `letter.17.end` 「卷五《回信》第一章完。／下一章，别走，折。」（en 定稿自 `design-vol5.md` §2；ja / ko 按 `l10n-glossary.md` 新增行 回信 / 应 / 她 / 等 / 背过身）。
- `slip.reply`：两拍——你走她走；你背过身她等。
- 待主人：`letter.16.end` 是否改成 「卷四《冰》完。／卷五，回信。」×4（`design-vol5.md` §0）。

## 5. 原生同步清单（`FoldCore`，卷五移植时）

- `Level.reply: Bool`；`GameState.her: Cell?`（开局取 `G`；`restart` 复位）。`GameModel` **没有新输入**。
- `step()` 成功后调用 `echo(from, to, mode, shadows)`：开 → 镜像步，`openNeighbours(her)` 里才动；合 → 同叠步 + `land`；返回 `{cell, waited}` 作为事件（`herStepped` / `herWaited`）。
- 合页：`ride` / `carried` / `crushCause` / `meltCause` 对 `her` 跑同一段；任一为死 → 和你的 `fall` 一样整关重来（两人都回开局）。
- `isWin`：reply 关 = 同行且（合同叠 ｜ 开同格），不看 `G`。
- a11y `herEvents`：只播 `herWaits`（toast）、`herHere`（她换到你这页）、被压 / 落水（toast）。
- 不动：`roll` 不把她当刹车；三折不应（十八 / 二十再扩）。
