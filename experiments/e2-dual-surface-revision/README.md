# E2：双表面原位锚定修订 vs 纯对话传话

- **状态**：`planned`（对应 `Rho-paper/systems-article/BLUEPRINT.md` §4.3）。
- **核心问题**：在局部筛选修订并传播下游时，表格行/列锚定与无草稿空间便签（`annotation.create` + `OPEN NOTES` 自动捎带）相比纯自然语言聊天描述，能减少多少指代错配与人机边界负荷？
- **对照臂**：
  - `Arm-Chat`：纯自然语言描述目标表、列、筛选条件与修订意图
  - `Arm-Rho`：双表面原位锚定 + 空间便签 + `OPEN NOTES` 自动捎带
- **规模规划**：12 个局部修订任务 × 2 臂 × 3 重复 = 72 runs。
- **核心检验**：指代错配率、修订通过率、内容哈希去重交付文本 $O^{\text{vis}}_i$、人追发输入 $\mu_i$、Example A 边界转换分钟数及 **45 点参数敏感性网格**零符号反转检验（由 `harness/trial-ledger.mjs` 计算）。
- **支撑图表**：Fig. 6、Fig. 7、Table 4。
