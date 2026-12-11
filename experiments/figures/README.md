# 论文确定性图表生成入口（`experiments/figures/`）

- **状态**：`planned`（待 E1–E4 冻结运行目录与 `--retally` 归档产出后编写脚本）。
- **硬性约束**（对齐 `Rho-paper/systems-article/BLUEPRINT.md` §四）：
  1. 所有主图（**Fig. 1–8**）与主表（**Table 1–7**）必须由确定性矢量脚本（Python / Node → SVG + 300 DPI PNG/PDF）直接从归档的 `ledger-report.json`、`results.json` 与 `retally-history.jsonl` 生成。
  2. 禁止手工截图拼贴、禁止使用生成式图像模型绘制数据图、禁止在脚本中硬编码未实测数值。
  3. 生成图件时记录对应的 `Rho` 提交哈希、`ledgerVersion` 与归档目录清单。
