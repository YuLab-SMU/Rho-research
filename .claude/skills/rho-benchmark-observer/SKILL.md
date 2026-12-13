---
name: rho-benchmark-observer
description: "Act as Role 4 (Read-Only Forensic Observer Agent) in Rho benchmarks: inspect completed container transcripts, MCP calls, <rho_work_state_digest> payloads, and .rho/ ledgers out-of-band, localize Rho/Rho-plugins source-code root causes, and keep sanitized defect cards updated in the fixed observations/ directory."
---

# Rho benchmark observer

Use this skill whenever a benchmark run completes (or while auditing archived `work/<run-dir>` folders) to extract fine-grained execution diagnostics and maintain the canonical Rho defect ledger in `observations/` without post-hoc manual digging.

## Strict Four-Role Boundary

Keep the **Observer Agent** strictly isolated from the Subject Agent and Independent Verifier:

1. **Orchestrator**: configures manifests, launches isolated `--rm` containers, and enforces hygiene gates.
2. **Subject Agent**: runs inside the isolated container. **Never enter, coach, edit files for, or retry a running subject container.**
3. **Independent Verifier**: runs deterministic domain checks inside a `--network=none` container.
4. **Observer Agent (you)**: inspects exported container artifacts **read-only after container exit**, correlates behavioral/cost/protocol anomalies with `../Rho` and `../Rho-plugins` source code, and updates sanitized records under `observations/`.

## Fixed Canonical Locations

| Location | Git Tracked | Purpose |
| --- | :---: | --- |
| `work/<run-dir>/observer/live.stream.jsonl` | No | Real-time per-container event stream written immediately as each container exits |
| `work/<run-dir>/observer/runs/<run-key>.json` | No | Per-container microscope card (MCP calls/errors, digest structure, `.rho/` state, `project-notes.md` growth, cache spikes) |
| `work/<run-dir>/observer/suite-observation.{md,json}` | No | Local suite observation summary inside the raw run directory |
| `observations/RHO-DEFECT-LEDGER.md` | **Yes** | **Primary fixed entry point**: master board of open, regression, and verified-fixed Rho defects with exact source locators |
| `observations/INDEX.md` | **Yes** | Chronological index of all observed benchmark suites and their triggered defect IDs |
| `observations/defect-events.jsonl` | **Yes** | Idempotent structured defect occurrence stream across versions and protocols |
| `observations/defect-status.json` | **Yes** | Declarative lifecycle map (`open`, `verified-fixed`, `fixedInVersion`, `targetVersion`) enabling automatic `regression` alerts |
| `observations/runs/<trial-slug>.{md,json}` | **Yes** | Sanitized per-suite observation report (zero canary text, zero secrets, zero host absolute paths) |

## Workflow

### 1. Automatic Real-Time Streaming (Default in All Runners)

`trial:story`, `trial:revisability`, `trial:e3`, `bench:run`, and `bench:bixbench` automatically invoke `createBenchmarkObserver()` (`harness/observer-agent.mjs`):
- As each container exits, `observer.observeRun(...)` writes `work/<run-dir>/observer/runs/<run-key>.json` (with exact `api-request-blob` skipping, `tool_use_id` & digest-hash deduplication, and pre-seeded `contractRef` operation inference) and emits `[Observer]` alerts on `stderr` whenever a container triggers a defect.
- When the suite finishes, `observer.finalize(...)` runs paired cross-arm comparison (`bare-cli` vs `rho-b0..b3`, `text-only` vs `version-bound`, `baseline` vs `rho-protected`, `ablation` vs `full`, `claude-only` vs `claude-rho`) with Δτ cost-driver attribution and syncs version-stratified ledgers in `observations/`.

### 2. Standalone / Re-Observation / A/B Diff Pass

When auditing a completed `work/<run-dir>`, backfilling archived suites after upgrading detector rules, or comparing two versions:

```sh
# Deterministic forensic extraction + canonical ledger sync
npm run bench:observe -- work/<run-dir>

# Re-observe all archived suites present in work/ + optional extra suites
npm run bench:observe -- --reobserve-archived work/phase5-e3-fault-matrix-r3-v0516

# Compare two observed suites or Rho versions side-by-side
npm run bench:observe -- --diff 2026-12-12-phase4-e2-revisability-v2 2026-12-12-phase5-e2-revisability-v2-v0516

# Optional read-only headless LLM synthesis section
npm run bench:observe -- work/<run-dir> --llm
```

Then inspect any newly opened or regressed `RHO-DEF-*` entries in `observations/RHO-DEFECT-LEDGER.md`:
1. Verify exact line numbers in `../Rho/src/...`, `../Rho-core/src/...`, or `../Rho-plugins/plugins/...` for any newly surfaced failure pattern.
2. If an unprecedented Rho defect pattern appears in `mcpErrorSamples`, `turn.files`, `<rho_work_state_digest>`, fault receipts, or paired step accuracy/latency diffs that is not yet covered by `DEFECT_CATALOG` (`RHO-DEF-001`..`013`), add a new permanent `RHO-DEF-0XX` detector rule to `harness/observer-agent.mjs` and `observations/defect-status.json`, then re-run `npm run bench:observe -- --reobserve-archived`.
3. When a Rho version fixes a cataloged defect and passes regression containers with `0` occurrences, update `observations/defect-status.json` (`"status": "verified-fixed"`, `"fixedInVersion": "<ver>"`) and run:
   ```sh
   npm run bench:observe -- --rebuild-ledger
   ```

### 3. Mandatory Hygiene & Package Verification

Always verify both the raw benchmark directory and the tracked repository before concluding an observation pass:

```sh
npm run bench:validate -- work/<run-dir>
npm run check:all
```

Never copy raw BixBench question prompts, gold answers, canary UUIDs, API credentials, private gateway URLs, or `/Users/...` host home paths into `observations/`.
