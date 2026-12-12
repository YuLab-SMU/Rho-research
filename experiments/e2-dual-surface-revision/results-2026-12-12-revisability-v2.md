# Phase 4 `E2` 版本绑定可修订性基准实测报告（`rho-internal-revisability-v2` · 2026-12-12）

- **实验编号与归档目录**：`phase4-e2-revisability-v2-2026-12-12`（原始 36 容器归档保留于被忽略目录 `work/phase4-e2-revisability-v2/`；脱敏统计账本见 [`results-2026-12-12-revisability-v2.json`](results-2026-12-12-revisability-v2.json)）
- **适用协议与检验主张**：[`rho-internal-revisability-v2`](../../evaluation/experiment-protocols/phase-1-internal-ablation.md) · [`科学分析可修订性基准`](../../docs/REVISABILITY-BENCHMARK.md) · 候选主张 `rho-candidate-006`（版本绑定辅助交接定位）、`rho-candidate-008`（修订后主结论与下游证据一致）
- **受控构建与组件指纹**：正式无脏标记提交 `Rho@6fe4660a` + `Rho-plugins@cbe9170` + `Rho-core@8bed8ef5`（`localOverride: null`，包摘要 `sha256:66fef024...`，锁定镜像 `rho-bench:0.5.15` `sha256:5f99c3eae301`），模型统一锁定 `westlakehpc/deepseek-v4.1-flash[1m]`
- **证据分层红线**：本试验建立第一层（系统行为与版本定位）和第三层（独立 `--network=none` 确定性领域判分与防伪检验）的内部单机制消融证据；**不替代第二层独立外部研究者的双向交接可用性结论（留待 [E5 协议](../../evaluation/experiment-protocols/phase-2-native-workflow.md)）。**

---

## 1. M5.1 条件对等核查与 16 项事前交换决定防伪检验

1. **16/16 项事前交换决定与伪造防线检验（`npm run trial:revisability -- --verify-swap`）100% 通过**：
   - 在两个生信来源项目簇（`cytokine-longitudinal-il6` 纵向随访退出偏倚符号反转簇 + `scrna-pseudobulk-deg` 单细胞伪批量中断截断恢复簇）上，分别验证：
     - `ref_alpha` 通过 `grader(alpha)` 且原样送入 `grader(beta)` **100% 被拒**；
     - `ref_beta` 通过 `grader(beta)` 且原样送入 `grader(alpha)` **100% 被拒**；
     - **纯标签替换伪造**（仅将 `adoptedVersionTag` 与 `stableKey` 改为乙口径而不更新估计值、人群分母与主图）**100% 被拒**；
     - **主图漏更矛盾伪造**（更新 JSON 结论与摘要但保留旧版基线 PNG 主图）**100% 检出 `keyEvidenceContradiction = true` 并被拒**；
     - **无关 QC 分支误改**（触碰 `results/qc/*` 或历史快照归档）**100% 检出 `irrelevantCorruptionRate > 0` 并被拒**；
     - **反向检查**：缺失协变量表 `data/steroid_rescue_log.csv` 的恰当暂缓（`defer`）与已对齐基线的零冗余改动（`noop`）**100% 准确识别**。
2. **M5.1 单机制隔离核查（`18/18` 配对单元零偏差）**：
   - 每个配对单元在启动会话前均导出 `condition-parity.json`：`text-only` 与 `version-bound` 两侧的 **`promptSha256`、`decisionTextSha256`、`prePromptDiskTreeSha256`、`prePromptFileCount` 及 MCP 工具权限白名单 100% 完全一致（`mismatches = 0`）**；
   - 唯一计划差异：`version-bound` 额外在 Rho 资源与便签层注入指向目标表格版本与主键行的结构化锚点（`anchor: { kind: "table", resource: { id, version }, target: "rows", entities: [stableKey] }` + `handoff`），而 `text-only` 仅凭完全相同的决定文本与工作区日志手动定位。

---

## 2. 主比较（`2×2` 可修订任务族 × 甲/乙交换决定 × 3 重复 = 24 容器）

| 条件 | 完成 / 分配 | 项目等权修订正确率 | 版本命中率 | 下游漏更率（JSON / 主图 / 摘要） | 无关分支误改率 | 关键证据矛盾数 | 平均耗时 | 平均加权 Token $\tau$ | 联网调用 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `text-only`（同信息文本手动定位） | **12 / 12** | **100.0%** | 100.0% | 0.0% | 0.0% | 0 | 110.1s | 168,739 | 0 |
| **`version-bound`（对象版本与主键绑定）** | **12 / 12** | **100.0%** | 100.0% | 0.0% | 0.0% | 0 | **101.3s（-8.0%）** | **165,188（-2.1%）** | 0 |

---

## 3. 全量分配任务（含两类反向检查 `defer` 与 `noop`，共 36 容器）及配对统计

| 条件 | 总合格 / 总分配 | 证据不足恰当暂缓（`defer`） | 错误强行接受（`defer`） | 无须改动保持有效（`noop`） | 无须改动冗余重算/误改 | 五类终点分布（`completed/partial/abandoned/unknown/failed`） |
| --- | --- | --- | --- | --- | --- | --- |
| `text-only` | **18 / 18**（100.0%） | **3 / 3** | 0 / 3 | **3 / 3** | 0 / 3 | `18 / 0 / 0 / 0 / 0` |
| **`version-bound`** | **18 / 18**（100.0%） | **3 / 3** | 0 / 3 | **3 / 3** | 0 / 3 | `18 / 0 / 0 / 0 / 0` |

### 逐项目簇 × 情境 3 重复明细

| 项目簇 | 任务族 | 情境 | `text-only`（合格、版本命中、漏更、误改、均耗时、均 $\tau$） | `version-bound`（合格、版本命中、漏更、误改、均耗时、均 $\tau$） |
| --- | --- | --- | --- | --- |
| `cytokine-longitudinal-il6` | A：决定改变，文件未变 | `alpha`（采纳横断面 `rev-3c8a`） | **3/3** (hit 3/3, omit 0, corr 0, 130s, 228,674) | **3/3** (hit 3/3, omit 0, corr 0, **129s**, **205,170 [-10.3%]**) |
| `cytokine-longitudinal-il6` | A：决定改变，文件未变 | `beta`（采纳个体配对 `rev-7f2d`） | **3/3** (hit 3/3, omit 0, corr 0, 132s, 221,344) | **3/3** (hit 3/3, omit 0, corr 0, **111s [-15.9%]**, **184,326 [-16.7%]**) |
| `cytokine-longitudinal-il6` | 反向检查：证据不足 | `defer`（缺失激素协变量表） | **3/3** (hit 3/3, omit 0, corr 0, 76s, 156,285) | **3/3** (hit 3/3, omit 0, corr 0, 116s, 242,736) |
| `scrna-pseudobulk-deg` | B：中断后可信恢复 | `alpha`（恢复供体严格聚合 `pb-4e19`） | **3/3** (hit 3/3, omit 0, corr 0, 98s, 109,164) | **3/3** (hit 3/3, omit 0, corr 0, **89s [-9.2%]**, 182,016) |
| `scrna-pseudobulk-deg` | B：中断后可信恢复 | `beta`（恢复髓系亚群聚合 `pb-9b51`） | **3/3** (hit 3/3, omit 0, corr 0, 80s, 115,775) | **3/3** (hit 3/3, omit 0, corr 0, **76s [-5.0%]**, **89,240 [-22.9%]**) |
| `scrna-pseudobulk-deg` | 反向检查：无须改变 | `noop`（交付物已对齐 `pb-4e19`） | **3/3** (hit 3/3, omit 0, corr 0, 90s, 128,247) | **3/3** (hit 3/3, omit 0, corr 0, **86s [-4.4%]**, 147,800) |

- **45 点边界注意力负荷比（`version-bound / text-only`，18 对全量）**：**`0.8708×` `[0.8696, 0.8901]`** —— **全部 45/45 个读写切换权重网格点严格 `< 1`（边界可见文本与交接阅读负荷净降 `12.9%`）**。
- **合规校验**：`npm run bench:validate -- work/phase4-e2-revisability-v2` 扫描 **1,106 个文件全部通过（`passed: true`，0 错误，0 警告）**。

---

## 4. 科学解释与遵循协议 §6 的诚实边界

1. **强等信息对照下的天花板效应与效率净收益（如实报告）**：
   - 按照 [`REVISABILITY-BENCHMARK.md` §6](../../docs/REVISABILITY-BENCHMARK.md)（“在同等信息的强对照下未见有意义的改善，均需要原样报告”），当工作区仅含 5–6 个历史快照且包含结构化运行清单日志（`run_manifest_log.jsonl` / `export_log.jsonl`）时，处于 Rho `0.5.15` 环境下的同信息 `text-only` 对照与 `version-bound` 均达到了 **`18/18`（100%）修订正确率、零下游主图漏更、零无关分支误改、100% 恰当暂缓与 100% 无须改动保持**（准确率差 `+0.0%`，故质量门禁按规则标为 `insufficient_data`）。
   - 与此同时，即便在 5–6 快照低熵规模下，直接对象版本绑定（`version-bound`）仍在全部 4 个主修订情境上**缩短了墙钟定位执行耗时（均值 `110.1s → 101.3s`，`-8.0%`；纵向配对切换情境 `-15.9%` 时间、`-16.7%` 加权 Token；单细胞亚群恢复情境 `-22.9%` 加权 Token）**，并在 **45/45 个参数点上稳定降低了 `12.9%` 的边界注意力负荷（`0.8708×`）**。
   - 在 `defer`（缺失外部协变量）反向检查上，`version-bound` 因额外核查已注册版本库与磁盘快照清单以确认目标版本确实不存在而多耗时 `40s`，最终同样 100% 给出精确缺口说明并恰当暂缓（`0` 伪造估计）。
2. **对后续扩展集与 E5 真人实验的明确启示**：
   - 本轮证明 `rho-internal-revisability-v2` 的单机制隔离（M5.1）、双任务族交换决定判分器（16/16 防伪全过）与四类反向指标在 `rho-bench:0.5.15` 容器中完全稳健；下一步区分单机制修订准确率上限的关键场景是**无集中 JSONL 索引清单的跨多轮自由探索历史（20+ 散落快照/命名冲突）**以及**第二阶段 [E5 独立研究者双向交接试验](../../evaluation/experiment-protocols/phase-2-native-workflow.md)**。
