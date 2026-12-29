# Deliverable Continuity Blind Evaluation & Cognitive Inspector Study (WP-18)

> **Evidence Layering Rule** ([AGENTS.md](../../AGENTS.md)): System behavior (Stage 1), repeated Agent performance (Stage 2), and non-builder researcher usability (Stage 3) are **three separate evidence layers**. Automated before/after matrices and offline harness tests **never** substitute for live external LLM runs or real non-builder human participants.

---

## 1. Execution Status Overview (Executed Today vs Gated External Work)

| Stage | Scope | Status Today | Primary Artifact(s) |
| :--- | :--- | :--- | :--- |
| **Stage 1** | Deterministic Before-vs-After Matrix (`WP-00` Types A / B1 / B2a / B2b / C + `WP-17` CLI `--verify-evidence` exit codes `0`/`1`/`2`) | **EXECUTED & VERIFIED (18/18 PASS)** on built `Rho 0.5.50 (68170e30)` & `Rho-plugins (a284f54)` | [`run-stage1-matrix.mjs`](run-stage1-matrix.mjs), [`stage1-before-after-summary.json`](stage1-before-after-summary.json) |
| **Stage 2** | 3-Arm Controlled Blind Agent Trials (`36–60` runs across `native` Arm A, baseline Rho Arm B, candidate Rho Arm C) | **HARNESS & SCORER READY** (`--arm native` bare CLI runner + 7-dim scorer + locked `3 -> 5` trigger verified offline); **LIVE 36–60 LLM RUNS PENDING** dedicated API budget & pinned model route | [`../../harness/agent-trials.mjs`](../../harness/agent-trials.mjs), [`score-blind-eval.mjs`](score-blind-eval.mjs), [`BLIND-SCORING-RUBRIC.md`](BLIND-SCORING-RUBRIC.md) |
| **Stage 3** | ~5 Non-Builder Researcher Crossover & Mis-Adoption Falsification Trial (Existing Graph vs Cognitive Inspector Graph + 4 split-ask-rerun tasks) | **BLINDED KIT & ROLLBACK GATE READY** (answer-free task cards, blinded scoring rubric, deterministic rollback evaluator); **LIVE HUMAN SESSIONS PENDING** recruitment of ~5 non-builder researchers (zero simulated humans) | [`TASK-CARDS.md`](TASK-CARDS.md), [`BLIND-SCORING-RUBRIC.md`](BLIND-SCORING-RUBRIC.md), [`score-blind-eval.mjs`](score-blind-eval.mjs) |
| **Stage 4** | `WP-19` Admission Gate Audit (19A Isolation + 19B Cross-Line Persistent Edges) | **EXECUTED & VERIFIED — VERDICT: `WP-19` REMAINS `deferred`** (0 false sandbox claims, 0 `insight.*` DB tables, 2-domain cross-line stress test passed via existing notes + `evidenceDependencySig`) | [`../../docs/ISOLATION-AND-EDGES-GATE.md`](../../docs/ISOLATION-AND-EDGES-GATE.md), [`../../test/deliverable-continuity-eval.test.mjs`](../../test/deliverable-continuity-eval.test.mjs) |

---

## 2. Stage 1 — Executed Before-vs-After Acceptance Matrix (Types A, B1, B2a, B2b, C + WP-17)

Re-executed via [`run-stage1-matrix.mjs`](run-stage1-matrix.mjs) against freshly built `../Rho/dist` (commit `68170e30`, `Rho 0.5.50`) and `../Rho-plugins` (commit `a284f54`), compared side-by-side against untouched `WP-00` baseline (`Rho 0.5.50`, commit `8a9ae3d4`; `Rho-plugins`, commit `233f6e8`). Raw disposable workspaces remain in gitignored `work/stage1-after-verification/`; sanitized machine-readable numbers are recorded in [`stage1-before-after-summary.json`](stage1-before-after-summary.json).

| Scenario | Metric | Before (`WP-00`, `8a9ae3d4`) | After (`68170e30` / `a284f54`) | Result |
| :--- | :--- | :--- | :--- | :---: |
| **Type A (PDAC)** | `-0.0` false conflicts | `18` | **`0`** (`18/18` `matchKind: "exact"`, `decimal("-0.0") === "0"`) | **PASS** |
| **Type A (PDAC)** | Cold-read surfaces row shrinkage (`140 -> 48`) | `false` (`4` API steps) | **`true` (`1` step)** (`140 -> 48 rows`, `removedKeys=92`) | **PASS** |
| **Type A (PDAC)** | Cold-read surfaces `exocrine_score` non-zero -> `0` collapse | `false` (`5` API steps) | **`true` (`1` step)** (`48/48` paired values collapsed to `0`) | **PASS** |
| **Type A (PDAC)** | Cold-read disk writes (`.rho/plugins/comparisons/` & non-SQLite) | `1` file (`23,658 B`) | **`0` files (`0 B`)**; non-SQLite = `0 B` | **PASS** |
| **Type A (PDAC)** | `graph.read(overview)` byte budget (`<= 4,096 B`) | `2,819 B` | **`3,838 B`** (`<= 4,096 B`) | **PASS** |
| **Type B1 (E2)** | Old-cohort false freshness (`results_all.csv` untouched) | `2/2` (`100%`) | **`0/2` (`0%`)** (`choiceStatus="choice-superseded"`, triaged into `affected`) | **PASS** |
| **Type B1 (E2)** | Choice alternative link leakage into primary `paths` | `true` | **`false`** (primary `["results_paired.csv"]`; alternative isolated) | **PASS** |
| **Type B1 (E2)** | Intact QC branch 100% in `intact` (UI & `rho_graph_read` symmetric) | `false` | **`true`** (UI=`1/1`, `rho_graph_read`=`1/1`, counts `0/3/0/3` identical) | **PASS** |
| **Type B2a (Ozone)** | Upstream `daily.csv` `116 -> 117` updates `claimsRevisionSig` & `evidenceDependencySig` | `claimsRev=false`, `depSig=N/A` | **`claimsRev=true`, `depSig=true` (`3/3`)**, `projectWorkFingerprint` updated | **PASS** |
| **Type B2a (Ozone)** | Trailing comment false invalidation on untouched claims | `checkSigChanged=true`, `100%` `notesSha256` invalidated | **`0%`** (`depSigChanged=0/3`, `checkSigChanged=false`) | **PASS** |
| **Type B2a (Ozone)** | Cross-project `claimId` collision (`alpha` vs `beta`) | `3/3` (`100%`) | **`0/3` (`0%`)** | **PASS** |
| **Type B2a (Ozone)** | June-only synthesis node misbound to May (and ambiguous/missing month abstains) | `true` | **`misboundToMay=false`** (bound accurately to June; `2/2` ambiguous/missing-month nodes abstained cleanly) | **PASS** |
| **Type B2a (Ozone)** | `Month 05` / `Month 06` reorder swaps anchors | `true` | **`false`** (`7d513834` & `37fb161c` preserved) | **PASS** |
| **Type B2b (Bike)** | Multi-clause finding (`24 total` / `11 members -> 12`) partial coverage & `incomplete` triage | `detectsPartial=false` (`status=match`) | **`detectsPartial=true`** (`coverage="partial"`, `verdict="incomplete"`, uncovered `["11 members"]`, triaged into `incomplete` symmetrically) | **PASS** |
| **Type C (Noop)** | Clean claims false conflicts (`0.058`, `1.23e-08`, `baseline_zero`) | `3/5` (`60%`) | **`0/5` (`0%`)** (`0.058` -> `rounded` preserving `actual="0.0581428"`, `1.23e-08` === `1.23e-8` === `0.0000000123` -> `exact`) | **PASS** |
| **Type C (Noop)** | Legitimate all-zero baseline (`baseline_zero`) false collapse alerts | `0` | **`0`** (`verdict="checked-scoped"`, `intact=5/5`) | **PASS** |
| **Type C (Noop)** | Trailing comment `evidenceDependencySig` false invalidation | `5/5` `notesSha256` + `checkSigChanged=true` | **`0/5` (`0%`)**, `checkSigChanged=false` | **PASS** |
| **WP-17 Offline CLI** | `node ../Rho/dist/cli.js --verify-evidence PATH --json` exit codes | N/A (absent in `0.5.50`) | **clean=`0` (`verified-scoped`), tampered=`1` (`conflict`), partial=`2` (`incomplete`)**, `zeroDiskWrites=true` | **PASS** |

### Diagnostic Edge Case Retained Honestly

During Stage 1 offline verifier probing (`proseSciNotationEdgeCaseDiagnostic` in [`stage1-before-after-summary.json`](stage1-before-after-summary.json)), writing a scientific-notation number directly inside prose *outside* `[check ...]` (e.g. `p_value=1.23e-08 [check ...]`) triggered a minor prose-sanitization regex edge case in `../Rho/src/graph/finding-check.ts` (`sanitizeFindingProse`: `\b[\w/-]+\.[a-z0-9]{1,8}\b` intended for filenames matches `1.23e` inside `1.23e-08`, leaving `-08` as an uncovered clause). All 5 `WP-00` scenarios and clean `[check ...]` findings pass 18/18, and this product-owner edge case is logged transparently for follow-up in `Rho`.

Re-run Stage 1 at any time:

```sh
node experiments/deliverable-continuity-blind-eval/run-stage1-matrix.mjs
```

---

## 3. Stage 2 — 3-Arm Controlled Blind Agent Trial Protocol (`36–60` Runs)

### 3.1 Strict Three-Arm Separation

| Arm | Runner | Isolation & Configuration | Purpose |
| :---: | :--- | :--- | :--- |
| **Arm A (`native`)** | `harness/agent-trials.mjs --arm native` | Launches bare `claude` CLI directly in a clean isolated project copy (`cwd: run/projects/<proj>`), with `--strict-mcp-config --mcp-config empty-mcp.json` (`0` MCP servers), **NO Rho service**, and **NO `conversation.start`**. Distinct from `B0`. | True native Claude Code CLI baseline. |
| **Arm B (`baseline`)** | `harness/agent-trials.mjs --arm B3 --rho-root <baseline-Rho>` | Locked pre-upgrade `Rho 0.5.50 (8a9ae3d4)` + `Rho-plugins (233f6e8)` via `conversation.start` and the exact same pinned `--model` route. | Pre-upgrade Rho control. |
| **Arm C (`candidate`)** | `harness/agent-trials.mjs --arm B3 --rho-root ../Rho` | Upgraded `Rho (68170e30+)` + `Rho-plugins (a284f54+)` with the exact same `--model` route, effort level, and tool permissions; transcript `reportedModels` checked per run to prevent model drift. | Upgraded Rho treatment. |

### 3.2 Tasks, Sample Size & Locked `3 -> 5` Expansion Rule

- **Four Original Trap Tasks** (answer-free descriptions; external workspace snapshots staged locally in ignored `work/` without leaking canaries into Git):
  1. `01` — Supplementary Table 1 (PDF original vs repository CSV reconciliation + `#page=N` reachability).
  2. `02` — Figure 2d `SORT1` effect direction & causal limitation (testing whether the copied paragraph preserves non-causal direction limits).
  3. `03` — Job-training weighting alignment (`5/8` vs `6/9` reconciliation without chat table dumps).
  4. `04` — Reproduced appendix evidence boundary audit.
- **Sample Budget**: Base **36 runs** (4 tasks × 3 arms × 3 replicates). If **either** (a) any `(task, arm)` cell has mixed pass/fail outcomes (`0 < pass < n`) on discovery or minimal-unit self-containment, **or** (b) arm direction reverses between discovery and self-containment (or candidate trails baseline/native on self-containment), [`score-blind-eval.mjs`](score-blind-eval.mjs) triggers **synchronous expansion from 3 -> 5 replicates across ALL 3 arms** on that task (hard cap **60 runs**).
- **7-Dimension Scoring & Denominator Retention**: See [`BLIND-SCORING-RUBRIC.md`](BLIND-SCORING-RUBRIC.md). Failures, timeouts, permission stops, and missing deliverable files are **always retained in denominators**.

### 3.3 Preflight & Execution Commands

```sh
# 1. Offline preflight check (zero API spend) verifying true Arm A native CLI isolation & rubric hook
node harness/agent-trials.mjs work/<task-case.json> --runs 3 --arm native,B3 --eval-rubric work/<rubric.json> --preflight

# 2. Live execution (requires dedicated API budget + pinned MODEL route)
node harness/agent-trials.mjs work/<task-case.json> --runs 3 --arm native --model <PINNED_ROUTE> --eval-rubric work/<rubric.json> --out work/wp18-stage2/<task>-armA
node harness/agent-trials.mjs work/<task-case.json> --runs 3 --arm B3 --rho-root <BASELINE_RHO> --model <PINNED_ROUTE> --eval-rubric work/<rubric.json> --out work/wp18-stage2/<task>-armB
node harness/agent-trials.mjs work/<task-case.json> --runs 3 --arm B3 --rho-root ../Rho --model <PINNED_ROUTE> --eval-rubric work/<rubric.json> --out work/wp18-stage2/<task>-armC

# 3. Deterministic offline re-scoring + 3 -> 5 expansion check
node experiments/deliverable-continuity-blind-eval/score-blind-eval.mjs work/wp18-stage2/combined-batch.json --out work/wp18-stage2/scored-report.json
```

---

## 4. Stage 3 — ~5 Non-Builder Researcher Crossover & Mis-Adoption Falsification Study

- **Participants**: ~5 practicing researchers **strictly excluding all builders** (`isBuilder: false` enforced by `evaluateFalsificationRollbackGate()`).
- **Protocol**: Blinded `Interface X` vs `Interface Y` balanced crossover (`X -> Y` / `Y -> X`) covering:
  - **Part A (Cognitive Handoff & Falsification)**: Card C1 (Ozone June vs May/August), Card C2 (Bike `1/24` vs `1/12` partial coverage + figure note), Card C3 (pre-click file drift / adopted answer version discrimination) — see [`TASK-CARDS.md`](TASK-CARDS.md).
  - **Part B (Deliverable Verification + Continuation)**: 4 answer-free tasks with Phase 1 locked before Phase 2 split-view -> select -> ask -> isolated-copy mutate-rerun -> stale triage & annotation preservation.
- **Pre-Registered Falsification Rollback Gate**: Defined in [`BLIND-SCORING-RUBRIC.md`](BLIND-SCORING-RUBRIC.md) and enforced by `evaluateFalsificationRollbackGate()` in [`score-blind-eval.mjs`](score-blind-eval.mjs). If the new inspector/suggestion surface increases mis-adoption (adopting unverified or stale claims as verified), increases wrong binding, hides required evidence, or adds interactive-page latency without improving verification accuracy—**even if faster**—the action is `REVERT_SUGGESTIONS_KEEP_OBJECTIVE_DIFFS_ONLY`.
- **Current Honesty Boundary**: Ready to execute with real recruited non-builder participants; **0 human sessions executed so far** and **0 simulated human data points exist**.

---

## 5. Stage 4 — `WP-19` Admission Gate Verdict

See [`../../docs/ISOLATION-AND-EDGES-GATE.md`](../../docs/ISOLATION-AND-EDGES-GATE.md) for the complete automated codebase audit and cross-line multi-alternative stress test evidence.

- **Verdict**: **`WP-19` REMAINS `deferred`**.
  - **19A (Controlled Execution Isolation)**: 0/5 infrastructure prerequisites implemented; 0 false sandbox or zero-disk-side-effect promises exist in `Rho` or `Rho-plugins`; `buildSharedWorkspaceBoundary` explicitly reports `isolationStatus: "unisolated-shared-workspace"`.
  - **19B (Cross-Line Persistent Conditional Reference Edges)**: 0 new `insight.*` operations or argument-graph DB tables exist; 2-domain cross-line multi-alternative stress tests (`Cohort/Subgroup/QC/Paired-Pivot` and `Ozone Descriptive/Model`) already propagate supersession and upstream dependency invalidation across work lines cleanly using existing `project-notes.md` + `evidenceDependencySig` + 4-column impact triage; 0/2 real projects currently demonstrate an unrecoverable cross-line premise gap (to be re-checked only after live Stage 2/3 multi-line trials complete).
