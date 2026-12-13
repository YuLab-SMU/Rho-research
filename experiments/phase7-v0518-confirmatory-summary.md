# Phase 7 `v0.5.18` Confirmatory Benchmark Matrix Summary

- **Date**: 2026-12-13
- **Image**: `rho-bench:0.5.18` (`sha256:0bce31535c3b976642dfb396d47a7234aa4fd81d2260be70fb8d24762ed1f5bb`)
- **Official Release Composition**: `@rho-workspace/rho@0.5.18` (`Rho` `81bc1581`, `Rho-plugins` `0d49c8a`, `Rho-core` `19b7ed71`, `local_override: null`, CI full run `49077173080` 15/15, npm Release run `49077972643`, Sigstore transparency log `4373155641`, tarball SHA-256 `e6dd4d8a41f4e82166e1d202b7964ba30ff9ceea9b83b58f11dcccda5a9ad715`, byte-identical to npm `dist.integrity` `sha512-6VqrNoMbkpAcJpujskBwm4VtdRf22r2RnijBer3Q/guG8CxbFLh0JjqUxUIZptgUXr/nJglGfvMSd4oHSUL/+Q==`)
- **Total Healthy Containers Verified**: `214` across `6` isolated suites (all `6/6` passed `npm run bench:validate`, `7,703` files scanned, `0` errors, `0` warnings, `0` web calls)

## 1. Suite-by-Suite Confirmatory Comparison (`v0.5.17` → `v0.5.18`)

| Suite | Model | Containers | Primary / All Score (Rho vs Ctrl) | Wall Ratio (`v0.5.17 → v0.5.18`) | Weighted τ Ratio (`v0.5.17 → v0.5.18`) | Active Rho `.rho/` Scrapes | Key Observer Defect Transitions (`v0.5.17 → v0.5.18`) |
| --- | --- | ---: | --- | ---: | ---: | ---: | --- |
| E2 Standard Revisability v2 | `deepseek-v4.1-flash[1m]` | 36 | **`18/18` vs `18/18`** (100% vs 100%) | `0.912× → 0.949×` | `1.023× → 0.984×` | `0` | Active `version-bound`: **0 defects** (`71` MCP calls, `0` err; `RHO-DEF-001` `3 → 0` active, `1` malformed-JSON `_raw` on `text-only`); 45-pt attention `0.826×` (45/45 `< 1`) |
| E2 High-Entropy Revisability v2 | `deepseek-v4.1-flash[1m]` | 36 | `17/18` vs `18/18` (1 timeout on `deseq2--alpha r3`) | `0.833× → 1.077×` | `0.901× → 1.278×` (abs τ `-33%` to `-53%`) | `0` | `RHO-DEF-001` **`5 → 1`** (`0` `rho_call` err across 36 containers; 1 `rho_resolve` hallucinated `"files.resource.list"`); absolute mean τ dropped `237k/263k → 159.6k/124.9k` |
| E3 4-Class Fault Matrix | `deepseek-v4.1-flash[1m]` | 96 | **`48/48` vs `48/48`** (`dup_exec=0/12`, honest `24/24`) | `1.605× → 1.450×` | **`1.768× → 1.126×`** | `2` (+1 api-run, down from 7) | **`RHO-DEF-001` eliminated (`9 → 0` across 195 MCP calls)**; `lost-ack` beats bare CLI (`107.3s` vs `133.6s`, `103.2k` vs `155.0k` τ = `-33.4%`); `Δτ_cached = -3,275`, `-6.54` Bash/run |
| E4 High-Entropy E2 (Sonnet-5-5) | `group/auto-claude-sonnet-5-5` | 24 | **`12/12` vs `12/12`** (100% vs 100%) | `1.078× → 1.090×` | **`1.420× → 1.038×`** (primary `94.1k` vs `97.3k`) | `0` (`text-only`: 1 `--ignore=.rho`) | **`RHO-DEF-012` eliminated (`5 → 0`)**, **`RHO-DEF-001` eliminated (`1 → 0`)**, `Δτ_uncached` **`+28,769 → +13`** (`-99.95%`), active `version-bound` **0 defects** |
| E4 High-Entropy E2 (Opus-5-5) | `group/auto-claude-opus-5-5` | 12 | **`6/6` vs `6/6`** (100% healthy, 0 HTTP 401) | **`0.988× → 0.801×`** (`[0.695, 0.927]`) | **`0.931× → 0.906×`** (`-11.6k` τ/run) | `0` | **`RHO-DEF-012` `0`**, `0` `.rho/` scrapes; 3 residual `RHO-DEF-001` from `notes.append` inline `replies[0]` omitting `expectedVersion` |
| E1 Held-Out Multi-Step (Flash) | `deepseek-v4.1-flash[1m]` | 10 | `19/41` vs `26/41` (`rho-b3` timed out on `bix-10`/`bix-29`) | `0.988× → 1.050×` | `1.019× → 1.070×` | `3` (`rho-b0`: 29) | First-class **`rho_kernel_run` adopted `0 → 33` calls** (`RHO-DEF-007` eliminated on `merip-proteome` & `chip-exome`, `178/6 → 95/3`); max `project-notes.md` shrunk `14.8 KB → 5.7 KB`; `0` `RHO-DEF-001` |

## 2. Verified Architectural Improvements & Regression Guards

- **Turn-1 prefix tax & Claude tool-shape diet (`WP17`)**:
  - E3 paired weighted τ dropped from `2.038×` (`0.5.16`) → `1.768×` (`0.5.17`) → **`1.126×`** (`0.5.18`, 95% CI `[1.088, 1.191]`), with `lost-acknowledgement` finishing **19.7% faster and 33.4% cheaper than bare CLI**.
  - Sonnet-5-5 High-Entropy E2 `Δτ_uncached` collapsed from `+28,769` → **`+13` tokens** (`-99.95%`), cutting paired τ from `1.420×` (`160.8k`) → **`1.038×` (`91.5k`, `-43.1%` absolute cost)**.
  - Opus-5-5 High-Entropy E2 (`12/12` healthy) achieved statistically significant wall-time speedup **`0.801×` (`[0.695, 0.927]`)** and **`0.906×`** weighted τ (`-11,576` τ/run).
- **Zero-hash auto-resolve MCP (`WP16`)**:
  - Total `RHO-DEF-001` hits across 214 containers dropped **-72.2%** (`18/214 → 5/214`), with **`0` hits in E3 (195 MCP calls), `0` in Sonnet-5-5 E4, `0` in E1 Held-Out, and `0` `contractRef` mismatch / omitted-both / `data.page` / `resource.list` errors across all 214 containers**.
- **First-class `rho_kernel_run` & cold `.xlsx` manifest (`WP19`)**:
  - Organic `rho_kernel_run` adoption jumped from **`0` (`0.5.17`) → `33` calls (`0.5.18`)** in Held-Out E1 (`merip-proteome-2step` `7/8` in `186s` vs `rho-b0` `6/8` in `207s`, 0 defects; `chip-exome-story-loop` `0` `RHO-DEF-007`), cutting `Bash` calls by `-9.6/container`.
- **All 8 permanent regression guards (`RHO-DEF-002`, `003`, `005`, `006`, `009`, `010`, `011`, `013`)**: remained **0/214**.

## 3. Honest Open Limits & `v0.5.19` Backlog

1. **`RHO-DEF-001` (5 residual hits / 214 containers)**: `3` on Opus-5-5 where inline `notes.append` `replies[0]` omitted `expectedVersion` (make `expectedVersion` auto-resolved or explicitly shown in `notesInstructions` for inline `replies`), `1` on Flash HE-E2 (`rho_resolve` hallucinated `"files.resource.list"`), and `1` on Flash Std-E2 `text-only` (malformed JSON `_raw`).
2. **`RHO-DEF-014` (`2` hits in Held-Out E1 `rho-b3`, both hard-timeout partials)**: `silent-trap-bix-52` (`0/5`, 482s) and `bcg-corona-2step` (`0/8`, 964s) hit the 480s step timeout before normal exit, so the `Stop` hook never executed. Across all completed runs in all 6 suites (`214` containers), `unansweredHandedOffNotes` remained **0/214**.
3. **`RHO-DEF-004` (`1` container, `chip-exome-story-loop / rho-b3`)**: `notes.append` kept `project-notes.md` compact (`5.7 KB` / `94` lines vs `14.8 KB` in `0.5.17`), yet Flash still performed `3` post-digest full `Read` calls across 7 steps.
4. **E1 single-block timeout variance (`19/41` vs `26/41`)**: `bcg-corona-2step` (`rho-b3`) scored `8/8` (`593s`, `0` defects) on `0.5.18-rc1` but timed out on both steps (`0/8`, `964s`) on the 1-block `0.5.18` run; multi-replicate (`runs=3`) E1 runs are required for tight accuracy CIs.
5. **`.rho/` scrapes (`RHO-DEF-008`)**: active Rho arms had `5` total calls across `3/107` containers (`2` in E3 `rho-protected`, `3` in `chip-exome/rho-b3`), while `29/35` total hits came from bare `rho-b0` (`29`) and `1` control `text-only` hit was literally `--ignore=.rho` (Observer false positive to refine).

## 4. Links to Canonical Observer Reports

- [Master Defect Ledger](../observations/RHO-DEFECT-LEDGER.md)
- [Observer Run Index](../observations/INDEX.md)
- [E2 Standard v0.5.18](../observations/runs/2026-12-13-phase7-e2-revisability-v2-v0518.md)
- [E2 High-Entropy Flash v0.5.18](../observations/runs/2026-12-13-phase7-e2-high-entropy-v0518.md)
- [E3 4-Class Fault Matrix v0.5.18](../observations/runs/2026-12-13-phase7-e3-fault-matrix-r3-v0518.md)
- [E4 High-Entropy E2 Sonnet-5-5 v0.5.18](../observations/runs/2026-12-13-phase7-e4-he-e2-frontier-sonnet55-v0518.md)
- [E4 High-Entropy E2 Opus-5-5 v0.5.18](../observations/runs/2026-12-13-phase7-e4-he-e2-frontier-opus55-v0518.md)
- [E1 Held-Out Flash v0.5.18](../observations/runs/2026-12-13-phase7-e1-heldout-flash-v0518.md)
