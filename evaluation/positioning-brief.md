# Rho positioning brief

2026-12-13 修订（融合 2025–2026 顶刊 Bio-AI 智能体、6 份 Nature 系列公开审稿档案及轨迹理解/视觉 Harness 最新文献）。原有 28 篇文献用于奠定基础评估纪律，两批一手补充材料用于锁定与最新近邻工作的精确边界。以下为可证伪的研究定位。

## Target reader & primary value hierarchy

面向**计算生物学/生物信息学方法学读者**（*Nature Methods* / *Nature Computational Science* / *Genome Biology*）与**人机协同研究工作台（HCI / Systems）读者**。

**核心价值层级校准（拒绝“省 10% Token 的工程外挂”叙事）**：
在开放经验生物医学研究中，单次运行十余美元的 API 算力并非核心瓶颈，**脚本以退出码 0 跑通但底层队列口径漂移、图形视觉失真（如聚类热图行标错位或离群点裁切）、同名冲突表误选或断连静默重跑导致科学结论失真**才是致命风险。因此，本研究始终以**科学修订正确率、静默错误拦截率、无关有效分支零破坏率与研究者双向接续准确度**为**第一主终点（Primary Endpoints）**；机器加权 Token（$\tau$）、墙钟耗时与 45 点转换边界注意力仅作为**次要可行性约束与工作区复杂度选型边界（Secondary Feasibility & Scope Boundaries）**。

## Problem

复现旧分析（Reproducibility）和根据新科学决定修订分析（Revisability），是两个可以分别失败的任务。真实组学与生物医学分析跨越数天与多个会话，交织着统计图形、高维结果表、R/Python 内存拟合模型、多步工作流与口头方法学取舍。传统“磁盘死文件 + 线性聊天框”将丰富的科学产物单向扁平化：一旦团队中途推翻队列纳入规则、新入场临床分层表、或遭遇进程断连，接手的研究者或新会话 Agent 极易落入“代码顺利跑完，主图与结论却仍在沿用旧分母或错位标签”的静默失效。

现有 28 篇基础文献覆盖了五种经典评估传统：

| Literature cluster | What it measures well | What remains outside its main unit | Rho relation |
| --- | --- | --- | --- |
| Executable benchmarks: Jericho, TextWorld, ALFWorld, WebShop, InterCode, SWE-bench, USACO, DevBench, WebArena, World of Bits, MiniWoB++, BabyAI | Task success, reward, execution result, generalization, sample efficiency and reproducibility of an environment | Whether another person can understand and continue the work, and how purpose and evidence survive a handoff | Rho reuses explicit episode units and deterministic `--network=none` domain checks while testing cross-decision continuity |
| Agent mechanisms: CALM, ReAct, Reflexion, FireAct, Tree of Thoughts, CoALA, RecMind, Tree of Attacks | Candidate generation, reasoning, memory, search, feedback, tool use and query cost | Long-running project state and live scientific artifacts shared symmetrically between people and external harnesses | Rho is a harness-agnostic shared state and rich-artifact layer around native agents, not a new reasoning policy |
| Human or expert evaluation: WebGPT, USACO tutoring, ChemCrow, DevBench design review | Human preference, tutoring effects, expert judgement, references and domain assessment | Persistent ownership, cross-session reconstruction, planted silent-error interception, and bidirectional continuation | Rho pairs automated domain verifiers with blinded dual-rater human error-audit and bidirectional revision trials (`E5`) |
| Real-world or online validation: WebShop transfer, WebAgent, SeeAct, Pix2Act | Differences between simulated, offline and live environments; grounding and action execution | How a live work state is handed to a new participant after partial failure or cohort shift | Rho reports controlled container ablations, CONSORT-accounted public multi-omics audits (`E6`), and live human sessions separately |
| Baselines and reasoning foundations: GPT-3, Chain-of-Thought, HumanEval | Scaling, in-context reasoning, functional correctness and contamination concerns | Open-ended research validity and capabilities that do not vanish as text context windows scale to 1M+ tokens | Rho isolates model capability and targets rich visual/structural grounding and epistemic scope invariants that raw long context cannot absorb |

## 哪些问题已有最新研究覆盖（2025–2026 近邻精确切割）

| 已有能力维度 | 最新代表工作（均已核查一手全文） | 既有工作的明确边界 | Rho 要多检验的关键一步 |
| --- | --- | --- | --- |
| **长程运行后的分支轨迹与多视图理解** | **Atlas**（`arXiv:2610.30548`, AI2/UW 2026） | 仅面向**运行结束后的事后理解（post-run sensemaking）**；产物不支持原位批注，未打通从节点原位修订并驱动重算的闭环（§8.2 p. 17） | 将事后只读轨迹推进为**运行中人机对称读写的活状态**，支持原位实体锚定修订与下游续跑 |
| **轮次间假设转向与 checkpoint 审计智能体** | **DiscoveryAgent**（`arXiv:2611.21950`, Stanford 2026）、**OpenScientist**（*Nat. Med.* 2026） | 均为**封闭自研多智能体循环**，通过轮次边界自然语言对话选假设或事后查日志；不旁挂日常原生 Harness（Claude Code/Codex），无图元/主键表/内存模型原位交互 | 旁挂任意原生 Harness，测试**同一数据快照下局部决定翻转**能否精准落实到目标图元/表行且零破坏无关分支 |
| **多步生信基准与单会话工作流恢复** | **BixBench3**、**OmicsBench**、**VerioBench**（`arXiv:2612.03627`） | 衡量单智能体在预设任务或单会话故障下的完成率；小体量参数表（如 7 KB CSV）易被 1M 上下文暴力 `cat` 饱和打平 | 引入事前 `α ↔ β` 交换防伪与 `noop`/`defer` 控制，并推进至 **300+ 产物重型组学 DAG（如 `epigen`）** 标定复杂度临界点 |
| **计算血缘、文件时间戳与笔记本过期检测** | **Snakemake / Nextflow**、**Galaxy**、**NBSafety**、**PROV-DM** | 仅按执行前静态规则或文件字节/单元格运行顺序判过期；无法识别“中间表字节未变但新分层临床表已入场”的科学适用域失效 | 严格正交分离**字节新鲜度（`stale`）**与**未入血缘队列覆盖适用域（`SCOPE:` / 知识边界）** |
| **文档内协同规划与图形代码单向映射** | **Cocoa**（CHI '26）、**Veriscope**、**Figures as Interfaces**、**VISTA**（`arXiv:2610.02200`） | *Cocoa* 限 25 分钟线性文档；*Veriscope* 仅事后向后查错；*VISTA* 证明纯文本线性化丢失视觉几何结构但限于通用游戏环境 | 构建生信**五类富产物双向活表面 + 自动视觉失真诊断 + `Agent Visual Lens`**，受控检验视觉/结构静默错误拦截率（`E2-Visual`） |
| **Harness 内部 Token 与前缀缓存工程** | **MiniMax Code**（`arXiv:2612.13801`, 2026） | 优化单编码 Harness 内部工具搜索与单线程总管隔绝（`Bunny`），人类不原位共编科学数据与图形 | 跨 Harness 对称共享状态层；吸纳其非劣效门禁与缓存纪律，同时诚实标定短任务固定维护底噪与模型风格异质性 |

检索主题、页码定位与审稿档案启示见[来源记录](source-ledger.md)。**命名区隔红线**：本系统统一称 **`Rho`**（或 `Rho workspace` / `Rho shared work-state layer`，包名 `@rho-workspace/rho`），与 *Nature Biotechnology* 2026 年发表的 RNA 三维结构设计虚拟科学家 **`RhoAgent`**（Huang et al., `10.1038/s41587-026-03362-3`）领域与架构完全无关；本仓及所有论文**严禁出现 `"Rho agent"` 混称**。

## 四条可迁移的科学/方法学遗产（Mary Shaw 自检准则）

遵循软件工程与方法学研究的黄金自检——**“假设 Rho 这款软件明天被下一代 IDE 内置功能替代，这篇研究留下的哪条知识仍值得同行长期引用？”**——本研究将全部工程实现收敛为四条可独立证伪、可跨系统迁移的方法学贡献：

1. **计算可修订性（Computational Revisability）形式化与事前置换防伪基准规程**：区分向后复现与向前修订，建立同一字节快照下 `Decision α ↔ β` 交付物交叉互拒 + `noop`（零多余破坏）+ `defer`（缺证据诚实暂缓）的通用评测协议（[`REVISABILITY-BENCHMARK.md`](../docs/REVISABILITY-BENCHMARK.md)）。
2. **双轴有效性定律——字节新鲜度 $\perp$ 科学队列/知识适用域（Byte Freshness vs. Epistemic Scope Applicability）**：从实证上证明内容哈希未变（`stale: false`）不等于科学上可继续复用；当新分层元数据或越界输入到达时，历史记忆反而诱发“假新鲜复用”，必须将未入血缘输入与工具适用域边界作为正交机械信号暴露（呼应 Cai & Madan Babu 2026 知识边界理论与 *OpenScientist* SEABIRD 案例教训）。
3. **富科学产物双向活表面对“文本线性化静默错误盲区”的突破（`E2-Visual`）**：证明在聚类热图行标错位、坐标轴裁切隐藏离群值、排序表索引漂移与多面板图元指代修订中，纯文本代码读取与单次静态截图存在结构性漏检（即便在 1M+ 文本上下文下亦不消失），唯有主键/版本绑定的双向活表面与视觉完整性层注记能实现可靠拦截。
4. **共享工作状态层的“固定维护底噪 vs. 工作区复杂度相变定律”与模型推理风格耦合**：定量刻画在单次 `cat` 可全览的微任务/短管线（如 5 文件 `E3` 与 7 KB 参数表的 `VerioBench`）上共享状态表现为固定前缀与记账税，而在跨越多步组学长链与高熵大表/重型 DAG 阈值后翻转为准确率与效率净收益，并如实揭示重推理模型（Opus）的双重复核吸收效应与强制配对护栏指标。

[主张台账](claim-register.csv)与[评估总图](evaluation-map.md)将系统行为（Layer 1）、研究者双向审错与接续（Layer 2 / `E5`）及领域科学工作质量（Layer 3 / 离线校验器 + `E6` 公开组学 CONSORT 透明审计）严格分账管理。
