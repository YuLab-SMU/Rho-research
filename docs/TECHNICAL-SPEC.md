# Rho 生物计算实证研究技术规范（实验协议、统计指标与工程手册）

> **职责说明**：本文档与 [《Rho 生物计算研究计划总纲（自然语言版）》](RESEARCH-PLAN.md) 配套使用，专门承载工程实现锚点、外部公开生信基准（`../rho-bio-eval`）对接规程、受控实验对照臂代号、形式化统计方程、非劣效质量门禁规则以及评测 Harness 标准命令。实证论文主稿（`../Rho-paper/systems-article/`）中的所有定量结论与图表均须严格遵守本规范。

---

## 1. 实现基线、五仓边界与公开生信题库挂载

### 1.1 五仓协同与外部题库隔离

| 仓库 / 目录 | 技术职责与证据归属 |
| --- | --- |
| [Rho](https://github.com/YuLab-SMU/Rho) | 应用层基线（`v0.5.14`）：`WorkLayersService`（L1 SQLite WAL + `inode/byte_offset` 增量尾读 + Tree-Sitter R/Python 静态路径提取 + 双哈希 `claim_birth_ledger` 防假新鲜 + L2 `graphology`/`MiniSearch` 热索引）、`≤ 350-tok` `<rho_work_state_digest>`（支持 `RHO_DISABLE_WORK_DIGEST=1` 单变量消融）、四模式只读 `graph.read`、双表面未保存文档缓冲、无草稿空间便签 `annotation.*` 与 `OPEN NOTES` 捎带、R/Python Notebook 保活检查点、`rho capture` 离线审计包导出。 |
| [Rho-core](https://github.com/YuLab-SMU/Rho-core) | 托管执行基线（`8bed8ef`）：原始 caller/request 身份保留、退出码状态机（含 `exit 4` 断连查询契约，禁止触发新身份静默重跑）、常驻 Host 生命周期与有界输出流观察。 |
| [Rho-plugins](https://github.com/YuLab-SMU/Rho-plugins) | 插件与契约基线（`a2ab813`）：14 项功能组件、表格行/列与图形键值协同投影、`@rho-workspace/plugin-kernel` 分离运行时 `observedFiles` 与静态 `named` 提及、`@rho-workspace/plugin-agent` `SessionStart` 钩子与 `rho_graph_read` 暴露。 |
| `Rho-paper`（兄弟仓） | 论文手稿与定盘台账：`perspective/`（*Science* Perspective 1,751 词终稿）与 `systems-article/`（`PAPER.md` 论证台账、`BLUEPRINT.md` 9 章 8 图 7 表施工蓝图）。 |
| `Rho-research`（本仓） | 实验 Fixture 快照、多臂并行编排（[`harness/agent-trials.mjs`](../harness/agent-trials.mjs)）、统计与门禁复算账本（[`harness/trial-ledger.mjs`](../harness/trial-ledger.mjs)）、Docker 故障注入与公开基准评测（`.claude/skills/rho-benchmark-runner/`）、28 篇文献评估包（[`evaluation/`](../evaluation/evaluation-map.md)）及确定性绘图脚本。 |
| `../rho-bio-eval`（外部只读挂载） | 已盘点核实的 9 个公开生信基准原始数据、一次性无泄题项目生成器（`scripts/make_quickcheck.py`）与确定性判分器（`scripts/check_quickcheck.py`）。运行时通过 `--eval-root ../rho-bio-eval` 只读挂载，**严禁将带 canary 的题目原文、参考 Notebook 或 `.gold.json` 提交至本仓 Git**。 |

### 1.2 双速评估切片（Diagnostic vs. Disjoint Held-out）

- **Diagnostic Slice（开发诊断集）**：曾参与 `Rho` 开发联调或快速链路验证的案例——包括 `base-r-airquality`、5 篇已归档文献重分析、237 步 `PA14` 图谱折叠记录、`PMC12003195` / `PMC11414187` 联调记录，以及单题快速探针 `bix-18`（Python 链路）与 `bix-51`（R 链路）。仅用于回归诊断与机制剖析，在主表中单独分列。
- **Disjoint Held-out Suite（冻结构建留出盲测集）**：在锁定 `Rho` 与评测容器镜像版本后启用的盲测生信任务集（由 `../rho-bio-eval` 筛选出的多步/中间对象/抗干扰公开真题及未参与系统调优的真实组学演化案例组成）。论文正式优效/非劣效裁决仅依据 Held-out 结果。
- **前缀缓存注入核查要求**：Claude Code 后端通过 `SessionStart` 钩子一次性注入 `<rho_work_state_digest>`，其他 ACP 后端在初始化 `instructions` 时一次性注入，`openAnnotations` 随工具读结果捎带返回；必须在 E1 实测中通过 `cache_read_input_tokens` 命中率定量核验无逐轮前缀缓存击穿。

---

## 2. 公开生信基准对接与五组核心实验规格（E1–E5）

### 2.1 `../rho-bio-eval` 九大公开基准可用性与入选分层

经本地文件完整性、金标可得性与判分确定性核查，9 个公开基准在实证计划中按以下角色分层使用：

| 公开基准 | 本地可用度与判分性质 | 在 Rho 实证计划中的角色定位 |
| --- | --- | --- |
| **BixBench (v1.5)** | 54/59 capsule（197/205 题）本地齐备；其中 **122 道题为数值区间（`range_verifier` 61）或精确字符串（`str_verifier` 61）目标**，可离线确定性核对 | **第一主力公开题库**：支撑①单轮无负面干扰基线（A/B 轨道 1）、②同论文 7 连拍跨阶段课题接力（E1）、③统计与脏数据静默暗雷审阅纠偏（E2/E5）、④R `DESeqResults` `.rds` 中间对象连续追问（E1/E4） |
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
4. **单轮干扰基线与跨阶段主实验分离**：单胶囊独立单轮 A/B（`claude-only` vs `claude-rho`）用于检验**工作区零负面干扰与成本基线**（未满 `10 capsules × 3 runs` 前仅报逐题明细与机制观察，不报总体显著率）；证明 Rho 核心增量的主实验必须采用下述跨阶段、多对象、带修订或扰动的 Episode 设计。

---

### 2.3 E1：分层工作图谱四臂配对分块消融（含公开基准 7 连拍课题接力）

- **目录**：[`experiments/e1-work-graph-ablation/`](../experiments/e1-work-graph-ablation/README.md)
- **隔离变量与四臂定义**（锁死同一模型、外部 Harness、生信数据、提示词与 `turn_limit`）：
  - `B0`（裸长上下文基线）：无 `HANDOFF.md`、无 `<rho_work_state_digest>`、禁用 `rho_graph_read`，允许外部 Agent 在原生大窗口下自由检索工作区全部文件与历史记录（最强可证伪基线）。
  - `B1`（静态交接文档基线）：提供 `HANDOFF.md`（覆盖参数/条件演进后文档局部过期的真实场景），禁用工作图谱与启动摘要。
  - `B2`（纯拉取图谱臂）：设置 `RHO_DISABLE_WORK_DIGEST=1`，仅暴露四模式只读 `rho_graph_read`。
  - `B3`（完整渐进披露臂）：`≤ 350-tok` 启动摘要推送 + `rho_graph_read` 渐进拉取。
- **生信任务构造（结合公开基准连环真题与组学演化）**：
  - **公开基准连环课题接力（7 连拍闭环套件）**：复用 `BixBench` 中源自同一篇铜绿假单胞菌群体感应论文的 7 个递进 capsule（`bix-18` 表型基线 → `bix-41` 共培养多重比较 → `bix-54` 响应面比例建模 → `bix-13` 转录组原始计数差异表达 → `bix-46` `DESeqResults` `.rds` 对象靶基因提取与注释合并 → `bix-32` 多突变株同向通路富集 → `bix-26` 铁限制新培养基条件对比重算；共 29 问，其中 **27 问具离线确定性数值/字符串金标**），在同一持久项目目录内跨会话累积前序产物与对象推进，直接测量中后段（第 4–7 拍）在多 `.rds`/CSV 并存下的**版本/对象识别率与确定性金标命中率**。
  - **两类标准任务族全量配对规模**：族 A（结果变化与方法溯源）+ 族 B（中断、诱饵旧文件或过期分支消歧续接），2 任务族 ×（4 Diagnostic + 12 Disjoint Held-out）× 4 臂 × 3 重复 = **192 runs**。

### 2.4 E2：双表面原位锚定修订 vs. 纯对话传话（含静默统计/脏数据暗雷纠偏）

- **目录**：[`experiments/e2-dual-surface-revision/`](../experiments/e2-dual-surface-revision/README.md)
- **对照臂**：
  - `Arm-Chat`：仅通过自然语言聊天描述目标数据表、列名、过滤/统计检验修订意图及需同步更新的下游图表。
  - `Arm-Rho`：利用表格行/列稳定键值锚定 + 无草稿空间便签（`annotation.create`）+ 工具读取结果自动捎带 `OPEN NOTES` + `agent:*` 自动回执。
- **生信任务覆盖（12 任务 × 2 臂 × 3 重复 = 72 runs）**：
  - 涵盖公开真题中已实测证实的典型**静默暗雷修正**（如 `bix-41` 从普通成对检验纠正为 Dunnett 对照多重校正、`bix-51` 剔除 Excel 末尾全空填充行并区分单变量与多变量回归模型、`bix-46` 识别上游注释表拼写错误列名 `Gene.synonyns` 造成的静默合并缺失）以及转录组/单细胞筛选阈值调整后下游火山图、热图与汇总表的一致性重算。
- **核心检验**：目标列/模型指代错配率、修订后公开金标/下游一致性通过率、内容哈希去重首次暴露文本 $O^{\text{vis}}_i$、追发修订输入 $\mu_i$ 及 **45 点参数敏感性网格**零符号反转检验。

### 2.5 E3 & E4：故障/脏环境抗压矩阵与跨模型/跨宿主迁移矩阵

- **E3（四类故障注入 + 诱饵扰动恢复，[`experiments/e3-fault-recovery/`](../experiments/e3-fault-recovery/README.md)）**：
  - 注入四类单事件运行故障：`session-boundary`、`lost-acknowledgement`（`Rho-core` `exit 4` 断连未知契约）、`concurrent-edit`（写冲突拒写）、`partial-output`（截断 CSV/陈旧产物），并在任务快照中结合 `BioAgent Bench` 风格的诱饵旧文件与残损输入检查（4 故障 × 4 任务 × 2 臂 × 3 重复 = **96 runs**）。
  - 核心指标：违规静默重跑率 `dup_exec`、`partial` / `unknown` 诚实保留率、零伪造完成率、`--network=none` 容器领域校验通过率与恢复成功率。
- **E4（跨模型层级 × 跨宿主 + R/Python 双栖对象持续性，[`experiments/e4-cross-model-harness/`](../experiments/e4-cross-model-harness/README.md)）**：
  - 在 E1 的 **12 个 Disjoint Held-out 核心生信任务**（含 R `DESeqResults` `.rds` 中间对象与 Python 分析任务）上交叉运行 `B0` vs `B3`：**模型轴**（Flash 轻量档 vs. Frontier 旗舰档）× **宿主轴**（Claude Code vs. Codex vs. `dsh-rho`）。
  - 依据效率增益比 $G_k$ 与跨代交互项 $I_k$ 归类为 `Persists`、`Model-independent` 或 `Absorbed`；同时附报公开 `BixBench` 单胶囊双臂（`claude-only` vs `claude-rho`）基线对照表。

### 2.6 E5：独立生信研究者对照与证据冷审协议（Stage 2 / 顶刊冲刺）

- **协议依据**：[`evaluation/experiment-protocols/phase-2-native-workflow.md`](../evaluation/experiment-protocols/phase-2-native-workflow.md) 及 `../rho-bio-eval/docs/RHO-MEASUREMENT.md` 轨道 2（审阅可判定性与假接受率设计）。
- **启动门禁**：仅在 E1–E3 内部受控实验证实机制可隔离且主指标跨任务族同向复现后启动；未完成前在论文 Table 6 严格登记为 `Open Measurement`。
- **受试者与交叉设计**：招募 **6–8 名**非开发团队的外部生物信息学研究者（先做 3 人 pilot），采用**被试内双任务顺序平衡设计**（`Native Workflow`：终端 scrollback + RStudio/Jupyter/编辑器文件 vs. `Rho Workspace`：保留图谱、表格/图绑定与执行证据，含放置 $\ge 1$ 天后的**冷审/冷接手**场景）。
- **双重客观考核任务**：
  1. **审阅判读与假接受拦截**：不告知受试者隐藏金标，面对含静默方法/口径偏差（如错误多重检验、空行未洗、静默丢基因或批次混杂）的分析状态，要求给出“被证据支持 / 不被支持 / 无法判断”三选一裁决并指出具体代码或数据行证据，直接对标金标统计**判决正确率、假接受率（False Acceptance Rate）与判读耗时（time-to-verdict）**；
  2. **原位纠偏与续接交卷**：识别前人变更理由、修复植入混杂并完成下一步计算，由独立双盲 Rubric 与断网领域校验器分别评分。

---

## 3. 形式化评估指标、质量门禁与统计检验

### 3.1 四类分立事实与五类终点状态

所有运行记录与汇总表必须分立报告四类事实，严禁压成单一总分：
1. **执行完成事实（Execution Completion）**：进程退出码与生命周期状态；
2. **产物完整性（Artifact Integrity）**：目标文件存在性、非截断字节校验与双哈希新鲜度；
3. **领域拥有者科学校验（Domain-Owned Check）**：在 `--network=none` 隔离容器中运行冻结校验脚本或 `check_quickcheck.py` 确定性金标比对；
4. **过程与解释准确度（Process & Provenance Accuracy）**：当前有效版本/对象识别 $v(x;s)$、必答过程判据（如过滤后有效样本量 $n$、模型公式口径）与变更理由还原度。

运行终点严格保留五类独立状态：`completed`、`partial`、`abandoned`、`unknown`、`failed`。

### 3.2 合格续接产出与套件总量比效率（Ratio-of-Totals）

对任务集 $\mathcal{X}$ 中每个生信 Episode $x$，令 $v(x; s) \in \{0, 1\}$ 为有效版本/中间对象识别正确性，$d(x; s) \in \{0, 1\}$ 为公开确定性金标或领域校验通过性，$r_{\text{dup}}(x; s) \in \{0, 1\}$ 为是否发生违规静默重复执行，定义二元合格产出 $a(x; s)$ 与套件总合格数 $W(s)$：

$$a(x; s) = v(x; s) \cdot d(x; s) \cdot \mathbb{1}[r_{\text{dup}}(x; s) = 0], \qquad W(s) = \sum_{x \in \mathcal{X}} a(x; s)$$

对目标资源 $k$（加权机器 Token $\tau$、重建探索工具调用数 $N_{\text{recon}}$、或转换边界注意力分钟 $A$），套件总量比效率定义为：

$$\eta_k(s) = \frac{W(s)}{\sum_{x \in \mathcal{X}} c_k(x; s)}$$

> **惩罚原则**：算错生信金标、误读诱饵旧文件或违规重跑的运行对分子 $W(s)$ 贡献为 `0`，但其消耗的成本 $c_k(x; s)$ 全额计入分母。

### 3.3 机器上下文账本（$U / R / O$ 拆分）与跨代持续性因子

单轮请求拆分未缓存输入 $U_j$（含 `cache_creation_input_tokens`）、前缀缓存命中读取 $R_j$（`cache_read_input_tokens`）与模型输出 $O_j$：

$$\tau = \sum_{j=1}^{N_{\text{tot}}} \bigl[\alpha_{\text{u}} U_j + \alpha_{\text{c}} R_j + \alpha_{\text{o}} O_j\bigr] \qquad (\text{默认权重 }\alpha_{\text{u}}=1,\ \alpha_{\text{c}}=0.2,\ \alpha_{\text{o}}=4\text{，主表同时报告原始 }U, R, O)$$

固定模型/宿主 $m$ 下候选配置 $s_1$ 相对基线 $s_0$ 的效率增益比及跨模型层级交互项为：

$$G_k(s_1 \mid s_0; m) = \frac{\eta_k(m, s_1)}{\eta_k(m, s_0)}, \qquad I_k = \frac{G_k(s_1 \mid s_0; m_{\text{frontier}})}{G_k(s_1 \mid s_0; m_{\text{flash}})}$$

### 3.4 转换边界注意力负荷与 45 点敏感性网格

在无真人秒表计时的受控实验（E1/E2）中，使用 `tiktoken 0.12.0 (o200k_base)` 计量首次暴露阅读文本 $O^{\text{vis}}_i$（带 SHA-256 内容哈希去重）、追发修订输入 $\mu_i$ 与跨会话切换次数 $n_{\text{sw}, i}$，换算为 `converted boundary attention`：

$$A_i = \phi \frac{O^{\text{vis}}_i}{\nu_r} + \frac{\mu_i}{\nu_w} + n_{\text{sw}, i} \bar{r}$$

主参考点（Example A）取 $\nu_r = 300\text{ tok/min}$、$\nu_w = 30\text{ tok/min}$、$\bar{r} = 5\text{ s}$、$\phi = 1$；稳健性检验遍历 $\nu_r \in \{200, 300, 500\} \times \nu_w \in \{20, 30, 60\} \times \bar{r} \in \{0, 5, 15, 30, 60\}\text{ s}$ 共 **45 组参数**，仅当全部 45 组均满足 $A(s_1) / A(s_0) < 1$（零符号反转）时判定方向稳健。

### 3.5 预锁定非劣效质量门禁与六分类裁决表

所有正式消融运行前必须预锁定非劣效边界 $\varepsilon$（默认 `--margin 0.05`），采用 **10,000 次配对任务簇 Bootstrap** 计算质量差 $\widehat{\Delta Q} = Q(s_1) - Q(s_0)$ 的 95% 置信区间 $[\ell, u]$，二值配对结果辅以 McNemar 检验，连续过程指标采用配对 Wilcoxon 符号秩检验（Holm-Bonferroni 校正）：

| 质量差 $\widehat{\Delta Q}$ 95% CI $[\ell, u]$ | 目标资源成本 $C_k$（$\tau, N_{\text{recon}}, A$） | 正式统计裁决 |
| --- | --- | --- |
| $\ell > 0$（显著优效：算对更多生信真题） | 不升高（$\le$ 基线） | **有效优化（优效）** |
| $-\varepsilon < \ell \le 0$（满足非劣效门禁） | 显著降低 | **有效优化（非劣效减负）** |
| $\ell > 0$（显著优效：算对更多生信真题） | 显著升高 | **质量提升-成本权衡**（分列报告准确率净增益与额外开销） |
| $u \le -\varepsilon$（触犯劣效红线） | 显著降低 | **成本-质量退化**（门禁否决，非有效优化） |
| $\ell \le -\varepsilon < u$（跨越边界）或未预锁定 $\varepsilon$ | 降低 | **门禁未决**（需补样本或仅作探索性区间报告） |
| $\ell \le 0$ | 不降低 | **非优化（持平或退化）** |

---

## 4. 论文图表映射与标准执行命令

### 4.1 主图与主表确定性数据源映射（对齐 `systems-article/BLUEPRINT.md`）

所有图表均由 [`experiments/figures/`](../experiments/figures/) 下的确定性脚本直接从 `--retally` 归档产物生成矢量 SVG + 300 DPI PDF/PNG：

| 图表编号 | 内容概要 | 绑定实验与归档源 |
| --- | --- | --- |
| **Fig. 1** | (a) Rho 三层共享工作状态架构与生信质量门禁；(b) Held-out 套件（含公开连环生信真题）跨 `B0–B3` 的合格产出率 vs. $\tau/W$ 前沿图 | 架构定义 + **E1** Held-out 账本 |
| **Fig. 2** | `B0` 历史滚雪球（$O(gN^2)$）、`B1` 静态文档持有税与过期分叉、`B3` 冻结前缀 + 渐进下钻的上下文账单与连环课题逐拍准确率曲线 | 理论分解 + **E1** 7 连拍实测抽样 |
| **Fig. 3** | `WorkLayersService` 五层折叠与 `observed`/`named`/`reported` 证据边同源投影架构（附真实组学与 `.rds` 对象节点折叠统计） | `Rho v0.5.14` + 组学 Episode 统计 |
| **Fig. 4** | 同一生信恢复/消歧任务在 `B0–B3` 中位数运行中的逐请求动作色块时间线条带对比图 | **E1** 归档 `result.json` 与转录 |
| **Fig. 5** | 四臂消融双栏森林图：(a) 版本命中与公开金标校验 $\Delta Q$（含 $-\varepsilon$ 门禁线）；(b) $N_{\text{recon}}$、$\tau$、$U$ 压缩比 | **E1** Diagnostic / Held-out 分列账本 |
| **Fig. 6** | 双表面协同状态机与静默暗雷/多组学局部筛选修订下 `Arm-Chat` vs `Arm-Rho` 的人机往返序列对比 | **E2** 轨迹 + `PMC12003195` 案例 |
| **Fig. 7** | 转换边界负荷比值与 **45 点参数敏感性网格**区间条形图 | **E2** + **E1** 边界日志 |
| **Fig. 8** | 双速评估闭环示意与 **E4** 跨模型层级（Flash vs 旗舰）/ 跨宿主 / R-Python 双栖任务增益比 $G_{\text{tok}}$ 矩阵 | **E4** 交叉运行账本 |
| **Table 1–2** | 三类连续性损耗定义表；非劣效质量门禁（$\varepsilon = 0.05$）六分类裁决规则表 | 本规范 §3.2–3.5 |
| **Table 3–5** | **E1** 主结果全表（含 7 连拍分段命中率）；**E2** 暗雷纠偏与 45 点敏感性表；**E3** 故障/诱饵抗压与 **E4** 持续性分类表 | **E1–E4** `retally` 归档汇总 |
| **Table 6–7** | 证据成熟度分层与 **E5** 外部生信学者判读/假接受率实测（或开放测量）台账；跨层工程权衡与必报配对指标表 | 多组学走查 + **E5** + 过程指标 |

### 4.2 标准运行、公开基准挂载、离线复算与合规校验命令

原始运行产物与挂载解出的公开题库工作目录一律置于被 `.gitignore` 忽略的 `work/` 下，严禁向 Git 提交任何带 canary 的题面或金标文件。

```sh
# 1. 提交前必跑的全仓自检（统计账本单测 + 28 篇文献台账严格校验 + Markdown 链接检查）
npm run check:all

# 2. 运行 E1/E2/E4 多臂并行 Agent 实验（运行前预锁定 --margin 0.05）
npm run trial:agent -- experiments/e1-work-graph-ablation/<case.json> \
  --runs 3 --arm all --margin 0.05 --bootstrap 5000 \
  --out work/e1-<tag>

# 3. 零 Agent 离线复算已归档运行目录（只读追加至 retally-history.jsonl，绝不覆写历史）
npm run retally -- work/e1-<tag> --margin 0.05 --bootstrap 10000

# 4. 构建锁定版本的隔离评测镜像并执行 E3 故障注入与 --network=none 领域校验
npm run bench:build -- --rho-version 0.5.14 --claude-version 2.1.337 --tag rho-bench:0.5.14
npm run bench:run -- \
  --task <biosci-task-id> \
  --conditions full,ablation \
  --runs 3 \
  --fault lost-acknowledgement \
  --out work/e3-<tag>

# 5. 只读挂载 ../rho-bio-eval 执行公开 BixBench 胶囊双臂对比（自动剥离参考 Notebook，金标隔离在容器外）
npm run bench:bixbench -- \
  --eval-root ../rho-bio-eval \
  --capsules bix-18,bix-41,bix-51,bix-46 \
  --runs 3 \
  --arms claude-only,claude-rho \
  --out work/bixbench-ab-pilot

# 6. 审计运行目录的 8 项证据完备性、模型锁定、断网领域校验与零密钥/宿主机路径/canary 泄露
npm run bench:validate -- work/e3-<tag>
```
