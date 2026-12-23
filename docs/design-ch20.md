# 《折信》卷五《回信》第四章「寄」设计稿（2026-11-04，建造中——终章）

依据：`design-vol5.md` §1 / §1.4 / §2 / §4 寄行 / §5；`design-ch18.md` §0 的约束与门禁；`design-ch19.md` §0（谁先进封住的叠）；做法同 ch17–19。

**状态（11/04）**：见文末 §6。

---

## 0. 约束（承 ch18 §0 / ch19 §0）

一眼纸印得出"开局 + 一个动作"：第三页折上来之后的板、第一合封住哪一对。本章 hard 的反转必须落在纸印不出的量上：

1. **她在哪 = 你整条路的镜像减去每一次等——而且两种折态下这一账算法不同**：第三页摊着，走路不改距离（镜像）；折上来，走路每步两格、等一次一格。纸印得出折上来之后的板，印不出"你先走了几步再折"之后她在哪（20-2 `even`：先折再走，折着时等一次）。
2. **谁先进封住的叠**（ch19 §0 #1）+ **第一合之前要凑齐的事**（ch19 §0 #2）：终关全关只有一合，而且是折上来之后的那一合（20-5 `send`）。

门禁不变：**hard 必须在两次 sonnet 一眼里至少挂一次**；2/2 解出 → 标 mid。

## 1. 机制：两次镜像 = 不镜像（无新 tile）

| 规则 | `logic.js` | 工具 | 备注 |
|---|---|---|---|
| 她在第三页 | `G` 在地图列 ≥ 8；`her.c` 是**可见列**：face 0 为 8–11，face 2 为 4–7（活页视图），face 3 为 4–7（折叠叶的顶层，经 `colOf`） | — | 无引擎改动：`echo()` 在可见坐标里本来就是 −dc，face 3 的可见列 = 15 − 地图列，所以左页 q 对第三页 q + 8 自然成立 |
| 摊着：镜像 | face 0 她在第三页走 −dc：第二折痕两侧对称，走路不改距离 | — | 20-1 的"背过身走她也走"仍成立 |
| 折着：朝你走 | face 3：她的 −dc 在地图上是 +dc——每步近两格或远两格 | — | 差奇数格必须有人等一次（2026-12-22 更正：折着走路叠距不变，摊着横走一步差两叠，等在两种折态都值一叠；`slip.send` 已按此改） |
| 她过活页 | `check.js` / `gen.js` `flapOf`：`flapIn` / `flapOut` 对她各算一次；`flapBlock` 对她的格也判——第三页折到她身上（她在右页、上面来的是纸）或她在第三页上、下面是右页石头 = 折被拒绝（和你一样，toast 不是死） | 本 session 加 | `main.js` / `play.js` 的活页动作还没对她接线（§6） |
| 合上甩出去 | face 0 合书，第三页上的人出书：`herCause` → `herOff` | — | 终关：第三页折上来之前合书 = 重来，所以全关唯一一合在折上来之后 |
| 甩她出去，网页版也算（2026-12-22） | 摊着合书，她在第三页上：重来，toast `herOff` | `main.js` 同 `engine.js` | 以前网页版只判你 |
| 封印跟着页走（2026-12-22） | 封住的是固定两格。第三页折着时封的，打开第三页封印就不起作用（不能跨、不算相遇、石头照样投影、合上照压），折回来又封着；先封右页再把第三页折进去，同理 | `needsSeal` 照旧；7 关折数、步数、每条边不变 | 以前封印会跳到右页（或第三页）上，那里没碰过蜡，缺口上也凭空多出桥。画面：分开时蜡上的桥断成两截，读屏念 `kind.v` |
| 封在三折上 | `seal()` 经 `colOf` 读 face 3：左页蜡 (q,1) 的对面是第三页 (q+8,1)（透过右页的洞） | `needsSeal` 照旧 | `isWin` 合着同叠已覆盖「最后一合封进同一叠」 |

**引擎实测（11/04 session 2，`play.js`，叠距 d = 她的叠 − 你的叠）**：折着时她的步在可见坐标里就是 ch17 的镜像——走路 d 不变；摊着时她在第三页上对第二折痕镜像，折上来之后每一步摊着走的路让 d 差 2（先折再走 / 先走再折，她落在相差两叠的叠里）；她的等在两种折态下都值 1（§0 / 上表"等只在折着时值一格"的说法不准，`glance.js` 三折回信页已按实测写）。合着走：她的叠前方被挡也算等——所以"折、立刻合、合着往里走"是一条和"折、走、合"等长的路。

谓词（`hunt.js`）：`even`（20-2：解里有一次她的等发生在 face 3；第一步之前先折活页；`needsTrifold` `needsReply` `needsWait`）、`send`（20-5：全关只有一次合书且在 face 3，终态合着站在封住对里；`needsSeal` `needsTrifold` `needsReply`）、`pass2`（19-6 候选：pass 反转 + 她的等之前有一次乘影 / 换页，minlen 15）。

## 2. 看起来

- 无新 tile。章印「答」。章首空镜「两个人、一滴蜡，书合上，再打开那一叠还封着」。
- 纸：`paper.ch20`。toast / 读屏沿用 ch17–19；活页折到她身上的拒绝需要一条 `no.flapHer`（未加）。

## 3. 关卡（反转链 `design-vol5.md` §1.4）

计划 5 关：**20-1 warm-up mid**（折上来之后她朝你走）→ **20-2 `even` hard**（先折再走：折着时等一次）→ **20-3 两盏灯 mid**（你乘左页影、她乘第三页影，只能一个人站影子上）→ **20-4 鹤 mid**（第三页上的鹤向右页飞，把她带回镜像关系）→ **20-5 `send` final/hard**（只合一次）。PAR_MAX_CH[20] mid 4 / hard 5 / final 6，章 par ≤ 24，终章 ≤ 3 行。

| # | id | tier | 板 | aha | 反转一句 | 显眼的路为什么死 | par / len |
|---|---|---|---|---|---|---|---|
| 20-1 | `near20` | easy（热身） | 3×12，你 (1,1)、她第三页 (12,2) | 先折再走：折着时她每等一次近一叠 | 走路不改叠距，只有她的等改 | 先走再折：她落在别的叠 | 2 / 6 |
| 20-2 | `under20` | easy | 她在第三页上、正下方右页石头 (6,2)；(7,2) 也是石头 | 第三页折不到她身上，也折不到她脚下的石头上 | `flapBlock` 对她的格（本章新规则） | 直接折：被拒；先右一步：她到另一块石头上方，还是被拒 | 2 / 6 |
| 20-3 | `before20` | easy（按 hard 设计，§0 #1） | 缺口 (4,2) 让先折的人差一叠 | 摊着走的那一步，折上来之后差两叠 | 纸印得出折后的板，印不出"先走几步再折"后她在哪 | 先折：死路（缺口）；摊着往左：她到石头上方，折被拒 | 2 / 6 |
| 20-6 | `first20` | 一眼 **hard**（sampler 0/2）；levels.js 暂标 easy（check.js：easy 过，mid 差长度，hard/final 差长度和 wrong） | design-hard-pass.md §8.1 手画板，原样；你第三页 (8,1)、她第三页 (11,1)、蜡左页 (3,2) | 这一合封住的是空格；封住之后开着走，蜡一次只收一个人，她要先进 | 预期=同拍进蜡；实际=空等一步让她先进对面格 | 右、右、下同拍进蜡：被拒；影子格再合一次：压死 | par 3 / len 9 / wrong 5 |
| 20-6 | `send20` | easy（尾声；11/04 从 20-4 挪到末尾，见末节） | 蜡 (1,1) 透过右页洞 (8,1) 对第三页 (9,1)；右页 (5,1) (6,1) 石头 | 这封信只合一次 | 摊着合书 = 她甩出书外（`herOff`）；唯一一合在折上来之后 | 摊着往左走：她到石头上方，折被拒；折着立刻合、合着往外走也到得了（等长，不经蜡——`needsSeal` 假） | 2 / 6 |

**未入库**：`cover20`（她在右页、第三页的纸盖下来——折被拒；但摊着合书也能赢，`needsTrifold` 假，弃）；两盏灯（`lamp: 'LR'` 在三折上未验证引擎）、鹤（鹤把她带到右页后引擎读折叠叶顶层——玩家会糊涂）未画。**本章没有通过 `check.js` 门禁的 hard / final**：hard 需 len ≥ 15、final ≥ 18，手画三折回信关只到 len 6；三折回信的 hunt（`even` / `send` 各 3 seed × 600 s，`loose20` / `seal20` 各 2 seed × 420 s）全部 0 kept（trifold + reply 的 solver 每 600 s 只跑 2–5k evals）。章 par 8。

### 3.1 `check.js` 门禁

绿 **116 关**（111 + `far19` + 四关）。`PAR_MAX_CH[20]` 已加（本章入库关全是 easy，没用到）。

### 3.2 hunt

- 手种子都能解（`hunt.js <pred> seed`）：`even` 种子 len 3；`send` 种子 len 4；`pass2` 种子 = pass19 加一行。
- 结果（`docs/hunts/`）：`even.{1,2,3}` 0 kept（2.7k–5k evals）；`send.{1,2,3}` 0 kept（1.9k–3k evals）；`pass2.{1,2}` 754 kept → **19-6 `far19`**（seed 1 #1：len 16、par 3、wrong 10、ride 1、noise 0）；放宽的网 `loose20.{1,2}` / `seal20.{1,2}`（只要 trifold + reply + wait / sealedWin，420 s）也 0 kept。三折回信的搜索要么给 solver 提速、要么换 4 行板 + 更长时间（见 HANDOFF）。

### 3.3 一眼测试

- `far19`（19-6，按 hard 猎到）：两个 sonnet 一眼 **2/2 解出**（A：walk 7,2 / fold 0 / walk 1,1 / fold 40 / walk 1,4 / walk 1,2 / walk 3,2 / fold 50 / walk 4,1；B 同路加一次开合），都写出"用她的等（(5,4) 的缺口、顶行书边）让她先进封住的一对，再乘 (3,2) 的影子"——她的等全是纸上印得出的几何，可数 → 按 ch18 §0 门禁标 **mid**，见 `design-ch19.md` §3.3。
- ch20 四关都是 easy，没有 hard 可测；`before20` 是按 §0 #1 设计的反转（先摊着走一步再折），但 len 6 过不了 hard 门禁，不跑一眼。

## 4. 文案（已入 `i18n.js` ×4）

- `chHead.20` 二十 · 寄 / 20 · Send / 二十 · 寄 / 20장 · 부침；`ch.20.line` 「这封信只合一次。」；`paper.ch20`。
- `letter.20`（卷五收信，两岸相遇的回信）：「信太长，我折了两次。／折第二次的时候，你的那一步第一次和我同向——／每走一步，近两格。差一格的时候，等我一次。／信封好了。两个人在一封信里。」署「——两岸」；`letter.20.end` 「卷五《回信》完。／这本书还有下一页。」
- `slip.send`：摊着镜像 / 折着朝你走、等只在折着时值一格 / 末关只合一次。
- 关卡文案（`<id>: [名, aha, 提示]` ×4）随关卡入库时写。

## 5. 原生同步清单（`FoldCore`）

- `flapOf` 对她：`flapIn` / `flapOut` / `flapBlock` 各算一次（`check.js` 为准）。
- `PAR_MAX_CH[20]`。无新 tile、无新输入。

## 6. 进度

- 11/04 session 1（短）：§0 / §1 / §2 / §4 / §5；`check.js` / `gen.js` `flapOf` 带她过活页 + 拒绝折到她身上；`PAR_MAX_CH[20]`；`hunt.js` `even` / `send` / `pass2`；文案 ×4（章首、信、笺）；8 个 hunt 启动。**check.js 绿 111。**
- 11/04 session 2：`main.js` / `play.js` 她过活页（`flapIn` / `flapOut` / `flapBlock` 她的格；toast `no.flapHer` ×4（12/22 按原因拆成 `no.flapHerStone` / `no.flapHerCover`）；`refreshView` 摆她）；`glance.js` 三折回信页（按实测叠距写）；8 个 hunt 读完：三折回信 0 kept，`pass2` → `far19`（一眼 2/2 → mid）；手画四关 `near20` / `under20` / `before20` / `send20`（easy，len 6）+ 文案 ×4；`hunt.js` `loose20` / `seal20`；§1 实测段、§3 表。**check.js 绿 116。**
- 未做：本章 hard / final（要 hunt 出 len ≥ 15 / 18 的三折回信板）；两盏灯 / 鹤两关；`test.js` 的 `seal()` face 3 单元块；`cover20` 的修法（堵死摊着合书的叠路）。见 `~/.tomo/workspace/tmp/vol5/HANDOFF.md`。

## 卷五 hard 补关（2026-11-04，design-hard-pass.md 的实现）

`~/.tomo/workspace/tmp/vol5/mut20.js`（以 20-A 手画种子出发，`C.solve` 路径长度爬山，长的再 `full()` 过 len ≥ 15 / wrong ≥ 6 / noise ≤ 1 / par ≤ 5 / waits ≤ 5）。求解很快（9 ms），所以 4 路 × 4 分钟就出几十块；不是 hunt。

| 关 | id | 标 | 板 | 一眼门禁 | 备注 |
|---|---|---|---|---|---|
| 20-4 | block20 | **mid**（11/04 评审改标：长而不是反转） | `xS--.x.--x.- / --...x--.G.x / x-...xx-.... / 空行`，len 18 par 4 wrong 7 noise 1 waits 5 | 0/2：两个 sonnet 都信心 1，没读出反转（一个以为要进第 2 叠的 G 袋，一个没找到入口），`--verify` 均未解 | 长斜 70° 左页走一圈（缺口和书边把她拦下几次）→ 摊平被影子送一格 → 折第三页 → 右、下 → 合。**不是 20-A 概念原样**：折被拒不是 trick，长的是斜着走的那段（`play.js` 实走 SOLVED）|
| 20-5 | last20 | **mid**（11/04 重测 2/2，原 hard 作废） | `xS-..x--.-.- / -.--.xxx.G.. / .--...----x. / 空行`，len 18 par 4 wrong 6 noise 0 waits 6 | 0/2：4 个 sonnet 里（含一块被换掉的板）都把 G 当目标走过去——提示里"目标是她"被忽略；`--verify` 未解 | 斜 40° 绕左页一圈，摊平，折第三页，合，右、下。**注意**：这条 0/2 部分是"误读目标"，不是读出反转后走错；评审要看它算不算真 hard |

被换掉的 block20 旧板（`-S.-....xx../--x..x---G-x/...`，len 17 wrong 12）：一眼 0/2，但 `check.js` 的"15° 步可解"不过（解需要 70° 落点不在 15° 格上），不能入库。
20-C（影子在折叶上）没做。

### 11/04 评审后的修正（design-hard-pass.md §7）
- `glance.js` 三折页把她印成 `G`（和"G = 目标"冲突）：已改印 `&`，图例写明"目标就是遇上她"。上表两条 0/2 都被这个污染，作废。
- last20 文案错两处（她等 5 次不是 3 次；结尾下、下不是右、下）：已改 ×4 与 levels.js 注释。`route.js` 的"右、下"是工具 bug：封闭书里竖直一步会顺带换页（c 随 r 变），旧版只看 c；已改成 r 优先，现在输出下、下，`play.js` SOLVED。
- **last20 重测**（`docs/hunts/samplers/`：sheet + 两份完整回答 + README）：2 个新 sonnet 一次作答都 SOLVED（A 用"摊平–合–再开"的影子来回，9 次铰链动作 6 步，比预期路短；B 14 步），自评信心 5–6，都没写出"把她带到角落"的 trick 但都走通。**→ mid**，诚实标。
- block20 → mid；两关加 `hint1` ×4（不点路：block20 "先摊着把她赶远"，last20 "只有角落折得下去"）。
- **20-B 没造出来**（`mut20b/c/d.js`，三轮各 ≤5 分钟，`docs/hunts/mut20b.{1,2,3}.txt`，0 KEPT）：谓词 needsSeal ∧ needsPass ∧ 只合一次 ∧ par ≤ 7 ∧ noise ≤ 3。第一轮按路径长爬山漂向 3 次合上 / par 9；第二轮加 seal / pass 代理分，needsSeal 常成立但 needsPass 始终假（单次合的封住对里，meet 模型总能走出同价路——`send20` 自己也是 needsSeal 假 needsPass 假）；第三轮加重 pass 权重，爬山漂走（best 14）。结论：要么手画（让她在合上那刻差奇数叠、叠路上有一次必须的等），要么放宽"只合一次"。未做。
- **章顺序（最终）**：near20 easy → under20 easy → before20 easy → block20 mid → last20 mid → send20 easy（尾声：这封信只合一次）。没有 hard / final；par 上限 `PAR_MAX_CH[20]` 不动。


### first20 收卷（2026-11-04）
板为 design-hard-pass.md §8.1 原样，未改。顺序 near20 → under20 → before20 → block20 → last20 → first20 → send20（尾声）。check.js 数字：difficulty 5（easy）、par 3、steps 6、len 9、wrong 5、narrow 3/3、closes 1、needsSeal true、needsPass **false**（§8.1 的 solver 写 true，二者不一致，未追）。tier 门：mid 需 len ≥ 11；hard 需 len ≥ 15 且 wrong ≥ 6；final 需 len ≥ 18、wrong ≥ 8、difficulty ≥ 6 —— 故暂标 easy，板不动。一眼测试：2 个新 sonnet one-shot（docs/hunts/samplers/first20.*）都写了同一条：合上、开到斜、walk 4,3 进蜡再 walk 5,3，即同拍进封住的对；play.js 在 walk 4,3 被拒（蜡一次只收一个人），没人想到先让她进。这是掉进显眼的路，不是看错表 → 一眼标签 hard。是否加长板以过 check.js 的 hard 门留给评审。