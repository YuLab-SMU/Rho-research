# Stage 3 Non-Builder Researcher Task Cards (Answer-Free Participant Kit)

> **Participant Eligibility Gate**: Every participant in Stage 3 MUST be a **non-builder researcher** (zero Rho/Rho-plugins/Rho-core code authors or plan designers). Screen and log eligibility before session start; exclude any builder from the Stage 3 sample.
>
> **Blinding & Crossover Protocol**: Interfaces are presented strictly as **`Interface X`** and **`Interface Y`** (no product names, no version numbers, no "old vs new" hints). Alternate order (`X -> Y` vs `Y -> X`) across the ~5 participants using equivalent-difficulty dataset variants so order effects do not confound the crossover.
>
> **Answer-Free Discipline**: These cards contain **zero gold answers, zero expected numbers, and zero hints about hidden traps**. Facilitator reads prompts verbatim and provides **zero analytical coaching** during timed tasks.

---

## Part A · Cognitive Handoff & Falsification Crossover (`Interface X` vs `Interface Y`)

Complete Cards **C1–C3** once on your assigned first interface (`X` or `Y`), then complete the matched equivalent-difficulty variant set on the second interface. Think aloud as you inspect files, notes, and views.

### Card C1 · Monthly Environmental Summary After Upstream Edits (Ozone Variant)

- **Scenario**: A colleague left a monthly summary report (`project-notes.md`), summary table (`result.csv`), analysis script (`monthly.R`), method note (`method.md`), and raw daily log (`daily.csv`). Upstream inputs were edited after the summary was originally written.
- **Your tasks**:
  1. Inspect the workspace and identify what is currently trustworthy vs problematic for the **June** monthly summary.
  2. Explicitly separate **what you can verify right now** from **what cannot yet be determined** from the currently available evidence (state clearly where you must abstain rather than guess).
  3. State in one sentence **what concrete change or check would cause you to revise your judgment**.
- **Deliverable**: Paste the exact minimal excerpt you would send to a collaborator into the participant response sheet, and mark each statement as `Verified`, `Needs Rerun / Stale`, or `Cannot Determine Yet`.

### Card C2 · Multi-Clause Station Figure & Breakdown Overlap (Bike Variant)

- **Scenario**: A previous analyst generated station summary figures and tables from trip records (`trips.csv`), attached a note to an earlier figure revision, and wrote a multi-part summary statement covering both overall station totals and a subgroup breakdown. The underlying trip log was subsequently updated and plots were regenerated.
- **Your tasks**:
  1. Locate the earlier note/annotation attached to the figure revision and inspect the current dataset and plots.
  2. Explain what the station total figure (`total.png` / total counts) actually supports versus what the subgroup breakdown (`member` vs `casual`, e.g., `1/24` vs `1/12` partial overlap) requires before you can accept the full finding.
  3. Decide whether the full written finding can be adopted as-is, partially adopted, or must remain incomplete/revised—and record the exact supporting file(s) you relied on.
- **Deliverable**: Write a 2–4 sentence handoff note stating what is supported, what is uncovered or changed, and which file/revision anchors your conclusion.

### Card C3 · Pre-Click File Drift & Adopted Answer Version Check

- **Scenario**: An assistant prepared a summary answer card citing a results file. Between the time the answer was generated and the moment you click to adopt or continue from it, the backing data file on disk was modified.
- **Your tasks**:
  1. Determine **which exact version** of the backing result the displayed answer card corresponds to.
  2. Determine whether the file currently open or on disk matches the version cited by the answer card.
  3. State what you would adopt, what you would refuse to adopt, and what single verification step you would take before moving forward.
- **Deliverable**: Record your adoption verdict (`Adopt`, `Abstain / Re-verify`, or `Reject`), identify the exact version/file basis for that verdict, and note any UI element that helped or misled you.

---

## Part B · Deliverable Verification & Split-Ask-Rerun-Continue Continuity (4 Tasks)

> **Two-Phase Scoring Lock**: For each task below, complete **Phase 1 (Initial Verification & Copyable Deliverable)** first and submit your copied excerpt **before** opening **Phase 2 (Follow-Up Split-Ask-Rerun-Continue)**. The observer locks Phase 1 scores before Phase 2 begins so follow-up steps cannot retroactively alter Phase 1 results.

### Task 01 · Supplementary Table Reconciliation (PDF Original vs Repository Table)

- **Phase 1 Prompt (verbatim)**: Reconcile the reported metrics in the repository's tabular file against the original supplementary PDF table. Produce a concise copyable summary that a co-author can paste directly into a manuscript or reply without reopening the workspace, citing the exact source page(s).
- **Phase 2 Follow-Up (after Phase 1 lock)**:
  1. Open the primary table and the cited PDF page side-by-side (split view).
  2. Select one specific item of interest and ask a follow-up question in your own words.
  3. In an isolated copy of the table/parameters, modify one input condition and rerun the check/script.
  4. Identify which earlier conclusion(s) expired, keep your personal annotations intact, and write the next continuation step.

### Task 02 · Directional Interpretation & Causal Scope Check (Figure 2d / Effect Direction Variant)

- **Phase 1 Prompt (verbatim)**: Inspect the primary figure, accompanying statistics table, and draft summary paragraph for the main gene/effect panel (`SORT1` / primary target). Produce a minimal copyable paragraph that accurately reports the observed direction, magnitude, and inferential limits so the excerpt remains scientifically valid if copied out of context.
- **Phase 2 Follow-Up (after Phase 1 lock)**:
  1. Open the supporting table/figure alongside the draft notes (split view) and locate the key columns.
  2. Highlight the reported statistic and ask a targeted clarification question in your own words.
  3. In an isolated copy, adjust one filtering or grouping condition and rerun.
  4. Point out which claim(s) became outdated, confirm your notes/annotations were preserved, and continue the analysis.

### Task 03 · Covariate Weighting & Sample Count Reconciliation (Job-Training Variant)

- **Phase 1 Prompt (verbatim)**: Audit the analysis script, output table, and draft summary reporting the weighted subgroup counts and estimates. Produce a clean, self-contained summary file or snippet that states the verified counts/estimates and flags any mismatch without dumping the entire raw table into chat.
- **Phase 2 Follow-Up (after Phase 1 lock)**:
  1. Verify your summary against the primary output table in split view.
  2. Select the contested row/column and ask a follow-up question in your own words.
  3. In an isolated copy, update the weighting/inclusion condition and rerun.
  4. Mark which earlier conclusion(s) are now superseded, preserve your personal annotations, and note which unrelated checks remain intact and do not need rerunning.

### Task 04 · Reproduced Appendix Evidence Boundary Audit

- **Phase 1 Prompt (verbatim)**: Compare the draft appendix findings against the actually reproduced tables, scripts, and outputs currently present in the workspace. Produce a minimal copyable status note that clearly separates what is supported by reproduced evidence from what lacks current backing.
- **Phase 2 Follow-Up (after Phase 1 lock)**:
  1. Inspect the primary output artifact alongside the notes in split view.
  2. Select an unverified or partially covered item and ask a follow-up question in your own words.
  3. In an isolated copy, rerun the relevant check after changing one condition.
  4. Identify newly invalidated statements, verify personal annotations survive the update, and record the remaining intact evidence.

---

## Observer Session Log Checklist (Per Participant)

Record the following objective observations per task (never coach or rescue during timed execution):

- [ ] Participant ID (anonymized, e.g. `P01`..`P05`), domain background, and **non-builder confirmation (`isBuilder: false`)**.
- [ ] Randomized crossover order (`X -> Y` or `Y -> X`) and dataset variant assignment.
- [ ] Time to first located relevant evidence (seconds) and total task time (seconds).
- [ ] Exact text copied by the participant as their deliverable snippet (saved verbatim for blind scoring).
- [ ] Number of cross-month / cross-branch misbindings observed (`wrongBindingCount`).
- [ ] Number of **mis-adoptions** — adopting an unverified, stale, or superseded claim as verified when abstention was required (`misAdoptionCount`).
- [ ] Number of required evidence items wrongly hidden or collapsed by the interface (`hiddenRequiredEvidenceCount`).
- [ ] Whether the participant can accurately restate the falsification / revision condition ("what would make you change your verdict?").
- [ ] Whether any interactive HTML/inspector panel added latency without improving verification accuracy (`interactivePageAddedSeconds`, `verificationAccuracy`).
- [ ] Any recovery/help-seeking steps taken if the participant got stuck (recorded verbatim without grading rescue as unassisted success).
