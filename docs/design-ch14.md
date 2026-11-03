# 《折信》卷四《冰》第二章「滑」设计稿（2026-11-03，建造中——引擎已入库，关卡在选）

依据：`design-vol4.md` §1 十四章行 / §1.2 / §4 / §5；`design-ch13.md` 的做法（规则表 → 每关啊哈 + 反转一句 + 显眼的路为什么死 → `hunt.js` 谓词 → `play.js` 实走 → `check.js` 绿）。主人的尺子：每关一个啊哈 = 预期反转，长度不是难度；一眼测试；「最好有难度且有趣味」；11-3「悬」是卡住过他的那种。写不出啊哈的关砍掉。角度一律物理角；(列, 行) 从 0 数：左页 0–3 | 右页 4–7；文案和一眼纸从 1 数。

**状态（11/03）**：§1 引擎 + 求解器 + 工具 + 四语提示已入库并测试（`tools/test.js` slide tests；`check.js` 全量回归见 §3.1）。关卡：五个 `hunt.js` 谓词（§3）跑过一轮 540 s × 2 种子，候选板在 §3.3；**尚未入 `levels.js`**，四语关卡文案、`play.js` 实走、`glance.js`、本文 §3 表都待下一轮。分支 `vol4`，工作树 `~/code/fold-proto-vol4`。

---

## 1. 机制：石头在冰上停不下来

**一句话：松石滚上冰就不停，顺着连续的冰一直滑到第一格不是冰的地方——纸就停、缺口就填、水就沉（那格从此是纸，不冻也压不碎）；前面被挡住（石头 / 门 / 你 / 折痕），它在最后一格冰上破冰沉下去（也成纸）。松石从不停在冰上。没有新 tile。**

| 规则 | 代码（`logic.js roll()`） | 一句"纸会怎样" |
|---|---|---|
| 冰上滑 | 进入 `~` 后沿同方向继续，只要下一格是 `.` `-` `~` `u` 且不是你、不是折痕 | 九章「一次过立滚一格」第一次失效：它滑到底 |
| 纸停 | 第一格 `.` → 石头停在那格（`r`），滑过的冰还是冰 | 它停在冰的那一头 |
| 缺口填 | 第一格 `-` → 缺口成 `.`，石头没了 | 九章的桥，隔着一条河也搭得到 |
| **水沉** | 第一格 `u` → 那格成 `.`，石头没了；`.` 不冻（`freeze` 只认 `u`）、不碎（`crushIce` 只认 `~` / `u`） | **水是刹车**：停在哪（化出的水）决定它沉在哪；沉下去的石头是纸 |
| 破冰 | 滑着的冰前面是石头 / 门 / 墨 / 胶 / 钥匙 / 她 / 起点 / **你** / 折痕 → 在最后一格 `~` 沉下去，那格成 `.` | 你的身体是刹车，它沉在你脚前 |
| 直接滚进水 | 松石前一格就是 `u`（没有冰）→ 同样沉 | 水在每条规则里都是缺口（`design-ch13.md` §6） |
| 旧规则不变 | 前一格是 `.` 滚一格停；是别的东西不动；你站在它前面不动；从近折痕的先滚（一排一起滚） | 九章 / 十一章全部成立 |
| 顺序 | 滑在**过**（跨 90°）那一拍；化在**停**那一拍；碎在**压**那一拍。一次过立用的是**上一次停留下的水** | 先停（化）再过（滚）：这是本章的拍子 |

事件 `{ type: 'roll', cells: [from, to], filled, slid, sank }`：`slid` = 滑过的冰格数，`sank` = `'water'` / `'ice'` / null，`filled` = 石头没了、`to` 成纸。UI 文案 `rolledSlid` / `rolledSank`（zh en ja ko）；`play.js` 说明滑了几格、沉在哪；`glance.js` 松石段 + 规则表加了滑 / 沉一段，并写明"按本拍之前的水"。

**求解器 / 门禁**：`check.js` / `gen.js` 把 `opts.noSlide` 穿进 `B.roll`（九章玩家的模型：冰对石头是纸——滚一格就停；水当缺口填）；`needsSlide` = 那个模型无解、更贵、或他的路在真板上重放失败（`survives`）。`gen.js` 计量 `slides`（解里有石头滑过冰的过立数）、`sinks`（有石头沉的过立数）、`brakes`（有你在才沉在那格的过立数）；`fitness` 加分 3 / 4 / 5；`--slides --sinks --brakes N` 门槛。`hunt.js` 谓词：`slide` / `aim` / `plug` / `hover14` / `brake`（§3）。回归：十三章五关无 `r` 邻冰，结果不变；13-4 的 `r` 在右页纸上。

## 2. 看起来

皮纸同十三章。滑：75°→105° 窗口里一口气滑到底（动画一个缓出），沉 = 水花 + 格变纸（和十三章「碎」区分：碎是缺口留白角，沉是纸）。读屏 `rolledSlid`「松石在冰上滑到了第 n 列」/ `rolledSank`「…沉到了第 n 列，那里是纸了」。章印 **沉**（`design-vol4.md` §3）。笺 `slip.slide`（14-1，待写）。

## 3. 关卡（反转链 `design-vol4.md` §1.2）

| 关 | id | 档 | 谓词（`hunt.js`） | 啊哈 | 反转一句 |
|---|---|---|---|---|---|
| 14-1 | `slide` | teach | 解里某次过立滑 ≥ 2 格；`needsSlide` | 冰上一滑到底 | 九章：一次过立滚一格 |
| 14-2 | `aim` | mid（灯 L） | 解里一颗石头沉在**解自己停出来的水**里（画板上是冰），之后解走过那格；`rests ≥ 1`；`needsLamp` | 先停（化）再过（滚）：水是刹车，用角度选沉点 | 九章数"过几次"，这里数"停在哪" |
| 14-3 | `plug` | hard（灯 L） | `aim` 的条件 + 沉的那格正对一颗石头 + 后面有一次合 + 合之后走它 | 沉下去的石头是纸，纸压不碎 | 十三章刚教"石头下面的冰会碎"，这里主动把那格填成纸 |
| 14-4 | `hover14` | hard | `hoversOf ≥ 1`、`needsHover`、`slides ≥ 1`、`needsSlide` | 悬：开一点再合，不过 90°，石头在冰边一格不滑——两次压石头不动 | 九章习惯：合完就摊平 |
| 14-5 | `brake` | hard（灯 R） | 有你在才沉的那格正对左页石头 + 后面有合 + 合后走它 | 你的身体是刹车，它沉在你脚前；右页在 R 灯下不化、只滑 | 9-4 的身体挡石：你站的那格是终点，不是障碍 |

砍的规矩同十三章：`needsSlide` 为假（冰换纸同样解）或啊哈写不出的关不入库。par：teach ≤ 3 · mid ≤ 3 · hard ≤ 4（若 14-4 / 14-5 需要来回 + 合，加 `PAR_MAX_CH[14] = { hard: 5 }`，照十一章的先例）；章 par ≤ 24；合 ≤ 2。

### 3.1 门禁

`check.js` 全量回归（引擎改动后、十四章未入库）：见 `/tmp/vol4hunt/ch14/check-regress.txt`——写入本节时的结果填在 HANDOFF。

### 3.2 砍掉的 / 换掉的

（待填）

### 3.3 候选板（hunt 第一轮，540 s × 2 种子）

每个谓词每个种子的第一名（完整榜单在 `/tmp/vol4hunt/ch14/<pred>-<seed>.txt`；`kept 0` = 这个种子没有一张板满足谓词，要重画种子）：

```
== aim-1.txt
// hunt aim seed 1: 15477 evals, 1883 kept
      'S.r-~.~r',
      'x~~-Gx-A',
      '-x~-r.--',
      '~.-.~..r',
  // par 3 steps 14 len 17 closes 1 flips 0 | wrong 11 first 5 | dead 0.22 basins 2 | before 1 made 1 ride 0 | phases 1 backs 0 switches 1 | noise 0 irrelevant 0 decoys  | F 233.2
  // open0@0,0 → open0@2,2 → fold180@2,2 → fold180@5,2 → lean150@5,2 → lean150@7,0 → open0@7,0 → open0@4,1

      'S.r-~.~r',
== aim-2.txt
// hunt aim seed 2: 21730 evals, 0 kept
== brake-1.txt
// hunt brake seed 1: 13535 evals, 0 kept
== brake-2.txt
// hunt brake seed 2: 9554 evals, 0 kept
== hover14-1.txt
// hunt hover14 seed 1: 9295 evals, 1432 kept
      '-.-G---~',
      '--.x-r.r',
      '-g...~rr',
      '--.S----',
  // par 4 steps 13 len 17 closes 2 flips 0 | wrong 18 first 5 | dead 0.69 basins 2 | before 1 made 1 ride 0 | phases 1 backs 1 switches 2 | noise 2 irrelevant 4 decoys ~@7,0 r@6,2 | F 245.2
  // open0@3,3 → open0@1,2 → lean150@1,2 → lean150@1,0 → fold180@1,0 → fold180@7,2 → lean110@7,2 → lean110@4,1 → fold180@4,1 → fold180@3,0

      '-.-G---~',
== hover14-2.txt
// hunt hover14 seed 2: 14549 evals, 1659 kept
== plug-1.txt
// hunt plug seed 1: 14328 evals, 905 kept
      '.-~.~..r',
      '.-r~.~rr',
      '.~~.-rx-',
      'x--S.-.G',
  // par 4 steps 11 len 15 closes 1 flips 0 | wrong 18 first 3 | dead 0.12 basins 1 | before 0 made 0 ride 0 | phases 1 backs 0 switches 1 | noise 0 irrelevant 0 decoys  | F 224.8
  // open0@3,3 → open0@2,0 → lean100@2,0 → open0@2,0 → fold180@2,0 → fold180@6,1 → lean125@6,1 → lean125@7,3

      '.-~.~..r',
== plug-2.txt
// hunt plug seed 2: 17612 evals, 0 kept
== slide-1.txt
// hunt slide seed 1: 17847 evals, 4061 kept
== slide-2.txt
// hunt slide seed 2: 24983 evals, 3155 kept
```


## 4. 文案

`chHead.14`「十四 · 滑」、`ch.14.line`、`paper.ch14`、`letter.14.*` 右岸（`design-vol4.md` §2：「石头在冰上停不下来。／想让它停，先在前面化一滩水——／它沉下去的地方，从此是纸。／我踩着它过来。」）、章末「下一章，影子有多长。」、笺 `slip.slide`。ja / ko 按 `l10n-glossary.md`（新加：滑 滑る 미끄러지다 · 沉 沈む 가라앉다 · 刹车 ブレーキ 브레이크——待加入表）。已入库：`rolledSlid` / `rolledSank` 四语。

## 5. 原生同步清单（`FoldCore`，卷四移植时）

1. `Rules.roll`：冰上滑 / 纸停 / 缺口填 / 水沉 / 破冰（含折痕和身体）、`noSlide` 模型给 `Solver.needsSlide`；事件 `slid` / `sank`。
2. 渲染：滑动一口气、沉 = 水花 + 纸；读屏 `rolledSlid` / `rolledSank`。
3. `stamp` 顺序已核：`v1.1` `Rules.swift` 316 行 `crushIce` 在胶之前，和 `logic.js` 一致（`design-ch13.md` §6）。
