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
| 路上相遇（2026-12-22） | 转页中途影子把两人送到同一格，当场就赢，不等页停下 | `check.js` `sweep`、`engine.js` | 影子到位和走步到位同样算 |
| 她不是刹车 | `roll()` 只看 `s.char` | 十七章 tile 不含 `r`（十八「渡」再扩 `roll(s, fig)`） | 三折 `flapIn/Out` 不动她：十七章只两页 |

`needsReply`：卷一到卷四的读者模型（她站在 G 上不动）找不到路、路更贵、或在真板上重放失败。注意一关的"不动模型"的路碰巧也能活，`needsReply` 诚实地为假——那就用 `needsWait` 入库（17-1 的情况）。

## 2. 看起来

- 她：你的镜像——同一个圆，墨色淡三成，手里一枚小白信（`style.css .char.her`），眼睛在另一侧；起步比你晚一帧（`placeHer(false)` 在 `echo` 之后）。等 = 不动、无声；toast `herWaits`。
- 被压 / 落水 / 影子滑走：和你同一个 `fall` 动画、同一声，两人都退回开局（`check.js`：死 = 开局状态）。
- 纸：`paper.ch17` 回信笺（她那页写过字，`design-vol5.md` §3）；皮肤本身待卷五统一做（`document.body.dataset.paper` 目前 vol ≥ 2 都是 `letter`）。

## 3. 关卡（反转链 `design-vol5.md` §1.1）

五关，顺序 turn17 → ride17 → shut17 → over17 → kept17（teach · mid · mid · **mid（降级）** · hard）。`hunt.js` 谓词 turn / wall / shut / over / kept（seed 1，NOISEMAX=4），每关 `play.js` 逐步实走到 SOLVED（她的应答依赖**走的顺序**：`walk` 的寻路和逐格 `step` 会让她停在不同的格——提示全部按逐格写）。

| # | id | tier | 板 | aha | 反转一句 | 显眼的路为什么死 | par / len / wrong / waits |
|---|---|---|---|---|---|---|---|
| 17-1 | turn17 | teach | 手画 3×8 全纸，你 (1,1) 她 (7,1) | 往左一步：她的镜像步在页边外，她等着——同一叠了，合上 | 四卷"走向她"永远对；这里走向她 = 把距离原样搬到折痕边 | 朝她走到 (3,1)，她到 (5,1)：叠 3 对叠 2，合着你走她也走，永远差一叠 | 1 / 2 / 0 / 1（`needsReply` 诚实为假：卷一读者瞄准她的叠 0 也会往左走；靠 `needsWait` 入库） |
| 17-2 | ride17 | mid | hunt wall #1 | 影子也载她：斜 55° 让她走进影子罩着的缺口 (3,4)，摊平时影子把她送到 (4,4) | 卷三"乘影只载我" → 影子载的是站在上面的人，她也算 | 不斜：她永远出不了 (2,4)（前面是缺口）；朝她走只把距离搬到折痕 | 3 / 14 / 12 / 9 |
| 17-3 | shut17 | mid | hunt shut #1 | 合着的书里你走她也走：让页边替你拦住她（三叠里的最后一叠她在页外，等） | "合上就能到任何叠" → 合着追她差一叠永远差一叠 | 一开局就合：叠 4 对叠 3，合着怎么走都差一叠；先要三次等 + 一次影子载她把她送到叠 3 的 (3,1) | 3 / 14 / 10 / 4 |
| 17-4 | over17 | mid（一眼 2/2，从 hard 降级） | hunt over #1 | 她那行两边都是缺口：开着时她一步也答不上——只有叠合能挪她；两次合各挪一次 | 十七章前三关"等是手段" → 这里**只有**叠合是手段，两次合要把她挪回 (2,1) 再挪到 (8,1) | 钥匙 (2,3) 对门 (7,3) 必须合一次才有路；合着多走或少走一叠她就不在 (2,1)，第二合之后差一叠。设计稿的"她头顶是石头"没做出来（右页的她在左石上面是石背，安全；她到左页只能靠叠合走，hunt 没找到那种板）——改成 §3.2 的诚实版 | 4 / 17 / 10 / 10（noise 1：门 (5,1) 无钥匙，是幌子） |
| 17-5 | kept17 | hard | hunt kept #1 | 她脚下 (5,4) 是石头、她等着；一合，胶 (4,4) 把它粘走——她能走了；同一合胶 (7,2) 把 (2,2) 的石头粘到她那页：又是她的墙 | 卷二"胶是帮手"、卷四 15-4"先坑后钥匙" → 同一次压在两岸各挪一块石头，一块放她走、一块拦她 | 先合再走：两堵墙都在，她被 (7,2) 卡在 (7,3)；先走不合：她出不了 (5,3)。合完还要影子载你一次 (3,1)，再让她在 (7,2) 前、缺口 (7,4) 前、页边各等一次 | 4 / 17 / 6 / 8 |

### 3.1 门禁

`check.js`：`lv.waits` ≥ 声明；`needs` 里 `needsReply` 或 `needsWait`；`PAR_MAX_CH[17] = { mid: 4, hard: 5 }`；章 par 15 ≤ 24。check-2（kept17 去掉 `needsRide` 之后）：**all levels solvable, every tier met，101 关**；check 量到的 waits：turn17 1 · ride17 9 · shut17 4 · over17 12 · kept17 11（声明值都是下限）。

### 3.2 砍掉的 / 换掉的 / 待决的

- 设计稿 17-4 `over` 「她头顶是石头」：引擎的压法不对称（右页人站在左石上面 = 石背，安全；她开局总在她那页），所以"第一合压死她"在开局状态不可能；谓词改成"最后一合前她在左页、同行有右石正对左页地面"，hunt 出的板里她其实从开局就在左页、而且两边是缺口——反转成了"开着时她一步也答不上"。**诚实版入库**；真正的"头顶"关（她合着走到左页、再被右石压）留给十八章或回炉。
- 设计稿 17-3 `wall`（她等在石头前）没单独成关：石头前的等已在 kept17 里（(5,4)、(7,2)）；hunt wall 出的板的反转是"影子载她"，按 §1.1 的 17-3 改名 ride17。
- turn17 以 `needsWait` 入库（`needsReply` 为假的原因见表）。
- `letter.16.end` 是否改 「卷四《冰》完。／卷五，回信。」：待主人。

### 3.3 一眼测试（`glance.js --prompt <id>` 给没有上下文的 sonnet，`--verify` 核；每关最多 2 次）

| id | 第 1 次 | 第 2 次 | 结论 |
|---|---|---|---|
| over17 | SOLVED（`walk 6,3 · fold 0 · walk 1,3 · fold 50 · walk 3,4 · fold 60 · walk 4,1 · fold 0 · walk 1,1`，信心 6；trick 读对：「她被缺口围着，只在合着时动」） | SOLVED（多了一次无用的 `fold 0 · fold 180`，信心 7） | **2/2 一眼解出** → 按 ch16 §3.3 规则**降成 mid**（par 4 = `PAR_MAX_CH[17].mid`，mid 门禁 len 11 / wrong 3 / noise 2 全过；章成 teach·mid·mid·mid·hard）。以后若要补一关真 hard：回炉 hunt `over`，谓词改成真正的「头顶」形：她合着走到左页之后、最后一合前站在右石正对的格旁边（`herLeft` 在开局不能为真——`!L.isRight(B.base.her.c)` 要加进谓词取反）。一眼纸为什么印得出它：她两边是缺口，"开着不动"一眼看得见；两次合各挪她一叠的账用 VIEW 的叠合图也数得出。 |
| kept17 | SOLVED（`walk 1,2 · fold 0 · fold 55 · walk 3,2 · fold 60 · walk 3,1 · fold 70 · fold 55 · walk 3,1 · walk 3,3 · fold 0 · walk 4,3 · walk 3,3`，信心 5） | SOLVED（`walk 1,2 · fold 0 · fold 55 · walk 4,1 · walk 3,2 · fold 60 · walk 4,1 · fold 55 · walk 3,3 · walk 4,3 · fold 0 · walk 3,3`，信心 6） | **2/2 一眼解出**。两条路都多绕了一圈（信心只有 5–6，用了 undo 式的来回斜），但都走通。按规则该砍或降级；本次只按指令降了 over17，kept17 **暂留 hard、诚实标注**（16-4 take16 先例）——主人拍板：降成 mid（章就没有 hard 了）或回炉 `kept`（seed 2 跑一半被停；一眼纸印得出它的原因：两块胶和两块石头的正对关系 VIEW 1 直接可见，"先合"是卷二习惯，恰好也是正解的第一步）。 |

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
- 合页：`ride` / `carried` / `crushCause` / `meltCause` 对 `her` 跑同一段；任一为死 → 整关重来（两人都回开局，板和书也回开局；2026-12-22 起引擎和网页版真的照做，`design-vol5.md` §1）。
- `isWin`：reply 关 = 同行且（合同叠 ｜ 开同格），不看 `G`。
- a11y `herEvents`：只播 `herWaits`（toast）、`herHere`（她换到你这页）、被压 / 落水（toast）。
- 不动：`roll` 不把她当刹车；三折不应（十八 / 二十再扩）。

## 卷五 hard 补关（2026-11-04）

`kept17` 降为 **mid**（一眼 2/2，见 §3.3），十七章暂无 hard。17-H（影子载她两次）：`mut17.js` 以简报板为种子，3 路 × 4 分钟（共 ~3800 评估，谓词 `needsHerRide ∧ herRides ≥ 2 ∧ len ≥ 15 ∧ wrong ≥ 6 ∧ noise ≤ 1 ∧ par ≤ 5`）**0 入围**——第二次乘影要求她落点旁再有缺口，板上能同时让 `herRides ≥ 2` 和 `noise ≤ 1` 的变体没有出现；放弃，不改引擎。
