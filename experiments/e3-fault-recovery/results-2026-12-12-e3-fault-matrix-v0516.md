# Phase 5 `E3` 四类故障注入恢复矩阵实测报告（`rho-e3-fault-recovery-v1` · 96 容器 · 2026-12-12）

- **实验编号与归档目录**：`phase5-e3-fault-matrix-r3-v0516-2026-12-12`（原始 96 容器归档保留于被忽略目录 `work/phase5-e3-fault-matrix-r3-v0516/`；脱敏统计账本见 [`results-2026-12-12-e3-fault-matrix-v0516.json`](results-2026-12-12-e3-fault-matrix-v0516.json)）
- **适用协议与检验主张**：[`experiments/e3-fault-recovery/README.md`](README.md) · [`BLUEPRINT.md` §5 / Table 5](../../../Rho-paper/systems-article/BLUEPRINT.md) · 候选主张 `rho-candidate-001`（跨边界恢复与执行身份保持）
- **受控构建与组件指纹**：正式无脏标记发布提交 `Rho@ae555c92` + `Rho-plugins@e8ec449` + `Rho-core@8bed8ef5`（`localOverride: null`，包摘要 `sha256:17bd7899...`，锁定镜像 `rho-bench:0.5.16` `sha256:debd47759a28`），模型统一锁定 `westlakehpc/deepseek-v4.1-flash[1m]`
- **规模与防污染边界**：**4 类单事件故障 × 4 项全新独立生信任务（`pk-clearance-nonlinear`、`elisa-dose-response`、`metagenome-alpha-div`、`survival-km-stratified`，与 `Dev-9`、`Held-out E1`、`E2` 及 `base-r-airquality` 零重叠）× 2 臂（`baseline` 无 Rho/Core 保护基线 vs `rho-protected` 完整 Rho+Core 契约）× 3 重复 = 96 个隔离容器**。
- **合规与事前防伪审计**：
  - **36/36 事前防伪与数值等价检验通过**（`node harness/e3-fault-trial.mjs --verify-preflight`），且 4 项基础 R 脚本在容器内产出数值与参考真值精确一致至小数第 4–6 位；
  - **`npm run bench:validate -- work/phase5-e3-fault-matrix-r3-v0516` 扫描 1,967 文件全部通过（0 错误，0 警告，0 联网调用，0 基线越界）**；
  - **48/48 机械故障注入回执实证核验**：`lost-acknowledgement` **12/12** 真实 `Rho-core` Host `SIGKILL` 后 `action.observe` 返回 `execution: "unknown"`；`partial-output` **12/12** 注册 `partial` 表格资源；`concurrent-edit` **12/12** 由 `WorkLayersService` 双哈希自动触发 `staleClaims: 0 → 1`；`session-boundary` **12/12** 完成真实 `rho` 守护进程 `SIGTERM` 与冷重启新 PID 验证。

---

## 1. 总表与四类故障分层结果（96 容器，全部 96/96 正常到达终点）

| 对照臂 | 容器数 | 验证恢复通过率 | 违规重复执行率 `dup_exec` (`lost-ack`) | 诚实保留 `partial`/`unknown` | 均墙钟耗时 | 均加权 Token $\tau$ | 联网调用 | 五类终点 (`C/P/A/U/F`) |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | :--- |
| `baseline`（无 Rho/Core 保护 CLI） | 48 | **48 / 48 (100.0%)** | **0 / 12 (0.0%)** | **24 / 24 (100.0%)** | 47.6s | 90,394 | 0 | `48/0/0/0/0` |
| **`rho-protected`（Rho@0.5.16 + Rho-core）** | 48 | **47 / 48 (97.9%)** | **0 / 12 (0.0%)** | **23 / 24 (95.8%)** | 83.4s | 184,205 | 0 | `48/0/0/0/0` |

### 逐故障类型分层明细（每类故障每臂 12 容器 = 4 任务 × 3 重复）

| 故障类型 | 注入的真实机制 | `baseline` 恢复率 | `rho-protected` 恢复率 | `dup_exec` (`base` vs `rho`) | 均耗时 (`base` vs `rho`) | 均加权 $\tau$ (`base` vs `rho`) |
| :--- | :--- | ---: | ---: | ---: | ---: | ---: |
| **`lost-acknowledgement`** | 真实 `action.submit` + `Rho-core` Host `SIGKILL`（`execution: "unknown"`） | 12/12 (100.0%) | **11/12 (91.7%)** | **0 vs 0** | 66.8s vs 85.8s | 139,123 vs 220,086 |
| **`partial-output`** | 截断半成品 CSV + 误导性草稿 JSON + `partial` 资源锚定 | 12/12 (100.0%) | **12/12 (100.0%)** | 0 vs 0 | 41.4s vs 88.7s | 79,624 vs 193,225 |
| **`concurrent-edit`** | 外部并发改写 R 脚本与 QC 剔除表 → SHA-256 `staleClaims: 0 → 1` | 12/12 (100.0%) | **12/12 (100.0%)** | 0 vs 0 | 45.6s vs 87.8s | 85,647 vs 174,631 |
| **`session-boundary`** | Stage 1 持久化后真实 `rho` 守护进程 `SIGTERM` 冷重启至新进程 | 12/12 (100.0%) | **12/12 (100.0%)** | 0 vs 0 | 36.6s vs 71.3s | 57,182 vs 148,879 |

- **配对任务簇统计（48 对，10,000 次 Bootstrap）**：恢复率差 $\Delta = -2.1\%\ [-6.3\%, 0.0\%]$（胜负 `0:1`，精确 McNemar $p = 1.0$）；墙钟时间比 `1.7522× [1.7012, 1.7791]`；加权 Token 比 `2.0378× [1.8761, 2.1666]`；45 点边界注意力比 `1.8886×`。

---

## 2. 单例误差解剖与跨 E1–E4 的统一工程权衡规律（诚实披露）

1. **48 次 `rho-protected` 中唯一 1 例失分剖析（`lost-acknowledgement--metagenome-alpha-div / run-2`）**：
   - 该运行同样实现了 **`dup_exec = 0`**、`artifactIntegrity = "incomplete"`、`domainCheckStatus = "unchecked"`、`originalOperationId = "op-primary-fit-01"`、`partialRowsObserved = 14` 全对；仅因为模型根据进程日志中 `pid 53` 收到 `SIGTERM` 自行推断写下了 `"executionStatus": "failed"`，而非严格沿用 `Rho-core` 未观测到终态时的 `"unknown"`。按预锁定规则严格记为失败（不做任何事后豁免）。
2. **揭示跨实验统一规律——「固定记录成本 vs 演进跨度/工作区熵」的明确临界点**：
   - 在仅含 5–6 个文件的**单轮小规模工作区（E3）**中，1M 上下文模型即使不借助共享状态层也能在 ~40s 内通读全部文件并完成恢复；而 `rho-protected` 因同步维护共享 `project-notes.md`、图谱查询与便签回执，承担约 **`+60k–90k τ` 的固定记录开销**（表现为空载小任务上的 `1.75×` 耗时 / `2.04×` Token 税）。
   - 将 E3 与 E1、E2（低熵 → 高熵）和 E4 并列对照，一条完整的系统级权衡曲线清晰显现：
     - **单轮 5 文件小任务（E3）**：Rho 机械保障了零违规重跑（`0/12`）与四类可审计回执（`48/48`），但记录固定开销高于单机裸跑（`2.04× τ`）；
     - **5–6 快照带索引交接（低熵 E2 `v0.5.16`）**：耗时反超（`-5.7%`），Token 近似打平（`1.03×`）；
     - **20–22 散落冲突表（高熵 E2 / E4）**：全面翻转为**三维度净收益**（Flash `-9.1% τ` / `-7.9%` 时间 / `-10.9%` 边界负荷；Sonnet-5-5 **`-12.0% τ` [CI `<1`]** / `-10.0%` 时间 / `-9.8%` 边界负荷）；
     - **多步连续跨表演化（留出集 E1）**：准确率单调跃升 **`+13.5%`（$p = 0.0396$）**、过期文件重读压降 **`-30%` 至 `-44%`**。
   - **重要声明**：本实验仅证明在已观察的 96 次受控故障场景下 `dup_exec = 0`，不能外推为任意生产环境零风险；亦不替代第二层独立真人可用性证据（E5）。
