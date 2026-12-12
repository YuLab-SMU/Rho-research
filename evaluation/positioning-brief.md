# Rho positioning brief

2026-12-11 修订。原有 28 篇文献用于选择评估方法，补充的一手资料用于限定创新主张。以下为可检验假设。

## Target reader

研究工作台与 HCI 读者，关心人和 Agent 如何在长时间、跨会话的研究任务中共同理解、修改和继续工作。Rho 的科学讨论需要同时让系统研究者、研究软件开发者和真实分析人员读得懂。

## Problem

复现旧分析和根据新决定修订分析，是两个可以分别失败的任务。长程研究工作跨越代码、数据、Notebook、表格、图、运行、对话、决定和开放问题。下一位参与者要继续工作，必须知道当前目的、已完成的动作、结果来自什么版本、哪些内容仍不确定，以及哪些步骤可以安全重做。

现有 28 篇论文覆盖了五种主要评估传统。

| Literature cluster | What it measures well | What remains outside its main unit | Rho relation |
| --- | --- | --- | --- |
| Executable benchmarks: Jericho, TextWorld, ALFWorld, WebShop, InterCode, SWE-bench, USACO, DevBench, WebArena, World of Bits, MiniWoB++, BabyAI | Task success, reward, execution result, generalization, sample efficiency and reproducibility of an environment | Whether another person can understand and continue the work, and how purpose and evidence survive a handoff | Rho can reuse explicit task units and owner-defined checks while adding shared work-state continuity |
| Agent mechanisms: CALM, ReAct, Reflexion, FireAct, Tree of Thoughts, CoALA, RecMind, Tree of Attacks | Candidate generation, reasoning, memory, search, feedback, tool use and query cost | Long-running project state shared between people and Agents | Rho is a state and evidence layer around these mechanisms, rather than a new reasoning policy |
| Human or expert evaluation: WebGPT, USACO tutoring, ChemCrow, DevBench design review | Human preference, tutoring effects, expert judgement, references and domain assessment | Persistent ownership, cross-session reconstruction and the cost of continuing someone else's work | Rho needs direct comprehension and recovery measures, with domain owners retaining scientific judgement |
| Real-world or online validation: WebShop transfer, WebAgent, SeeAct, Pix2Act | Differences between simulated, offline and live environments; grounding and action execution | How a live work state is handed to a new participant after partial failure | Rho should report offline records, live actions and handoff outcomes separately |
| Baselines and reasoning foundations: GPT-3, Chain-of-Thought, HumanEval | Scaling, in-context reasoning, functional correctness and contamination concerns | Open-ended research quality and multi-participant continuity | Rho must control model version and task exposure so model capability is not mistaken for a Rho effect |

## Literature-derived evaluation lessons

1. **Automatic checks are strongest when the task has an executable or structured ground truth.** WebShop uses attribute matching, InterCode uses execution and state changes, SWE-bench and USACO use tests, and WebArena uses functional task checks. These metrics are precise for their task unit but do not cover every research judgement.
2. **Process evidence is valuable when the task is long or interactive.** InterCode reports turns and non-admissible actions. SWE-bench reports retrieval and patch application. Tree of Attacks reports target queries. ReAct and WebAgent inspect trajectories and failure modes.
3. **Human and expert checks are needed for open-ended quality.** WebGPT uses pairwise human preferences and references. ChemCrow combines LLM and expert assessment and shows that GPT-4 can fail as an evaluator. DevBench reports gaps between LLM-as-a-Judge and human majority labels.
4. **Offline scores can diverge from live behavior.** SeeAct reports different offline and online success rates. WebAgent and WebShop use real websites or sim-to-real transfer with extra conditions. Rho must record the environment and observation boundary for every result.
5. **A benchmark result is not a claim about a framework's practical value.** The papers isolate a task, a unit, a comparator and an evaluator. Rho needs the same discipline for continuity, comprehension and scientific work quality.

## 哪些问题已有研究覆盖

| 已有能力 | 代表工作 | Rho 要多检验的一步 |
| --- | --- | --- |
| 多步分析与产物依赖 | BixBench3、OmicsBench | 保持既有结果相同，交换当前决定。能否跨参与者落实改变？ |
| 状态更新、回滚与故障恢复 | LongDS-Bench、VerioBench | 从同一故障状态接手，区分正确诊断、实际恢复与结论修订 |
| 验证结论、共同修改计划和分析 | Veriscope、Cocoa | 控制信息量与编辑权限，检验下一次交接是否仍遵循修订 |
| 计算血缘和过期状态 | Galaxy / Orbit、NBSafety | 文件没有更新、研究用途已经改变时，是否仍选对证据？ |
| 图形与数据的对应 | Figures as Interfaces | 在排序和版本变化后，引用能否定位到原实体，减少误改？ |

检索主题、链接和原文位置见[来源记录](source-ledger.md)。这些工作足以排除将多轮任务、跨产物链接或共享编辑本身作为首创依据。定向比较没有穷尽先前工作。

## 候选贡献及可证伪条件

第一项贡献是[可复用的任务与评分方法](../docs/REVISABILITY-BENCHMARK.md)。若交换情境后同一结论仍可通过，任务无法检验决定是否生效。第二项是受控检验版本绑定能否减少接手错误。若等量文本和最新交接记录已经足够，或者益处只来自额外提醒，需收窄对绑定机制的主张。

[基础案例](https://github.com/YuLab-SMU/Rho/blob/main/docs/records/BASE-R-EPISODE.md)由自动化操作者完成，保留了修订前后的资源。它只支持这一条操作路径。既有[文献重分析](https://github.com/YuLab-SMU/Rho/blob/main/docs/records/LITERATURE-REPRO-EPISODE.md)揭示了口径差异，无法仅凭与原文数字不同判定分析错误。

[主张台账](claim-register.csv)将系统定位、研究者接手和领域结果分开登记。接手者可能正确执行了错误决定，也可能算对数字却给不出当前证据。只有按[两阶段协议](evaluation-map.md)分别观察，才能判断哪些主张成立。
