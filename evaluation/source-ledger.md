# Source ledger

## Deep-read run

- Corpus root (relative to repository): `../yaoshunyu-phd`
- Inventory manifest: `corpus-manifest.csv`
- Deep-read run: `deep-read-28`
- Retrieved and reviewed: 2026-11-16
- Paper PDFs read: 28
- Per-paper notes: 28
- Notes and supporting PDFs: used for navigation and cross-checking
- Network expansion: deferred at the initial reading. See the targeted review below.

## Review method

Each paper was read from the PDF text extraction through its problem, environment, method, evaluation setup, results, ablations and limitations. The matrix records the primary paper as the evidence source and preserves section, page, table or figure locators. Relevant evaluation tables and figures were checked against the extracted pages. `reviewed_with_limitations` records that PDF extraction and task-level reading do not substitute for an independent replication of the paper's experiments.

## Source priority

Paper PDFs support methods, results, evaluation details and limitations. The supplied notes, slides and dissertation retain their documented roles. Rho episodes support bounded observed behavior. Search metadata remains a reading lead until the source is inspected.

## Main synthesis

The corpus contains strong patterns for executable benchmarks, trajectory/process measures, structured human or expert assessment, and offline/live comparison. It contains little direct evidence about shared work-state continuity between people and Agents. The additional comparisons below qualify this candidate gap.

## Provenance status

Every paper row has a SHA-256 source record in `corpus-manifest.csv`, a full note in `paper-notes/`, and locators in `paper-matrix.csv`. Claims in `claim-register.csv` point to exact paper IDs or Rho records. Unknown, not-reported and evaluator-limit states remain explicit.

## 可修订性定向比较

2026-12-11 核对以下一手全文的相关段落。表中列出检索主题、版本或定位及可以支持的判断。这些补充材料单独登记，不混入原 28 篇深读矩阵。只用于界定相邻工作，不能证明 Rho 的效果或优先权。

| 检索主题 | 一手来源与位置 | 支持的判断 |
| --- | --- | --- |
| BixBench3 artifact dependency graph | [BixBench3 v2](https://arxiv.org/html/2608.25286v2) 图 1、§4.4 | 从研究拆分出的产物有依赖关系，可按产物判分 |
| Multi-turn bioinformatics dependencies | [OmicsBench v1](https://arxiv.org/html/2610.21074v1) §3、§4.4 | 按轮次呈现相依的子任务，分别分析轮次与依赖深度 |
| Data analysis state rollback | [LongDS-Bench v1](https://arxiv.org/html/2605.30434v1) §2–3 | 多轮分析包含状态修订、恢复与组合 |
| VerioBench decision recovery | [Making Scientific Decisions Explicit v1](https://arxiv.org/html/2612.03627) 摘要与任务定义 | 在固定情境下评价工作流选择和故障恢复 |
| Veriscope verification errors | [Veriscope](https://dwe.ng/pdf/veriscope.pdf) §7、表 1 | 人类参与者核对分析依据，识别图表、代码和解释错误 |
| Human-agent co-planning | [Cocoa v1](https://arxiv.org/html/2412.10999v1) §4 | 文档内共同计划和执行，可编辑中间输出 |
| Galaxy agent provenance notebook | [Verifiable Agentic Science on Public Infrastructure](https://pmc.ncbi.nlm.nih.gov/articles/PMC13733885/) 研究笔记与 Galaxy history 段落 | 结论可与作业及数据记录关联 |
| Notebook stale dependency | [NBSafety](https://smacke.net/papers/nbsafety.pdf) 第 1 页、图 1 | 运行跟踪和静态分析用于识别笔记本的过期状态 |
| Figures as interfaces mapping | [Figures as Interfaces v3](https://arxiv.org/html/2604.08491v3) §3.1、图 2 | 图形可关联代码、数据和交互规则 |

Rho 的实现观察引用 [Base-R 记录](https://github.com/YuLab-SMU/Rho/blob/main/docs/records/BASE-R-EPISODE.md)和[重分析记录](https://github.com/YuLab-SMU/Rho/blob/main/docs/records/LITERATURE-REPRO-EPISODE.md)。版本绑定、双向交接和修订正确率的效应均待验证。
