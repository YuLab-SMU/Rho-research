# E4 跨模型与宿主的迁移

**条件性扩展。** 在内部比较可解释后，使用未参与调试的来源项目，按[技术规范](../../docs/TECHNICAL-SPEC.md)预先锁定复测子集和比较条件。原规划为 12 个留出设置，实际规模由独立来源和试点精度决定。

1. 同宿主更换模型，覆盖轻量和旗舰档。分别复测 [E2](../e2-dual-surface-revision/README.md) 的修订正确率差和 [E1](../e1-work-graph-ablation/README.md) 的 B0 与 B3 成本差。
2. 在模型和权限可固定时更换宿主。记录 Claude Code、Codex 或 DeepSeek Harness 的实际工具、摘要注入、模型路由及运行预算。不可交叉的组合单列。
3. 报告条件内配对差、区间及配置间交互。效率增益比 `G` 与两档增益比之比 `I` 只解释资源表现。分母为零时不计算。

不同模型都表现较好，不能直接推断机制与模型无关。模型、权限或宿主同时变动时只能报告整套配置差异。自动运行不能替代研究者对照。

## 已归档隔离容器实验

- **2026-12-12（Phase 5 E4 跨模型三档迁移矩阵 · 46 个前沿容器 + 36 个 Flash 参照，`rho-bench:0.5.16`）**：[Phase 5 E4 跨模型迁移实测报告](results-2026-12-12-e4-cross-model-v0516.md) · [Sonnet 高熵 E2 账本](results-2026-12-12-e4-he-e2-sonnet55-v0516.json) · [Opus 高熵 E2 账本](results-2026-12-12-e4-he-e2-opus55-v0516.json) · [Sonnet 留出集 E1 账本](results-2026-12-12-e4-e1-heldout-sonnet55-v0516.json)。三场目录均通过 `npm run bench:validate`（共 2,285 文件 0 错误 0 警告）。在高熵无索引 E2 上，前沿均衡模型 `claude-sonnet-5-5`（0 项 Observer 缺陷）取得统计显著的 Token 减负 **`0.8799× [0.8087, 0.9558]`**（$G_{\text{tok}} = 1.1365\times$，$I_{\text{tok}} = 1.0337\times$，归类 **`persists_consistent_across_tiers`**），而在重推理模型 `claude-opus-5-5` 上因双重复核与详尽回执思考出现 `+32.0%` 加权 Token 开销（`absorbed_on_frontier`），如实揭示了机制增益与模型推理风格的交互边界；在留出集 E1 上，`claude-sonnet-5-5` 取得多步墙钟时间显著缩短 **`0.9045× [0.8372, 0.9816]`**（后半程 **`0.8804×`**）与 45/45 边界注意力减负 **`0.8894×`**。

