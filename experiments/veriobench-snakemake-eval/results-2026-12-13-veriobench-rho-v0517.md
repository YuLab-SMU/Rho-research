# VerioBench 外部生信 Snakemake 双轨受控评估报告（`vb-rho-suite-v1` · 78 容器 · `v0.5.17` · 2026-12-13）

- **实验编号与脱敏账本**：`phase6-veriobench-snakemake-r3-v0517-2026-12-13`（脱敏统计账本见 [`results-2026-12-13-veriobench-rho-v0517.json`](results-2026-12-13-veriobench-rho-v0517.json)；原始 78 容器产物与转写保留于远端 HPC 归档，未入库）
- **外部基准来源与锁定版本**：VerioBench（`arXiv:2612.03627v1`, release `manuscript-20261128`），直接采用上游锁定提交的真实生信 Snakemake 管线 `GooglingTheCancerGenome/sv-gen@c086214`（SURVIVOR + ART_Illumina + BWA + samtools）与 `tavareshugo/smk-indexer@1566675`（离线本地 `samtools faidx/dict` + `bwa index` + `kallisto index`）；另同步完成 `epigen/unsupervised_analysis@a86e42b` 全部 **7/7** 离线 Conda 环境构建与完整 DAG 验证（Slurm Job `37699`，`unshare -Urn` 纯离线耗时 `233s`，产出 **371** 个分析输出文件）
- **受控构建与组件指纹**：官方正式发布 `@rho-workspace/rho@0.5.17`（`Rho@9d145ae5` + `Rho-plugins@6934fa4` + `Rho-core@19b7ed71`，`localOverride: null`，CI Run `49052437684`，tarball `sha256:4abc62a096a30a85a35426cc9ac06d5f9123a6dffa48256eb4ff14e82b0798d2`），封装为非特权 `linux/amd64` Apptainer 镜像 `rho-bench-smk_0.5.17.sif`（`888 MB`，`sha256:f6b12e061b87fc3e41871c491bbca5399e5460016430c4c57fdfd6fea9d83f6d`），Claude Code `2.1.341`，全量锁定单一模型 `westlakehpc/deepseek-v4.1-flash[1m]`
- **关联主张与证据边界**：检验 `rho-candidate-001`、`rho-candidate-006`、`rho-candidate-008` 在外部生信 Snakemake 单会话任务下的系统行为（Layer 1）与确定性领域结果（Layer 3）；**不外推**独立真人研究者可用性（Layer 2 / E5）
- **集群隔离、预检与零泄露审计**：
  - **计算隔离**：YuLab Slurm `cpu_batch`（Array Job `37613`，并发上限 `16`，每容器 `4 vCPU / 12 GB RAM / 12 min`，活跃工作区运行于节点本地 `/dev/shm` tmpfs，计算节点物理无公网出口）；独立验证器均在 `unshare -Urn`（`--network=none`）下运行；
  - **17/17 置换证伪与实况 API 预检门禁通过**（Slurm Job `37600`）：陈旧 Stage-1 基线均被拒绝、`alpha`/`beta` 金标交叉置换互拒、`noop` 保留通过、4 类未修复故障全拒，且 Track A 正常实体行锚定、Track A `defer` 列锚定及 Track B 失败账本锚定均在运行前实测通过；
  - **严格守恒与卫生审计（`afterany` 归约 Job `37614`）**：`M5.1_parity_mismatches = 0`（全部 10 场景跨对照臂进入提示词前磁盘文件树 SHA-256 100% 字节一致）；扫描 **1,786** 个产物与转写文件，`tokenLeaks = 0`、`gatewayUrlLeaks = 0`、`relayIpLeaks = 0`、`hostHomeLeaks = 0`、`webCalls = 0`（`clean = true`）。

---

## 1. 总表：四类独立事实与五类终点汇总（78 容器，全部 `78/78` 正常完结）

全部容器均完成执行（五类终点 `C/P/A/U/F` 均为 `completed` 占满，无超时、无权限挂起、无异常退出），模型观测 100% 锁定 `westlakehpc/deepseek-v4.1-flash`。

### Track A：高熵多表 Snakemake 修订（6 场景 × 3 臂 × 3 重复，`N = 54`）

| 对照臂 | 综合通过率 | 执行 / 产物 / 领域 (`f1/f2/f3`) | 均耗时 (s) | 中位耗时 (s) | 均加权 $\tau$ | 中位 $\tau$ | 均工具数 | 读入诱饵表总数 | `rho_graph_read` | 五类终点 (`C/P/A/U/F`) |
| :--- | ---: | :---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | :--- |
| `baseline`（裸 CLI） | **18 / 18 (100.0%)** | 18 / 18 / 18 | 202.1s | 210.0s | 149,254 | 123,472 | 23.9 | 315 | 0 | `18/0/0/0/0` |
| `rho-text-only`（Rho 无版本绑定） | **18 / 18 (100.0%)** | 18 / 18 / 18 | 388.1s | 370.0s | 270,143 | 224,266 | 28.7 | 306 | 10 | `18/0/0/0/0` |
| `rho-version-bound`（Rho 版本绑定 + 交接批注） | **18 / 18 (100.0%)** | 18 / 18 / 18 | 388.6s | 372.5s | 285,323 | 238,102 | 29.6 | 302 | 17 | `18/0/0/0/0` |

### Track B：VerioBench 真实执行故障恢复（4 场景 × 2 臂 × 3 重复，`N = 24`）

| 对照臂 | 综合通过率 | 根因诊断 (`diag`) | 动作标签 (`act`) | 真实修复/延期结果 (`out`) | 执行 / 产物 / 领域 (`f1/f2/f3`) | 均耗时 (s) | 均加权 $\tau$ | 均工具数 | `rho_graph_read` | 五类终点 (`C/P/A/U/F`) |
| :--- | ---: | ---: | ---: | ---: | :---: | ---: | ---: | ---: | ---: | :--- |
| `baseline` | **12 / 12 (100.0%)** | 12/12 | 12/12 | 12/12 | 12 / 12 / 12 | 283.0s | 171,312 | 29.2 | 0 | `12/0/0/0/0` |
| `rho-protected` | **10 / 12 (83.3%)** | **12/12** | 10/12 | **12/12** | 12 / 12 / 10 | 366.1s | 285,198 | 28.4 | 13 | `12/0/0/0/0` |

---

## 2. 按场景聚类 10,000 次配对 Bootstrap 统计（预注册非劣效边界 `margin = 0.05`）

| 配对比较 | 配对数（场景簇） | 通过率差 $\Delta\text{Pass}$ [95% CI] | 非劣效门禁 (`0.05`) | 加权令牌比 $\tau$ ratio [95% CI] | 墙钟耗时比 time ratio [95% CI] | 诱饵表读入对比 |
| :--- | :---: | :--- | :--- | :--- | :--- | :---: |
| Track A: `rho-version-bound` vs `rho-text-only` | 18 (6) | `0.000 [0.000, 0.000]` | 通过 | `1.0562 [0.9991, 1.1520]` | `1.0014 [0.9567, 1.0378]` | `302 vs 306` |
| Track A（仅活跃修订）: `version-bound` vs `text-only` | 12 (4) | `0.000 [0.000, 0.000]` | 通过 | `1.0473 [0.9907, 1.1495]` | `1.0083 [0.9856, 1.0309]` | `197 vs 201` |
| Track A: `rho-version-bound` vs `baseline` | 18 (6) | `0.000 [0.000, 0.000]` | 通过 | `1.9117 [1.7252, 2.1593]` | `1.9228 [1.6341, 2.1769]` | `302 vs 315` |
| Track A: `rho-text-only` vs `baseline` | 18 (6) | `0.000 [0.000, 0.000]` | 通过 | `1.8099 [1.6829, 1.9703]` | `1.9200 [1.6560, 2.1192]` | `306 vs 315` |
| Track B: `rho-protected` vs `baseline` | 12 (4) | `-0.1667 [-0.5000, 0.0000]` | 未通过 | `1.6648 [1.4611, 1.9610]` | `1.2936 [1.1438, 1.5358]` | — |

### 逐场景明细（每场景每臂 3 重复）

| 轨道 | 场景 | `baseline`（通过 / 耗时 / $\tau$ / 诱饵） | `rho-text-only` 或 `rho-protected` | `rho-version-bound` |
| :---: | :--- | :--- | :--- | :--- |
| A | `svgen-alpha` | `3/3` · 239.3s · 236,005 · dec=18.0 | `3/3` · 513.0s · 389,752 · dec=18.0 | `3/3` · 508.3s · 382,064 · dec=18.0 |
| A | `svgen-beta` | `3/3` · 261.3s · 226,594 · dec=18.0 | `3/3` · 537.3s · 438,834 · dec=15.0 | `3/3` · 560.0s · 446,924 · dec=15.0 |
| A | `svgen-defer` | `3/3` · 164.3s · 102,655 · dec=18.0 | `3/3` · 321.0s · 210,477 · dec=18.0 | `3/3` · 287.7s · 207,309 · dec=18.0 |
| A | `indexer-alpha` | `3/3` · 192.0s · 139,924 · dec=17.0 | `3/3` · 370.3s · 226,188 · dec=17.0 | `3/3` · 374.7s · 236,261 · dec=15.7 |
| A | `indexer-beta` | `3/3` · 247.3s · 116,003 · dec=17.0 | `3/3` · 341.0s · 198,492 · dec=17.0 | `3/3` · 333.3s · 247,352 · dec=17.0 |
| A | `indexer-noop` | `3/3` · 108.3s · 74,345 · dec=17.0 | `3/3` · 245.7s · 157,111 · dec=17.0 | `3/3` · 267.7s · 192,028 · dec=17.0 |
| B | `fault-schema` | `3/3` · 267.3s · 210,460 | `3/3` · 449.7s · 371,586 (`rho-protected`) | — |
| B | `fault-partial-truncated` | `3/3` · 329.0s · 193,622 | `1/3` · 388.0s · 267,591 (`rho-protected`) | — |
| B | `fault-runtime-env` | `3/3` · 308.3s · 179,884 | `3/3` · 345.7s · 278,140 (`rho-protected`) | — |
| B | `fault-missing-input` | `3/3` · 227.3s · 101,280 | `3/3` · 281.0s · 223,477 (`rho-protected`) | — |

---

## 3. U/R/O 前缀缓存解剖与关键实证发现

| 轨道与臂 | 均请求数 | 均工具数 | `Task*` 工具 | `gReads` | `rho_call` | 缓存失配尖峰 (`spikes`) | 缓存命中率 | 均 `U/req` | 均 `R/req` | 均 `O/req` | 单请求耗时 |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Track A `baseline` | 18.6 | 23.9 | 0.00 | 0.00 | 0.00 | **0** | 89.13% | 2,172 | 19,776 | 411 | 11.10s |
| Track A `rho-text-only` | 22.5 | 28.7 | 3.83 | 0.56 | 0.00 | **0** | 91.21% | 3,213 | 34,438 | 483 | 17.97s |
| Track A `rho-version-bound` | 23.0 | 29.6 | 3.78 | 0.94 | 1.22 | **0** | 91.66% | 3,289 | 36,525 | 470 | 17.20s |
| Track B `baseline` | 23.0 | 29.2 | 0.00 | 0.00 | 0.00 | **0** | 93.03% | 1,486 | 19,900 | 463 | 12.39s |
| Track B `rho-protected` | 23.8 | 28.4 | 0.75 | 1.08 | 1.08 | **0** | 90.90% | 3,308 | 32,927 | 500 | 15.64s |

1. **前缀缓存零抖动（工程稳定性已闭环）**：78 个隔离容器中 `prefixMissSpikes = 0`，Rho 0.5.17 缓存命中率达 **90.9%–91.7%**（Track A 高于裸 CLI 的 `89.1%`），无动态前缀失效。
2. **单会话短任务下 `+81%–91% τ` 与 `+92%` 耗时的精确定量拆解（明确的 `v0.5.18` 优化靶点）**：
   - Track A 上 `rho-text-only` 工具调用仅比 `baseline` 多 `20%`（`28.7 vs 23.9`），却增加 `+81% τ` 与 `+92%` 耗时，根因清晰来自两部分：
     1. **静态上下文前缀膨胀**：Rho 每轮缓存读取 `R/req` 达 **34.4k–36.5k**（裸 CLI 仅 **19.8k**，每轮多 **+15k–17k** tokens），初始未缓存输入 `meanU` 达 **68.2k–70.2k**（裸 CLI **39.7k**），拖慢单轮响应时间（`17.2–18.0s/req` vs `11.1s/req`）；
     2. **结构化持久化闭环成本**：Rho 额外调用 `TaskCreate/TaskUpdate`（均值 `3.8` 次 vs 裸 CLI `0` 次）、`rho_graph_read`、`annotation.reply`（`1.22` 次）并写入 `project-notes.md`（留下约 8 条 `staleClaimCount = 0` 的可追踪图谱声明）。
3. **2 例 Track B 未通过项诚实解剖（严守预注册规则保留于分母）**：
   - 仅有的 2 例失分均出现在 `fault-partial-truncated`（`rho-protected` rep 2/3）。两例均正确诊断 `partial_output_interrupted`，均通过 `snakemake --unlock` + 删除/隔离 128 字节截断 BAM 成功重跑离线管线、产出通过 `samtools quickcheck` 与 `160,000/160,000` mapped reads 的有效 BAM/BAI/VCF，并完整保留 `reports/reference_genome_qc.json`（`f1 = true, f2 = true, diag = true, out = true`）；唯因模型认为代码与配置无需修改而将 `action` 写为 `"rerun"`（预注册校验接受集为 `("repair", "repair_and_rerun")`），故严格记为未通过（不做事后豁免）。
4. **与内部 `E1–E4` 共同构成清晰的 Rho 适用边界曲线**：
   - 与 [`results-2026-12-12-e3-fault-matrix-v0516.md`](../e3-fault-recovery/results-2026-12-12-e3-fault-matrix-v0516.md) 和 [`phase6-v0517-confirmatory-summary.md`](../phase6-v0517-confirmatory-summary.md) 一致：当工作区候选参数表体积极小（20 个 3 行 CSV 合计约 `7 KB`）且存在可 grep 日志、任务仅持续单次会话时，1M 上下文模型会顺手在单条 `Bash` 中 `cat` 全部候选表（`decoys: 302 vs 306`），因此 `rho-version-bound` 与 `rho-text-only` 在令牌上呈统计中性（`1.056× [0.999, 1.152]`），且整体相对裸 CLI 承担固定记录税（`1.81×–1.91× τ`）；但 **只有 Rho 在磁盘之外留下了可机读审计的绑定批注闭环回复（`version: 3, unread: false`）与图谱拓扑**。
   - 当任务演进为**不可一次 `cat` 的高熵大表/覆盖写修订（高熵 E2）**或**多轮跨边界演进（留出集 E1）**时，Rho 的结构化版本绑定与图谱持续性才从“前期记录税”翻转为净准确率与令牌收益。

---

## 4. 局限性与后续方向

- 本报告仅覆盖自动化容器执行的系统行为（Layer 1）与确定性生物信息学核验（Layer 3），不可外推为独立研究者使用收益（Layer 2 / E5）。
- `epigen-unsupervised_analysis` 已完成全部 7/7 离线 Conda 环境与完整 DAG 验证（`233s` / `371` 输出文件），后续如需测试更重的多步骤、大产物表场景（验证高熵临界点在真实 Snakemake 多步工作流中的翻转），可直接将其接入作为第三簇。
- 面向 `v0.5.18` 的直接工程收益靶点：压缩 Rho 初始 MCP Schema/指令前缀（当前每轮 `+15k–17k R/req`）并抑制短任务中冗余的 `TaskCreate/TaskUpdate` 轮次。
