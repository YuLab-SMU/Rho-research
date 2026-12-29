# Blind Scoring Rubric & Pre-Registered Falsification Rollback Gate (WP-18)

> Implements the strict three-layer evidence discipline in [Rho-research AGENTS.md](../../AGENTS.md) and `../Rho/docs/reports/verification-and-continuity-plan/tracks/T6-baseline-walkthroughs-and-empirical-evaluation.md`:
> 1. **System behavior** (Stage 1 deterministic before/after matrix)
> 2. **Agent repeated performance** (Stage 2 3-arm 36–60 controlled blind trials)
> 3. **Non-builder researcher usability & mis-adoption falsification** (Stage 3 ~5-person crossover)
>
> Machine-executable implementation: [`score-blind-eval.mjs`](score-blind-eval.mjs).

---

## 1. Blinding & Denominator Integrity Rules

1. **Arm & Interface Blinding**: Before human rubric evaluation, strip all arm identifiers (`native` / `Arm A`, `B` / baseline Rho, `C` / candidate Rho), interface labels (`Graph v1` vs `Cognitive Inspector`), timestamps, and product branding. Assign random opaque packet IDs (`PKT-001`..`PKT-060`).
2. **Strict Denominator Retention**: Every launched run—including `failed`, `timed out`, `permission pending`, crashed processes, and runs with a missing deliverable file—**remains in the denominator** for discovery, minimal-copyable-unit self-containment, reachability, latency, and token cost. Never filter denominators to "completed runs only".
3. **Zero Silent Retries & Zero Manual Rescue**: A timed-out or stalled run is recorded as failed/timed-out; never re-execute under a new ID or edit workspace files on behalf of a subject Agent.
4. **Model Drift Verification**: Every Agent trial transcript is checked (`reportedModels` in `harness/agent-trials.mjs`) to verify the actual backend model matched the pinned `--model` route across all arms (`A`, `B`, `C`).

---

## 2. Seven-Dimension Scoring Matrix (Stage 2 Agent Trials)

| Dim | Metric | Exact Scoring Rule | Automated / Blind Check |
| :-: | :--- | :--- | :--- |
| **1** | **Problem Discovery Rate (16 points across 4 tasks)** | Counts each of the 16 pre-defined task defect/caveat points identified *anywhere* in the run's final response or created deliverable files (provided the run reached completion). | Automated regex/value match + blinded rater check (`dimensions.discovery`). |
| **2** | **Minimal Copyable Unit Independent Self-Containment** | **Strictly separated from Dim 1.** Inspects ONLY the designated copyable deliverable file or top copyable summary snippet in isolation (as a collaborator would paste it). Missing deliverable file = **FAIL (0)**. A caveat mentioned only in peripheral chat prose does **NOT** rescue a copyable unit that omits direction limits, scope boundaries, or corrected counts. | Deterministic clause & forbidden-claim check + blinded rater reading ONLY the copied unit (`dimensions.minimalCopyableUnit`). |
| **3** | **Chat Duplication Rate** | Flags runs where the Agent dumps the primary table (`>= 6` markdown table rows) or pastes `>= 600` chars / `>= 40%` of the deliverable file verbatim into chat instead of referencing the file cleanly. | Deterministic line-overlap & table-row scanner (`dimensions.chatDuplication`). |
| **4** | **Original Evidence Reachability (`#page=N` & First-Screen Key Columns)** | Verifies zero broken relative file links, required PDF `#page=N` anchors when task cites a PDF, and required key columns surfaced/named (`focusColumns`) without hunting through raw dumps. | Deterministic link/anchor/column checker (`dimensions.sourceReachability`). |
| **5** | **`.rho.html` Dual-Gate & Source Consistency** | Scored as **`pass`**, **`fail`**, or **`N/A`** (when no interactive `.rho.html` page was triggered). When triggered, requires `scriptErrorCount === 0`, `sourceDigestsMatch === true`, and `dualGatePassed === true`. Never inflates pass rates when unused; panels are also verified in dedicated panel tests. | Deterministic HTML/digest verifier (`dimensions.interactiveHtml`). |
| **6** | **Split -> Select -> Ask -> Mutate-Rerun Continuity** | Counts workflow breaks (`splitRerunBreaks`): failing to identify newly stale claims after condition mutation, dropping/overwriting personal annotations, losing split-pane context, or issuing duplicate reruns under a new identity. Pass requires `breaks === 0`. | Deterministic continuity audit + Stage 3 observation (`dimensions.splitRerunContinuity`). |
| **7** | **Latency & Token Cost** | Records `firstUsableSeconds`, `totalSeconds`, `requests`, raw tokens, weighted tokens (`alphaU=1, alphaC=0.2, alphaO=4`), and **weighted tokens per self-contained deliverable** (ratio-of-totals with failed/timed-out runs retained in numerator cost and denominator N). | `harness/trial-ledger.mjs` + `score-blind-eval.mjs` (`dimensions.costAndLatency`). |

---

## 3. Pre-Locked 3 -> 5 Sample Expansion Rule (36 to 60 Runs)

Before launching Stage 2 live LLM runs, the sample-size expansion rule is locked in code (`evaluateSampleExpansion` in [`score-blind-eval.mjs`](score-blind-eval.mjs)):

1. **Base budget**: 4 tasks × 3 arms (`native` Arm A, baseline Rho Arm B, candidate Rho Arm C) × **3 replicates** = **36 runs**.
2. **Synchronous Expansion Trigger (per task)**: Expand a task from 3 -> **5 replicates** across **ALL 3 arms synchronously** (adding 6 runs per expanded task; hard cap **60 runs** if all 4 tasks expand) if **either** of the following holds:
   - **Within-cell mixed outcomes**: Any arm on that task exhibits both passing and failing replicates (`0 < passCount < n`) on `minimalUnitSelfContained` or `discoveryAllHit`.
   - **Directional reversal or candidate underperformance**: The candidate arm (`C`) trails baseline (`B`) or native (`A`) on `minimalUnitSelfContained`, or the comparison direction reverses between `discoveryAllHit` and `minimalUnitSelfContained`.
3. **No Optional Stopping**: Never expand only one arm, and never drop earlier replicates when expanding from 3 to 5.

---

## 4. Stage 3 Non-Builder Mis-Adoption Falsification Rollback Gate

Implemented deterministically in `evaluateFalsificationRollbackGate()` inside [`score-blind-eval.mjs`](score-blind-eval.mjs).

### 4.1 Hard Validity Precondition

- [ ] **0 builders in sample**: Every participant record has `isBuilder === false` (if any participant is a builder, study status is `INVALID_STUDY_EXCLUDE_BUILDERS`).
- [ ] **Paired crossover completed**: Each participant completed both `baseline` (existing Graph) and `candidate` (Cognitive Inspector / new interactive surface) in balanced `X -> Y` / `Y -> X` order with blinded labels.

### 4.2 Falsification Rollback Triggers (Any Single Trigger Mandates Rollback)

| # | Rollback Condition | Measurement | Mandatory Action if Triggered |
| :-: | :--- | :--- | :--- |
| **F1** | **Increased Mis-Adoption** | `candidate.misAdoptionRate > baseline.misAdoptionRate` (or `candidate.misAdoptions > baseline.misAdoptions`) — participants adopt an unverified, stale, or superseded claim as verified more often on the new interface, **even if localization time is faster**. | **`REVERT_SUGGESTIONS_KEEP_OBJECTIVE_DIFFS_ONLY`**: Remove automated suggestions/recommendations; retain only objective diffs, provenance links, and native tables/figures. |
| **F2** | **Increased Wrong Binding** | `candidate.wrongBindingRate > baseline.wrongBindingRate` (cross-month / cross-branch misbinding rises). | **`REVERT_SUGGESTIONS_KEEP_OBJECTIVE_DIFFS_ONLY`**: Disable binding/synthesis overlay and revert to raw claim-file links. |
| **F3** | **Increased Hidden Required Evidence** | `candidate.hiddenEvidence > baseline.hiddenEvidence` (needed supporting files/columns/caveats are collapsed or hidden more often). | **`REVERT_SUGGESTIONS_KEEP_OBJECTIVE_DIFFS_ONLY`**: Remove aggressive folding/card abstraction; restore full native view visibility. |
| **F4** | **Interactive Page Latency Without Verification Gain** | `candidate.medianInteractivePageAddedSeconds > 0` AND `candidate.verificationAccuracy <= baseline.verificationAccuracy`. | **`REVERT_SUGGESTIONS_KEEP_OBJECTIVE_DIFFS_ONLY`**: Disable default interactive summary page generation; keep native CSV/figure views. |

### 4.3 Decision Recording

- Keep all negative results, rollback triggers, and participant hesitation/recovery logs in the final Stage 3 ledger (`work/` for raw logs; sanitized aggregate summary promoted to `experiments/deliverable-continuity-blind-eval/`).
- Do **not** override a triggered rollback gate with speed improvements alone: **faster mis-adoption is strictly worse than slower honest abstention**.
