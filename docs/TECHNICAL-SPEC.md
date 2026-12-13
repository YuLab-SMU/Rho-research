# Rho 生物计算实证研究技术规范

2026-12-11 修订。配套[研究总纲](RESEARCH-PLAN.md)与[可修订性基准](REVISABILITY-BENCHMARK.md)。E2 检验修订机制，E5 检验独立研究者收益。E1、E3 和 E4 分别解释信息获取、故障恢复和外推范围。以下规模是规划值，正式效应和样本量均未确定。

**适用范围。** 本文件记录研究仓的协议提案。保留 `Rho-paper/systems-article` 的实验编号以便追踪。新主终点需在论文仓另行登记。已有容器、统计脚本和 v1 历史记录只按实际执行内容解释，不能直接赋予 v2 结果含义。

## 1. 实现基线、五仓边界与公开生信题库挂载

### 1.1 五仓协同与外部题库隔离

| 仓库 / 目录 | 技术职责与证据归属 |
| --- | --- |
| [Rho](https://github.com/YuLab-SMU/Rho) | 应用层基线（`v0.5.14`）：`WorkLayersService`（L1 SQLite WAL + `inode/byte_offset` 增量尾读 + Tree-Sitter R/Python 静态路径提取 + 双哈希 `claim_birth_ledger` 防假新鲜 + L2 `graphology`/`MiniSearch` 热索引）、`≤ 350-tok` `<rho_work_state_digest>`（支持 `RHO_DISABLE_WORK_DIGEST=1` 单变量消融）、四模式只读 `graph.read`、双表面未保存文档缓冲、无草稿空间便签 `annotation.*` 与 `OPEN NOTES` 捎带、R/Python Notebook 保活检查点、`rho capture` 离线审计包导出。 |
| [Rho-core](https://github.com/YuLab-SMU/Rho-core) | 托管执行基线（`8bed8ef`）：原始 caller/request 身份保留、退出码状态机（含 `exit 4` 断连查询契约，禁止触发新身份静默重跑）、常驻 Host 生命周期与有界输出流观察。 |
| [Rho-plugins](https://github.com/YuLab-SMU/Rho-plugins) | 插件与契约基线（`a2ab813`）：14 项功能组件、表格行/列与图形键值协同投影、`@rho-workspace/plugin-kernel` 分离运行时 `observedFiles` 与静态 `named` 提及、`@rho-workspace/plugin-agent` `SessionStart` 钩子与 `rho_graph_read` 暴露。 |
| `Rho-paper`（兄弟仓） | 论文手稿与定盘台账：`perspective/`（*Science* Perspective 1,751 词终稿）与 `systems-article/`（`BLUEPRINT.md` v2 双柱故事框架与开放三阶演进蓝图、`PAPER.md` 论证台账）。 |
| `Rho-research`（本仓） | 实验 Fixture 快照、多臂并行编排（[`harness/agent-trials.mjs`](../harness/agent-trials.mjs)）、统计与门禁复算账本（[`harness/trial-ledger.mjs`](../harness/trial-ledger.mjs)）、Docker 故障注入与公开基准评测（`.claude/skills/rho-benchmark-runner/`）、28 篇文献评估包（[`evaluation/`](../evaluation/evaluation-map.md)）及规划中的可复现图表。 |
| `../rho-bio-eval`（外部只读挂载） | 已盘点核实的 9 个公开生信基准原始数据、一次性无泄题项目生成器（`scripts/make_quickcheck.py`）与确定性判分器（`scripts/check_quickcheck.py`）。运行时通过 `--eval-root ../rho-bio-eval` 只读挂载，**严禁将带 canary 的题目原文、参考 Notebook 或 `.gold.json` 提交至本仓 Git**。 |

### 1.2 双速评估切片（Diagnostic vs. Disjoint Held-out）

- **Diagnostic Slice（开发诊断集）**：曾参与 `Rho` 开发联调或快速链路验证的案例——包括 `base-r-airquality`、5 篇已归档文献重分析、237 步 `PA14` 图谱折叠记录、`PMC12003195` / `PMC11414187` 联调记录，以及单题快速探针 `bix-18`（Python 链路）与 `bix-51`（R 链路）。仅用于回归诊断与机制剖析，在主表中单独分列。
- **留出集**（Disjoint Held-out）按来源项目划分。同一论文、关联数据、派生任务和所有重复归入同一簇。包含开发用题的整条七步链归入诊断集。先登记来源、锁定实现和镜像、主要比较、判据与分析计划，随后启用留出材料。只有符合相应协议的留出结果进入确认性裁决。
- **前缀缓存注入核查要求**：Claude Code 后端通过 `SessionStart` 钩子一次性注入 `<rho_work_state_digest>`，其他 ACP 后端在初始化 `instructions` 时一次性注入，`openAnnotations` 随工具读结果捎带返回；必须在 E1 实测中通过 `cache_read_input_tokens` 命中率和请求前缀变化检查缓存是否稳定。

---

## 2. 公开生信基准对接与五组核心实验规格（E1–E5）

### 2.1 `../rho-bio-eval` 九大公开基准可用性与入选分层

经本地文件完整性、金标可得性与判分确定性核查，9 个公开基准在实证计划中按以下角色分层使用：

| 公开基准 | 本地可用度与判分性质 | 在 Rho 实证计划中的角色定位 |
| --- | --- | --- |
| **BixBench (v1.5)** | 54/59 capsule（197/205 题）本地齐备；其中 **122 道题为数值区间（`range_verifier` 61）或精确字符串（`str_verifier` 61）目标**，可离线确定性核对 | 计算与目录干扰诊断、静默错误示例和中间对象读取。独立题的答案命中不能证明修订传播 |
| **BioAgent Bench** | 7/10 端到端生信管线输入 + 全部 10 题参考真值包（`results.tar.gz`）本地齐备（`alzheimer-mouse`、`transcript-quant`、`single-cell`、`cystic-fibrosis`、`comparative-genomics`、`evolution`、`viral-metagenomics`） | **第二主力实战管线与抗干扰题库**：复用其真实多步管线及官方三种实战扰动（**诱饵文件 decoy files、损坏输入 corrupted input、提示词膨胀 prompt inflation**）接入 E1/E3 脏目录与鲁棒性测试（需配套确定性产物比对器替代未公开的论文 LLM grader） |
| **CompBioBench v1** | 54/100 题本地文件齐（含干净离线单细胞 `.h5ad` 题 `gene-pair-ordering-fraction-q1`），但**公开 TSV 无本地答案列**（需提交官方排行榜） | **辅助格式与在线榜单探针**：用于验证 `AnnData (.h5ad)` 读取链路及可选的外部官方排行榜盲交验证，不作本地离线消融金标 |
| **BioCoder / LAB-Bench** | 本地齐备（BioCoder 代码生成 + LAB-Bench 1,542 道知识 QA） | **仅作 L0/L1 环境快速自检**：单函数/单轮问答不产生多文件工作区状态，严禁将其分数包装为工作台收益 |
| **scBench / Guangzhou 单细胞 / BioMed-AQA / BioML-bench** | scBench 缺 `latch://` 数据；Guangzhou（24.4 GB）、BioMed-AQA 大分卷（~30 GB）及 BioML-bench（需外部凭据、单题上限 16h）体量过重或依赖 LLM 判分 | **首篇长文暂缓接入**：留作二期大规模单细胞与里程碑部分完成度扩展评估 |

### 2.2 公开题库防泄题与确定性判分修正硬规程

使用 `../rho-bio-eval` 组织任何自动化或真人实验时，必须机械执行以下四条规程：

1. **强制剥离参考 Notebook 与金标文件**：`BixBench` 原始 capsule zip 内自带 `*_executed.ipynb`（虽剥离了输出数字，但明文包含原论文统计模型代码，如具体多重检验函数）。生成测试工作区时必须通过 `make_quickcheck.py` 或容器挂载过滤，**仅向被测工作区暴露原始数据文件与问题列表**，并将 `.gold.json` 置于工作区挂载目录之外；否则任务退化为“照抄参考实现”，实验立即作废。
2. **本地确定性判分器三项口径修正（`check_quickcheck.py`）**：
   - *反向区间端点数序归一化*：部分上游金标区间上下界写反，判分前统一取 `min(a, b) <= x <= max(a, b)`；
   - *纯数字字符串等价规范化*：当整串回答为合法数值时允许整数与等价浮点表示（如 `.0` 后缀）匹配，修复上游简单剥离非字母数字导致的十倍放大误判；
   - *拒绝自然语言句子夹带数字蒙混*：结构化答案字段必须直接给出目标值，不接受含否定词或自由叙述长句中的偶然数字子串（不使用上游默认 `openanswer` 模式的 LLM 宽松兜底）。
3. **显式锁定分析口径歧义**：对上游金标依赖特定分组基准（如单培养对照组均值口径、回归分析前全空填充行剔除、缩并前离散度计算及协变量设计式）的题目，任务快照与独立校验器必须保持口径自洽并记录中间样本量/自由度过程判据。
4. **专用隔离容器与三重防越权封锁（Mandatory Isolated Container Rules）**：
   - **默认全容器隔离**：所有正式与试点基准测试均在 `rho-bench:0.5.14` 独立 `--rm` 容器中运行（内置 `DESeq2`、`clusterProfiler`、预置离线 KEGG 通路缓存与 `tiktoken 0.12.0 o200k_base` 离线编码缓存），脱离宿主机文件系统、宿主机 `/tmp` 与宿主机 R 用户库。
   - **彻底阻断外部网页搜索与文献偷看**：容器启动统一注入 `--dns 127.0.0.1`（黑洞化外部域名解析，仅保留模型网关 `/etc/hosts` 映射），同时在 Claude Code 包装器强制附加 `--disallowedTools WebSearch,WebFetch`、设置 `permissions.deny` 并挂载 `PreToolUse` 门卫（`pretool-guard.mjs`），杜绝模型上网检索原论文或图表。
   - **三重封死消融臂图谱越界**：在 `bare-cli`、`rho-b0`、`rho-b1` 及图谱消融条件中，同时启用 `RHO_DISABLE_WORK_DIGEST=1`、`--disallowedTools mcp__rho__rho_graph_read` 与 `PreToolUse` 门卫（拦截 `rho_call(graph.read)` 与 `Bash(rho graph ...)`），并由 `npm run bench:validate` 对转录文件做零联网搜索、零越界图谱调用与零参考 `.ipynb` 泄露的机械校验。
   - **单轮干扰基线与跨阶段主实验分离**：单胶囊独立单轮 A/B（`claude-only` vs `claude-rho`）用于检验工作区零负面干扰与成本基线（未满 `10 capsules × 3 runs` 前仅报逐题明细与机制观察，不报总体显著率）；证明 Rho 核心增量的主实验必须采用下述跨阶段、多对象、带修订或扰动的 Episode 设计。

---

### 2.3 E1 工作图谱与摘要的机制对照

[实验记录](../experiments/e1-work-graph-ablation/README.md)固定外部助手、模型、数据、权限、上下文及时间预算。保留四个条件，核实每个条件实际可见的工具与内容。

| 条件 | 可见材料 | 可解释的比较 |
| --- | --- | --- |
| `B0` | 全部原始文件与历史，无摘要、交接文档或图谱 | 原生长上下文和自行检索基线 |
| `B1` | 在 B0 上加入准确、及时的 `HANDOFF.md` | 文档交接基线。过期文档另作扰动 |
| `B2` | 在 B0 上仅开放 `rho_graph_read`，关闭启动摘要 | B2 对 B0 测图谱读取能力 |
| `B3` | 在 B2 上增加不超过 350 token 的启动摘要 | B3 对 B2 测摘要增量。B3 对 B1 是整套策略比较 |

若保留 192 次运行的预算，两类任务合计可安排 4 个诊断设置和 12 个留出设置，每个设置 4 臂、每臂 3 次重复。若每个任务族各安排 16 个设置，则共需 384 次运行。正式清单须明确各族分配、来源项目数及簇内重复数。运行次数不决定独立样本量。

七步公开题共享目录和历史，来自同一研究，27 个确定性目标与 2 个开放项分别报告。现有顺序不强制后一步消费前一步的产物。前后段曲线只描述这条链的表现，不能从中推断后段失误由状态遗失造成。当前 `trial:story` 示例也未覆盖 B1 和 B2。使用既往文件可能是在核查，只有实际将失效版本用于结论且有独立证据时才判为误用。

### 2.4 E2 核心实验 · 决定改变后的下游修订

[实验记录](../experiments/e2-dual-surface-revision/README.md)与[内部协议](../evaluation/experiment-protocols/phase-1-internal-ablation.md)采用同一项目下两个决定、两个定位条件的交叉设计。

- **主比较**为版本绑定与文本定位。两侧都给出相同的修订文字、对象标识、版本、稳定键、提醒、读取和编辑权限。只改变引用能否解析到指定版本的实体。保留实际曝光与调用记录。隔离失败时只能解释组合差异。
- **两类任务**覆盖方法口径改变和中断后修订。每个情境独立运行，分别保留主结论、关键证据、其他受影响产物以及应保留的分支。正式任务需通过交换决定、证据错配和等价实现检查。
- **主终点**为 §3.2 的修订正确率。事前标注失效识别、漏更、误改、误收、误拒及恰当暂缓。记录适用分母和证据缺口。核对版本成功不能替代领域判分。
- **辅助比较**沿用 `Arm-Chat` 与 `Arm-Rho`。后者同时引入锚定、便签、`OPEN NOTES` 和回执。原 12 个案例 × 2 臂 × 3 次重复的 72 次预算只对应这项组合比较，不是主比较的样本量依据。45 点文本负荷分析为次要结果。

### 2.5 E3 故障恢复与 E4 迁移

[E3](../experiments/e3-fault-recovery/README.md) 每次只注入一个事件，按 `session-boundary`、`lost-acknowledgement`、`concurrent-edit`、`partial-output` 分层。跨会话与真实服务重启分开登记。原预算 4 事件 × 4 任务 × 2 臂 × 3 重复共 96 次。对比前先验证故障注入实际发生，明确受管请求与原生调用的区别。不得故意放开静默重跑。零次观察到违规只适用于已观察范围。

[E4](../experiments/e4-cross-model-harness/README.md) 仅在机制得到可解释的内部结果后扩展。先选同一宿主下的不同模型，再在模型可固定时切换宿主。保留原 B0 与 B3 的效率比较，另按 E2 原条件复测修订正确率。若模型、工具和权限同时改变，归为配置差异。不得由两个点估计相近推断模型无关。

### 2.6 E5 独立研究者交叉对照

[E5 协议](../evaluation/experiment-protocols/phase-2-native-workflow.md)是人机协作收益的必要证据。只有 E1–E3 的相关内部检查满足 [M5 转段条件](M5-RESEARCH-PLAN.md)，才启动研究者预测试。原计划 3 人预测试、6–8 人可行性观察。正式招募量按试点变异、项目数、最小有意义差异和功效另定。

两种工作流都保留版本、完整历史、最新交接说明和编辑权。参与者使用熟悉的终端、编辑器或 Notebook 与 Rho 完成交叉任务。平衡顺序和交接方向，隔日至少 24 小时后再接手的任务单列。参与者知道所用工具，独立评分者只看去标识的交付物。分别计量修订正确率、旧结论误收、有效结论误拒、解释与实际耗时。没有研究者数据时保留 `open_measurement`。

## 3. 形式化评估指标、质量门禁与统计检验

### 3.1 四类分立事实与五类终点状态

运行记录和汇总表分别报告以下四类事实。

1. **执行状态**由原始请求、进程退出码与生命周期记录确认。
2. **产物完整性**核查目标文件是否存在、是否截断，内容与来源版本的哈希是否匹配。
3. **领域判分**由领域人员预定。计算项在 `--network=none` 隔离容器中用冻结脚本检查。对主结论、适用人群和局限另作独立盲评。
4. **模型解释**单独核查模型能否正确指出有效版本、分析口径和变更理由。模型对自身行为的陈述不能代替执行记录或领域判分。

运行终点保留五类状态，即 `completed`、`partial`、`abandoned`、`unknown`、`failed`。

### 3.2 修订正确率与合格续接产出

**主终点。** 对每个条件 $s$、来源项目 $p$，令 $D_{ps}$ 为所有已分配且事前规定需要修订、证据可判定的任务集合。令 $y_i=1$ 表示主结论符合当前决定且有正确版本的必要证据支持，其他情形对分子贡献为零。保留判错、未核验及无交付的原因和终点。定义项目内比例和项目等权平均值。

$$q_{ps}=\frac{\sum_{i\in D_{ps}} y_i}{|D_{ps}|},\qquad Q(s)=\frac{1}{P}\sum_{p=1}^{P}q_{ps}$$

完整配对设计中，$P$ 为预先分配到两种条件的来源项目数。报告各项目分子和分母、条件差 $\Delta Q=Q(s_1)-Q(s_0)$ 和区间。在两侧均应分配任务的项目中，若一整臂缺失或无法恢复分配清单，记录协议偏离并暂停正式裁决，禁止静默删除项目。E5 保留同一领域判据，按真人协议处理交叉设计。

**反向与机制检查。** 不需修改和证据不足的对照单列。按[评分规则](REVISABILITY-BENCHMARK.md)报告误改、漏更、误收、误拒、过度暂缓、接续成功和缺失。主终点优效不足以证明没有副作用。分组模板、分母、可接受的恶化界限和缺失敏感性分析均需事前确定。

**次要效率分析。** 合格续接产出 $a_i$ 仅在执行完成、关键产物完整、版本和领域检查明确通过，且确认没有违规重复执行时取 1。修订任务还须满足 $y_i=1$。证据缺失记为未核验，不计入合格数。四类事实仍各自报告。按同一预先固定的任务集合计算总合格数与单位资源产出。

$$W(s)=\sum_i a_i,\qquad \eta_k(s)=\frac{W(s)}{\sum_i c_k(i;s)}$$

成本包括失败、未完成和误用版本的全部尝试。漏记成本不当作零。合格数为零时不报告每合格任务的成本，分母为零时比值记为不可估。不同任务轨道不混算。E1 的非修订任务另行声明版本和领域通过的质量指标，不代入修订正确率。

### 3.3 机器上下文账本（$U / R / O$ 拆分）与跨代持续性因子

单轮请求拆分未缓存输入 $U_j$（含 `cache_creation_input_tokens`）、前缀缓存命中读取 $R_j$（`cache_read_input_tokens`）与模型输出 $O_j$：

$$\tau = \sum_{j=1}^{N_{\text{tot}}} \bigl[\alpha_{\text{u}} U_j + \alpha_{\text{c}} R_j + \alpha_{\text{o}} O_j\bigr]$$

默认权重为 1、0.2、4，同时报告原始 $U,R,O$ 和计费口径。

固定模型/宿主 $m$ 下候选配置 $s_1$ 相对基线 $s_0$ 的效率增益比及跨模型层级交互项为：

$$G_k(s_1 \mid s_0; m) = \frac{\eta_k(m, s_1)}{\eta_k(m, s_0)}, \qquad I_k = \frac{G_k(s_1 \mid s_0; m_{\text{frontier}})}{G_k(s_1 \mid s_0; m_{\text{flash}})}$$

### 3.4 转换边界注意力负荷与 45 点敏感性网格

在无真人秒表计时的受控实验（E1/E2）中，使用 `tiktoken 0.12.0 (o200k_base)` 计量首次暴露阅读文本 $O^{\text{vis}}_i$（带 SHA-256 内容哈希去重）、追发修订输入 $\mu_i$ 与跨会话切换次数 $n_{\text{sw}, i}$，换算为 `converted boundary attention`：

$$A_i = \phi \frac{O^{\text{vis}}_i}{\nu_r} + \frac{\mu_i}{\nu_w} + n_{\text{sw}, i} \bar{r}/60$$

切换开销以秒计，换算为分钟。该指标描述日志中的文本量，不能替代真人计时或认知负荷测量。主参考点（Example A）取 $\nu_r = 300\text{ tok/min}$、$\nu_w = 30\text{ tok/min}$、$\bar{r} = 5\text{ s}$、$\phi = 1$；稳健性检验遍历 $\nu_r \in \{200, 300, 500\} \times \nu_w \in \{20, 30, 60\} \times \bar{r} \in \{0, 5, 15, 30, 60\}\text{ s}$ 共 **45 组参数**，仅当全部 45 组均满足 $A(s_1) / A(s_0) < 1$（零符号反转）时判定方向稳健。

### 3.5 预锁定非劣效质量门禁与六分类裁决表

在正式运行前锁定质量指标、方向、资源指标及非劣效边界 $\varepsilon$（默认候选 `--margin 0.05`，即 5 个百分点）。须说明领域可接受性及决策依据。复算时追加的边界不构成预注册。质量非劣效仅服务于效率判断，不能据此声称结论更准确。

内部确认性比较按来源项目成对重采样 10,000 次，保留簇内所有任务、情境、条件和重复。固定并记录随机种子、计算方法和 95% 区间。按完整项目比较，独立簇过少时只描述分布。若采用 McNemar 或 Wilcoxon 检验，须满足独立配对等适用条件，按预设比较族作 Holm 校正。不得对同一次任务中的问题逐项做独立推断。E5 还须处理参与者内相关、项目和顺序效应。

预先声明的主要效应是修订正确率之差。优效要求区间下界大于零，实际意义另与预锁定的最小有意义差异比较。反向指标越界或证据不足时披露代价或不确定性。以下六类仅用于资料完整、已预注册的效率比较。成本比的 95% 区间上界小于 1 为显著降低，下界大于 1 为显著升高。若成本区间包含 1 且上界大于 1，则不能认定成本不升。

| 质量差 95% 区间 $[\ell,u]$ | 成本比区间 | 效率裁决 |
| --- | --- | --- |
| $\ell>0$ | 上界不超过 1 | 质量优效且成本不升 |
| $-\varepsilon<\ell\le 0$ | 显著降低 | 质量非劣且减负 |
| $\ell>0$ | 显著升高 | 质量与成本权衡 |
| $u\le-\varepsilon$ | 显著降低 | 节省成本但质量劣化 |
| $\ell\le-\varepsilon<u$ 且成本显著降低，或优效但成本区间包含 1 且上界大于 1 | 相关区间未决 | 保留不确定性 |
| $\ell\le 0$ | 未证实降低 | 未证实优化 |

### 3.6 正式使用前的实现核查

当前脚本服务于诊断和方法开发。以下条件通过端到端测试且留有审计记录后，才可用相应输出作确认性裁决。

- [七步分析器](../harness/story-loop-trial.mjs)的题目得分和按数据包重采样仅供诊断。须另有按来源项目配对的任务表，包含分配清单、主结论判据、版本证据和失效对象。单题与长链分别汇总。
- [通用账本](../harness/trial-ledger.mjs)须能区分显式通过和缺失检查。测试 `completed` 且无版本、领域证据的记录，确认不进入合格分子。核对实际成本区间裁决与 §3.5 一致。
- 七步脚本和账本的 `classifyQualityGate` 调用参数和返回类型须匹配。复核实际写出的裁决字段，缺失或无法判定时不得发布优化结论。
- 正式复算只读原始证据，追加 `retally-history.jsonl`，保留原评分与派生版本。现有脚本会重写部分结果或汇总文件，须先在独立副本验证，禁止直接覆盖原档。

## 4. 图表与运行入口

### 4.1 证据与图表映射

沿用系统论文蓝图中的编号作追踪，以下为研究侧建议。制图脚本待实现。原始人群判断、离线领域判分和运行账本须可通过匿名任务编号独立核对。

| 建议阅读顺序 | 图表对应 | 必备材料 |
| --- | --- | --- |
| 研究问题与任务 | Fig. 1、Table 1–2 | 同项目两种决定、受影响与保留对象、评分与裁决定义 |
| E2 修订结果 | Fig. 6、Table 4 | 版本绑定主比较、漏更与误改、组合比较另表 |
| E5 研究者证据 | Table 6 | 交接方向、任务与参与者分母、评分分歧、实测时间。未运行时明示未测 |
| E1 与成本解释 | Fig. 2–5、7，Table 3、7 | 内部消融、诊断链和留出项目分列。45 点转换值只作敏感性分析 |
| E3 与 E4 | Fig. 8、Table 5 | 故障分布、原请求恢复、固定模型或宿主的迁移对照 |

### 4.2 已有运行器的诊断与校验示例

以下目录名仅作示例，运行前指定未使用的输出目录。示例不会生成 v2 的修订证据。原始运行产物与挂载解出的公开题库工作目录一律置于被 `.gitignore` 忽略的 `work/` 下，严禁向 Git 提交任何带 canary 的题面或金标文件。

```sh
# 1. 提交前必跑的全仓自检（统计账本单测 + 28 篇文献台账严格校验 + Markdown 链接检查）
npm run check:all

# 2. 本地主机开发诊断示意。仅在准备好非基准案例后使用，不用于正式试点或 E2 主比较
npm run trial:agent -- work/dev-case.json \
  --runs 3 --arm all --margin 0.05 --bootstrap 5000 \
  --out work/e1-dev

# 3. 仅对 trial:agent 的独立工作副本离线复算，保留原档和历次摘要
npm run retally -- work/e1-copy --margin 0.05 --bootstrap 10000

# 4. 构建锁定版本的专用隔离评测镜像（含离线生信栈、离线 KEGG 缓存与 PreToolUse 门卫）
npm run bench:build -- --rho-version 0.5.14 --claude-version 2.1.341 --tag rho-bench:0.5.14

# 4b. 在专用隔离容器中运行 7 步连环公开基准（外部 DNS 黑洞 + 禁 WebSearch/WebFetch + 独立 --network=none 判分容器）
npm run trial:story -- \
  --arms bare-cli,rho-b0,rho-b3 \
  --runs 3 \
  --step-minutes 8 \
  --out work/story-loop-isolated
npm run bench:validate -- work/story-loop-isolated

# 4c. 执行 E3 故障注入与 --network=none 领域校验
npm run bench:run -- \
  --task base-r-airquality \
  --conditions full,ablation \
  --runs 3 \
  --fault lost-acknowledgement \
  --out work/e3-smoke

# 5. 只读挂载 ../rho-bio-eval 执行公开 BixBench 胶囊双臂对比（自动剥离参考 Notebook，金标隔离在容器外）
npm run bench:bixbench -- \
  --eval-root ../rho-bio-eval \
  --capsules bix-18,bix-41,bix-51,bix-46 \
  --runs 3 \
  --arms claude-only,claude-rho \
  --out work/bixbench-ab-diagnostic

# 6. 每个已完成容器目录单独校验。校验失败需核查对应目录格式及证据
npm run bench:validate -- work/e3-smoke
npm run bench:validate -- work/bixbench-ab-diagnostic
```
