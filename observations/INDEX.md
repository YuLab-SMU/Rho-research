# 历次基准测试实时观察索引（Observer Run Index）

每次容器化基准运行结束后，Observer Agent 自动将脱敏运行画像归档至 `observations/runs/` 并更新本索引与 [Rho 缺陷总台账](RHO-DEFECT-LEDGER.md)。

| 观察时间 (UTC) | 测试标识 (`trialSlug`) | 协议类型 | Rho 版本 | 容器数 | 配对 τ 比 (`Rho/Ctrl`) | 触发缺陷数 | 命中缺陷编号 | 详细报告 |
| --- | --- | --- | --- | ---: | ---: | ---: | --- | --- |
| `2026-12-13T08:26:25Z` | `2026-12-13-phase7-e4-he-e2-frontier-opus55-v0518` | `revisability-v2-container` | `0.5.18` | 12 | `0.906×` | **1** | `RHO-DEF-001` | [查看报告](runs/2026-12-13-phase7-e4-he-e2-frontier-opus55-v0518.md) |
| `2026-12-13T08:19:11Z` | `2026-12-13-phase7-e2-revisability-v2-v0518` | `revisability-v2-container` | `0.5.18` | 36 | `0.984×` | **1** | `RHO-DEF-001` | [查看报告](runs/2026-12-13-phase7-e2-revisability-v2-v0518.md) |
| `2026-12-13T08:18:14Z` | `2026-12-13-phase7-e4-he-e2-frontier-sonnet55-v0518` | `revisability-v2-container` | `0.5.18` | 24 | `1.038×` | **1** | `RHO-DEF-008` | [查看报告](runs/2026-12-13-phase7-e4-he-e2-frontier-sonnet55-v0518.md) |
| `2026-12-13T07:53:42Z` | `2026-12-13-phase7-e1-heldout-flash-v0518` | `story-loop-container` | `0.5.18` | 10 | `1.070×` | **5** | `RHO-DEF-014`⚠️, `RHO-DEF-004`, `RHO-DEF-012`, `RHO-DEF-007`, `RHO-DEF-008` | [查看报告](runs/2026-12-13-phase7-e1-heldout-flash-v0518.md) |
| `2026-12-13T07:53:17Z` | `2026-12-13-phase7-e2-high-entropy-v0518` | `revisability-v2-container` | `0.5.18` | 36 | `1.278×` | **2** | `RHO-DEF-001`, `RHO-DEF-012` | [查看报告](runs/2026-12-13-phase7-e2-high-entropy-v0518.md) |
| `2026-12-13T07:19:41Z` | `2026-12-13-phase7-e3-fault-matrix-r3-v0518` | `e3-fault-matrix` | `0.5.18` | 96 | `1.126×` | **2** | `RHO-DEF-012`, `RHO-DEF-008` | [查看报告](runs/2026-12-13-phase7-e3-fault-matrix-r3-v0518.md) |
| `2026-12-13T04:04:56Z` | `2026-12-13-phase6-e1-heldout-flash-v0517` | `story-loop-container` | `0.5.17` | 10 | `1.019×` | **3** | `RHO-DEF-004`, `RHO-DEF-007`, `RHO-DEF-008` | [查看报告](runs/2026-12-13-phase6-e1-heldout-flash-v0517.md) |
| `2026-12-13T03:03:12Z` | `2026-12-13-phase6-e3-fault-matrix-r3-v0517` | `e3-fault-matrix` | `0.5.17` | 96 | `1.768×` | **3** | `RHO-DEF-001`, `RHO-DEF-012`, `RHO-DEF-008` | [查看报告](runs/2026-12-13-phase6-e3-fault-matrix-r3-v0517.md) |
| `2026-12-13T03:02:33Z` | `2026-12-13-phase6-e2-revisability-v2-v0517` | `revisability-v2-container` | `0.5.17` | 36 | `1.023×` | **1** | `RHO-DEF-001` | [查看报告](runs/2026-12-13-phase6-e2-revisability-v2-v0517.md) |
| `2026-12-13T02:23:39Z` | `2026-12-13-phase6-e2-high-entropy-v0517` | `revisability-v2-container` | `0.5.17` | 36 | `0.901×` | **1** | `RHO-DEF-001` | [查看报告](runs/2026-12-13-phase6-e2-high-entropy-v0517.md) |
| `2026-12-13T02:05:29Z` | `2026-12-13-phase6-e4-he-e2-frontier-opus55-v0517` | `revisability-v2-container` | `0.5.17` | 12 | `0.931×` | **0** | _none_ | [查看报告](runs/2026-12-13-phase6-e4-he-e2-frontier-opus55-v0517.md) |
| `2026-12-13T02:00:10Z` | `2026-12-13-phase6-e4-he-e2-frontier-sonnet55-v0517` | `revisability-v2-container` | `0.5.17` | 24 | `1.420×` | **2** | `RHO-DEF-001`, `RHO-DEF-012` | [查看报告](runs/2026-12-13-phase6-e4-he-e2-frontier-sonnet55-v0517.md) |
| `2026-12-12T23:29:06Z` | `2026-12-12-phase5-e4-he-e2-frontier-opus55-v0516` | `revisability-v2-container` | `0.5.16` | 12 | `1.320×` | **1** | `RHO-DEF-012` | [查看报告](runs/2026-12-12-phase5-e4-he-e2-frontier-opus55-v0516.md) |
| `2026-12-12T23:10:28Z` | `2026-12-12-phase5-e4-e1-heldout-frontier-sonnet55-v0516` | `story-loop-container` | `0.5.16` | 10 | `1.005×` | **3** | `RHO-DEF-014`, `RHO-DEF-007`, `RHO-DEF-008` | [查看报告](runs/2026-12-12-phase5-e4-e1-heldout-frontier-sonnet55-v0516.md) |
| `2026-12-12T23:09:52Z` | `2026-12-12-phase5-e4-he-e2-frontier-sonnet55-v0516` | `revisability-v2-container` | `0.5.16` | 24 | `0.880×` | **1** | `RHO-DEF-014` | [查看报告](runs/2026-12-12-phase5-e4-he-e2-frontier-sonnet55-v0516.md) |
| `2026-12-12T23:07:53Z` | `2026-12-12-phase5-e3-fault-matrix-r3-v0516` | `e3-fault-matrix` | `0.5.16` | 96 | `2.038×` | **4** | `RHO-DEF-001`, `RHO-DEF-012`, `RHO-DEF-013`, `RHO-DEF-008` | [查看报告](runs/2026-12-12-phase5-e3-fault-matrix-r3-v0516.md) |
| `2026-12-12T23:07:16Z` | `2026-12-12-phase5-e2-high-entropy-v0516` | `revisability-v2-container` | `0.5.16` | 36 | `0.909×` | **1** | `RHO-DEF-001` | [查看报告](runs/2026-12-12-phase5-e2-high-entropy-v0516.md) |
| `2026-12-12T22:39:33Z` | `2026-12-12-phase5-e2-revisability-v2-v0516` | `revisability-v2-container` | `0.5.16` | 36 | `1.034×` | **1** | `RHO-DEF-014` | [查看报告](runs/2026-12-12-phase5-e2-revisability-v2-v0516.md) |
| `2026-12-12T15:56:30Z` | `2026-12-12-phase4-e1-heldout-5arm-r3` | `story-loop-container` | `0.5.15` | 75 | `1.208×` | **8** | `RHO-DEF-003`, `RHO-DEF-004`, `RHO-DEF-005`, `RHO-DEF-012`, `RHO-DEF-014`, `RHO-DEF-006`, `RHO-DEF-007`, `RHO-DEF-008` | [查看报告](runs/2026-12-12-phase4-e1-heldout-5arm-r3.md) |
| `2026-12-12T15:56:06Z` | `2026-12-12-phase4-e2-revisability-v2` | `revisability-v2-container` | `0.5.15` | 36 | `1.096×` | **6** | `RHO-DEF-001`, `RHO-DEF-002`, `RHO-DEF-005`, `RHO-DEF-012`, `RHO-DEF-014`, `RHO-DEF-008` | [查看报告](runs/2026-12-12-phase4-e2-revisability-v2.md) |
| `2026-12-12T11:52:59Z` | `2026-12-12-smoke-g2-airquality-0515rc4` | `m5-single-task` | `0.5.15` | 1 | – | **0** | _none_ | [查看报告](runs/2026-12-12-smoke-g2-airquality-0515rc4.md) |
| `2026-12-12T09:24:08Z` | `2026-12-12-biosci-suite-r3-v0515rc3-diag` | `story-loop-container` | `0.5.15-rc3` | 27 | `1.037×` | **5** | `RHO-DEF-004`, `RHO-DEF-005`, `RHO-DEF-014`, `RHO-DEF-007`, `RHO-DEF-008` | [查看报告](runs/2026-12-12-biosci-suite-r3-v0515rc3-diag.md) |
| `2026-12-07T13:03:29Z` | `2026-12-07-bixbench-ab-pilot-1` | `bixbench-ab` | `0.5.12` | 6 | `1.358×` | **3** | `RHO-DEF-001`, `RHO-DEF-012`, `RHO-DEF-008` | [查看报告](runs/2026-12-07-bixbench-ab-pilot-1.md) |
