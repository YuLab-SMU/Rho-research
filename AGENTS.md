# Working on Rho-research

`Rho-research` is the dedicated scientific evaluation, benchmark orchestration,
and empirical experiment repository for Rho. It bridges the implementation
repositories (`../Rho`, `../Rho-core`, `../Rho-plugins`) and the manuscript
repository (`../Rho-paper`).

Read [README](README.md), [M5 research plan](docs/M5-RESEARCH-PLAN.md),
[Bioscience research roadmap](docs/BIOSCI-RESEARCH-ROADMAP.md), and the
[evaluation map](evaluation/evaluation-map.md) before launching new experiments
or updating claims.

## Ownership boundaries

| Repository | Responsibility |
| --- | --- |
| [Rho](https://github.com/YuLab-SMU/Rho) | Application container, composition, local service, WebUI, packaged operation Skills (`skills/rho/`) and product docs |
| [Rho-core](https://github.com/YuLab-SMU/Rho-core) | Optional managed execution, original request identity, retained execution facts and resident Host |
| [Rho-plugins](https://github.com/YuLab-SMU/Rho-plugins) | Functional components, domain resources and optional CLI, Skills, MCP and UI entries |
| [Rho-paper](https://github.com/YuLab-SMU/Rho-paper) | Manuscripts (`perspective/`, `systems-article/`), positioning ledgers (`PAPER.md`) and structural blueprints (`BLUEPRINT.md`) |
| `Rho-research` | Benchmark tasks/fixtures, isolated container & Agent trial harnesses, statistical `--retally` ledgers, literature evaluation corpus and reproducible figure/table scripts |

Optional external bioinformatics benchmark datasets and deterministic verifiers
live in the sibling `../rho-bio-eval` directory (referenced via `--eval-root`).
Keep large datasets, canary test items, raw transcripts and local run outputs
strictly inside ignored `work/`, `runs/` or `data/` directories.

## Research and evidence guardrails

1. **Human-Agent symmetry**: People and external Agents enter, understand,
   revise and continue the same shared work state. Do not design tasks or
   narratives that reduce Rho to a one-way Agent output reviewer or a general
   Agent harness replacement.
2. **Four separate facts**: Keep execution completion, artifact integrity,
   domain-owned scientific checks and model explanations separate in both
   harnesses and reports. Keep `completed`, `partial`, `abandoned`, `unknown`
   and `failed` as distinct endpoint categories.
3. **Three separate evidence layers**: System behavior, researcher use and
   scientific work quality require separate evidence and evaluators. Automated
   ablation or container runs never establish independent researcher usability
   or general scientific benefit.
4. **Task-episode unit**: One complete handoff-revision-recovery run is one
   sample. Never treat individual clicks, tool calls, notebook cells or repeated
   reads inside one run as independent samples.
5. **No silent retries & no hidden mutations**: Missing acknowledgements,
   timeouts or permission stops must never trigger automatic re-execution under
   a new identity. Never coach, edit files for or manually rescue a subject
   Agent during a benchmark run.
6. **Pre-registered quality gate & append-only `--retally`**: Formal
   optimization verdicts require a pre-locked non-inferiority margin (`--margin`,
   default `0.05` in `systems-article`) and deterministic paired task-cluster
   bootstrap intervals. Re-scoring archived runs via `--retally` appends to
   `retally-history.jsonl` without overwriting prior runs.
7. **Zero secret, host-path or canary leakage**: Never commit API tokens,
   private gateway URLs, absolute host home paths, raw transcripts or benchmark
   canary text (such as BixBench questions or gold answers) into tracked files.

## Bundled Agent skills

This repository ships its experiment workflows under `.claude/skills/`:

- `.claude/skills/rho-benchmark-runner/`: isolated Docker container runs for
  M5 capability ablations (`run-benchmark.mjs`) and public BixBench A/B probes
  (`run-bixbench-ab.mjs`), plus `--network=none` domain checks and leak
  auditing (`validate-benchmark-dir.mjs`).
- `.claude/skills/rho-benchmark-observer/`: read-only post-container Observer
  Agent workflow (`harness/observer-agent.mjs` / `npm run bench:observe`) that
  streams per-container telemetry into `work/<run-dir>/observer/` and keeps
  sanitized Rho defect cards updated in the fixed `observations/` ledger
  (`observations/RHO-DEFECT-LEDGER.md` and `observations/INDEX.md`).
- `.claude/skills/rho-research-evaluation/`: 5-mode literature inventory,
  deep-read synthesis, claim calibration, experiment design and strict package
  validation (`validate_research_package.py`).

## Verification

Run these checks before committing changes in `Rho-research`:

```sh
npm test                  # unit + offline --retally e2e tests for harness/trial-ledger.mjs
npm run check:evaluation  # strict validation of evaluation/ (28 paper notes, claims, protocols)
npm run check:links       # verify local Markdown links and anchors across docs/, evaluation/, experiments/
```

For completed container benchmark runs under `work/`, always run:

```sh
npm run bench:validate -- work/<run-dir>
```

Keep raw run folders in ignored `work/`. Promote sanitized summaries to
`evaluation/run-log.jsonl` and `experiments/` only after auditing model pinning,
domain checks and hygiene.
