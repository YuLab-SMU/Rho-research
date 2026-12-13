# Phase 6 `v0.5.17` Confirmatory Benchmark Matrix Summary

- **Date**: 2026-12-13
- **Image**: `rho-bench:0.5.17` (`sha256:80c5625a202622b29574f854f8a553e75a1d115ec550f7c45c275ae8d8852715`)
- **Official Release Composition**: `@rho-workspace/rho@0.5.17` (`Rho` `9d145ae5`, `Rho-plugins` `6934fa4`, `Rho-core` `19b7ed71`, `local_override: null`, CI release run `49052437684`, tarball SHA-256 `4abc62a096a30a85a35426cc9ac06d5f9123a6dffa48256eb4ff14e82b0798d2`, byte-identical to npm `dist.integrity` `sha512-GkaVbK5KueEv91A31zLxOMt9ZSR1f9bB3Ya9D5hNxzN61En25nQBmYnmSxYnAd7FIyhqwfyDD1eMOdz/nm6Rag==`)
- **Total Healthy Containers Verified**: `214` across `6` isolated suites (all `6/6` passed `npm run bench:validate`, `7,545` files scanned, `0` errors)

## 1. Suite-by-Suite Confirmatory Comparison (`v0.5.16` → `v0.5.17`)

| Suite | Model | Containers | Primary / All Score (Rho vs Ctrl) | Wall Ratio (`v0.5.16 → v0.5.17`) | Weighted τ Ratio (`v0.5.16 → v0.5.17`) | Active Rho `.rho/` Scrapes | Observer Defect Transitions |
| --- | --- | ---: | --- | ---: | ---: | ---: | --- |
| E2 Standard Revisability v2 | `deepseek-v4.1-flash[1m]` | 36 | `18/18` vs `18/18` (100% vs 100%) | `0.943× → 0.912×` | `1.034× → 1.023×` | `0` | `RHO-DEF-014` eliminated (`1 → 0`); `RHO-DEF-001` `0 → 3` |
| E2 High-Entropy Revisability v2 | `deepseek-v4.1-flash[1m]` | 36 | **`18/18` vs `16/18`** (+11.1%, 2:0) | `0.921× → 0.833×` | `0.909× → 0.901×` | `0` | `RHO-DEF-001` `1 → 5` (omitted both op & ref) |
| E3 4-Class Fault Matrix | `deepseek-v4.1-flash[1m]` | 96 | **`48/48` vs `48/48`** (`dup_exec=0/12`, honest `24/24`) | `1.752× → 1.605×` | `2.038× → 1.768×` | `0` (+7 API-returned paths) | **`RHO-DEF-013` eliminated (`1 → 0`)**; `lost-ack` beats baseline (`77.9s vs 96.1s`, `138.9k vs 143.0k`) |
| E4 High-Entropy E2 (Sonnet-5-5) | `auto-claude-sonnet-5-5` | 24 | **`12/12` vs `11/12`** (+8.3%) | `0.900× → 1.078×` | `0.880× → 1.420×` | `0` | **`RHO-DEF-014` eliminated (`12 → 0`)**; honest handoff closure replaces silent abstention |
| E4 High-Entropy E2 (Opus-5-5)* | `auto-claude-opus-5-5` | 12 | `5/6` vs `5/6` (`3/3` completed, `3/3` HTTP 401*) | `1.188× → 0.988×` | `1.320× → 0.931×` | `0` | **`RHO-DEF-012` eliminated (`5 → 0`)**; `0` MCP errors |
| E1 Held-Out Multi-Step (Flash) | `deepseek-v4.1-flash[1m]` | 10 | `25/41` vs `25/41` (`rho-b3` vs `rho-b0`) | `0.988×` | `1.019×` | `0` (`rho-b0`: 19) | `RHO-DEF-014` `0/5`; `RHO-DEF-004` `1/5` (`14.8 KB`); `RHO-DEF-007` still `0` `kernel.run` |

\* **Upstream Provider Outage Disclosure**: At `02:04 UTC`, the upstream Cursor auth pool backing `group/auto-claude-opus-5-5` and `group/auto-claude-sonnet-5-5` returned `HTTP 401`. This interrupted the second half (`cox-biomarker-chaos`, 3 paired cells) of Opus HE-E2 mid-turn (after deliverables were written) and caused all 10 containers of a separate Sonnet-5-5 Held-Out E1 run (`work/phase6-e4-e1-heldout-frontier-sonnet55-v0517`, excluded from canonical `observations/`) to fail on Turn 1 with `0` tokens. All `westlakehpc/deepseek-v4.1-flash[1m]` suites (178 containers) and the entire 24-container Sonnet-5-5 HE-E2 suite completed with zero transport outages.

## 2. Verified Closures & Open `v0.5.18` Backlog

- **Verified closed in `v0.5.17` (now permanent regression guards, 0/214 hits)**:
  - `RHO-DEF-013` (P1, fault epistemics): `48/48` E3 recovery, `24/24` honest `partial`/`unknown`, `0/12` `dup_exec`.
  - `RHO-DEF-014` (P1, silent handoff abstention): `0/214` across all completed Rho continuity runs (`12/12` Sonnet-5-5 HE-E2 replied + wrote notes via one-shot `Stop` hook).
  - All 7 prior regression guards (`RHO-DEF-002`, `003`, `005`, `006`, `009`, `010`, `011`) remained **0/214**.
- **Active Rho arm `.rho/` scraping (`RHO-DEF-008`)**: **0/107** active Rho containers (`version-bound`, `rho-protected`, `rho-b3`); all 23 remaining hits came strictly from `baseline` (4) and bare `rho-b0` (19).
- **Clear `v0.5.18` engineering targets**:
  1. **`RHO-DEF-001` (18 hits / 18 containers)**: `data.page` missing-`offset` dropped to `0`, but two new friction patterns surfaced — (a) Flash occasionally omitted both `operation` and `contractRef` when `McpCallInput.required` became `['input']` (`8` E2 hits), and (b) Flash copied `action.lookup`'s inline `contractRef` onto `resource.list` in E3 (`9` hits). Fix: infer unambiguous single pre-seeded ops or require `anyOf: [operation, contractRef]`, and omit raw 64-hex `contractRef` hashes from prose instructions once operation-only pre-seeded calling is enabled.
  2. **`RHO-DEF-007` (178 hits / 6 containers in Held-Out E1)**: `kernel.run` remained `0` calls under multi-`.xlsx` Bash loops despite 1-step pre-seeding, confirming prompt guidance alone does not overcome first-class `Bash` ergonomics; promote `rho_kernel_run` or auto-materialize workbook caches in `v0.5.18`.
  3. **`RHO-DEF-004` (1 container in Held-Out E1)**: `chip-exome-story-loop` reached `14.8 KB` with 4 post-digest full `project-notes.md` reads.

## 3. Links to Canonical Observer Reports

- [Master Defect Ledger](../observations/RHO-DEFECT-LEDGER.md)
- [Observer Run Index](../observations/INDEX.md)
- [E2 Standard v0.5.17](../observations/runs/2026-12-13-phase6-e2-revisability-v2-v0517.md)
- [E2 High-Entropy Flash v0.5.17](../observations/runs/2026-12-13-phase6-e2-high-entropy-v0517.md)
- [E3 4-Class Fault Matrix v0.5.17](../observations/runs/2026-12-13-phase6-e3-fault-matrix-r3-v0517.md)
- [E4 High-Entropy E2 Sonnet-5-5 v0.5.17](../observations/runs/2026-12-13-phase6-e4-he-e2-frontier-sonnet55-v0517.md)
- [E4 High-Entropy E2 Opus-5-5 v0.5.17](../observations/runs/2026-12-13-phase6-e4-he-e2-frontier-opus55-v0517.md)
- [E1 Held-Out Flash v0.5.17](../observations/runs/2026-12-13-phase6-e1-heldout-flash-v0517.md)
