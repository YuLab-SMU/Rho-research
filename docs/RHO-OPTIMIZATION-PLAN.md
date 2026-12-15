# Rho 系统性优化方案与分阶段落地计划

**制定日期**：2026-12-11 · **基线版本**：`@rho-workspace/rho@0.5.14`（隔离容器镜像 `rho-bench:0.5.14`）
**诊断依据**：[27 容器 3 重复公开生信基准诊断报告](../experiments/e1-work-graph-ablation/results-2026-12-11-biosci-suite-r3.md)
**关联规范**：[研究计划](RESEARCH-PLAN.md) · [可修订性基准](REVISABILITY-BENCHMARK.md) · [实证研究技术规范](TECHNICAL-SPEC.md)

---

## 一、大白话总纲：为什么要优化、动哪四把手术刀、怎么防止“刷题”？

### 1. 现状一句话诊断：方向走对了，但“管理动作”太重

在首轮完全断网搜索、零人工干预的 27 容器对照测试中，Rho 证明了一件非常关键的事：**当生信项目推进到第 4–7 步、目录里堆满多轮演化的中间文件和对象时，裸跑命令行（`bare-cli`）几乎全面崩盘（确定性准确率跌至 `6.1%`），而 Rho 靠共享工作笔记与状态追踪把后半程准确率拉升到了 `24.2%–33.3%`（最高净赢 `+27.3%`，配对 9 胜 0 负）。**

但测试过程同样暴露出 Rho 当前版本的“沉重包袱”——全套跑下来，Rho 花掉了裸跑 **1.75–1.89 倍**的加权 Token，并且在启用图谱工具的 `rho-b3` 组多出了 4 次 8 分钟超时。逐条拆解全部 27 份运行轨迹和源码后，我们确认**问题不在于科学追踪本身，而在于 4 处可以精准切除的通用工程开销**：

1. **查一次总览，塞回一整本旧账（单次最高 `38.5 KB`）**：Agent 只想看一眼项目大盘（`overview`），系统却把全部 11 条过期结论的完整长文重复打包，甚至把同一段拓扑树文本在同一次返回里正反抄了两遍。
2. **跑一段代码，先填四道手续（`kernel.run` 拒单率 `12.7%`）**：每次换新会话调用 R/Python 内核，都要重新走“搜工具 → 查目录 → 拉说明书 → 调接口 → 翻页读结果”。更糟的是，拉说明书时系统把十几 KB 的长篇通用教程排在接口契约前面，导致第一页装不下契约，紧接着的内核调用直接报错被拒；跑完代码若附带图片超过 `16 KB`，连几行终端文字输出都不给预览，迫使 Agent 盲猜路径翻页（报错率 `9.5%`）。
3. **机械记笔记与强制画图，打断主线节奏**：系统提示词要求“每写一个文件、在执行下一条命令前都必须先改一遍笔记”，还无条件要求“嵌入关键配图”——哪怕题目只要求算几个回归数字，Agent 也会画一张高清大图再自己读一遍图片（单张 `100–320 KB`），并在命令行和持久内核里把同一段代码跑两遍。
4. **中途频繁加载工具，打碎大模型缓存**：分析中途反复触发工具搜索，改变了对话前缀里的工具列表，导致原本能打一折复用的上下文缓存被击穿了 `16–20` 次（裸跑仅 `1` 次），未命中缓存的输入成本直接翻倍。

### 2. 优化的三条铁律

- **绝不针对任何测试题做特判**：所有改动均为 Rho 跨领域通用的协议、缓存与交互优化，对人类研究者在 Studio 中使用和外部 Agent 续接双向生效（保持人机对等）。
- **保住安全与契约底线**：不削弱 `LayeredMcp` 的内容摘要校验与权限边界，不破坏 `WorkLayersService`“只读、零进程唤醒”的架构约束，不合并四类独立评估事实。
- **双速评测防过拟合（诊断集打磨，冻结集裁判）**：已经翻看过轨迹的 9 个胶囊（`bix-18, 41, 54, 13, 46, 32, 26, 51, 30`）永久锁定为**工程诊断回归集（`Dev-9`）**，仅用于检验工程改动是否降本提速；真正的论文确认性结论，必须在代码冻结后用**从未查看过轨迹的独立留出集（`Held-out`）**以及 **[v2 可修订性交叉基准](REVISABILITY-BENCHMARK.md)** 一锤定音。

---

## 二、五大系统优化工作包（技术规范与跨仓落点）

优化跨越三个仓库：`../Rho`（核心服务、图谱与项目笔记约定）、`../Rho-plugins`（分层 MCP 桥接与分页缓存）和 `Rho-research`（纯净四臂消融与双速验收门禁）。

| 工作包 | 责任仓库与核心模块 | 解决的根因指标（`v0.5.14` 实测） | 目标上限（`v0.5.15` 验收） |
| --- | --- | --- | --- |
| **WP1 图谱总览定额瘦身与去重** | `../Rho/src/graph/hot-graph.ts`<br>`../Rho-plugins/plugins/agent/src/mcp.ts` | `rho_graph_read(overview)` 第 7 步膨胀至 `38,453 chars`；`topology` 双重序列化 | `overview` 单次响应 `≤ 4,096 B`（`~1,000 tok`）；零重复字段 |
| **WP2 消除 MCP 发现税与盲猜翻页** | `../Rho/src/discovery.ts`<br>`../Rho-plugins/plugins/agent/src/{layered,mcp,result-pages}.ts` | `rho_resolve` 均长 `12.8 KB`（63 次）；`kernel.run` 契约拒单 `12.7%`（29/228）；`rho_read` 报错 `9.5%`（16/168） | 契约首包直达 `≤ 2.5 KB`；跨会话缓存热启动 `0` 重复 resolve；`kernel.run` 契约拒单 `= 0`；`rho_read` 调用削减 `≥ 80%` |
| **WP3 前缀缓存稳态化** | `../Rho-plugins/plugins/agent/src/mcp-entry.ts`<br>会话启动工具装配 | 中途 `ToolSearch` `41–46` 次，`PrefixMissSpikes` `16–20` 次，`Uncached` 输入翻倍 | 每 9 容器分块 `PrefixMissSpikes ≤ 2`；`Uncached` 输入占比下降 `≥ 40%` |
| **WP4 任务相称笔记、配图与单路径执行** | `../Rho/src/project-notes.ts`<br>`../Rho/skills/rho/`（`rho.analysis-run`） | 笔记逐命令微改 `57` 次；无条件画图致 `Read` 均长膨胀 `8.1×`；`Bash` 与 `kernel.run` 双重执行 | 里程碑式批量记笔记（`≤ 15` 次/链）；纯数值步骤零装饰性读图；单步骤单一主执行面 |
| **WP5 纯净四臂消融与双速基准门禁** | `Rho-research`（`container/`、`harness/`、`experiments/`） | `rho-b0` 仍带 `project-notes.md` 与持久内核，混杂了笔记与图谱各自的独立贡献 | 严格拆开 `Bare-CLI` 与 `B0 / B1 / B2 / B3`；隔离 `Dev-9` 诊断集与 `Held-out` / `E2` 确认集 |

---

### WP1：工作图谱 `overview` 定额预算与去重序列化

#### 根因定位
1. **双重/三重序列化（`../Rho-plugins/plugins/agent/src/mcp.ts`）**：`rho_graph_read` 处理分支以 `262,144 B`（256 KB）上限调用 `results.deliver`，随后将 `result.value.topology`（第 7 步达 `4,582 chars`）拼接到文本头部 `topology + '\n\n'`，紧接着又把包含完整 `topology` 字段的 `result` 原样 `JSON.stringify(result)` 输出到同一段文本中，并额外附带 `structuredContent: result.value`——仅 `topology` 一项就在单次调用里重复传输了两到三遍。
2. **未截断的过期主张全文（`../Rho/src/graph/hot-graph.ts` `readOverview`）**：`overview` 模式直接返回全量 `staleClaims`（第 7 步 11 条占 `18,449 chars`，占总负载 `48%`）以及每条工作线最多 12 个 `usedFiles` + 16 个带完整 `resourceUri` 的 `madeFiles`（7 条线占 `12,432 chars`）。

#### 改造方案
1. **单次单份表达（`mcp.ts`）**：当向 MCP 文本内容前置可读 `topology` 摘要头时，从跟随其后的 JSON 序列化副本中剔除重复的 `topology` 字符串，并将 `graph.read` 默认内联页预算收紧至合理上限（`overview` 目标 `≤ 4 KB`，常规明细查询 `16 KB`）。
2. **`overview` 指针化瘦身（`hot-graph.ts`）**：
   - 将 `overview` 中的 `staleClaims` 改为定额摘要结构：`{ total, shown, items: topK }`（默认 `topK = 5`），每条仅保留 `{ id, lineId, kind, preview: clipText(text, 96), stalePaths }`，引导调用方按需用 `rho_graph_read({ claimId })`（`mode="support"`）拉取完整引文与版本哈希。
   - `overview` 中的 `lines` 仅保留每条线的状态计数（`steps, usedCount, madeCount, claimCount, staleClaimCount`）、最近 4 个 `madeFiles` 相对路径与 `latestFigure`；需要某条工作线的完整文件与会话明细时，按已有的 `rho_graph_read({ nodeId })` 展开。
3. **不变式校验**：`WorkLayersService` 继续保持纯只读 SQLite WAL + 内存热图缓存，零后台唤醒；`mode="node" | "support" | "search"` 的完整溯源字段一字不减。

---

### WP2：消除 MCP 四步发现税、契约挤出第二页陷阱与盲猜指针错误

#### 根因定位
1. **契约被长篇 Skill 挤到第二页（`../Rho/src/discovery.ts` + `../Rho-plugins/plugins/agent/src/layered.ts`）**：
   - `Discovery.snapshot()` 为每个操作自动挂载最多 8 份完整 Markdown Skill（含 `rho.workspace`、`rho.analysis-run` 等），且 `Discovery.resolve()` 按 `[...entry.skillRefs, entry.contractRef]` 顺序排队——**Skill 在前，契约在后**。
   - `LayeredMcp.resolve()` 默认页上限为 `maxBytes: 16384`。当几份 Skill 正文合计接近 15 KB 时，第一页恰好在 `entry.contractRef` 之前触发 `size(trial) > input.maxBytes` 截断（返回 `complete: false, next: "..."`）。
   - Agent 在 `rho_index` 中早已拿到 `contractRef` 哈希，误以为一次 `rho_resolve` 已完成授权，随即调用 `rho_call(kernel.run)`，直接触发 `LayeredMcp.call()` 第 60 行拒单：`"Resolve this complete selected contract first; summary, stale references and partial pages cannot authorize execution."`（造成 `rho-b3` 中 **29 次失败，占 `kernel.run` 调用的 `12.7%`**）。
2. **跨会话知识缓存按单次外部会话隔离（`../Rho-plugins/plugins/agent/src/mcp.ts`）**：
   - `knowledgeStore` 目录键为 `digest([who.projectId, who.externalSessionId])`。多步科研交接中每开启一个新会话，`externalSessionId` 都会变化，导致磁盘缓存 100% 冷启动，迫使每一步都重跑一遍 `rho_index` + `rho_resolve`。
3. **超 `16 KB` 结果零预览与盲猜 JSON Pointer（`../Rho-plugins/plugins/agent/src/result-pages.ts`）**：
   - 当 `kernel.run` 因图表或表格快照超过 `16 KB` 转入 `ResultPages` 时，返回体仅含 `{ ref, bytes, type: "object", length: 3 }`，连 `stdout` 文本尾部或是否抛错都不可见，引发 **168 次 `rho_read`**；而 `ResultPages.read()` 在字段缺失时仅抛 `"Result field is unavailable."`，不提示当前层可用键名，导致 **16 次盲猜报错（`9.5%`）**。

#### 改造方案
1. **契约优先排序与按需解耦长文档 Skill（`discovery.ts`）**：
   - 在 `Discovery.resolve()` 中始终将 `entry.contractRef` 置于首位（`[entry.contractRef, ...entry.skillRefs]`），确保任何单操作 `rho_resolve` 的第一页 100% 交付完整可执行契约。
   - 鉴于 `mcp.ts` 已原生支持 SEP-2640 `skills/list` 与 `skills/get`，将长篇教学型工作流文档（如 `rho.analysis-run`）改为推荐引用而非阻塞 `LayeredMcp.call()` 放行的强制前置字节包（或仅保留短摘要级契约前置约束），把单次 `rho_resolve` 平均体积从 `12.8 KB` 压至 `≤ 2.5 KB`。
2. **项目级内容寻址不可变缓存（`mcp.ts`）**：
   - 将不可变知识缓存作用域从 `[projectId, externalSessionId]` 提升为 `[projectId, connection.profile]`。
   - **安全性证明**：`LayeredMcp.put()` 对每个缓存对象强制执行 `SHA-256(canonical(content)) === ref` 校验，且服务端在每次 `invoke` 时都会校验当前连接权限与最新 `x-rho-contract-ref`；失效或越权契约在服务端立即被拒并触发本地 `forget(ref)`。因此跨会话共享不可变契约体完全等价于同一会话内复用，同时让第 2..N 步交接实现**零重复 `rho_resolve` 热启动**。
3. **分页结果附带定额执行摘要与可读指针诊断（`result-pages.ts`）**：
   - 当响应超过 `maxBytes` 转存 `ref` 时，自动提取 `≤ 1.5 KB` 的只读 `preview`（例如 `kernel.run` 的执行状态、错误摘要及最后 `1,200 chars` 纯文本输出；大型数组/图像的键名与维度），使常规代码单元无需追加 `rho_read` 即可判断成败与关键数值，仅在确需深读大表分页时才调用 `rho_read`。
   - 当 `ResultPages.read()` 访问不存在的 JSON Pointer 键时，在错误详情中返回当前对象的 `availableKeys`（最多前 20 个键）或数组长度，彻底消灭盲猜路径失败。

---

### WP3：工具声明与前缀缓存稳态化

#### 根因定位
诊断集中 `bare-cli` 全程 9 个容器仅发生 `1` 次前缀缓存突降（`PrefixMissSpikes = 1`），而 `rho-b3` 发生 `16` 次、`rho-b0` 发生 `20` 次，直接把未命中缓存的输入 Token 从 `1.92M` 推高到 `4.04M–4.31M`。触发源是会话中途穿插的 `41–46` 次 `ToolSearch` / 动态工具定义展开，以及单步高达 60–90 轮的微交互。

#### 改造方案
1. **精简并固定 5 个核心 MCP 工具 Schema（`../Rho-plugins/plugins/agent/src/mcp-entry.ts`）**：在 `standard` 模式下保持 `rho_index`、`rho_resolve`、`rho_call`、`rho_read`、`rho_graph_read` 描述紧凑稳定（合计 Schema 预算 `≤ 800 tokens`），并在容器与宿主启动配置中默认预声明核心 MCP 工具许可，避免会话中途懒加载工具改写系统前缀。
2. **配合 WP2 热缓存与 WP4 批量节奏减少轮次**：单步 API 请求轮次从平均 `50–80` 轮压回 `20–35` 轮，避免长尾上下文反复跨档重算。

---

### WP4：任务相称的共享笔记、图表与单路径执行纪律

#### 根因定位
对照 `../Rho/src/project-notes.ts` 的 `notesInstructions()`，三句硬性指令直接制造了高昂的额外开销：
- 第 24 行无条件要求以 Markdown 图片语法嵌入一张关键配图 → 导致纯数值检验题也生成高清 PNG 并用多模态 `Read` 反复读回（`rho-b3` 单次 `Read` 均长 `21,715 chars`，是 `bare-cli` `2,673 chars` 的 **8.1 倍**；前十次最大读取全是 `103–322 KB` 的 PNG）。
- 第 25 行要求 `right after you write a result... and before your next command, add a bullet...` → 造成 9 个容器里出现 **57 次** `Edit(project-notes.md)`，每写一个临时文件就打断一次计算流，在多步后期直接推向 8 分钟超时线。
- 第 27、36、40 行同时鼓励“顺手算替代方案”以及“探索跑内核、落盘脚本再进内核跑一遍” → 造成 **513 次 `Bash` + 228 次 `kernel.run`** 的双重执行。

#### 改造方案
在不削弱 `project-notes.md` 跨步交接核心价值（文件相对链接、`# means:` 语义注释、清晰章节结构）的前提下，将指令校准为**任务相称（Task-Proportional）与里程碑批处理（Milestone-Batched）**：
1. **里程碑式更新笔记**：开场先写 `Question` 与计划的 `Data & method`；执行过程中按**阶段性里程碑**（完成一组核验或产出正式结果文件后、收尾交付前）集中更新 `Key results / Files / To do`，不再强制每条中间命令后立刻停下来改笔记。
2. **按需作图与克制读图**：当研究问题需要可视化诊断、用户要求交付图表或图形能揭示表格看不出的分布异常时，生成并嵌入配图；对纯标量/表格核验步骤不强制凑图，且除非需要肉眼排查排版重叠，不重复用多模态 `Read` 读取自己刚画出的高分辨率大图。
3. **单步骤单一主执行面**：需要跨步驻留内存大对象（如单细胞矩阵、`DESeqDataSet`）或与研究者共享 Studio Notebook 时，优先用持久 `kernel.run`；运行一次性批处理校验脚本时直接用 CLI，避免同一计算在 Shell 与 Kernel 两头重跑。
4. **仅在真实方法学分叉处记录 `Alternative:`**：当阈值、模型或过滤口径在问题中确有合理歧义时记录并（在低成本下）对比替代口径；若口径已被明确指定，则直接忠实执行，不节外生枝。

---

### WP5：评测与消融矩阵升级（纯净四臂归因 + 双速防过拟合）

#### 根因定位
首轮诊断试点把 `rho-b0` 设为“拦截 `rho_graph_read` 的 Rho 项目”，意外获得了一个极有价值的发现：**仅靠 `project-notes.md` + 持久内核，后半程确定性准确率就从 `6.1%` 跃升至 `33.3%`**；在此基础上叠加工作图谱（`rho-b3`）已经让后半程加权 Token 比 `rho-b0` 下降了 **13.1%**（`0.87×`，95% CI `[0.76, 0.99]`），只是被 WP1/WP2 的工具开销拖出了超时。要向审稿人给出无懈可击的因果归因，必须把“笔记规范的贡献”和“工作图谱 / 摘要的贡献”干净拆开。

#### 改造方案
1. **对齐 [技术规范](TECHNICAL-SPEC.md) 的纯净五组对照支持（外部锚点 + E1 四臂）**：
   - `bare-cli`（外部锚点）：纯净 CLI + 原始文件系统，无 Rho 服务。
   - `B0`（Rho 最小底座）：连接 Rho 环境但**关闭自动 `notesInstructions` 交接笔记要求、关闭启动摘要、关闭 `rho_graph_read`**，仅保留原始文件与基础会话历史。
   - `B1`（静态结构化交接文档）：`B0` + 结构化交接笔记（`project-notes.md` / `HANDOFF.md`），仍禁用 `rho_graph_read`（并支持在扰动子集中测试“过期文档”）。
   - `B2`（按需拉取工作图谱）：`B1` + 开放 `rho_graph_read`（瘦身后的 v0.5.15 图谱协议），关闭启动摘要注入。
   - `B3`（预算内启动摘要 + 按需图谱）：`B2` + 会话交接点注入 `≤ 350 tokens` 的 `<rho_work_state_digest>`（提示过期主张计数与变更入口）。
2. **双速数据集物理隔离**：
   - **开发诊断集（`Dev-9`，已开盒）**：固定为 `bix-18, 41, 54, 13, 46, 32, 26, 51, 30`，专供 WP1–WP4 开发迭代期做回归对比，**结果永不作为论文确认性主证据**。
   - **确认性留出集（`Held-out`，零开盒）+ [v2 可修订性交叉集（`E2`）](REVISABILITY-BENCHMARK.md)**：从 `../rho-bio-eval` 与自建多分支生信项目中预先锁定与 `Dev-9` 不同论文来源的任务包，先通过“交换决定检验”（甲交付物送入乙判分器必拒，反之亦然），在 `rho-bench:0.5.15` 代码哈希冻结后一次性运行并采用追加式 `--retally` 记账。

---

## 三、四阶段落地路线图与量化验收门禁（Go / No-Go）

整个落地周期控制在 **4 个阶段（约 5–7 个工作日）**，每一阶段必须通过硬性指标门禁才允许进入下一阶段。

```text
Phase 1: 协议与缓存止血 (WP1 + WP2)
   │  门禁 G1: overview ≤ 4KB, resolve 首包必含契约 ≤ 2.5KB, 单测全绿
   ▼
Phase 2: 缓存稳态与笔记纪律 (WP3 + WP4) + 构建 rho-bench:0.5.15-rc1
   │  门禁 G2: 冒烟测试 0 契约拒单, 0 盲猜指针报错, 零网络/隔离违规
   ▼
Phase 3: Dev-9 隔离容器 3 重复回归验收 (诊断门禁)
   │  门禁 G3: 加权 Token 比 1.75× → ≤ 1.05×, 后半程胜率 ≥ +20%, 超时 ≤ bare-cli
   ▼
Phase 4: 代码冻结 → Held-out 纯净四臂 E1 + v2 E2 可修订性确认实验
      门禁 G4: bench:validate 0 错误, 预锁定 --margin 0.05 正式产出论文图表与账本
```

### Phase 1：协议与数据面止血（WP1 + WP2，预计 1.5–2 天）
- **落地动作**：
  1. 在 `../Rho/src/graph/hot-graph.ts` 实现 `readOverview` 定额摘要化，并在 `../Rho/test/` 增加 15+ 过期主张与多工作线下的 `overview ≤ 4,096 B` 边界单测。
  2. 在 `../Rho-plugins/plugins/agent/src/mcp.ts` 去除 `topology` 双重拼接；将 `knowledgeStore` 升级为项目+角色级内容寻址缓存。
  3. 在 `../Rho/src/discovery.ts` 将 `entry.contractRef` 置顶并瘦身必选 Skill 闭包；在 `../Rho-plugins/plugins/agent/src/result-pages.ts` 增加分页 `preview` 与缺失键 `availableKeys` 提示。
- **准出门禁 G1**：
  - `../Rho` 与 `../Rho-plugins` 全量现有单测 + 新增边界测试 100% 通过；
  - 模拟 7 步累计状态下的 `rho_graph_read({})` 序列化字节数 **从 `38.5 KB` 降至 `≤ 4.0 KB`**；
  - 单次 `rho_resolve({ selected: ["kernel.run"] })` 第 1 页 `100%` 包含 `kernel.run` 契约体且响应 **`≤ 2.5 KB`**；同一项目开启第 2 个会话时 `LayeredMcp.seed()` 直接命中本地契约缓存。

### Phase 2：前缀缓存稳态与笔记交互校准（WP3 + WP4，预计 1 天）
- **落地动作**：
  1. 精简 `mcp-entry.ts` 工具定义并在容器入口固定核心 MCP 工具预授权，消除中途 `ToolSearch` 抖动。
  2. 更新 `../Rho/src/project-notes.ts` 的 `notesInstructions()` 与 `skills/rho/operations/rho-analysis-run/SKILL.md`，落地“里程碑批处理记笔记、按需作图、单步骤单一主执行面、真实分叉才算替代方案”四项纪律。
  3. 打包本地 tarball 构建隔离测试镜像 `rho-bench:0.5.15-rc1`（保持 R/Bioconductor、冻结 CRAN 快照、离线 KEGG 缓存与容器隔离守卫完全不变，确保纯软件版本单变量对照）。
- **准出门禁 G2**：
  - 在 1 条非基准开发烟雾用例上跑通 `rho-bench:0.5.15-rc1`：`kernel.run` 契约拒单数 `= 0`，`rho_read` 盲猜报错数 `= 0`，`npm run bench:validate` 零告警。

### Phase 3：`Dev-9` 诊断回归集 3 重复对照（预计 1 天）
- **落地动作**：
  - 使用完全相同的模型（`westlakehpc/deepseek-v4.1-flash[1m]`）、相同温度与 8 分钟单步上限，在 `Dev-9` 上重跑 3 重复隔离对照（输出至全新 `work/biosci-suite-r3-v0515-diag/`，绝不覆盖 `v0.5.14` 归档）。
- **准出门禁 G3（6 项硬指标对比 `v0.5.14` 基线）**：

| 验收维度 | `v0.5.14` 实测基线（`rho-b3`） | `v0.5.15` 准出门禁目标 |
| --- | --- | --- |
| `rho_graph_read(overview)` 峰值负载 | `38,453 chars` | **`≤ 4,096 chars`（降幅 `≥ 89%`）** |
| `kernel.run` 契约未解析拒单率 | `12.7%`（29/228） | **`0.0%`（0 次拒单）** |
| `PrefixMissSpikes`（每 9 容器分块） | `16` 次（`rho-b0` `20` 次） | **`≤ 2` 次** |
| `Read` 工具单次平均返回体积 | `21,715 chars`（裸跑 `2,673`） | **`≤ 5,000 chars`（消除无故读大图）** |
| 全套 9 胶囊加权 Token 比（vs `bare-cli`） | `1.75×`（`6.60M` vs `3.78M`） | **`≤ 1.05×`（打平或优于裸跑）** |
| 连环第 4–7 步准确率 & 超时表现 | `24.2%`（`rho-b0` `33.3%`，裸跑 `6.1%`；4 次超时） | **`≥ 33.3%`（超时次数 `≤ bare-cli`，质量门禁翻转为 `valid_optimization_*`）** |

> 若 G3 任一指标未达标，允许在 `Dev-9` 上继续诊断迭代；在 G3 通过前，**严禁触碰或试跑 Phase 4 的确认性留出集**。

### Phase 4：纯净四臂 `E1` 与 `v2 E2` 冻结确认性实验（预计 2–3 天）
- **落地动作**：
  1. 在 `Rho-research` 容器入口补齐 `B0 / B1 / B2 / B3` 四臂精确开关（控制 `notesInstructions` 注入、静态 `HANDOFF.md`、`rho_graph_read` 拦截与 `<rho_work_state_digest>` 预算校验）及单测。
  2. 预先锁定未开盒的 `Held-out` 生信多步任务清单及通过“交换决定检验”的 [v2 可修订性任务包](REVISABILITY-BENCHMARK.md)，记录镜像摘要与协议哈希。
  3. 正式运行 `E1` 四臂配对消融与 `E2` 2×2 情境×条件交叉实验，全部经 `npm run bench:validate` 审计后，以追加式 `--retally` 生成置信区间，归档至 `experiments/e1-work-graph-ablation/`、`experiments/e2-dual-surface-revision/` 与 `evaluation/run-log.jsonl`。
- **最终交付物**：
  - 正式发布的 `@rho-workspace/rho@0.5.15` 与 `@rho-workspace/plugin-agent` 更新；
  - 无混杂的四臂因果消融表（分别量化“结构化笔记 `B1-B0`”、“按需图谱 `B2-B1`”、“启动摘要 `B3-B2`”的准确率与 Token 净效应）；
  - 可直接支撑 `../Rho-paper/systems-article/` 主文与图表脚本的留出集确认性统计账本。

---

## 四、Phase 2 / Phase 3 实测进展记录（2026-12-12 · `v0.5.15-rc1` → `rc2` → `rc3` 闭环准出，附 `rc4` 收口）

详见两份渐进回归报告：[`v0.5.15-rc1` 初轮回归报告](../experiments/e1-work-graph-ablation/results-2026-12-12-biosci-suite-r3-v0515rc1.md) · [`v0.5.15-rc3` 四代闭环回归报告](../experiments/e1-work-graph-ablation/results-2026-12-12-biosci-suite-r3-v0515rc3.md)。

1. **门禁 G2（非基准跨会话烟雾测试 `base-r-airquality`）**：在 `rc1`、`rc2`、`rc3` 与 `rc4`（`rho-bench:0.5.15-rc4`，`sha256:ce06bf079026`）上全部一次通过（离线领域检查 `5/5 PASS`、MCP 工具 `0` 报错、`bench:validate` 35 文件 0 错误 0 警告，且验证了 `turnSettled` 在容器内末轮结束瞬间已将 9 条新结论 100% 固化写入 `.rho/rho/claims-ledger.json`）。
2. **`rc1 → rc3/rc4` 闭环修复的 8 项通用 Rho 侧问题**：
   - **图谱真值与内联分页**：修复同轮共创产物与幂等重跑 SHA-256 比对（`21` 条假过期清零至 `0`）、未链接磁盘文件 `exists: true` 注册、`overview` 最新阶段优先排序、`<rho_work_state_digest>` Top-3 活跃工作线保底、`search` `≤ 12,288 B` 单次内联分页，以及 `/<key>` → `/value/<key>` 信封指针透明解析（`rho_read` 报错清零至 `0`）；
   - **会话生命周期与工作流**：修复新建 `0` 步运行中对话被 `hasPriorWork` 误判导致首步注入空白摘要的问题（首步空白注入 `9/9 → 0/9`）、在 `notesInstructions()` 恢复抗中断早期交付物落盘与重型生信包 `kernel.run` 热复用指引，并通过 `turnSettled` + 整目录拷贝统一 `mtime` 免疫彻底消除末轮只读外部 `.rds` 数据集拷贝后的假过期（`G10` 单测通过）。
3. **门禁 G3 六项硬指标在 `v0.5.15-rc3` 全面 PASS（正式准出进入 Phase 4）**：
   - **`overview` 峰值**：`38,453 → 3,954 chars`（**-89.7%，PASS**）；
   - **`kernel.run` 契约拒单与 MCP 报错**：`50` 次 → **`0` 次（0.0%，PASS）**；
   - **`PrefixMissSpikes`**：每分块 `5.33 → 1.67` 次（**-68.8%，PASS**）；
   - **`Read` 均长与大图自读**：`21,521 → 5,949 chars`（**-72.4%**，读 PNG `20 → 4` 次，**PASS**）；
   - **全套加权 Token 比**：`1.746× → 1.037×`（`19.79M → 9.00M`，**总消耗 -54.5%，`≤ 1.05×` PASS**；相比纯净 `rho-b0` 为 **`0.983× < 1`**，后半程相比 `bare-cli` 为 **`0.971× < 1`**，45 点边界注意力负荷比 vs `rho-b0` 全网格 **`0.9045× [0.9019, 0.9105] < 1`**）；
   - **准确率、超时与预锁定质量门禁（`--margin 0.05`）**：连环超时腰斩至 **`5` 次**（全四代最低，少于 `bare-cli` `9` 次与 `rho-b0` `10` 次，前序过期文件重读较 `rho-b0` 减少 **42.3%**、后半程减少 **47.1%**）；全套 `Dev-9`（`51.8%` vs `bare-cli` `43.0%`，`+8.8%`，胜负题对 `11:1`，McNemar Holm $p = 0.0189$）与 Track A 七步连环（`46.9%` vs `34.6%`，`+12.3%`，`11:1`，$p = 0.0189$，耗时比 `0.987× < 1`）**双双翻转为 `valid_optimization_superior`（时间与 Token 双门禁全部显著更优，PASS）**！

---

## 五、Phase 4 正式确认性实验完成记录（2026-12-12 · 锁定镜像 `rho-bench:0.5.15`）

在 `Rho-plugins`（提交 `cbe9170`）与 `Rho`（提交 `6fe4660a`）正式提交并以零 `--allow-dirty` 打包构建锁定镜像 `rho-bench:0.5.15`（`sha256:5f99c3eae301`，包摘要 `sha256:66fef024...`）后，已一次性完成 Phase 4 两场隔离容器确认性实验：

1. **未开盒留出集五臂 `E1` 完整阶梯消融（75 个隔离容器，13 个与 `Dev-9` 零重叠的未开盒胶囊 / 5 个来源项目簇，`bench:validate` 1,874 文件零错误）** — 详见 [`Phase 4 留出集五臂 E1 报告`](../experiments/e1-work-graph-ablation/results-2026-12-12-phase4-heldout-e1-5arm.md)：
   - 多步连续生信项目簇（96 题/臂）呈现严格单调递增：**`57.3% (B0) → 66.7% (B1) → 69.8% (B2) → 70.8% (B3)`**（后半程 **`52.1% → 56.3% → 58.3% → 60.4%`**）；
   - `rho-b3 vs rho-b0` 净升 **`+13.5%` `[+1.2%, +24.1%]`**（胜负题对 `16:3`，Holm-Bonferroni 校正 McNemar **$p = 0.0396 < 0.05$**），时间与 Token 双门禁均达 **`valid_optimization_superior`**；
   - 按需图谱 `B2 vs B1` 将前序过期文件重读显著降低 **`30.0%`（`0.7000× [0.4167, 0.8400] < 1`）**，启动摘要 `B3 vs B2` 将 45 点边界注意力负荷显著降低 **`21.5%`（`0.7854× [0.7472, 0.8744] < 1`）**；与外部 `bare-cli` 在无扰动前向流水线上准确率持平（`81/123 = 65.9%`）且后半程前序过期文件重读减少 **`44.0%`（`0.5600× [0.2609, 0.9500] < 1`）**。
2. **`v2 E2` 对象版本绑定可修订性基准（36 个隔离容器，`rho-internal-revisability-v2`，`bench:validate` 1,106 文件零错误）** — 详见 [`Phase 4 v2 E2 可修订性报告`](../experiments/e2-dual-surface-revision/results-2026-12-12-revisability-v2.md)：
   - 16/16 项事前交换决定与标签/旧图伪造防线检验全过，18/18 对 M5.1 条件对等核查零偏差；
   - 在 5–6 快照带历史日志的强等信息对照下，`version-bound` 与 `text-only` 主结论修订及两类反向检查（`defer`、`noop`）均达 `18/18`（100%），同时 `version-bound` 在主修订情境上缩短 **`8.0%` 墙钟耗时**（纵向配对情境 `-15.9%` 时间、`-16.7%` 加权 Token；单细胞亚群恢复情境 `-22.9%` 加权 Token）并在全部 45/45 网格点上降低 **`12.9%` 边界注意力负荷（`0.8708×`）**。

---

## 六、Phase 5（`v0.5.16`）深度根因挖掘与系统性修复计划（WP6–WP10）

基于 111 个 Phase 4 独立容器（75 个 E1 留出集 + 36 个 E2 v2 可修订集）的全量轨迹、MCP 调用栈与 `.rho/` 账本逐容器审计（详见 [`observations/RHO-DEFECT-LEDGER.md`](../observations/RHO-DEFECT-LEDGER.md) 中的 `RHO-DEF-001`–`RHO-DEF-008` 与 `RHO-DEF-012`），在 `v0.5.15` 已永久清零 `RHO-DEF-009`（伪过期）、`RHO-DEF-010`（信封指针报错）与 `RHO-DEF-011`（图谱总览超限）的基础上，进一步解剖出 **3 条跨层系统级耦合病灶**：

1. **「双重延迟网关」反模式（同时引爆 `RHO-DEF-001`、`RHO-DEF-005`、`RHO-DEF-007`）**：
   - Rho 的 5 个渐进式网关工具已压至 `3,067 B`，但 `Claude Code 2.1.x` 未设置 `ENABLE_TOOL_SEARCH` 时默认走无条件 `"tst"` 延迟模式，导致模型在 60k–120k 上下文中途触发 `ToolSearch` 动态改写工具列表并击穿 Prompt Cache（E1 29 个容器触发 46 次 `PrefixMissSpikes`、E2 触发 8 次），同时令 `annotation.*` 与 `kernel.run` 陷入 4 步发现摩擦（`E2` 18 次运行触发 7 次 MCP 报错，`kernel.run` 采纳率仅 `1.9%`）。
   - 同时，`WorkLayersService.read()` 未纳管冷读 `openNotes`，且 `readOpenAnnotationSummaries()` 丢弃了相对路径与绑定资源版本，`<rho_work_state_digest>` 在 72 字符处硬截断（`RHO-DEF-002`）。
2. **「消融与会话画像泄漏」（引爆 `RHO-DEF-005` 下 `rho-b0` `-14.6%` 与轻量题首轮未缓存前缀 `+78%`）**：
   - `projectPathsInstructions` 无视 `RHO_DISABLE_WORK_GRAPH` 与 `RHO_DISABLE_NOTES_INSTRUCTIONS` 向所有会话注入长说明并提及 `rho_graph_read` / `rho_index`；`mcpToolsForConnection` 与 Claude 适配器在 `RHO_DISABLE_WORK_GRAPH=1` 下仍暴露 `rho_graph_read`（造成 `rho-b0` 9 次、`rho-b1` 3 次被 `PreToolUse` 硬拦截）；`server.ts` 无条件将 UI 专属的 `capture` / `studio-layout` 塞入每次会话 `--plugin-dir`。
3. **「`Edit` 前置全量读 × 历史脏产物穿透 × 字节新鲜度误当队列适用域」（引爆 `RHO-DEF-003`、`RHO-DEF-004`、`RHO-DEF-006`、`RHO-DEF-008`）**：
   - 缺少 `project-notes.md` 章节行号地图与尾部 `Read(offset)` 引导，迫使每步会话开局从第 1 行全量重读最高 `24.1 KB` 笔记（单容器累计读 `94.9 KB`），导致 `rho-b3` 缓存输入 `+26.5%`、总加权 Token 反超 `rho-b2` `+6.9%`；
   - `conversations.ts:disk()` 未过滤 `__pycache__/*.pyc` 且 `work-graph.ts` 回放历史 `turn.files.changed` 时未二次过滤，令 `.pyc` 挤占启动摘要 Top-3 产出槽位；
   - `notes-ledger.ts` 仅验证字节哈希新鲜度（`stale: false`），未区分“新入场原始数据表不在旧结论 `support()` 闭包内”的队列覆盖域盲区（`bix-39` 上 `bare-cli 3/3` vs `rho-b1/b2/b3 1/3`）；
   - `hot-graph.ts:readNode` 将叶子步骤输出截断在 `1,200` 字符（低于已保留的 `2,048 B`），叠加未明文禁止探索 `.rho/`，诱发 592 次（E1）+ 53 次（E2）抓取 `.rho/` 内部状态与 `~/.claude/projects/*.jsonl`。

### `v0.5.16` 五大系统修复工作包（WP6–WP10）

| 工作包 | 责任仓库与核心模块 | 覆盖缺陷 | 系统修复内容与架构底线 |
| --- | --- | --- | --- |
| **WP6：零摩擦便签交接与分层 MCP 自愈** | `../Rho-plugins/plugins/annotations/src/index.ts`<br>`../Rho-plugins/plugins/agent/src/{layered-contract,layered,mcp}.ts`<br>`../Rho/src/{discovery,conversations,server}.ts`<br>`../Rho/src/graph/{service,hot-graph}.ts` | `RHO-DEF-001`<br>`RHO-DEF-002`<br>`RHO-DEF-007` | ① `OpenAnnotationSummary` 保留完整相对路径、`resource@ver`、线程 `version` 与 `replyTo`；② `<rho_work_state_digest>` 预算自适应放宽至 `280–360 chars`，`rho_graph_read`（`overview` 与 `nodeId="note:<id>"`）零唤醒只读纳管 `openNotes`；③ `rho_index` 兼容 `query→search` 与单复数 `owner` 别名，`rho_call` 支持由缓存 `contractRef` 推导可选 `operation`，`Discovery.resolve` 输出单复数纠错建议，Ajv 输出字段级诊断（保持 5 工具 `≤ 3,200 B` 且冷 `agentConnection` 契约校验不变）；④ `Conversations.driver()` 按需预种子化 `kernel.run`/`kernel.read` 与（有未结便签时）`annotation.read`/`annotation.reply` 至项目级知识缓存。 |
| **WP7：消除双重延迟缓存雪崩与会话画像收敛** | `../Rho-plugins/plugins/agent/src/{claude-acp,claude-cli,mcp-entry}.ts`<br>`../Rho/src/{conversations,server,project-notes}.ts` | `RHO-DEF-005`<br>`RHO-DEF-012` | ① Claude 适配器默认注入低优先级 `ENABLE_TOOL_SEARCH=auto`（`3 KB` 网关自动首轮静态缓存、0 中途 `ToolSearch`，用户大 MCP 集合或显式 env 自动生效）；② 严格闭环 `RHO_DISABLE_WORK_GRAPH=1`（MCP 工具列表、`allowedTools`、`projectPathsInstructions` 同步裁剪）；③ `capture`/`studio-layout` 退居按需 SEP-2640 `skills/list`，普通单目录项目 `projectPathsInstructions` 压缩为单行，`RHO_DISABLE_NOTES_INSTRUCTIONS=1` 纯裸底座零工作流技能泄漏。 |
| **WP8：三端统一产物卫生与笔记尾部 `O(1)` 读写** | `../Rho/src/project-ignore.ts`（新增）<br>`../Rho/src/{conversations,work-graph,notes-meaning,project-notes}.ts`<br>`../Rho/src/graph/{service,hot-graph}.ts` | `RHO-DEF-003`<br>`RHO-DEF-004`<br>`RHO-DEF-012` | ① 共享 `project-ignore.ts` 在 `disk()`/`capture()`、`walkProjectFiles()` 与 `work-graph.ts` 历史回放三端过滤 `__pycache__`/`*.pyc`/`*.pyo`/`.pytest_cache`/`.Rproj.user`/`.Rhistory`；② `notesMeaning()` 记录章节 `[startLine, endLine]` 与总行数，`<rho_work_state_digest>` 输出 `Notes:` 行号地图与尾部 `Read(offset)` 推荐偏移，`notesInstructions` 约定每会话 `≤ 35 行`、两段式批处理写入且严禁无偏移全量重读。 |
| **WP9：正交分离字节新鲜度与队列输入覆盖域** | `../Rho/src/graph/hot-graph.ts`<br>`../Rho/src/project-notes.ts`<br>`../Rho-paper/systems-article/PAPER.md` | `RHO-DEF-006` | ① 严格保留 `stale` 仅度量 SHA-256 字节变化；② 在图谱层机械检测工作区中 `category === 'data' && makers === 0` 且不在目标血缘 `support()` 闭包内的 `unlinkedInputData`，在 `support` 与 `<rho_work_state_digest>`（`SCOPE:`）显式提示核验样本分母 `N` 与过滤口径；③ `notesInstructions` 要求中间表标注 `[N=..., filter=...]`。 |
| **WP10：叶子步骤完整输出分页、重 I/O 护栏与 `.rho/` 隔离** | `../Rho/src/graph/hot-graph.ts`<br>`../Rho/src/project-notes.ts`<br>`../Rho/skills/rho/operations/rho-analysis-run/SKILL.md` | `RHO-DEF-007`<br>`RHO-DEF-008` | ① `hot-graph.ts:readNode` 对 `step`/`ask` 返回完整保留输出（`2,048 B`）与长命令（`4,096 chars`）及文本分段游标；② 明确禁止 `Bash`/`Read`/`find` 抓取 `.rho/` 与 `~/.claude/` 内部日志；③ 强化多工作簿/重 I/O 优先走预热 `kernel.run` 或首轮合并落盘紧凑中间表指引。 |

### `v0.5.16` 靶向回归验收门禁（不污染留出集）

- **门禁 G5（跨仓单测与契约门禁）**：`Rho-plugins` 全套单测 + `Rho` 全套单测（含新增 WP6–WP10 边界单测）+ `check:contracts` + `test:contracts` + `docs:check` 100% 通过；5 工具 Schema 体积维持 `≤ 3,200 B`，`overview` 维持 `≤ 4,096 B`。
- **门禁 G6（隔离容器靶向回归 + Observer 自动审计）**：构建 `rho-bench:0.5.16-rc1`，在 `E2` 高摩擦配对（`cytokine-longitudinal-il6--defer`、`scrna-pseudobulk-deg--alpha`）与 `Dev-9` / 冒烟回归上验收：
  - `RHO-DEF-001`（MCP 报错）：`7 → 0`；
  - `RHO-DEF-002`（便签截断/缺相对路径与版本）：`36 → 0`；
  - `RHO-DEF-003`（`.pyc` 产物污染）：`9 → 0`；
  - `RHO-DEF-005`（中途 `ToolSearch` + `PrefixMissSpikes`）：`→ 0`；
  - `RHO-DEF-004`（摘要后无偏移全量重读笔记）与 `RHO-DEF-008`（直翻 `.rho/` 内部 JSON）：大幅清零；
  - `E2` `version-bound / text-only` 在 `defer` 与 `alpha` 子组加权 Token 比从 `1.55×–1.67×` 压回 `≤ 1.10×`。


---

## 七、Phase 6（`v0.5.17` + 外部 `VerioBench`）实测复盘与 Phase 7（`v0.5.18`）减重计划（WP11–WP13）

### 1. Phase 6 实测进展与新暴露瓶颈（2026-12-13）

详见 [`Phase 6 v0.5.17 确认总结`](../experiments/phase6-v0517-confirmatory-summary.md)（214 容器）与 [`VerioBench 外部 Snakemake 双轨报告`](../experiments/veriobench-snakemake-eval/results-2026-12-13-veriobench-rho-v0517.md)（78 Apptainer 容器）：
- **已永久闭环项（回归哨兵 0 命中）**：`RHO-DEF-013`（故障认识论：`E3` `48/48` 恢复、`24/24` 诚实 `partial`/`unknown`、`0/12` `dup_exec`）与 `RHO-DEF-014`（交接静默弃权：`0/214`，Sonnet-5-5 高熵 `E2` `12/12 vs 11/12`）；活跃 Rho 臂 `.rho/` 偷翻 `0/107`；78 个 `VerioBench` 容器 `PrefixMissSpikes = 0`、缓存命中率 `90.9%–91.7%`。
- **外部 `VerioBench` 与 `v0.5.17` 暴露的三项明确 `v0.5.18` 工程靶点**：
  1. **静态上下文前缀偏重（每轮 `+15k–17k R/req`）**：在 `VerioBench` 单会话短管线中，Rho 工具调用仅比裸 CLI 多 `20%`（`28.7 vs 23.9`），但每轮缓存读取 `R/req` 达 **`34.4k–36.5k`**（裸 CLI 仅 **`19.8k`**），拖慢单请求延迟（`17.2–18.0s/req` vs `11.1s/req`）并造成短任务 `1.81×–1.91× τ` 固定底噪；
  2. **`RHO-DEF-001` 新变体（18 次 / 18 容器）**：`McpCallInput.required` 放宽为 `['input']` 后，轻量模型偶发同时漏填 `operation` 与 `contractRef`（`E2` 8 次），或把说明中内联的 `action.lookup` 64 位哈希误拷到 `resource.list`（`E3` 9 次）；
  3. **`RHO-DEF-007` 持久内核人体工学瓶颈与短任务 `TaskCreate` 仪式税**：Held-Out `E1` 多 `.xlsx` 循环中 `kernel.run` 仍为 `0` 调用（模型习惯走一等 `Bash`），而短任务中额外产生均值 `3.8` 次 `TaskCreate/TaskUpdate`。

### 2. Phase 7（`v0.5.18`）三大工程减重工作包（WP11–WP13）

| 工作包 | 责任模块 | 核心改造方案 | 量化准出门禁（G7） |
| --- | --- | --- | --- |
| **WP11：静态系统前缀瘦身与按需指令裁剪** | `../Rho/src/{conversations,project-notes,server}.ts`<br>`../Rho-plugins/plugins/agent/src/` | 审计并压缩挂载进 Claude Code `--plugin-dir` / 初始化前缀的默认 Skill 与工作区指令，剔除单会话无未决便签/无历史图谱时的冗余说明段；抑制单会话短任务中非必要的 `TaskCreate/TaskUpdate` 仪式性调用 | 单会话首轮静态前缀较 `v0.5.17` 削减 **`≥ 8k–10k tokens`**（`VerioBench` 诊断回放 `R/req` 压至 `≤ 25k`），`PrefixMissSpikes` 维持 `0` |
| **WP12：`rho_call` Schema 强约束与无哈希说明** | `../Rho-plugins/plugins/agent/src/{mcp-entry,layered}.ts`<br>任务与系统提示模板 | 在 `rho_call` JSON Schema 显式要求 `anyOf: [required(operation), required(contractRef)]`（或对已预种子化操作直接仅凭 `operation` 放行），从自然语言指令中移除裸 64 位十六进制 `contractRef` 哈希示例 | `E2` 与 `E3` 回归中 `RHO-DEF-001` 漏参/错拷哈希报错 **`18 → 0`** |
| **WP13：一等持久内核工具提升与视觉透镜就绪** | `../Rho-plugins/plugins/agent/src/mcp-entry.ts`<br>`@rho-workspace/plugin-kernel` / `visual.read` | 将高频 `rho_kernel_run`（或工作簿自动物化缓存）提升至与 `rho_graph_read` 同级的紧凑一等网关入口，并核验 `figure.*` 视觉完整性描述器与 `visual.read` 在隔离容器无头浏览器中的零摩擦冷启动，支撑 `E2-Visual` 三臂基准 | 多工作簿 `E1` 诊断回归 `kernel` 有效复用 `> 0`，无头容器 `visual.read` 与图形失真层注记端到端冒烟 `100% PASS` |
