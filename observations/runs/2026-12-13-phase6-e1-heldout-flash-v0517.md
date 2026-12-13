# Benchmark Observer Report · `2026-12-13-phase6-e1-heldout-flash-v0517`

- **Observed at**: `2026-12-13T04:04:56.810Z`
- **Protocol / Layout**: `rho-story-loop-container-v1` (`story-loop-container`)
- **Rho version**: `0.5.17` · **Image**: `rho-bench:0.5.17`
- **Pinned subject model**: `westlakehpc/deepseek-v4.1-flash[1m]`
- **Containers observed**: `10` · **Rho defects triggered**: `3`

## 1. Per-Arm Telemetry & Rho Interaction Profile (Separate Facts Preserved)

| Arm | Runs | Endpoints (`comp/part/aban/unk/fail`) | Domain Score | Mean Sec | Mean Weighted τ | Uncached / Cached / Out | Prefix Spikes | `graph_read` | MCP `idx/res/call` (Err) | `kernel.run` / `Bash` | Max `notes.md` (Full Reads) | `.rho/` Scrapes |
| --- | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `rho-b0` | 5 | `3/2/0/0/0` | **25/41** (61%) | 645s | 1,115,159 | 175,205 / 3,291,776 / 70,400 | 0 | 0 | 3 (**0**) | 0 / 287 | 0.0 KB (0) | 19 |
| `rho-b3` | 5 | `4/1/0/0/0` | **25/41** (61%) | 637s | 1,136,064 | 200,096 / 3,304,090 / 68,788 | 0 | 22 | 1 (**0**) | 0 / 281 | 14.5 KB (6) | 0 |

### 1.1 Paired Control-vs-Rho Delta & Δτ Cost Attribution

| Comparator | Score Delta | Wall Ratio | Weighted τ Ratio | Net Δτ / Run | `Δτ_uncached` (`1.0×`) | `Δτ_cached` (`0.2×`) | `Δτ_output` (`4.0×`) | ΔBash / Run | Dominant Cost / Savings Driver |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| `rho-b3 vs rho-b0` | +0% (`25/41` vs `25/41`) | **0.988×** | **1.019×** | +20,906 | +24,891 | +2,463 | -6,448 | -1.2 | `net_token_savings_or_parity` |

## 2. Rho-Side Defects & Frictions Detected in This Trial

### [P1] `RHO-DEF-004` — 长程多步任务中 `project-notes.md` 线性膨胀（>12 KB）且注入启动摘要后仍被全量重读

- **状态**: `open` · **归属仓库**: `Rho` · **源码位置**: `Rho/src/project-notes.ts`, `Rho/src/graph/hot-graph.ts`
- **触发频次**: `4` 次事件（涉及 `1` 个运行单元：`chip-exome-story-loop/run-1-rho-b3`）
- **根因机制**: 多会话持续向同一份 `project-notes.md` 追加章节（7 步可达 17–24 KB），后续会话收到 `<rho_work_state_digest>` 后仍无偏移地从头全量 `Read("project-notes.md")`，造成缓存输入 Token 随步数二次方累积。
- **取证摘要**: `{"notesBytes":14818,"notesLines":187,"notesSections":6,"notesFullReadCalls":4,"notesPostDigestFullReads":4,"notesReadTotalChars":26207}`
- **修复建议**: 在启动摘要中附上各会话章节的起止行号索引，并在 `notesInstructions` 中引导使用尾部按需读取/追加或对历史已完成章节做紧凑折叠。

### [P2] `RHO-DEF-007` — 重型多文件 I/O 场景下驻留 `kernel.run` 采纳率极低，反复冷启动子进程重读原始表

- **状态**: `open` · **归属仓库**: `Rho` · **源码位置**: `Rho/src/project-notes.ts`, `Rho-plugins/plugins/agent/src/mcp-entry.ts`
- **触发频次**: `178` 次事件（涉及 `6` 个运行单元：`merip-proteome-2step/run-1-rho-b0`, `merip-proteome-2step/run-1-rho-b3`, `silent-trap-bix-52/run-1-rho-b0`, `bcg-corona-2step/run-1-rho-b3`, `chip-exome-story-loop/run-1-rho-b0`, `chip-exome-story-loop/run-1-rho-b3`）
- **根因机制**: 调用 `Bash` 仅需一步，而 `kernel.run` 隐藏在二级 `rho_call` 契约之后；面对数十个 `.xlsx`/大表时 Agent 倾向在多次 `Bash` `python3 -c` 中重复冷加载解析，增加单步计算时延。
- **取证摘要**: `{"kernelRunCalls":0,"rhoCallOperations":{},"bashCalls":23,"coldComputeBashCalls":18,"heavyExcelLoopBashCalls":12,"timedOutSteps":0}`
- **修复建议**: 考虑将高频驻留执行提升为一等直达工具或在检测到多 `.xlsx`/大表工作区时在启动摘要内联预种子 `kernel.run` 调用示例，引导落盘紧凑 `.parquet`/`.pkl` 中间表。

### [P2] `RHO-DEF-008` — Agent 绕过受控接口直接通过 `Bash`/`Read` 探测或抓取 `.rho/` 私有状态与宿主转录 JSONL

- **状态**: `open` · **归属仓库**: `Rho` · **源码位置**: `Rho/src/graph/hot-graph.ts`, `Rho/src/project-notes.ts`, `Rho/src/server.ts`
- **触发频次**: `19` 次事件（涉及 `4` 个运行单元：`silent-trap-bix-19/run-1-rho-b0`, `silent-trap-bix-52/run-1-rho-b0`, `bcg-corona-2step/run-1-rho-b0`, `chip-exome-story-loop/run-1-rho-b0`）
- **根因机制**: 当图谱被禁用但磁盘仍暴露 `.rho/` 目录（如 `rho-b0` 递归 `ls -R .rho`），或图谱节点输出不足以满足溯源需求时，Agent 直接枚举/读取 `.rho/rho/*`、`.rho/plugins/*` 或 `~/.claude/projects/*.jsonl`，浪费预算且耦合内部存储格式（注：跟读 `action.lookup`/`resource.list` 等受控 MCP 接口已返回的精确 `.rho/plugins/runs/<runId>` 产物路径单列 `apiReturnedRunArtifactReads` 观测，不混入本缺陷）。
- **取证摘要**: `{"arm":"rho-b0","internalRhoScrapeCalls":1,"byKind":{"rho_dir_probe":1},"samples":[{"file":"step-1-part-1.jsonl","tool":"Bash","kind":"rho_dir_probe","target":"/tmp/rho-story-work/projects/bix-19/.rho"}]}`
- **修复建议**: 在无工作图谱模式下减少对私有 `.rho/` 子目录的可见性诱因；在启用图谱模式下保持 `.rho/` 禁扫引导与 `rho_graph_read(mode="node")` 分页直读能力。

## 4. Evidence Guardrails

- **只读旁路取证（事件精确去重）**：本报告由宿主机 Observer Agent 在容器退出后只读生成，已跳过 `api-request-blob` 历史快照并按 `tool_use_id` 与摘要哈希精确去重，未对任何运行中容器施加提示、编辑或重试。
- **零敏感信息与零 Canary 泄露**：已自动剥离凭证、私网网关、宿主机绝对家目录，且不包含任何外部基准题干或金标文本。
