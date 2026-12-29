# WP-19 Admission Gate Audit: Execution Isolation (19A) & Cross-Line Persistent Edges (19B)

> **Formal Gate Verdict**: **`WP-19` REMAINS `deferred`** (both sub-tracks 19A and 19B are **NOT admitted** into product entrypoints).
>
> Audited against compiled `../Rho` (commit `68170e30`, `Rho 0.5.50`) and `../Rho-plugins` (commit `a284f54`) on `2026-12-29`. Automated regression guards live in [`../test/deliverable-continuity-eval.test.mjs`](../test/deliverable-continuity-eval.test.mjs).

---

## 1. Purpose of the Gate

Per Track T7 (`../Rho/docs/reports/verification-and-continuity-plan/tracks/T7-independent-infrastructure-and-isolation.md`) and `WP-19`, this audit enforces two hard guardrails so neither security honesty nor architecture simplicity is violated prematurely:

1. **19A Guardrail (Zero False Sandbox Promises)**: Until all 5 execution-isolation prerequisites are built and verified in `Rho-core` / `Rho`, zero UI strings, prompts, skills, or APIs may promise a "sandboxed trial run" (`沙盒试跑` / `隔离试跑`) or "zero disk side effects" (`零磁盘副作用`).
2. **19B Guardrail (Zero Premature Argument-Graph DB Freeze)**: Until `WP-18` empirical trials demonstrate an unrecoverable cross-line premise gap across **>= 2 distinct real-world projects** where existing `project-notes.md` + version-anchored sticky notes fail, zero new `insight.*` write protocols or persistent condition-edge SQLite tables may be added.

---

## 2. Sub-Track 19A — Controlled Execution Isolation Audit

### 2.1 Automated Codebase Honesty Scan (Executed)

Scanned all non-`dist` `.ts`, `.tsx`, `.js`, `.mjs`, `.cjs`, and `.md` source files across:
- `../Rho/src/`
- `../Rho/web/`
- `../Rho/skills/`
- `../Rho-plugins/plugins/`

| Check | Pattern / Target | Observed Result | Status |
| :--- | :--- | :--- | :---: |
| False sandbox / isolated-trial / zero-disk-side-effect promise scan | `沙盒试跑\|隔离试跑\|零磁盘副作用\|sandbox(ed)? (trial\|dry-?run\|execution mode)\|zero disk side[- ]?effects` | **0 violations** across all scanned files (re-checked on every `npm test`) | **PASS** |
| Existing sandbox mentions audited manually | `Rho/web/i18n/workbench-zh-CN.ts:753`, `Rho-plugins/plugins/agent/README.md:256`, `Rho-plugins/plugins/agent-eval/core-agent/README.md:49` | All 3 are explicit **non-sandbox honesty disclaimers** (explaining macOS TCC folder access vs Agent approvals, or explicitly stating permissions are **not** an OS sandbox) | **PASS** |
| Shared-workspace disclosure in multi-version comparison | `buildSharedWorkspaceBoundary()` in `../Rho/dist/graph/run-comparison.js` | Deterministically returns `isolationStatus: "unisolated-shared-workspace"` and lists shared inputs & mutable directories | **PASS** |

### 2.2 Five Mandatory 19A Prerequisites Status

| # | Prerequisite (from `WP-19` Card) | Current Status |
| :-: | :--- | :---: |
| 1 | CoW copy (`clonefile` / Btrfs) or managed temporary Git worktree creation & atomic discard | Not implemented |
| 2 | Interception / audit of writes to absolute paths & symlinks outside workspace | Not implemented |
| 3 | Full process-tree cleanup (Process Group / Windows Job Object) on timeout, cancel, or crash | Not implemented |
| 4 | Remote execution location semantics (Hoploom / SSH / Slurm; forbid silent local fallback) | Not implemented |
| 5 | Crash-recovery scavenger reclaiming orphaned temporary workspaces without polluting ledger | Not implemented |

**19A Admission Score**: **0 / 5 prerequisites satisfied** -> **19A remains `deferred`**.

---

## 3. Sub-Track 19B — Cross-Line Persistent Conditional Reference Edges Audit

### 3.1 Automated Schema & Protocol Freeze Scan (Executed)

| Check | Target | Observed Result | Status |
| :--- | :--- | :--- | :---: |
| Forbidden `insight.*` operations / tables scan | `../Rho/{src,web,skills}`, `../Rho-plugins/plugins` | **0 matches** (`insight.<op>`, `insight_edges`, `insight_nodes`, `condition_edges`) | **PASS** |
| Work-graph SQLite schema audit | `../Rho/src/graph/sqlite-store.ts` | Exactly the 4 baseline tables only: `session_cursors`, `normalized_turns`, `script_ast_lineage`, `claim_birth_ledger` (**0 new tables**) | **PASS** |
| Storage writer schema audit | `../Rho/src/storage/writer.ts` | Only core storage metadata tables (`origin`, `revision`, `record`, `event`, `receipt`) (**0 argument-graph tables**) | **PASS** |

### 3.2 Executed Two-Domain Cross-Line Multi-Alternative Stress Test

Executed live against built `../Rho/dist/graph/{service,triage,run-comparison}.js` via [`../test/deliverable-continuity-eval.test.mjs`](../test/deliverable-continuity-eval.test.mjs):

1. **Domain 1 — Multi-Line Cohort / Subgroup / QC / Paired-Pivot Project (4 separate work lines)**:
   - `Line 1` (Primary cohort model) chose `cohort_all.csv` with alternative `cohort_paired.csv` and recorded a checked finding on `cohort_all.csv`.
   - `Line 2` (Downstream subgroup analysis — a completely separate work line) recorded a checked finding also citing `cohort_all.csv`.
   - `Line 3` (Independent sequencing QC) recorded a checked finding on `qc.csv`.
   - `Line 4` (Paired reanalysis pivot) switched to `cohort_paired.csv`, superseding `cohort_all.csv`, and recorded the paired finding.
   - **Observed Result**: Without any new persistent edge table, **both** `Line 1` AND cross-line `Line 2` findings were automatically flagged `choiceStatus: "choice-superseded"` and routed into `triage.affected`, while `Line 3` QC (`verdict: "checked-scoped"`) and `Line 4` paired finding (`verdict: "checked-scoped"`) landed cleanly in `triage.intact`.
2. **Domain 2 — Two-Line Environmental Analysis Sharing Upstream Script Dependency (`daily.csv -> monthly.R -> monthly.csv / model.csv`)**:
   - `Line A` (Descriptive monthly means, citing `monthly.csv` & `monthly.R`) and `Line B` (Downstream temperature model, citing `model.csv` & `monthly.R`) live on independent work lines.
   - Mutating `daily.csv` (`111 -> 116`) updated `evidenceDependencySig` on **2/2** cross-line claims immediately without any persistent `insight.*` edge store.

### 3.3 19B Empirical Trigger Evaluation

| Admission Criterion | Required Threshold | Current Observed Count | Met? |
| :--- | :--- | :--- | :---: |
| Distinct real-world projects in `WP-18` exhibiting a reproducible cross-line premise gap that existing `project-notes.md` + version-anchored sticky notes cannot reliably reconstruct | `>= 2` distinct domains | **0 / 2** (2 synthetic multi-line domains passed via existing mechanisms; live Stage 2/3 external multi-line & `Mouse-KO-DGE` trials pending) | **No** |

**19B Admission Score**: **Not triggered** -> **19B remains `deferred`**.

---

## 4. Formal Gate Decision & Re-Evaluation Conditions

- **Status**: Lock `WP-19` as **`deferred`** (do not merge any isolated-execution UI promises or `insight.*` persistence tables).
- **Automated Regression Guard**: [`../test/deliverable-continuity-eval.test.mjs`](../test/deliverable-continuity-eval.test.mjs) runs the codebase scan and two-domain cross-line stress test inside `npm test` to prevent accidental drift.
- **When to Re-Open**:
  - Re-evaluate **19A** only after a dedicated `Rho-core` + `Rho` infrastructure track passes all 5 isolation verification tests end-to-end (including Hoploom/SSH non-fallback and crash recovery).
  - Re-evaluate **19B** only after live `WP-18` Stage 2/3 trials (including heterogeneous multi-line projects such as `Mouse-KO-DGE`) document **>= 2 distinct real projects** failing cross-line premise reconstruction under existing `project-notes.md` + `Choice` supersession + `evidenceDependencySig` + version-anchored annotations. Even if triggered, scope remains strictly limited to a single minimal `{ source, scope, resourceVersions }` reference record—never reviving full `insight.*` argument databases.
