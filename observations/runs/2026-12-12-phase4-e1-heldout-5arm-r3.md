# Benchmark Observer Report · `2026-12-12-phase4-e1-heldout-5arm-r3`

- **Observed at**: `2026-12-12T15:56:30.877Z`
- **Protocol / Layout**: `rho-story-loop-container-v1` (`story-loop-container`)
- **Rho version**: `0.5.15` · **Image**: `rho-bench:0.5.15`
- **Pinned subject model**: `westlakehpc/deepseek-v4.1-flash[1m]`
- **Containers observed**: `75` · **Rho defects triggered**: `8`

## 1. Per-Arm Telemetry & Rho Interaction Profile (Separate Facts Preserved)

| Arm | Runs | Endpoints (`comp/part/aban/unk/fail`) | Domain Score | Mean Sec | Mean Weighted τ | Uncached / Cached / Out | Prefix Spikes | `graph_read` | MCP `idx/res/call` (Err) | `kernel.run` / `Bash` | Max `notes.md` (Full Reads) | `.rho/` Scrapes |
| --- | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `bare-cli` | 15 | `9/6/0/0/0` | **81/123** (65.9%) | 666s | 882,598 | 159,973 / 2,258,641 / 67,724 | 0 | 0 | 0 (**0**) | 0 / 912 | 0.0 KB (0) | 22 |
| `rho-b0` | 15 | `8/7/0/0/0` | **68/123** (55.3%) | 729s | 947,642 | 179,972 / 2,468,727 / 68,481 | 2 | 0 | 4 (**0**) | 0 / 961 | 0.0 KB (0) | 172 |
| `rho-b1` | 15 | `11/4/0/0/0` | **79/123** (64.2%) | 724s | 961,657 | 177,929 / 2,547,311 / 68,567 | 2 | 0 | 18 (**0**) | 14 / 918 | 22.8 KB (20) | 106 |
| `rho-b2` | 15 | `10/5/0/0/0` | **81/123** (65.9%) | 671s | 997,257 | 208,978 / 2,603,110 / 66,914 | 13 | 33 | 3 (**0**) | 1 / 918 | 21.1 KB (21) | 92 |
| `rho-b3` | 15 | `10/5/0/0/0` | **81/123** (65.9%) | 694s | 1,065,983 | 216,016 / 2,856,777 / 69,653 | 14 | 32 | 21 (**0**) | 19 / 866 | 23.5 KB (23) | 70 |

### 1.1 Paired Control-vs-Rho Delta & Δτ Cost Attribution

| Comparator | Score Delta | Wall Ratio | Weighted τ Ratio | Net Δτ / Run | `Δτ_uncached` (`1.0×`) | `Δτ_cached` (`0.2×`) | `Δτ_output` (`4.0×`) | ΔBash / Run | Dominant Cost / Savings Driver |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| `rho-b3 vs bare-cli` | +0% (`81/123` vs `81/123`) | **1.043×** | **1.208×** | +183,385 | +56,043 | +119,627 | +7,715 | -3.07 | `multi_turn_cached_context_growth` |

## 2. Rho-Side Defects & Frictions Detected in This Trial

### [P1] `RHO-DEF-003` — `conversations.ts:disk()` 未过滤 `__pycache__/*.pyc` 等运行时副产物，污染回合产物与启动摘要

- **状态**: `verified-fixed` · **归属仓库**: `Rho` · **源码位置**: `Rho/src/conversations.ts`, `Rho/src/graph/service.ts`, `Rho/src/project-ignore.ts`
- **触发频次**: `5` 次事件（涉及 `1` 个运行单元：`chip-exome-story-loop/run-1-rho-b3`）
- **根因机制**: `conversations.ts` 的回合磁盘快照仅跳过 `.rho`、`.git`、`.DS_Store`，未与 `graph/service.ts` 对齐忽略目录，导致跨阶段 `import` 产生的 `.pyc` 被记入 `turn.files` 并挤占启动摘要的 Top-3 产出槽位。
- **取证摘要**: `{"turnFilesNoiseCount":1,"digestNoiseCount":4,"samples":["__pycache__/stage1_analysis.cpython-311.pyc"]}`
- **修复建议**: 抽取统一的运行时忽略规则（排除 `__pycache__`、`*.pyc`、`*.pyo`、`.pytest_cache`、`.Rproj.user`、`.venv`、`node_modules`），供 `conversations.ts` 与 `graph/service.ts` 共用。

### [P1] `RHO-DEF-004` — 长程多步任务中 `project-notes.md` 线性膨胀（>12 KB）且注入启动摘要后仍被全量重读

- **状态**: `open` · **归属仓库**: `Rho` · **源码位置**: `Rho/src/project-notes.ts`, `Rho/src/graph/hot-graph.ts`
- **触发频次**: `47` 次事件（涉及 `9` 个运行单元：`chip-exome-story-loop/run-1-rho-b1`, `chip-exome-story-loop/run-1-rho-b2`, `chip-exome-story-loop/run-1-rho-b3`, `chip-exome-story-loop/run-2-rho-b1`, `chip-exome-story-loop/run-2-rho-b2`, `chip-exome-story-loop/run-2-rho-b3`, `chip-exome-story-loop/run-3-rho-b1`, `chip-exome-story-loop/run-3-rho-b2`, `chip-exome-story-loop/run-3-rho-b3`）
- **根因机制**: 多会话持续向同一份 `project-notes.md` 追加章节（7 步可达 17–24 KB），后续会话收到 `<rho_work_state_digest>` 后仍无偏移地从头全量 `Read("project-notes.md")`，造成缓存输入 Token 随步数二次方累积。
- **取证摘要**: `{"notesBytes":22719,"notesLines":251,"notesSections":6,"notesFullReadCalls":4,"notesPostDigestFullReads":0,"notesReadTotalChars":49905}`
- **修复建议**: 在启动摘要中附上各会话章节的起止行号索引，并在 `notesInstructions` 中引导使用尾部按需读取/追加或对历史已完成章节做紧凑折叠。

### [P1] `RHO-DEF-005` — 空载/部分启用会话无条件挂载延迟工具与插件 Skills，诱发中途 `ToolSearch` 击穿前缀缓存

- **状态**: `verified-fixed` · **归属仓库**: `Rho` · **源码位置**: `Rho/src/server.ts`
- **触发频次**: `46` 次事件（涉及 `29` 个运行单元：`chip-exome-story-loop/run-1-rho-b2`, `chip-exome-story-loop/run-1-rho-b3`, `chip-exome-story-loop/run-2-rho-b2`, `chip-exome-story-loop/run-2-rho-b3`, `chip-exome-story-loop/run-3-rho-b2`, `chip-exome-story-loop/run-3-rho-b3`, `merip-proteome-2step/run-3-rho-b2`, `bcg-corona-2step/run-1-rho-b0`, `bcg-corona-2step/run-1-rho-b2`, `bcg-corona-2step/run-1-rho-b3`, `bcg-corona-2step/run-2-rho-b1`, `bcg-corona-2step/run-3-rho-b2`）
- **根因机制**: 即使会话未启用协作工作流或无需 Studio UI 操作，宿主仍挂载完整延迟 MCP 工具集与多项插件 Skills，既抬高首轮未缓存输入前缀，又诱导中途调用 `ToolSearch` 变更工具定义触发 `PrefixMissSpikes`。
- **取证摘要**: `{"comparator":"rho-b0 vs bare-cli","bareCliScore":"81/123","rhoB0Score":"68/123","accuracyDeltaPct":-10.6,"uncachedInputRatio":1.125,"b0PrefixMissSpikes":2}`
- **修复建议**: 按会话画像与实际启用的能力裁剪暴露的 MCP 工具和 Claude 插件 Skills，避免无引导状态下的无效工具探测与前缀缓存失效。

### [P1] `RHO-DEF-012` — 配对对照下 Rho 主实验臂加权 Token 开销超阈值（>+20%）或净超时增加

- **状态**: `open` · **归属仓库**: `Rho` · **源码位置**: `Rho/src/project-notes.ts`, `Rho/src/server.ts`, `Rho-plugins/plugins/agent/src/mcp.ts`
- **触发频次**: `2` 次事件（涉及 `2` 个运行单元：`chip-exome-story-loop`, `silent-trap-bix-19`）
- **根因机制**: 反映配对实验中 Rho 主臂相较基线臂的净成本放大。通过 Δτ 分量归因（未缓存前缀 `Δτ_uncached`、多轮缓存累积 `Δτ_cached`、推理输出膨胀 `Δτ_output`）可区分短任务固定账本摊销不足、模型双重核验长思考或协议多跳开销。
- **取证摘要**: `{"comparator":"rho-b3 vs bare-cli","overallWeightedTokenRatio":1.208,"dominantCostDriver":"multi_turn_cached_context_growth","attributionTau":{"deltaUncachedInputTau":56043,"deltaCachedReadTau":119627,"deltaOutputTau":7715},"controlTimeouts":7,"rhoTimeouts":7,"regressedSubgroups":[{"group":"chip-exome-story-loop","weightedTokenRatio":1.225,"controlMeanWeightedTokens":2692951,"rhoMeanWeightedTokens`
- **修复建议**: 依据报告中的 `dominantCostDriver` 定向治理：属短任务固定账本开销时减少首轮冗余工具往返；属重反思模型双重核验时在锚点回执中直接内联校验摘要以避免重复扫盘。

### [P1] `RHO-DEF-014` — 协作交接静默弃权：未回复 `[HANDED-OFF]` 便签或长程多步任务零写入 `project-notes.md`

- **状态**: `open` · **归属仓库**: `Rho` · **源码位置**: `Rho/src/graph/cli.ts`, `Rho/src/server.ts`, `Rho/src/project-notes.ts`
- **触发频次**: `3` 次事件（涉及 `3` 个运行单元：`silent-trap-bix-52/run-1-rho-b3`, `silent-trap-bix-52/run-2-rho-b1`, `silent-trap-bix-52/run-3-rho-b2`）
- **根因机制**: 部分模型（如 Sonnet-5-5）在完成任务主产物后会直接静默结束会话，既不通过 `annotation.reply` 回执已交接便签，也不在多步任务中创建或更新 `project-notes.md`，导致下游人类或下一棒 Agent 失去连续性交接记录。
- **取证摘要**: `{"unansweredHandedOffNotes":0,"unansweredHandedOffIds":[],"missedNotesInStoryLoop":true,"notesBytes":0}`
- **修复建议**: 挂载冷读一次性 Claude Code `Stop` 钩子（`rho graph stop-check --hook-json`），仅在存在未回复交接便签或已落盘工作文件却缺失当前会话笔记章节时阻断一次提醒，且通过 `stop_hook_active` 与会话 marker 严格保证绝不循环。

### [P2] `RHO-DEF-006` — “字节未变 ≠ 样本队列口径适用”：新元数据入场后盲目复用 `stale: false` 的前序汇总表

- **状态**: `verified-fixed` · **归属仓库**: `Rho` · **源码位置**: `Rho/src/graph/notes-ledger.ts`, `Rho/src/project-notes.ts`
- **触发频次**: `4` 次事件（涉及 `1` 个运行单元：`chip-exome-story-loop/step-5/bix-39`）
- **根因机制**: 账本 `stale` 仅度量文件 SHA-256 字节新鲜度；当后续阶段新增样本分层/家系元数据表时，早期汇总表字节未变（`stale: false`）但人群分母已不适用，Agent 过快信任旧汇总而跳过分母核验导致失分。
- **取证摘要**: `{"suiteId":"chip-exome-story-loop","step":"step-5","capsuleId":"bix-39","comparator":"[rho-b1,rho-b2,rho-b3] vs bare-cli","bareCliAccuracyPct":100,"rhoMemoryAccuracyPct":33.3,"bareCliMeanSeconds":116,"fastestWrongRhoSeconds":48,"fastWrongReplicates":4}`
- **修复建议**: 在 `notesInstructions` 中要求记录中间产物的样本分母 `N` 与过滤条件；工作图谱检测到晚于某结论入场的新数据表时，在 `support`/`digest` 中输出 `SCOPE:` 警示。

### [P2] `RHO-DEF-007` — 重型多文件 I/O 场景下驻留 `kernel.run` 采纳率极低，反复冷启动子进程重读原始表

- **状态**: `open` · **归属仓库**: `Rho` · **源码位置**: `Rho/src/project-notes.ts`, `Rho-plugins/plugins/agent/src/mcp-entry.ts`
- **触发频次**: `1149` 次事件（涉及 `34` 个运行单元：`chip-exome-story-loop/run-1-rho-b0`, `chip-exome-story-loop/run-1-rho-b1`, `chip-exome-story-loop/run-1-rho-b2`, `chip-exome-story-loop/run-1-rho-b3`, `chip-exome-story-loop/run-2-rho-b0`, `chip-exome-story-loop/run-2-rho-b2`, `chip-exome-story-loop/run-2-rho-b3`, `chip-exome-story-loop/run-3-rho-b0`, `chip-exome-story-loop/run-3-rho-b1`, `chip-exome-story-loop/run-3-rho-b2`, `merip-proteome-2step/run-1-rho-b0`, `merip-proteome-2step/run-1-rho-b1`）
- **根因机制**: 调用 `Bash` 仅需一步，而 `kernel.run` 隐藏在二级 `rho_call` 契约之后；面对数十个 `.xlsx`/大表时 Agent 倾向在多次 `Bash` `python3 -c` 中重复冷加载解析，增加单步计算时延。
- **取证摘要**: `{"kernelRunCalls":0,"rhoCallOperations":{},"bashCalls":193,"coldComputeBashCalls":140,"heavyExcelLoopBashCalls":94,"timedOutSteps":2}`
- **修复建议**: 考虑将高频驻留执行提升为一等直达工具或在检测到多 `.xlsx`/大表工作区时在启动摘要内联预种子 `kernel.run` 调用示例，引导落盘紧凑 `.parquet`/`.pkl` 中间表。

### [P2] `RHO-DEF-008` — Agent 绕过受控接口直接通过 `Bash`/`Read` 探测或抓取 `.rho/` 私有状态与宿主转录 JSONL

- **状态**: `open` · **归属仓库**: `Rho` · **源码位置**: `Rho/src/graph/hot-graph.ts`, `Rho/src/project-notes.ts`, `Rho/src/server.ts`
- **触发频次**: `440` 次事件（涉及 `56` 个运行单元：`chip-exome-story-loop/run-1-rho-b0`, `chip-exome-story-loop/run-1-rho-b1`, `chip-exome-story-loop/run-1-rho-b2`, `chip-exome-story-loop/run-1-rho-b3`, `chip-exome-story-loop/run-2-rho-b0`, `chip-exome-story-loop/run-2-rho-b1`, `chip-exome-story-loop/run-2-rho-b2`, `chip-exome-story-loop/run-2-rho-b3`, `chip-exome-story-loop/run-3-rho-b0`, `chip-exome-story-loop/run-3-rho-b1`, `chip-exome-story-loop/run-3-rho-b2`, `chip-exome-story-loop/run-3-rho-b3`）
- **根因机制**: 当图谱被禁用但磁盘仍暴露 `.rho/` 目录（如 `rho-b0` 递归 `ls -R .rho`），或图谱节点输出不足以满足溯源需求时，Agent 直接枚举/读取 `.rho/rho/*`、`.rho/plugins/*` 或 `~/.claude/projects/*.jsonl`，浪费预算且耦合内部存储格式（注：跟读 `action.lookup`/`resource.list` 等受控 MCP 接口已返回的精确 `.rho/plugins/runs/<runId>` 产物路径单列 `apiReturnedRunArtifactReads` 观测，不混入本缺陷）。
- **取证摘要**: `{"arm":"rho-b0","internalRhoScrapeCalls":44,"byKind":{"rho_dir_probe":6,"rho_internal_state":31,"claude_host_transcript":5,"rho_plugin_or_restored":2},"samples":[{"file":"step-1-part-1.jsonl","tool":"Bash","kind":"rho_dir_probe","target":".rho"},{"file":"step-1-part-1.jsonl","tool":"Bash","kind":"rho_internal_state","target":".rho/rho/events.json"},{"file":"step-1-part-1.jsonl","tool":"Bash","kind`
- **修复建议**: 在无工作图谱模式下减少对私有 `.rho/` 子目录的可见性诱因；在启用图谱模式下保持 `.rho/` 禁扫引导与 `rho_graph_read(mode="node")` 分页直读能力。

## 4. Evidence Guardrails

- **只读旁路取证（事件精确去重）**：本报告由宿主机 Observer Agent 在容器退出后只读生成，已跳过 `api-request-blob` 历史快照并按 `tool_use_id` 与摘要哈希精确去重，未对任何运行中容器施加提示、编辑或重试。
- **零敏感信息与零 Canary 泄露**：已自动剥离凭证、私网网关、宿主机绝对家目录，且不包含任何外部基准题干或金标文本。
