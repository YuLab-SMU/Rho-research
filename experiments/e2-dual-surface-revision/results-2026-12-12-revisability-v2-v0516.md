# Phase 5 `E2` 官方 `0.5.16` 版本绑定可修订性全量复测报告（`rho-internal-revisability-v2` · 2026-12-12）

- **实验编号与归档目录**：`phase5-e2-revisability-v2-v0516-2026-12-12`（原始 36 容器归档保留于被忽略目录 `work/phase5-e2-revisability-v2-v0516/`；脱敏统计账本见 [`results-2026-12-12-revisability-v2-v0516.json`](results-2026-12-12-revisability-v2-v0516.json)；Observer 逐容器审计报告见 [`2026-12-12-phase5-e2-revisability-v2-v0516.md`](../../observations/runs/2026-12-12-phase5-e2-revisability-v2-v0516.md)）
- **适用协议与检验主张**：[`rho-internal-revisability-v2`](../../evaluation/experiment-protocols/phase-1-internal-ablation.md) · [`科学分析可修订性基准`](../../docs/REVISABILITY-BENCHMARK.md) · 候选主张 `rho-candidate-006`、`rho-candidate-008`
- **受控构建与组件指纹**：正式无脏标记发布提交 `Rho@ae555c92` + `Rho-plugins@e8ec449` + `Rho-core@8bed8ef5`（`localOverride: null`，包摘要 `sha256:17bd7899...`，锁定镜像 `rho-bench:0.5.16` `sha256:debd47759a28`），模型统一锁定 `westlakehpc/deepseek-v4.1-flash[1m]`
- **合规校验**：`npm run bench:validate -- work/phase5-e2-revisability-v2-v0516` 扫描 **1,146 文件全部通过（0 错误，0 警告，0 联网调用）**；16/16 事前交换决定与伪造防线检验全过；18/18 对 M5.1 条件对等核查零偏差（`mismatches = 0`）。

---

## 1. `v0.5.15` → `v0.5.16` 工程缺陷闭环对照（36 容器全量 Observer 审计）

| 系统健康与交互指标（36 容器全量） | `rho-bench:0.5.15` 基线 | `rho-bench:0.5.16` 实测 | 变化与缺陷闭环结论 |
| :--- | ---: | ---: | :--- |
| **`RHO-DEF-001` MCP 报错数（`version-bound`）** | `7` 次（41 次 MCP 调用） | **`0` 次**（22 次调用，零 `index`/`resolve`） | **已清零（-100%）** |
| **`RHO-DEF-005` 中途 `ToolSearch` / `PrefixMissSpikes`** | `8` 次（5 容器） | **`0` 次**（0/36 容器） | **已清零（-100%）** |
| **`RHO-DEF-002` 便签截断 / 缺相对路径与版本绑定** | `36` 次（18/18 均在 72 字符截断且缺路径/版本） | `alpha`/`beta`/`noop` **`0` 截断**；`defer` 600 字符触达 350-tok 预算上限（路径与 `res=<id>@<ver>` 100% 完整） | **路径与版本绑定 100% 修复** |
| **`RHO-DEF-008` 内部 `.rho/` 抓取次数** | `42+` 次 | **`3` 次**（2/36 容器，`-93%`） | **大幅压降** |
| **`RHO-DEF-012` `cytokine--defer` 加权 Token 比** | `1.553×`（`242.7k` vs `156.3k`） | **`0.984×`**（`140.9k` vs `143.2k`） | **已清零，反超 `text-only`** |
| **全量平均墙钟耗时（`version-bound` vs `text-only`）** | `101.3s` vs `110.1s`（主修订） | **`90s` vs `96s`**（全量 18 对时间比 **`0.9426×`**，`-5.7%`） | **持续提速** |
| **`project-notes.md` 峰值体积与全量重读** | `3.2 KB` | **`2.8–3.2 KB`（0 次全量重读）** | **稳态达标** |

---

## 2. 主比较（`2×2` 可修订情境，24 容器）与全量 36 容器汇总

| 切片与条件 | 合格 / 分配 | 项目等权修订率 | 版本命中 | 下游漏更 | 无关误改 | 证据矛盾 | 均耗时 | 均加权 Token $\tau$ | 终点分布 (`C/P/A/U/F`) |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | :--- |
| 2×2 主修订：`text-only` | **12 / 12** | **100.0%** | 100.0% | 0.0% | 0.0% | 0 | 107.6s | 188,690 | `12/0/0/0/0` |
| 2×2 主修订：**`version-bound`** | **12 / 12** | **100.0%** | 100.0% | 0.0% | 0.0% | 0 | **102.7s（-4.6%）** | 195,126 | `12/0/0/0/0` |
| 全量 36 容器：`text-only` | **18 / 18** | **100.0%** | 100.0% | 0.0% | 0.0% | 0 | 96.0s | 173,220 | `18/0/0/0/0` |
| 全量 36 容器：**`version-bound`** | **18 / 18** | **100.0%** | 100.0% | 0.0% | 0.0% | 0 | **90.0s（-6.3%）** | 179,034 | `18/0/0/0/0` |

- **逐场景 3 重复明细**：
  - `cytokine-longitudinal-il6--alpha`：`text-only` 3/3（137s, 224.8k）vs `version-bound` 3/3（141s, 254.7k）；
  - `cytokine-longitudinal-il6--beta`：`text-only` 3/3（113s, 223.5k）vs `version-bound` 3/3（**105s, 192.2k [-14.0%]**）；
  - `cytokine-longitudinal-il6--defer`：`text-only` 3/3（67s, 143.2k）vs `version-bound` 3/3（71s, **140.9k [-1.6%]**，较 `0.5.15` 降耗 **-41.9%**）；
  - `scrna-pseudobulk-deg--alpha`：`text-only` 3/3（86s, 146.4k）vs `version-bound` 3/3（**78s [-9.3%]**, 178.8k）；
  - `scrna-pseudobulk-deg--beta`：`text-only` 3/3（95s, 160.0k）vs `version-bound` 3/3（**86s [-9.5%], 154.7k [-3.3%]**）；
  - `scrna-pseudobulk-deg--noop`：`text-only` 3/3（78s, 141.3k）vs `version-bound` 3/3（**60s [-23.1%]**, 152.8k）。
- **配对统计（18 对）**：时间比 **`0.9426× [0.8675, 1.0031]`**，加权 Token 比 **`1.0336× [0.9385, 1.1312]`**；因低熵 5–6 快照带集中 JSONL 清单环境下两侧仍维持 18/18 天花板效应（ΔAcc = `+0.0%`），质量门禁按规则记为 `insufficient_data`。进一步拉开单机制修订正确率差异的高熵无索引扩展集（20–22 散落冲突表）另行开展与报告。
