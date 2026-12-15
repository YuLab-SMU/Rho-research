# Source ledger

## Deep-read run

- Corpus root (relative to repository): `../yaoshunyu-phd`
- Inventory manifest: `corpus-manifest.csv`
- Deep-read run: `deep-read-28`
- Retrieved and reviewed: 2026-11-16
- Paper PDFs read: 28
- Per-paper notes: 28
- Notes and supporting PDFs: used for navigation and cross-checking
- Network expansion: deferred at the initial reading. See the targeted reviews below.

## Review method

Each paper was read from the PDF text extraction through its problem, environment, method, evaluation setup, results, ablations and limitations. The matrix records the primary paper as the evidence source and preserves section, page, table or figure locators. Relevant evaluation tables and figures were checked against the extracted pages. `reviewed_with_limitations` records that PDF extraction and task-level reading do not substitute for an independent replication of the paper's experiments.

## Source priority

Paper PDFs support methods, results, evaluation details and limitations. The supplied notes, slides and dissertation retain their documented roles. Rho episodes support bounded observed behavior. Search metadata remains a reading lead until the source is inspected.

## Main synthesis

The initial 28-paper corpus contains strong patterns for executable benchmarks, trajectory/process measures, structured human or expert assessment, and offline/live comparison. It contains little direct evidence about shared work-state continuity between people and Agents. The two waves of targeted primary-source comparisons below (2026-12-11 and 2026-12-13) qualify this candidate gap against the closest 2025–2026 scientific-agent, trajectory-sensemaking, visual-harness, and bio-AI methodology literature, including six open Nature-portfolio peer-review files.

## Provenance status

Every paper row in the baseline matrix has a SHA-256 source record in `corpus-manifest.csv`, a full note in `paper-notes/`, and locators in `paper-matrix.csv`. Claims in `claim-register.csv` point to exact paper IDs, targeted primary sources, or Rho records. Unknown, not-reported and evaluator-limit states remain explicit.

## 可修订性定向比较（第一批 · 2026-12-11）

2026-12-11 核对以下一手全文的相关段落。表中列出检索主题、版本或定位及可以支持的判断。这些补充材料单独登记，不混入原 28 篇深读矩阵。只用于界定相邻工作，不能证明 Rho 的效果或优先权。

| 检索主题 | 一手来源与位置 | 支持的判断 |
| --- | --- | --- |
| BixBench3 artifact dependency graph | [BixBench3 v2](https://arxiv.org/html/2608.25286v2) 图 1、§4.4 | 从研究拆分出的产物有依赖关系，可按产物判分；真实原始组学长链（平均 67 GB、138 产物）存在显著三阶能力悬崖 |
| Multi-turn bioinformatics dependencies | [OmicsBench v1](https://arxiv.org/html/2610.21074v1) §3、§4.4 | 按轮次呈现相依的子任务，暴露擅自过度输出、篡改统计阈值与替换流程等生信特有静默失效 |
| Data analysis state rollback | [LongDS-Bench v1](https://arxiv.org/html/2605.30434v1) §2–3 | 多轮分析包含状态修订、恢复与组合 |
| VerioBench decision recovery | [Making Scientific Decisions Explicit v1](https://arxiv.org/html/2612.03627) 摘要与任务定义 | 在固定情境下评价工作流选择和故障恢复（本仓已完成 78 容器外部 Snakemake 实测） |
| Veriscope verification errors | [Veriscope](https://dwe.ng/pdf/veriscope.pdf) §7、表 1 | 人类参与者核对分析依据，识别图表、代码和解释错误 |
| Human-agent co-planning | [Cocoa v1](https://arxiv.org/html/2412.10999v1) §4 / CHI '26 pp. 1–22 | 文档内共同计划和执行，可编辑中间输出，将审阅时间从 54.1% 压至 33.6%（限于 25 分钟文档会话） |
| Galaxy agent provenance notebook | [Verifiable Agentic Science on Public Infrastructure](https://pmc.ncbi.nlm.nih.gov/articles/PMC13733885/) 研究笔记与 Galaxy history 段落 | 结论可与作业及数据记录关联 |
| Notebook stale dependency | [NBSafety](https://smacke.net/papers/nbsafety.pdf) 第 1 页、图 1 | 运行跟踪和静态分析用于识别笔记本的过期状态 |
| Figures as interfaces mapping | [Figures as Interfaces v3](https://arxiv.org/html/2604.08491v3) §3.1、图 2 | 图形可关联代码、数据和交互规则 |

## 2025–2026 前沿科研智能体、轨迹理解与视觉/知识边界一手核查（第二批 · 2026-12-13）

2026-12-13 逐篇全文核对本地 `../learn-paper2agent` 语料库中 2025–2026 年发表/公开的 12 项核心文献及 6 份 Nature 系列公开审稿档案（`MOESM3`）。严格登记已证事实与不能外推的边界，用于校准研究计划与旗舰方法论文结构：

| 邻近系统 / 文献 | 一手来源与精确核查位置 | 已覆盖的能力与方法学启示 | 明确边界（Rho 必须对齐和超越的缺口） |
| --- | --- | --- | --- |
| **Atlas**（长程轨迹事后理解） | Suh, Chang, Zhang, Weld et al., `arXiv:2610.30548v1` [cs.HC] (2026-10-22)，§3–8，Fig. 1, 5, 6, 9，p. 17 §8.2 | 提出 Goal–Decision–Artifact 三层理解框架、显式展示 `pursued / deferred / ruled-out` 分支与理由的轨迹树、6 种协调产物投影，以及 $N=14$ 被试内用户研究（决策透明度 $p=0.0002$，下一步信心 $p=0.0001$） | 作者在 §8.2（p. 17）明确指出：仅面向**运行结束后的事后理解（post-run sensemaking）**，产物不支持原位批注（annotations），尚未打通“从轨迹节点原位修订并继续执行”的闭环，也未覆盖生信数据表主键、活跃内存模型或队列覆盖域核查 |
| **DiscoveryAgent**（科学家转向与 checkpoint 审计智能体） | Queen, Pritchard, Zou et al., `arXiv:2611.21950v1` [cs.AI] (2026-11-16)，§2.2–2.3，§4.7–4.9，Fig. 1, 3，pp. 3–10, 23–30 | 内外双环架构 + 逐查询 checkpoint tree 与 git 版本历史；轮次间 Hypothesis Steering 胜过全自动 `DA-Auto`（ProteinGym 134/217 测定胜出）；固定 Audit Agent 识别篡改主张达 `96.5%` F1，人类审稿实验（$n=4$ vs $4$，1 小时）找回植入错误 `3.50 vs 0.25`（匹配率 `42.4% vs 4.8%`），并抓出第 7 轮测试集下载泄漏回滚至第 5 轮 | 属**封闭自研多智能体循环**（内置 director/brancher），干预集中于轮次边界的自然语言假设选择；不作为旁挂任意原生 Harness（Claude Code/Codex）的对称共享工作状态，亦无图元/数据行/内存模型双向活表面或 `stale ⊥ SCOPE` 双轴有效性 |
| **OpenScientist**（开源气隙临床生信智能体） | Roberts, Bateman, Reese et al., *Nature Medicine* `10.1038/s41591-026-04808-6` (2026-11 接收)，Fig. 1–2，Table 1，p. 9，pp. 14–16 | 维护知识状态 `KSDS` 并支持离线开源权重运行；**Fig. 2 用 CONSORT 图完整披露开发期全部 93 次运行**（2 例用户错误、3 例技术故障、22 例纯文献、66 例完结）；预设盲评人机对照；在 SEABIRD 案例（p. 9）如实解剖阈值错用、PET 子集误推全队列与重复记录伪独立三类静默错误 | 报告生成基于中间摘要而非直连底层数据与引文溯源（作者在 p. 15 明确列为架构局限），纠错依赖研究者在重跑间手工改写提示词与清洗数据，未建立跨表面实体版本绑定 |
| **CellVoyager & 审稿档案** | Alber et al. & Zou, *Nature Methods* 23, 749–759 (2026) + 35 页 `MOESM3` 审稿文件，pp. 4–5, 8, 11 | 构建 76 篇单细胞研究 `CellBench`（含审稿期补入的 26 篇训练截止一年后防泄漏论文），3 个案例在独立数据集复验并由两名独立 PhD 按公开量表盲评报告一致性 | 审稿文件（`MOESM3` p. 8）明确指出其当前实现为初始化后全程无人干预的 autopilot Notebook 生成，尚无实时交互 co-pilot 原位引导；亦启发本仓 E5 必须公开评分量表并配双独立盲评一致性 |
| **Paper2Agent & 审稿档案** | Miao, Pritchard, Zou et al., *Nature* 658, 1272–1279 (2026) + 96 页 `MOESM3` 审稿文件，pp. 1, 7–10 | 将 100 篇论文代码库自动测试封装为 MCP（74/100 成功并系统化分类 26 例失败根因），区分“忠实执行”与“分析有效性”（p. 1278） | Referee #1 三轮持续追问**“如何剥离框架自身贡献与直接操作原仓库的通用编码智能体能力，避免随基座升级失效”**（`MOESM3` pp. 7–10）——直接警示 Rho 必须突破 7 KB 小表饱和区并在文本无法替代的富产物/跨边界维度建立归因 |
| **Biomni & Virtual Biotech** | Huang et al., *Science* `10.1126/science.adz4351` (2026) p. 6；Zhang et al., *Science* 394, `eaeg6779` (2026) pp. 9–10 | 打通多组学分析、实验方案与多部门药物研发协同，以大规模真实生物医学发现锚定系统价值 | 两文均在 Discussion 明确指出：多步组学整合需显式中间结构、轮次间依赖人类引导区分“未测证据空白”与“生物学阴性”，且高通量分析留下未解的溯源与新人训练缺口 |
| **VISTA & ViSkill**（视觉原生 Harness） | Han, Hu, Qiu, Wu, He, `arXiv:2610.02200v1` (2026-10) Fig. 1, 3, 7；Li et al., `arXiv:2610.12403v1` (2026-10) Fig. 1–2 | 实证揭示将空间与视觉状态强行线性化为纯文本会丢失关键几何对应关系；无损视觉记忆与主动局部视口检视工具可在冻结同一模型下大幅提升长程视觉推理准确率与动作效率 | 评测环境为通用视觉交互游戏与网格规划；启发 Rho 必须针对生信图形失真（热图聚类标签错位、坐标裁切、图元指代）开展 `裸文本 CLI vs 静态截图 VLM vs Rho 双向视觉活表面` 的受控消融（`E2-Visual`） |
| **生物基础模型知识边界** | Cai, ..., Madan Babu, *AI for Biologists: The Knowledge Boundaries of Foundation Models in the Age of Agentic Systems* (46 页综述手稿, 2026)，§3 pp. 21–24, §5–6 pp. 33–37 | 指出工具说明通常只写功能不写失效域，导致越界预测被 Agent 当作权威结果静默传播；倡议以五要素机器可读边界声明作为基础模型与 Agent 的接口 | 属综述与规范框架而非工作台实现；从理论上印证了 Rho 将 `Byte Freshness` 与 `Cohort-Scope / Boundary Applicability` 正交分离的方法学普适性 |
| **MiniMax Code**（Harness 效率门禁） | MiniMax Code Team, `arXiv:2612.13801v1` (2026-12-08)，§2, §3.2–3.4, §4.2–4.3, §6.4–6.5, Table 2, 11, 14–16 | 提供总量比效率、预锁定 $\varepsilon = 0.05$ 非劣效质量门禁、前缀字节冻结、45 点转换边界注意力网格与跨模型持续性分类（`Persists` / `Absorbed`） | 属工业界编码效率报告；生信方法学顶刊不能把“节省 10% Token”当作核心科学主张——Rho 必须将**科学有效性与静默错误拦截率置于第一主终点**，而将 $\tau$ 与转换负荷严格定位于次要可行性与选型边界 |
| **RhoAgent（命名区隔红线）** | Huang, ..., Collins, Yu Li, *Nature Biotechnology* `10.1038/s41587-026-03362-3` (2026-09 接收) + 25 页 `MOESM3` | 结合扩散模型 `RDiff` 与湿实验反馈开展 3D 功能 RNA（核酶、荧光适配体、FRET）设计的虚拟科学家系统 | 与本团队 `@rho-workspace/rho` 共享工作状态工作台**完全无关**；为杜绝学术检索与审稿混淆，本仓及所有论文严禁使用 `"Rho agent"` 称呼本系统，统一使用 **`Rho` / `Rho workspace` / `Rho shared work-state layer`** |

## 补充行业立场声明（2026-12-15，非同行评审，不混入 28 篇基线矩阵）

| 来源 | 一手来源与核查位置 | 核查事实与对本仓评估的启示 | 严格边界（不可越界） |
| --- | --- | --- | --- |
| **Preserving human understanding in the age of superintelligence**（`SYS-R31`） | Chen, K. & OpenAI, *OpenAI Safety and Alignment* 立场博客（2026-12-14，官方网页全文，`https://openai.com/index/preserving-human-understanding/`） | 论证即便对齐与效率问题受控，“委托”仍具短期优势并长期滑向“依赖”与判断力侵蚀；区分**验证（verification）与理解（understanding）**（临床试验/蒸汽机为例）；脚注 1 指出认知扩展依赖支持现有认知能力的**工具与界面**；第 1 节公开披露内部正面临模型产出 `verbose, slop writing and artifacts` 加剧评估难度，并呼吁 *tools for research oversight*、多 Agent/测试时算力缩放的个体与整体透明性、发现“输出与自述推理中不显眼的失败”及理解/验证差距基准；第 2 节提出以人类问责作反向激励，要求说明“为何证据支持判断”及 `what would change their minds`（反证条件）；列出局部 vs 整体分布式理解与自动化下专业能力维系等未解问题 | **非同行评审的单一公司立场声明**，无受控实验数据或定量基准；其叙事偏单向“AI 产出→人类监督（oversight）”，不同于 Rho 的人机对称共享工作状态；模型侧弱监督训练、内部可解释性、前沿训练安全案例与 RSI 治理均不在本仓评估范围内 |

Rho 的已归档实现观察引用 [Base-R 记录](https://github.com/YuLab-SMU/Rho/blob/main/docs/records/BASE-R-EPISODE.md)、[重分析记录](https://github.com/YuLab-SMU/Rho/blob/main/docs/records/LITERATURE-REPRO-EPISODE.md)与[分层图谱记录](https://github.com/YuLab-SMU/Rho/blob/main/docs/records/GRAPH-LAYERS-EPISODE.md)；受控隔离容器实证归档于本仓 [`evaluation/run-log.jsonl`](run-log.jsonl) 与 [`experiments/`](../experiments/README.md)。
