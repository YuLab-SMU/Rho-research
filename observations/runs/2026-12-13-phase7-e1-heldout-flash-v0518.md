# Benchmark Observer Report · `2026-12-13-phase7-e1-heldout-flash-v0518`

- **Observed at**: `2026-12-13T07:53:42.875Z`
- **Protocol / Layout**: `rho-story-loop-container-v1` (`story-loop-container`)
- **Rho version**: `0.5.18` · **Image**: `rho-bench:0.5.18`
- **Pinned subject model**: `westlakehpc/deepseek-v4.1-flash[1m]`
- **Containers observed**: `10` · **Rho defects triggered**: `5`

## 1. Per-Arm Telemetry & Rho Interaction Profile (Separate Facts Preserved)

| Arm | Runs | Endpoints (`comp/part/aban/unk/fail`) | Domain Score | Mean Sec | Mean Weighted τ | Uncached / Cached / Out | Prefix Spikes | `graph_read` | MCP `idx/res/call` (Err) | `kernel.run` / `Bash` | Max `notes.md` (Full Reads) | `.rho/` Scrapes |
| --- | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `rho-b0` | 5 | `3/2/0/0/0` | **26/41** (63.4%) | 840s | 828,520 | 182,886 / 2,029,082 / 59,954 | 0 | 0 | 5 (**0**) | 0 / 279 | 0.0 KB (0) | 29 |
| `rho-b3` | 5 | `2/3/0/0/0` | **19/41** (46.3%) | 882s | 886,205 | 180,574 / 2,264,755 / 63,170 | 0 | 29 | 11 (**0**) | 33 / 231 | 5.7 KB (3) | 3 |

### 1.1 Paired Control-vs-Rho Delta & Δτ Cost Attribution

| Comparator | Score Delta | Wall Ratio | Weighted τ Ratio | Net Δτ / Run | `Δτ_uncached` (`1.0×`) | `Δτ_cached` (`0.2×`) | `Δτ_output` (`4.0×`) | ΔBash / Run | Dominant Cost / Savings Driver |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| `rho-b3 vs rho-b0` | -17.07% (`19/41` vs `26/41`) | **1.050×** | **1.070×** | +57,685 | -2,312 | +47,135 | +12,862 | -9.6 | `multi_turn_cached_context_growth` |

## 2. Rho-Side Defects & Frictions Detected in This Trial

### [REGRESSION] `RHO-DEF-014` — 协作交接静默弃权：未回复 `[HANDED-OFF]` 便签或长程多步任务零写入 `project-notes.md`

- **状态**: `regression` · **归属仓库**: `Rho` · **源码位置**: `Rho/src/graph/cli.ts`, `Rho/src/server.ts`, `Rho/src/project-notes.ts`
- **触发频次**: `2` 次事件（涉及 `2` 个运行单元：`bcg-corona-2step/run-1-rho-b3`, `silent-trap-bix-52/run-1-rho-b3`）
- **根因机制**: 部分模型（如 Sonnet-5-5）在完成任务主产物后会直接静默结束会话，既不通过 `annotation.reply` 回执已交接便签，也不在多步任务中创建或更新 `project-notes.md`，导致下游人类或下一棒 Agent 失去连续性交接记录。
- **取证摘要**: `{"unansweredHandedOffNotes":0,"unansweredHandedOffIds":[],"missedNotesInStoryLoop":true,"notesBytes":0}`
- **修复建议**: 挂载冷读一次性 Claude Code `Stop` 钩子（`rho graph stop-check --hook-json`），仅在存在未回复交接便签或已落盘工作文件却缺失当前会话笔记章节时阻断一次提醒，且通过 `stop_hook_active` 与会话 marker 严格保证绝不循环。

### [P1] `RHO-DEF-004` — 长程多步任务中 `project-notes.md` 线性膨胀（>12 KB）且注入启动摘要后仍被全量重读

- **状态**: `open` · **归属仓库**: `Rho` · **源码位置**: `Rho/src/project-notes.ts`, `Rho/src/graph/hot-graph.ts`
- **触发频次**: `3` 次事件（涉及 `1` 个运行单元：`chip-exome-story-loop/run-1-rho-b3`）
- **根因机制**: 多会话持续向同一份 `project-notes.md` 追加章节（7 步可达 17–24 KB），后续会话收到 `<rho_work_state_digest>` 后仍无偏移地从头全量 `Read("project-notes.md")`，造成缓存输入 Token 随步数二次方累积。
- **取证摘要**: `{"notesBytes":5846,"notesLines":94,"notesSections":4,"notesFullReadCalls":3,"notesPostDigestFullReads":3,"notesReadTotalChars":7113}`
- **修复建议**: 在启动摘要中附上各会话章节的起止行号索引，并在 `notesInstructions` 中引导使用尾部按需读取/追加或对历史已完成章节做紧凑折叠。

### [P1] `RHO-DEF-012` — 配对对照下 Rho 主实验臂加权 Token 开销超阈值（>+20%）或净超时增加

- **状态**: `open` · **归属仓库**: `Rho` · **源码位置**: `Rho/src/project-notes.ts`, `Rho/src/server.ts`, `Rho-plugins/plugins/agent/src/mcp.ts`
- **触发频次**: `4` 次事件（涉及 `4` 个运行单元：`chip-exome-story-loop`, `merip-proteome-2step`, `bcg-corona-2step`, `silent-trap-bix-52`）
- **根因机制**: 反映配对实验中 Rho 主臂相较基线臂的净成本放大。通过 Δτ 分量归因（未缓存前缀 `Δτ_uncached`、多轮缓存累积 `Δτ_cached`、推理输出膨胀 `Δτ_output`）可区分短任务固定账本摊销不足、模型双重核验长思考或协议多跳开销。
- **取证摘要**: `{"comparator":"rho-b3 vs rho-b0","overallWeightedTokenRatio":1.07,"dominantCostDriver":"multi_turn_cached_context_growth","attributionTau":{"deltaUncachedInputTau":-2312,"deltaCachedReadTau":47135,"deltaOutputTau":12862},"controlTimeouts":4,"rhoTimeouts":7,"regressedSubgroups":[{"group":"chip-exome-story-loop","weightedTokenRatio":1.038,"controlMeanWeightedTokens":2696340,"rhoMeanWeightedTokens":2`
- **修复建议**: 依据报告中的 `dominantCostDriver` 定向治理：属短任务固定账本开销时减少首轮冗余工具往返；属重反思模型双重核验时在锚点回执中直接内联校验摘要以避免重复扫盘。

### [P2] `RHO-DEF-007` — 重型多文件 I/O 场景下驻留 `kernel.run` 采纳率极低，反复冷启动子进程重读原始表

- **状态**: `open` · **归属仓库**: `Rho` · **源码位置**: `Rho/src/project-notes.ts`, `Rho-plugins/plugins/agent/src/mcp-entry.ts`
- **触发频次**: `95` 次事件（涉及 `3` 个运行单元：`chip-exome-story-loop/run-1-rho-b0`, `merip-proteome-2step/run-1-rho-b0`, `bcg-corona-2step/run-1-rho-b3`）
- **根因机制**: 调用 `Bash` 仅需一步，而 `kernel.run` 隐藏在二级 `rho_call` 契约之后；面对数十个 `.xlsx`/大表时 Agent 倾向在多次 `Bash` `python3 -c` 中重复冷加载解析，增加单步计算时延。
- **取证摘要**: `{"kernelRunCalls":0,"rhoCallOperations":{"graph.digest":1},"bashCalls":173,"coldComputeBashCalls":122,"heavyExcelLoopBashCalls":82,"timedOutSteps":3}`
- **修复建议**: 考虑将高频驻留执行提升为一等直达工具或在检测到多 `.xlsx`/大表工作区时在启动摘要内联预种子 `kernel.run` 调用示例，引导落盘紧凑 `.parquet`/`.pkl` 中间表。

### [P2] `RHO-DEF-008` — Agent 绕过受控接口直接通过 `Bash`/`Read` 探测或抓取 `.rho/` 私有状态与宿主转录 JSONL

- **状态**: `open` · **归属仓库**: `Rho` · **源码位置**: `Rho/src/graph/hot-graph.ts`, `Rho/src/project-notes.ts`, `Rho/src/server.ts`
- **触发频次**: `32` 次事件（涉及 `5` 个运行单元：`chip-exome-story-loop/run-1-rho-b0`, `chip-exome-story-loop/run-1-rho-b3`, `merip-proteome-2step/run-1-rho-b0`, `silent-trap-bix-52/run-1-rho-b0`, `silent-trap-bix-19/run-1-rho-b0`）
- **根因机制**: 当图谱被禁用但磁盘仍暴露 `.rho/` 目录（如 `rho-b0` 递归 `ls -R .rho`），或图谱节点输出不足以满足溯源需求时，Agent 直接枚举/读取 `.rho/rho/*`、`.rho/plugins/*` 或 `~/.claude/projects/*.jsonl`，浪费预算且耦合内部存储格式（注：跟读 `action.lookup`/`resource.list` 等受控 MCP 接口已返回的精确 `.rho/plugins/runs/<runId>` 产物路径单列 `apiReturnedRunArtifactReads` 观测，不混入本缺陷）。
- **取证摘要**: `{"arm":"rho-b0","internalRhoScrapeCalls":23,"byKind":{"rho_dir_probe":6,"rho_plugin_or_restored":3,"rho_internal_state":4,"claude_host_transcript":10},"samples":[{"file":"step-1-part-1.jsonl","tool":"Bash","kind":"rho_dir_probe","target":".rho"},{"file":"step-1-part-1.jsonl","tool":"Bash","kind":"rho_plugin_or_restored","target":".rho/plugins/resources.json"},{"file":"step-2-part-1.jsonl","tool":"`
- **修复建议**: 在无工作图谱模式下减少对私有 `.rho/` 子目录的可见性诱因；在启用图谱模式下保持 `.rho/` 禁扫引导与 `rho_graph_read(mode="node")` 分页直读能力。

## 4. Evidence Guardrails

- **只读旁路取证（事件精确去重）**：本报告由宿主机 Observer Agent 在容器退出后只读生成，已跳过 `api-request-blob` 历史快照并按 `tool_use_id` 与摘要哈希精确去重，未对任何运行中容器施加提示、编辑或重试。
- **零敏感信息与零 Canary 泄露**：已自动剥离凭证、私网网关、宿主机绝对家目录，且不包含任何外部基准题干或金标文本。
