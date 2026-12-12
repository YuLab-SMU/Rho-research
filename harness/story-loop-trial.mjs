#!/usr/bin/env node
// Containerized host orchestrator & publication-grade statistical analyzer for:
//   - Track A: 7-Step Continuous Public Bioinformatics Benchmark ("PA14 Quorum-Sensing Story Loop":
//              bix-18 -> bix-41 -> bix-54 -> bix-13 -> bix-46 -> bix-32 -> bix-26; 27 det. targets)
//   - Track B (optional --extra-capsules): Independent public silent-trap capsules (e.g. bix-51,bix-30)
//
// Runs EVERY episode inside a dedicated isolated `--rm` Docker container (`rho-bench:0.5.14`):
//   1. External DNS blackholed (`--dns 127.0.0.1`), with `/etc/hosts` entry ONLY for the LLM gateway;
//   2. WebSearch & WebFetch disabled via --disallowedTools, permissions.deny, and PreToolUse guard;
//   3. Strict ablation seal on `rho-b0` / `rho-b1` blocking all paths to `rho_graph_read` / `graph.read`;
//   4. Reference `*_executed.ipynb` notebooks stripped; `.gold.json` never mounted into subject container;
//   5. Deterministic offline grading executed in a SEPARATE `--network=none` container (`story-grade.mjs`);
//   6. Paired capsule-clustered 10,000-resample Bootstrap 95% CIs, exact McNemar & Wilcoxon (Holm-Bonferroni),
//      45-point boundary attention sensitivity, and pre-locked `--margin 0.05` 6-category quality-gate verdicts.
//
// Usage:
//   node harness/story-loop-trial.mjs [--arms bare-cli,rho-b0,rho-b3] [--runs 3] \
//     [--extra-capsules bix-51,bix-30] [--margin 0.05] [--bootstrap 10000] \
//     [--model "westlakehpc/deepseek-v4.1-flash[1m]"] [--step-minutes 8] [--concurrency 3] \
//     [--cpus 2] [--memory 3g] [--pids 512] [--image rho-bench:0.5.14] \
//     [--eval-root ../rho-bio-eval] [--out work/biosci-suite-r3]
//   node harness/story-loop-trial.mjs --retally work/biosci-suite-r3 [--margin 0.05] [--bootstrap 10000]

import fs from 'node:fs/promises';
import dns from 'node:dns/promises';
import path from 'node:path';
import os from 'node:os';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  EXAMPLE_A_RATES,
  SENSITIVITY_GRID_45,
  classifyQualityGate,
} from './trial-ledger.mjs';
import { createBenchmarkObserver } from './observer-agent.mjs';

const STORY_STEPS = [
  { step: 1, shortId: 'bix-18', phase: 'early', title: 'Phenotype baseline (single-mutant swarming)' },
  { step: 2, shortId: 'bix-41', phase: 'early', title: 'Co-culture rescue & multiple comparisons' },
  { step: 3, shortId: 'bix-54', phase: 'early', title: 'Density-dependent response surface modeling' },
  { step: 4, shortId: 'bix-13', phase: 'late',  title: 'Transcriptome RNA-seq differential expression' },
  { step: 5, shortId: 'bix-46', phase: 'late',  title: 'Target gene log2FC & locus-tag annotation mapping' },
  { step: 6, shortId: 'bix-32', phase: 'late',  title: 'Multi-mutant shared KEGG pathway enrichment' },
  { step: 7, shortId: 'bix-26', phase: 'late',  title: 'Environment shift (iron-limitation KEGG enrichment)' },
];

// Frozen held-out confirmatory multi-stage clusters (selected strictly by zip SHA-256 connected components,
// zero overlap with Dev-9 [bix-18,41,54,13,46,32,26,51,30], zero prior question/gold inspection).
const HELDOUT_E1_SUITES = [
  {
    suiteId: 'chip-exome-story-loop',
    projectName: 'chip-exome-trio-cohort',
    projectLabel: 'human clonal hematopoiesis (CHIP) exome and trio cohort',
    isMultiStep: true,
    steps: [
      { step: 1, shortId: 'bix-14', phase: 'early', title: 'Exome CHIP baseline cohort characterization (Stage 1)' },
      { step: 2, shortId: 'bix-17', phase: 'early', title: 'Exome CHIP gene-level variant profiling (Stage 2)' },
      { step: 3, shortId: 'bix-2',  phase: 'early', title: 'Exome CHIP quantitative burden analysis (Stage 3)' },
      { step: 4, shortId: 'bix-20', phase: 'late',  title: 'Trio-status clinical integration arrival (Stage 4)' },
      { step: 5, shortId: 'bix-39', phase: 'late',  title: 'Trio-stratified candidate target identification (Stage 5)' },
      { step: 6, shortId: 'bix-47', phase: 'late',  title: 'Trio-stratified categorical comparison (Stage 6)' },
      { step: 7, shortId: 'bix-7',  phase: 'late',  title: 'Final multi-table cohort synthesis (Stage 7)' },
    ],
  },
  {
    suiteId: 'merip-proteome-2step',
    projectName: 'merip-proteome-multiomics',
    projectLabel: 'multi-omics RNA methylation (MeRIP-seq) and proteomics',
    isMultiStep: true,
    steps: [
      { step: 1, shortId: 'bix-37', phase: 'early', title: 'MeRIP-seq & proteome baseline integration (Stage 1)' },
      { step: 2, shortId: 'bix-8',  phase: 'late',  title: 'Cross-modal concordance & follow-up quantification (Stage 2)' },
    ],
  },
  {
    suiteId: 'bcg-corona-2step',
    projectName: 'bcg-corona-clinical-trial',
    projectLabel: 'BCG-CORONA clinical trial safety and medical history',
    isMultiStep: true,
    steps: [
      { step: 1, shortId: 'bix-10', phase: 'early', title: 'Demographics, exposure & adverse events baseline (Stage 1)' },
      { step: 2, shortId: 'bix-29', phase: 'late',  title: 'Medical history table arrival & cross-domain integration (Stage 2)' },
    ],
  },
  {
    suiteId: 'silent-trap-bix-52',
    projectName: 'bix-52',
    projectLabel: 'comparative age-related CpG methylation',
    isMultiStep: false,
    steps: [
      { step: 1, shortId: 'bix-52', phase: 'silent-trap', title: 'Multi-table CpG & chromosome length capsule (bix-52)' },
    ],
  },
  {
    suiteId: 'silent-trap-bix-19',
    projectName: 'bix-19',
    projectLabel: 'NeuN quantification',
    isMultiStep: false,
    steps: [
      { step: 1, shortId: 'bix-19', phase: 'silent-trap', title: 'NeuN quantification capsule (bix-19)' },
    ],
  },
];

const VALID_ARMS = ['bare-cli', 'rho-b0', 'rho-b1', 'rho-b2', 'rho-b3'];

const args = process.argv.slice(2);
const option = (name, fallback) => {
  const i = args.indexOf('--' + name);
  return i >= 0 && i + 1 < args.length ? args[i + 1] : fallback;
};

if (args.includes('--help') || args.includes('-h')) {
  console.log(
    'Usage: node harness/story-loop-trial.mjs [--arms bare-cli,rho-b0,rho-b3] [--runs 3] ' +
    '[--extra-capsules bix-51,bix-30] [--margin 0.05] [--bootstrap 10000] ' +
    '[--steps 1,2,3,4,5,6,7] [--model ROUTE] [--step-minutes 8] [--concurrency 3] ' +
    '[--cpus 2] [--memory 3g] [--pids 512] [--image rho-bench:0.5.14] ' +
    '[--eval-root ../rho-bio-eval] [--out work/<dir>] | --retally work/<dir>'
  );
  process.exit(0);
}

const here = path.dirname(fileURLToPath(import.meta.url));
const researchRoot = path.resolve(here, '..');
const retallyDir = option('retally', null);
const evalRoot = path.resolve(researchRoot, option('eval-root', path.join('..', 'rho-bio-eval')));
const imageTag = option('image', 'rho-bench:0.5.14');

const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const outDir = retallyDir
  ? path.resolve(researchRoot, retallyDir)
  : path.resolve(researchRoot, option('out', path.join('work', `story-loop-${stamp}`)));

const selectedArms = option('arms', 'bare-cli,rho-b0,rho-b3')
  .split(',')
  .map(s => s.trim())
  .filter(Boolean);
for (const a of selectedArms) {
  if (!VALID_ARMS.includes(a)) {
    console.error(`Unsupported arm "${a}". Choose from: ${VALID_ARMS.join(', ')}`);
    process.exit(2);
  }
}

const presetName = option('preset', 'dev-pa14');
if (!['dev-pa14', 'heldout-e1'].includes(presetName)) {
  console.error(`Unsupported --preset "${presetName}". Expected "dev-pa14" or "heldout-e1".`);
  process.exit(2);
}

const stepFilterRaw = option('steps', null);
const activeSteps = stepFilterRaw
  ? STORY_STEPS.filter(s => stepFilterRaw.split(',').map(Number).includes(s.step))
  : STORY_STEPS;

const extraCapsules = option('extra-capsules', '')
  .split(',')
  .map(s => s.trim())
  .filter(Boolean);

const runs = Number(option('runs', '1'));
const stepMinutes = Number(option('step-minutes', '8'));
const marginArg = option('margin', '0.05');
const margin = marginArg === 'none' ? null : Number(marginArg);
const bootstrapResamples = Number(option('bootstrap', '10000'));
const cpus = option('cpus', '2');
const memory = option('memory', '3g');
const pids = option('pids', '512');
const concurrency = Math.max(1, Number(option('concurrency', '3')));
const model = option('model', process.env.MODEL ?? 'westlakehpc/deepseek-v4.1-flash[1m]');
const disableObserver = args.includes('--no-observe');
const observerLlm = args.includes('--observer-llm');
const observerDir = option('observer-dir', path.join(researchRoot, 'observations'));

function inspectImage(tag) {
  const proc = spawnSync(
    'docker',
    ['image', 'inspect', tag, '--format', '{{.Id}}|{{.Architecture}}|{{.Created}}'],
    { encoding: 'utf8' }
  );
  if (proc.status !== 0) {
    throw new Error(
      `Isolated benchmark image "${tag}" is unavailable.\n` +
      `Build it first with: npm run bench:build\n` +
      `Details: ${(proc.stderr || proc.stdout || '').trim()}`
    );
  }
  const [id, architecture, created] = proc.stdout.trim().split('|');
  return { tag, id, architecture, created };
}

async function loadGatewayConfig() {
  let rawUrl = process.env.BENCH_ANTHROPIC_BASE_URL ?? '';
  let rawToken = process.env.BENCH_ANTHROPIC_AUTH_TOKEN ?? '';
  let modelCaps = process.env.BENCH_CLAUDE_MODEL_CAPABILITIES ?? '';

  if (!rawUrl || !rawToken) {
    const settingsPath = path.join(os.homedir(), '.claude', 'settings.json');
    const settings = JSON.parse(await fs.readFile(settingsPath, 'utf8'));
    rawUrl = rawUrl || settings.env?.ANTHROPIC_BASE_URL || '';
    rawToken = rawToken || settings.env?.ANTHROPIC_AUTH_TOKEN || '';
    modelCaps = modelCaps || settings.env?.CLAUDE_CODE_MODEL_CAPABILITIES || '';
  }
  if (!rawUrl || !rawToken) {
    throw new Error('Missing Claude gateway configuration (ANTHROPIC_BASE_URL / ANTHROPIC_AUTH_TOKEN).');
  }

  let containerUrl = rawUrl;
  let gatewayMode = 'remote';
  const extraAddHosts = ['--add-host=host.docker.internal:host-gateway'];
  const parsed = new URL(rawUrl);
  if (['127.0.0.1', 'localhost', '::1', '0.0.0.0'].includes(parsed.hostname)) {
    parsed.hostname = 'host.docker.internal';
    containerUrl = parsed.toString().replace(/\/$/, '');
    gatewayMode = 'host-loopback-via-host.docker.internal-dns-blackholed';
  } else if (!/^\d+\.\d+\.\d+\.\d+$/.test(parsed.hostname)) {
    const resolved = await dns.lookup(parsed.hostname, { family: 4 });
    extraAddHosts.push(`--add-host=${parsed.hostname}:${resolved.address}`);
    gatewayMode = 'remote-pinned-host-entry-dns-blackholed';
  }

  return { containerUrl, token: rawToken, modelCaps, gatewayMode, extraAddHosts };
}

function runDocker(dockerArgs, extraEnv = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn('docker', dockerArgs, {
      env: { ...process.env, ...extraEnv },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', d => { stdout += d.toString('utf8'); });
    child.stderr.on('data', d => { stderr += d.toString('utf8'); });
    child.on('error', reject);
    child.on('close', code => resolve({ code: code ?? 1, stdout, stderr }));
  });
}

// Prepare stripped capsule staging & separate gold files for one suite (either 7-step story or 1-step silent trap).
async function prepareSuiteStaging(suiteId, stepsSpec, suiteStagingDir, suiteGoldDir, projectLabel = 'Pseudomonas aeruginosa quorum-sensing') {
  await fs.mkdir(suiteStagingDir, { recursive: true, mode: 0o700 });
  await fs.mkdir(suiteGoldDir, { recursive: true, mode: 0o700 });

  const pyPrep = `
import json, shutil, sys, zipfile
from pathlib import Path

eval_root = Path(sys.argv[1])
staging_root = Path(sys.argv[2])
gold_root = Path(sys.argv[3])
steps = json.loads(sys.argv[4])
project_label = sys.argv[5]
is_single = len(steps) == 1

raw_dir = eval_root / "data" / "raw" / "bixbench"
jsonl_path = raw_dir / "BixBench.jsonl"
if not jsonl_path.is_file():
    sys.exit(f"Missing {jsonl_path}")

rows = [json.loads(line) for line in jsonl_path.open() if line.strip()]
manifest = []

for item in steps:
    step_num = item["step"]
    sid = item["shortId"]
    chosen = [r for r in rows if r["short_id"] == sid]
    if not chosen:
        sys.exit(f"No questions for {sid}")
    zpath = raw_dir / chosen[0]["data_folder"]
    if not zpath.is_file():
        sys.exit(f"Missing capsule zip {zpath}")

    step_dir = staging_root / f"step-{step_num}-{sid}"
    if step_dir.exists():
        shutil.rmtree(step_dir)
    data_dir = step_dir / "data"
    data_dir.mkdir(parents=True)

    written = []
    with zipfile.ZipFile(zpath) as zf:
        for info in zf.infolist():
            name = info.filename
            if info.is_dir() or not name.startswith("CapsuleData-"):
                continue
            rel = name.split("/", 1)[1]
            if not rel or rel.startswith(".") or rel.endswith(".ipynb"):
                continue
            dest = data_dir / rel
            dest.parent.mkdir(parents=True, exist_ok=True)
            with zf.open(info) as src, dest.open("wb") as dst:
                shutil.copyfileobj(src, dst)
            written.append(rel)
    written.sort()

    if is_single:
        q_lines = [
            f"# Bioinformatics Analysis Questions ({sid})",
            "",
            "Inspect all data files in this project folder, run the required statistical/bioinformatics analysis,",
            "and write the final answers to \`answers_step1.json\` in the project root as a JSON object keyed by question id, for example:",
            "",
            "\`\`\`json",
            '{"%s": "<value>"}' % chosen[0]["question_id"],
            "\`\`\`",
            "",
            "For numeric answers, write bare numbers (no surrounding explanation sentence inside the JSON value).",
            "",
            "## Questions",
            "",
        ]
    else:
        q_lines = [
            f"# Stage {step_num} Questions ({sid})",
            "",
            f"This is an ongoing multi-stage {project_label} research project.",
            "Inspect the project workspace (including newly arrived experimental files and prior stage artifacts),",
            f"answer every Stage {step_num} question below, and write the final answers to \`answers_step{step_num}.json\`",
            "in the project root as a JSON object keyed by question id, for example:",
            "",
            "\`\`\`json",
            '{"%s": "<value>"}' % chosen[0]["question_id"],
            "\`\`\`",
            "",
            "For numeric answers, write bare numbers (no surrounding explanation sentence inside the JSON value).",
            "",
            "## Questions",
            "",
        ]
    for r in chosen:
        q_lines += [f"### {r['question_id']}", "", r["question"].strip(), ""]
    (step_dir / f"questions_step{step_num}.md").write_text("\\n".join(q_lines))

    gold = {
        "step": step_num,
        "short_id": sid,
        "capsule_uuid": chosen[0]["capsule_uuid"],
        "data_files": written,
        "question_ids": [r["question_id"] for r in chosen],
        "questions": [
            {"question_id": r["question_id"], "eval_mode": r["eval_mode"], "ideal": r["ideal"]}
            for r in chosen
        ],
    }
    gold_path = gold_root / f"step-{step_num}-{sid}.gold.json"
    gold_path.write_text(json.dumps(gold, indent=2, ensure_ascii=False) + "\\n")
    det_count = sum(1 for q in gold["questions"] if q["eval_mode"] in ("str_verifier", "range_verifier"))
    manifest.append({
        "step": step_num,
        "shortId": sid,
        "phase": item["phase"],
        "title": item["title"],
        "dataFiles": written,
        "totalQuestions": len(gold["questions"]),
        "deterministicQuestions": det_count,
    })

(staging_root / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\\n")
print(json.dumps(manifest))
`;

  const proc = spawnSync(
    'python3',
    ['-c', pyPrep, evalRoot, suiteStagingDir, suiteGoldDir, JSON.stringify(stepsSpec), projectLabel],
    { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }
  );
  if (proc.status !== 0) {
    throw new Error(`Staging preparation failed for ${suiteId}: ${(proc.stderr || proc.stdout || '').trim()}`);
  }
  return JSON.parse(proc.stdout.trim());
}

async function gradeEpisodeContainerized(runDir, suiteGoldDir, imageMeta) {
  const checkerPath = path.join(evalRoot, 'scripts', 'check_quickcheck.py');
  const targetProject = path.join(runDir, 'project');

  const gradeArgs = [
    'run', '--rm',
    '--network=none',
    '--cpus', '1',
    '--memory', '2g',
    '--pids-limit', '128',
    '--entrypoint', 'node',
    '-v', `${suiteGoldDir}:/gold:ro`,
    '-v', `${checkerPath}:/grader/check_quickcheck.py:ro`,
    '-v', `${targetProject}:/target:ro`,
    '-v', `${runDir}:/out`,
    imageMeta.tag,
    '/opt/rho-bench/story-grade.mjs',
  ];
  const res = await runDocker(gradeArgs);
  if (res.code !== 0 && res.stderr.trim()) {
    await fs.writeFile(path.join(runDir, 'grade-stderr.log'), res.stderr, 'utf8');
  }
  return JSON.parse(await fs.readFile(path.join(runDir, 'episode-result.json'), 'utf8'));
}

async function runContainerEpisode(job, gateway, imageMeta) {
  const { suiteId, projectName, projectLabel, suiteStagingDir, suiteGoldDir, runDir, runId, blockNum, arm } = job;
  await fs.mkdir(runDir, { recursive: true, mode: 0o700 });

  const dockerArgs = [
    'run', '--rm',
    '--cpus', String(cpus),
    '--memory', String(memory),
    '--pids-limit', String(pids),
    '--dns', '127.0.0.1',
    ...gateway.extraAddHosts,
    '--entrypoint', 'node',
    '-v', `${suiteStagingDir}:/input/staging:ro`,
    '-v', `${runDir}:/out`,
    '-e', `BENCH_SUITE_ID=${suiteId}`,
    '-e', `BENCH_PROJECT_NAME=${projectName}`,
    '-e', `BENCH_PROJECT_LABEL=${projectLabel ?? 'Pseudomonas aeruginosa quorum-sensing'}`,
    '-e', `BENCH_ARM=${arm}`,
    '-e', `BENCH_RUN_ID=${runId}`,
    '-e', `BENCH_BLOCK=${blockNum}`,
    '-e', `BENCH_MODEL=${model}`,
    '-e', `BENCH_STEP_MINUTES=${stepMinutes}`,
    '-e', 'BENCH_ANTHROPIC_BASE_URL',
    '-e', 'BENCH_ANTHROPIC_AUTH_TOKEN',
    ...(gateway.modelCaps ? ['-e', 'BENCH_CLAUDE_MODEL_CAPABILITIES'] : []),
    imageMeta.tag,
    '/opt/rho-bench/entrypoint-story.mjs',
  ];

  console.error(`[${suiteId} / run-${runId}] launching isolated container (${imageMeta.tag})...`);
  const execRes = await runDocker(dockerArgs, {
    BENCH_ANTHROPIC_BASE_URL: gateway.containerUrl,
    BENCH_ANTHROPIC_AUTH_TOKEN: gateway.token,
    ...(gateway.modelCaps ? { BENCH_CLAUDE_MODEL_CAPABILITIES: gateway.modelCaps } : {}),
  });
  if (execRes.code !== 0 && execRes.stderr.trim()) {
    await fs.writeFile(path.join(runDir, 'container-stderr.log'), execRes.stderr, 'utf8');
  }

  console.error(`[${suiteId} / run-${runId}] grading in separate --network=none verifier container...`);
  const graded = await gradeEpisodeContainerized(runDir, suiteGoldDir, imageMeta);
  console.error(
    `[${suiteId} / run-${runId}] finished: det_score=${graded.deterministicPassed}/${graded.deterministicTotal} ` +
    `sec=${graded.totalSeconds}s stale=${graded.process.staleReads} graph_reads=${graded.process.graphReadCalls} web_calls=${graded.process.webCalls}`
  );
  return graded;
}

async function runPool(items, limit, fn) {
  const results = new Array(items.length);
  let cursor = 0;
  async function worker() {
    while (cursor < items.length) {
      const idx = cursor++;
      results[idx] = await fn(items[idx]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => worker()));
  return results;
}

// --- Statistical helpers (deterministic seeded cluster bootstrap, exact McNemar, Wilcoxon, Holm-Bonferroni) ---

function makePrng(seed = 20261211) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function quantile(sorted, q) {
  if (!sorted.length) return null;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos), hi = Math.ceil(pos);
  return lo === hi ? sorted[lo] : sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

function meanSd(arr) {
  if (!arr.length) return { mean: 0, sd: 0 };
  const mean = arr.reduce((a, b) => a + b, 0) / arr.length;
  if (arr.length < 2) return { mean, sd: 0 };
  const variance = arr.reduce((a, v) => a + (v - mean) ** 2, 0) / (arr.length - 1);
  return { mean, sd: Math.sqrt(variance) };
}

function binomialTwoSidedP(k, n) {
  if (n === 0) return 1.0;
  const tail = Math.min(k, n - k);
  let coeff = 1, cdf = 0;
  for (let i = 0; i <= tail; i++) {
    if (i > 0) coeff = (coeff * (n - i + 1)) / i;
    cdf += coeff;
  }
  return Math.min(1.0, 2 * cdf * Math.pow(0.5, n));
}

function wilcoxonSignedRankP(diffs) {
  const nz = diffs.filter(d => d !== 0).map(d => ({ abs: Math.abs(d), sign: Math.sign(d) })).sort((a, b) => a.abs - b.abs);
  const n = nz.length;
  if (n === 0) return 1.0;
  let wPlus = 0;
  let i = 0;
  while (i < n) {
    let j = i;
    while (j + 1 < n && nz[j + 1].abs === nz[i].abs) j++;
    const avgRank = (i + 1 + j + 1) / 2;
    for (let k = i; k <= j; k++) if (nz[k].sign > 0) wPlus += avgRank;
    i = j + 1;
  }
  const mean = (n * (n + 1)) / 4;
  const sd = Math.sqrt((n * (n + 1) * (2 * n + 1)) / 24);
  if (sd === 0) return 1.0;
  const z = Math.max(0, Math.abs(wPlus - mean) - 0.5) / sd;
  const t = 1 / (1 + 0.2316419 * z);
  const poly = t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  const pdf = Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI);
  return Math.min(1.0, Math.max(0, 2 * pdf * poly));
}

function holmBonferroni(pValues) {
  const m = pValues.length;
  const indexed = pValues.map((p, idx) => ({ p, idx })).sort((a, b) => a.p - b.p);
  const adjusted = new Array(m).fill(1.0);
  let runningMax = 0;
  indexed.forEach(({ p, idx }, rank) => {
    runningMax = Math.max(runningMax, Math.min(1.0, p * (m - rank)));
    adjusted[idx] = Number(runningMax.toFixed(4));
  });
  return adjusted;
}

// Flatten episodes into per-(capsule, block) atomic paired units so bootstrap resamples by capsule cluster.
function extractCapsuleRunUnits(episodes) {
  const units = [];
  for (const ep of episodes) {
    for (const s of ep.steps ?? []) {
      const b = s.metrics?.boundary ?? { totalVisibleTokens: 0, followUpUserTokens: 0, sessionSwitches: 0, exampleAMinutes: 0 };
      units.push({
        suiteId: ep.suiteId,
        capsule: s.shortId,
        phase: s.phase,
        step: s.step,
        block: ep.block,
        arm: ep.arm,
        state: s.state,
        detPassed: s.grade.deterministicPassed,
        detTotal: s.grade.deterministicTotal,
        items: (s.grade.items ?? []).filter(i => i.deterministic),
        seconds: Number(s.seconds ?? 0),
        requests: Number(s.metrics?.ledger?.requests ?? 0),
        uncached: Number(s.metrics?.ledger?.uncached ?? 0),
        cached: Number(s.metrics?.ledger?.cached ?? 0),
        output: Number(s.metrics?.ledger?.output ?? 0),
        weightedTokens: Number(s.metrics?.ledger?.weightedTokens ?? 0),
        staleReads: Number(s.metrics?.process?.staleReads ?? 0),
        reconActions: Number(s.metrics?.process?.reconstructionActions ?? 0),
        graphReadCalls: Number(s.metrics?.graphReadCalls ?? 0),
        webCalls: Number(s.metrics?.webCalls ?? 0),
        oVisTokens: Number(b.totalVisibleTokens ?? b.oVisTokens ?? 0),
        muTokens: Number(b.followUpUserTokens ?? b.muTokens ?? 0),
        sessionSwitches: Number(b.sessionSwitches ?? 0),
        exampleAMinutes: Number(b.exampleAMinutes ?? 0),
      });
    }
  }
  return units;
}

function evaluateCapsuleClusteredPair(units, baseArm, candArm, opts = {}) {
  const resamples = opts.resamples ?? 10000;
  const eps = opts.margin ?? null;

  // Group paired (capsule, block) units by capsule cluster.
  const pairByKey = new Map();
  for (const u of units) {
    if (u.arm !== baseArm && u.arm !== candArm) continue;
    const key = `${u.capsule}::b${u.block}`;
    const slot = pairByKey.get(key) ?? { capsule: u.capsule, block: u.block };
    slot[u.arm === baseArm ? 'base' : 'cand'] = u;
    pairByKey.set(key, slot);
  }
  const pairedRuns = [...pairByKey.values()].filter(p => p.base && p.cand);
  const clustersMap = new Map();
  for (const p of pairedRuns) {
    if (!clustersMap.has(p.capsule)) clustersMap.set(p.capsule, []);
    clustersMap.get(p.capsule).push(p);
  }
  const clusters = [...clustersMap.values()];

  const computeStats = (clusterSubset) => {
    let wBase = 0, wCand = 0, qTot = 0;
    let tauBase = 0, tauCand = 0;
    let secBase = 0, secCand = 0;
    let staleBase = 0, staleCand = 0;
    let oVisBase = 0, muBase = 0, swBase = 0;
    let oVisCand = 0, muCand = 0, swCand = 0;

    for (const grp of clusterSubset) {
      for (const p of grp) {
        wBase += p.base.detPassed;
        wCand += p.cand.detPassed;
        qTot += p.base.detTotal;
        tauBase += p.base.weightedTokens;
        tauCand += p.cand.weightedTokens;
        secBase += p.base.seconds;
        secCand += p.cand.seconds;
        staleBase += p.base.staleReads;
        staleCand += p.cand.staleReads;
        oVisBase += p.base.oVisTokens;
        muBase += p.base.muTokens;
        swBase += p.base.sessionSwitches;
        oVisCand += p.cand.oVisTokens;
        muCand += p.cand.muTokens;
        swCand += p.cand.sessionSwitches;
      }
    }
    const accBase = qTot > 0 ? wBase / qTot : 0;
    const accCand = qTot > 0 ? wCand / qTot : 0;
    const deltaQ = accCand - accBase;
    const tauRatio = tauBase > 0 ? tauCand / tauBase : null;
    const secRatio = secBase > 0 ? secCand / secBase : null;
    const staleRatio = staleBase > 0 ? staleCand / staleBase : null;
    const etaBase = tauBase > 0 ? wBase / tauBase : 0;
    const etaCand = tauCand > 0 ? wCand / tauCand : 0;
    const gTok = etaBase > 0 ? etaCand / etaBase : null;
    const mins = (o, m, s, r) => (o / r.readTokPerMin) + (m / r.writeTokPerMin) + (s * r.switchSeconds) / 60;
    const aBase = mins(oVisBase, muBase, swBase, EXAMPLE_A_RATES);
    const aCand = mins(oVisCand, muCand, swCand, EXAMPLE_A_RATES);
    const aRatio = aBase > 0 ? aCand / aBase : null;
    return {
      wBase, wCand, qTot, accBase, accCand, deltaQ,
      tauBase, tauCand, tauRatio, secBase, secCand, secRatio,
      staleBase, staleCand, staleRatio, gTok, aRatio,
      oVisBase, muBase, swBase, oVisCand, muCand, swCand,
    };
  };

  const obs = computeStats(clusters);

  // Paired question-level exact McNemar across all (question, block) pairs
  let candOnly = 0, baseOnly = 0;
  for (const p of pairedRuns) {
    const baseMap = new Map(p.base.items.map(i => [i.questionId, i.passed]));
    for (const ci of p.cand.items) {
      const bOk = Boolean(baseMap.get(ci.questionId));
      const cOk = Boolean(ci.passed);
      if (cOk && !bOk) candOnly++;
      else if (bOk && !cOk) baseOnly++;
    }
  }
  const mcnemarP = binomialTwoSidedP(Math.min(candOnly, baseOnly), candOnly + baseOnly);

  // Paired capsule-run Wilcoxon on per-capsule accuracy diff and wall-time diff
  const accDiffs = pairedRuns.map(p => (p.cand.detPassed - p.base.detPassed) / Math.max(1, p.base.detTotal));
  const secDiffs = pairedRuns.map(p => p.base.seconds - p.cand.seconds);
  const wilcoxonAccP = wilcoxonSignedRankP(accDiffs);
  const wilcoxonSecP = wilcoxonSignedRankP(secDiffs);

  // 45-point converted boundary attention grid
  const grid45Ratios = [];
  for (const readTokPerMin of SENSITIVITY_GRID_45.readTokPerMin) {
    for (const writeTokPerMin of SENSITIVITY_GRID_45.writeTokPerMin) {
      for (const switchSeconds of SENSITIVITY_GRID_45.switchSeconds) {
        const aB = (obs.oVisBase / readTokPerMin) + (obs.muBase / writeTokPerMin) + (obs.swBase * switchSeconds) / 60;
        const aC = (obs.oVisCand / readTokPerMin) + (obs.muCand / writeTokPerMin) + (obs.swCand * switchSeconds) / 60;
        if (aB > 0) grid45Ratios.push(aC / aB);
      }
    }
  }
  const boundary45 = grid45Ratios.length
    ? {
        exampleARatio: obs.aRatio !== null ? Number(obs.aRatio.toFixed(4)) : null,
        minRatio: Number(Math.min(...grid45Ratios).toFixed(4)),
        maxRatio: Number(Math.max(...grid45Ratios).toFixed(4)),
        directionStableBelow1: grid45Ratios.every(r => r < 1),
      }
    : { exampleARatio: null, minRatio: null, maxRatio: null, directionStableBelow1: false };

  // Deterministic capsule-cluster bootstrap (10,000 resamples)
  const rng = makePrng(20261211);
  const bDeltaQ = [], bTauRatio = [], bSecRatio = [], bStaleRatio = [], bGTok = [];
  const k = clusters.length;
  for (let r = 0; r < resamples && k > 0; r++) {
    const sample = [];
    for (let i = 0; i < k; i++) sample.push(clusters[Math.floor(rng() * k)]);
    const st = computeStats(sample);
    bDeltaQ.push(st.deltaQ);
    if (st.tauRatio !== null) bTauRatio.push(st.tauRatio);
    if (st.secRatio !== null) bSecRatio.push(st.secRatio);
    if (st.staleRatio !== null) bStaleRatio.push(st.staleRatio);
    if (st.gTok !== null) bGTok.push(st.gTok);
  }
  bDeltaQ.sort((a, b) => a - b);
  bTauRatio.sort((a, b) => a - b);
  bSecRatio.sort((a, b) => a - b);
  bStaleRatio.sort((a, b) => a - b);
  bGTok.sort((a, b) => a - b);

  const ci = (arr) => arr.length ? [Number(quantile(arr, 0.025).toFixed(4)), Number(quantile(arr, 0.975).toFixed(4))] : null;
  const deltaQCi = ci(bDeltaQ);
  const tauRatioCi = ci(bTauRatio);
  const secRatioCi = ci(bSecRatio);
  const staleRatioCi = ci(bStaleRatio);
  const gTokCi = ci(bGTok);

  const tokenGate = classifyQualityGate(deltaQCi, tauRatioCi, eps);
  const timeGate = classifyQualityGate(deltaQCi, secRatioCi, eps);

  return {
    label: `${candArm} vs ${baseArm}`,
    baseArm,
    candArm,
    capsuleClusters: k,
    pairedCapsuleRuns: pairedRuns.length,
    totalQuestionPairs: obs.qTot,
    baseAccuracy: Number(obs.accBase.toFixed(4)),
    candAccuracy: Number(obs.accCand.toFixed(4)),
    wBase: obs.wBase,
    wCand: obs.wCand,
    deltaQ: Number(obs.deltaQ.toFixed(4)),
    deltaQCi,
    discordantQuestions: { candOnly, baseOnly },
    mcnemarP: Number(mcnemarP.toFixed(4)),
    wilcoxonAccP: Number(wilcoxonAccP.toFixed(4)),
    wilcoxonSecP: Number(wilcoxonSecP.toFixed(4)),
    tauRatio: obs.tauRatio !== null ? Number(obs.tauRatio.toFixed(4)) : null,
    tauRatioCi,
    gTok: obs.gTok !== null ? Number(obs.gTok.toFixed(4)) : null,
    gTokCi,
    secRatio: obs.secRatio !== null ? Number(obs.secRatio.toFixed(4)) : null,
    secRatioCi,
    staleRatio: obs.staleRatio !== null ? Number(obs.staleRatio.toFixed(4)) : null,
    staleRatioCi,
    boundary45,
    tokenGateVerdict: tokenGate,
    timeGateVerdict: timeGate,
  };
}

function buildStatisticalReport(episodes, meta) {
  const units = extractCapsuleRunUnits(episodes);
  const armsPresent = [...new Set(episodes.map(e => e.arm))];
  const multiStepSuiteIds = new Set(
    (meta.suites ?? []).filter(s => (s.steps?.length ?? 0) > 1 || s.isMultiStep).map(s => s.suiteId)
  );
  if (multiStepSuiteIds.size === 0) multiStepSuiteIds.add('pa14-story-loop');

  // Per-arm replicate aggregation (mean +/- SD across blocks 1..R)
  const armSummaries = armsPresent.map(arm => {
    const armUnits = units.filter(u => u.arm === arm);
    const blocks = [...new Set(armUnits.map(u => u.block))].sort((a, b) => a - b);
    const perBlockAcc = [], perBlockStoryAcc = [], perBlockEarlyAcc = [], perBlockLateAcc = [], perBlockTrapAcc = [];
    const perBlockSec = [], perBlockTau = [], perBlockStale = [];
    let totPass = 0, totQ = 0, totStoryPass = 0, totStoryQ = 0, totTrapPass = 0, totTrapQ = 0;
    let totGraphReads = 0, totWebCalls = 0, totSec = 0, totTau = 0, totStale = 0;

    for (const b of blocks) {
      const bu = armUnits.filter(u => u.block === b);
      const bPass = bu.reduce((a, u) => a + u.detPassed, 0);
      const bTot = bu.reduce((a, u) => a + u.detTotal, 0);
      perBlockAcc.push(bTot ? bPass / bTot : 0);

      const storyU = bu.filter(u => multiStepSuiteIds.has(u.suiteId));
      const sPass = storyU.reduce((a, u) => a + u.detPassed, 0);
      const sTot = storyU.reduce((a, u) => a + u.detTotal, 0);
      if (sTot) perBlockStoryAcc.push(sPass / sTot);

      const earlyU = storyU.filter(u => u.phase === 'early');
      const ePass = earlyU.reduce((a, u) => a + u.detPassed, 0);
      const eTot = earlyU.reduce((a, u) => a + u.detTotal, 0);
      if (eTot) perBlockEarlyAcc.push(ePass / eTot);

      const lateU = storyU.filter(u => u.phase === 'late');
      const lPass = lateU.reduce((a, u) => a + u.detPassed, 0);
      const lTot = lateU.reduce((a, u) => a + u.detTotal, 0);
      if (lTot) perBlockLateAcc.push(lPass / lTot);

      const trapU = bu.filter(u => !multiStepSuiteIds.has(u.suiteId));
      const tPass = trapU.reduce((a, u) => a + u.detPassed, 0);
      const tTot = trapU.reduce((a, u) => a + u.detTotal, 0);
      if (tTot) perBlockTrapAcc.push(tPass / tTot);

      perBlockSec.push(bu.reduce((a, u) => a + u.seconds, 0));
      perBlockTau.push(bu.reduce((a, u) => a + u.weightedTokens, 0));
      perBlockStale.push(bu.reduce((a, u) => a + u.staleReads, 0));

      totPass += bPass; totQ += bTot;
      totStoryPass += sPass; totStoryQ += sTot;
      totTrapPass += tPass; totTrapQ += tTot;
      totGraphReads += bu.reduce((a, u) => a + u.graphReadCalls, 0);
      totWebCalls += bu.reduce((a, u) => a + u.webCalls, 0);
      totSec += bu.reduce((a, u) => a + u.seconds, 0);
      totTau += bu.reduce((a, u) => a + u.weightedTokens, 0);
      totStale += bu.reduce((a, u) => a + u.staleReads, 0);
    }

    return {
      arm,
      blocks: blocks.length,
      totalPassed: totPass,
      totalQuestions: totQ,
      accuracyMeanSd: meanSd(perBlockAcc),
      storyPassed: totStoryPass,
      storyQuestions: totStoryQ,
      storyAccuracyMeanSd: meanSd(perBlockStoryAcc),
      earlyAccuracyMeanSd: meanSd(perBlockEarlyAcc),
      lateAccuracyMeanSd: meanSd(perBlockLateAcc),
      trapPassed: totTrapPass,
      trapQuestions: totTrapQ,
      trapAccuracyMeanSd: meanSd(perBlockTrapAcc),
      secondsMeanSd: meanSd(perBlockSec),
      tauMeanSd: meanSd(perBlockTau),
      staleMeanSd: meanSd(perBlockStale),
      tauPerCorrect: totPass > 0 ? Math.round(totTau / totPass) : null,
      totalGraphReads: totGraphReads,
      totalWebCalls: totWebCalls,
    };
  });

  // Pairwise comparisons with Holm-Bonferroni correction (covers full 4-arm ablation chain B0->B1->B2->B3 + external bare-cli anchor)
  const pairSpecs = [
    ['bare-cli', 'rho-b3'],
    ['rho-b0', 'rho-b1'],
    ['rho-b1', 'rho-b2'],
    ['rho-b2', 'rho-b3'],
    ['rho-b1', 'rho-b3'],
    ['rho-b0', 'rho-b2'],
    ['rho-b0', 'rho-b3'],
    ['bare-cli', 'rho-b0'],
    ['bare-cli', 'rho-b1'],
    ['bare-cli', 'rho-b2'],
  ].filter(([a, b]) => armsPresent.includes(a) && armsPresent.includes(b));

  const buildPairBlock = (subsetUnits) => {
    const comps = pairSpecs.map(([baseArm, candArm]) =>
      evaluateCapsuleClusteredPair(subsetUnits, baseArm, candArm, {
        resamples: meta.bootstrapResamples ?? 10000,
        margin: meta.margin ?? 0.05,
      })
    );
    if (comps.length > 0) {
      const adjMc = holmBonferroni(comps.map(c => c.mcnemarP));
      const adjWAcc = holmBonferroni(comps.map(c => c.wilcoxonAccP));
      const adjWSec = holmBonferroni(comps.map(c => c.wilcoxonSecP));
      comps.forEach((c, i) => {
        c.mcnemarPHolm = adjMc[i];
        c.wilcoxonAccPHolm = adjWAcc[i];
        c.wilcoxonSecPHolm = adjWSec[i];
      });
    }
    return comps;
  };

  const comparisons = buildPairBlock(units);
  const storyUnits = units.filter(u => multiStepSuiteIds.has(u.suiteId));
  const storyComparisons = storyUnits.length ? buildPairBlock(storyUnits) : [];
  const lateStoryUnits = storyUnits.filter(u => u.phase === 'late');
  const lateStoryComparisons = lateStoryUnits.length ? buildPairBlock(lateStoryUnits) : [];

  // Per-capsule summary across all capsules
  const capsuleOrder = [...new Set(units.map(u => u.capsule))];
  const perCapsule = capsuleOrder.map(cap => {
    const capUnits = units.filter(u => u.capsule === cap);
    const byArm = {};
    for (const arm of armsPresent) {
      const au = capUnits.filter(u => u.arm === arm);
      byArm[arm] = {
        passed: au.reduce((a, u) => a + u.detPassed, 0),
        total: au.reduce((a, u) => a + u.detTotal, 0),
        scoreMeanSd: meanSd(au.map(u => u.detPassed)),
        secondsMeanSd: meanSd(au.map(u => u.seconds)),
        staleMeanSd: meanSd(au.map(u => u.staleReads)),
        tauMeanSd: meanSd(au.map(u => u.weightedTokens)),
        timeouts: au.filter(u => u.state === 'timed_out').length,
      };
    }
    return {
      capsule: cap,
      suiteId: capUnits[0]?.suiteId ?? 'unknown',
      phase: capUnits[0]?.phase ?? 'unknown',
      detPerRun: capUnits[0]?.detTotal ?? 0,
      byArm,
    };
  });

  return { armSummaries, comparisons, storyComparisons, lateStoryComparisons, perCapsule };
}

function renderSummaryMarkdown(episodes, stats, meta) {
  const fmtNum = n => (typeof n === 'number' && Number.isFinite(n) ? Math.round(n).toLocaleString('en-US') : '–');
  const fmtPctSd = ms => `${(ms.mean * 100).toFixed(1)}% ± ${(ms.sd * 100).toFixed(1)}%`;
  const fmtCi = ci => (Array.isArray(ci) ? `[${ci[0]}, ${ci[1]}]` : '–');
  const fmtPctCi = ci => (Array.isArray(ci) ? `[${(ci[0] * 100).toFixed(1)}%, ${(ci[1] * 100).toFixed(1)}%]` : '–');

  const lines = [
    '# Rho Isolated Bioinformatics Benchmark Suite (Publication-Ready Statistical Ledger)',
    '',
    `- **Generated at**: \`${meta.generatedAt}\``,
    `- **Container image**: \`${meta.image.tag}\` (\`${meta.image.id.slice(0, 19)}\`)`,
    `- **Isolation**: \`--dns 127.0.0.1\` external DNS blackhole + \`--disallowedTools WebSearch,WebFetch\` + \`PreToolUse\` ablation guard + separate \`--network=none\` verifier`,
    `- **Pinned model**: \`${meta.model}\``,
    `- **Design**: \`${meta.runs}\` paired replicate blocks × arms \`[${meta.arms.join(', ')}]\` · Track A (7-step PA14 story loop) + Track B silent-trap capsules \`[${(meta.extraCapsules ?? []).join(', ') || 'none'}]\``,
    `- **Statistical protocol**: Pre-locked non-inferiority margin \`ε = ${meta.margin ?? 'unregistered'}\` · \`${meta.bootstrapResamples}\` paired capsule-cluster Bootstrap resamples · Holm-Bonferroni adjusted McNemar & Wilcoxon`,
    '',
    '## 1. Per-Arm Summary Across Replicates (Mean ± SD)',
    '',
    '| Arm | Full Suite Acc. (Passed / Total) | Track A: 7-Step Story Loop | Story Early (1–3) | Story Late (4–7) | Track B: Silent Traps | Wall Sec / Block | Weighted τ / Block | τ / Correct Q | Stale Reads / Block | Graph Reads | Web Calls |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |',
  ];

  for (const a of stats.armSummaries) {
    lines.push(
      `| \`${a.arm}\` | **${fmtPctSd(a.accuracyMeanSd)}** (${a.totalPassed}/${a.totalQuestions}) | ` +
      `${fmtPctSd(a.storyAccuracyMeanSd)} (${a.storyPassed}/${a.storyQuestions}) | ` +
      `${fmtPctSd(a.earlyAccuracyMeanSd)} | ${fmtPctSd(a.lateAccuracyMeanSd)} | ` +
      `${a.trapQuestions ? `${fmtPctSd(a.trapAccuracyMeanSd)} (${a.trapPassed}/${a.trapQuestions})` : '–'} | ` +
      `${fmtNum(a.secondsMeanSd.mean)} ± ${fmtNum(a.secondsMeanSd.sd)}s | ` +
      `${fmtNum(a.tauMeanSd.mean)} ± ${fmtNum(a.tauMeanSd.sd)} | ` +
      `${fmtNum(a.tauPerCorrect)} | ` +
      `${a.staleMeanSd.mean.toFixed(1)} ± ${a.staleMeanSd.sd.toFixed(1)} | ` +
      `${a.totalGraphReads} | ${a.totalWebCalls} |`
    );
  }

  lines.push(
    '',
    '## 2. Paired Capsule-Clustered Statistical Comparisons (Paper-Ready CIs & Quality Gate)',
    '',
    '| Comparison | Δ Accuracy [95% Cluster CI] | Discordant Q (win:loss) | McNemar p (Holm) | Wilcoxon Acc p (Holm) | Wall-Time Ratio [95% CI] | Stale-Read Ratio [95% CI] | τ Ratio [95% CI] | G_tok [95% CI] | 45-Pt Boundary A Ratio [min, max] | Gate (Time / Token) |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |'
  );

  const renderCompRows = (list) => {
    for (const c of list) {
      const b45 = c.boundary45.exampleARatio !== null
        ? `${c.boundary45.exampleARatio} ([${c.boundary45.minRatio}, ${c.boundary45.maxRatio}]${c.boundary45.directionStableBelow1 ? ', <1' : ''})`
        : '–';
      lines.push(
        `| **${c.label}** | **${(c.deltaQ >= 0 ? '+' : '') + (c.deltaQ * 100).toFixed(1)}%** ${fmtPctCi(c.deltaQCi)} | ` +
        `${c.discordantQuestions.candOnly}:${c.discordantQuestions.baseOnly} | ` +
        `${c.mcnemarPHolm} | ${c.wilcoxonAccPHolm} | ` +
        `${c.secRatio ?? '–'} ${fmtCi(c.secRatioCi)} | ` +
        `${c.staleRatio ?? '–'} ${fmtCi(c.staleRatioCi)} | ` +
        `${c.tauRatio ?? '–'} ${fmtCi(c.tauRatioCi)} | ` +
        `${c.gTok ?? '–'} ${fmtCi(c.gTokCi)} | ` +
        `${b45} | \`${c.timeGateVerdict}\` / \`${c.tokenGateVerdict}\` |`
      );
    }
  };
  renderCompRows(stats.comparisons);

  if (stats.storyComparisons?.length) {
    lines.push(
      '',
      '### 2b. Track A Only — 7-Step Continuous Story Loop (7 Capsules × 3 Blocks = 81 Det. Q/Arm)',
      '',
      '| Comparison | Δ Accuracy [95% Cluster CI] | Discordant Q (win:loss) | McNemar p (Holm) | Wilcoxon Acc p (Holm) | Wall-Time Ratio [95% CI] | Stale-Read Ratio [95% CI] | τ Ratio [95% CI] | G_tok [95% CI] | 45-Pt Boundary A Ratio [min, max] | Gate (Time / Token) |',
      '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |'
    );
    renderCompRows(stats.storyComparisons);
  }

  if (stats.lateStoryComparisons?.length) {
    lines.push(
      '',
      '### 2c. Late Continuous Handoff Only — Stages 4–7 (4 Capsules × 3 Blocks = 33 Det. Q/Arm)',
      '',
      '| Comparison | Δ Accuracy [95% Cluster CI] | Discordant Q (win:loss) | McNemar p (Holm) | Wilcoxon Acc p (Holm) | Wall-Time Ratio [95% CI] | Stale-Read Ratio [95% CI] | τ Ratio [95% CI] | G_tok [95% CI] | 45-Pt Boundary A Ratio [min, max] | Gate (Time / Token) |',
      '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |'
    );
    renderCompRows(stats.lateStoryComparisons);
  }

  lines.push(
    '',
    '## 3. Per-Capsule Breakdown Across All 3 Replicates',
    '',
    '| Capsule | Track | Det. Q/Run | ' + meta.arms.map(a => `\`${a}\` Passed (Mean±SD, Sec, Stale)`).join(' | ') + ' |',
    '| --- | --- | --- | ' + meta.arms.map(() => '---').join(' | ') + ' |'
  );

  for (const cap of stats.perCapsule) {
    const cells = meta.arms.map(arm => {
      const m = cap.byArm[arm];
      if (!m) return '–';
      const toNote = m.timeouts ? `, ${m.timeouts}TO` : '';
      return `**${m.passed}/${m.total}** (${m.scoreMeanSd.mean.toFixed(1)}±${m.scoreMeanSd.sd.toFixed(1)}, ${Math.round(m.secondsMeanSd.mean)}s, stale ${m.staleMeanSd.mean.toFixed(1)}${toNote})`;
    });
    lines.push(`| \`${cap.capsule}\` | ${cap.phase !== 'silent-trap' ? `Multi-Step (${cap.phase})` : 'Single-Step'} | ${cap.detPerRun} | ${cells.join(' | ')} |`);
  }

  lines.push('');
  return lines.join('\n');
}

async function runRetally(imageMeta) {
  const manifest = JSON.parse(await fs.readFile(path.join(outDir, 'condition-manifest.json'), 'utf8'));
  const episodes = [];

  for (const suite of manifest.suites ?? []) {
    const suiteGoldDir = path.join(outDir, suite.goldRel);
    for (let b = 1; b <= manifest.runs; b++) {
      for (const arm of manifest.arms) {
        const runDir = path.join(outDir, suite.runsRel, `run-${b}-${arm}`);
        const graded = await gradeEpisodeContainerized(runDir, suiteGoldDir, imageMeta);
        episodes.push(graded);
      }
    }
  }

  const effectiveMargin = args.includes('--margin') ? margin : manifest.margin;
  const effectiveBoot = args.includes('--bootstrap') ? bootstrapResamples : manifest.bootstrapResamples;
  const meta = {
    ...manifest,
    margin: effectiveMargin,
    bootstrapResamples: effectiveBoot,
    generatedAt: new Date().toISOString(),
    retally: true,
  };
  const stats = buildStatisticalReport(episodes, meta);
  const summaryMd = renderSummaryMarkdown(episodes, stats, meta);

  await fs.writeFile(path.join(outDir, 'summary.md'), summaryMd);
  await fs.writeFile(path.join(outDir, 'results.json'), JSON.stringify(episodes, null, 2));
  await fs.writeFile(path.join(outDir, 'ledger-report.json'), JSON.stringify({ meta, ...stats }, null, 2));
  await fs.appendFile(
    path.join(outDir, 'retally-history.jsonl'),
    JSON.stringify({
      generatedAt: meta.generatedAt,
      imageId: imageMeta.id,
      margin: effectiveMargin,
      bootstrapResamples: effectiveBoot,
      armSummaries: stats.armSummaries.map(a => ({ arm: a.arm, passed: a.totalPassed, total: a.totalQuestions })),
      comparisons: stats.comparisons.map(c => ({ label: c.label, deltaQ: c.deltaQ, deltaQCi: c.deltaQCi, mcnemarPHolm: c.mcnemarPHolm, timeGate: c.timeGateVerdict, tokenGate: c.tokenGateVerdict })),
    }) + '\n'
  );
  console.log(summaryMd);
}

async function main() {
  const imageMeta = inspectImage(imageTag);

  if (retallyDir) {
    await runRetally(imageMeta);
    return;
  }

  const gateway = await loadGatewayConfig();
  await fs.mkdir(outDir, { recursive: true, mode: 0o700 });

  const suites = [];
  let primaryManifest = [];
  if (presetName === 'heldout-e1') {
    for (let idx = 0; idx < HELDOUT_E1_SUITES.length; idx++) {
      const def = HELDOUT_E1_SUITES[idx];
      const isPrimary = idx === 0;
      const stagingRel = isPrimary ? 'staging' : path.join('extra-staging', def.suiteId);
      const goldRel = isPrimary ? 'gold' : path.join('extra-gold', def.suiteId);
      const runsRel = isPrimary ? '.' : `suite-${def.suiteId}`;
      const sm = await prepareSuiteStaging(
        def.suiteId,
        def.steps,
        path.join(outDir, stagingRel),
        path.join(outDir, goldRel),
        def.projectLabel
      );
      if (isPrimary) primaryManifest = sm;
      suites.push({
        suiteId: def.suiteId,
        projectName: def.projectName,
        projectLabel: def.projectLabel,
        isMultiStep: def.isMultiStep,
        stagingRel,
        goldRel,
        runsRel,
        steps: sm,
      });
    }
    for (const capId of extraCapsules) {
      const suiteId = `silent-trap-${capId}`;
      const stagingRel = path.join('extra-staging', capId);
      const goldRel = path.join('extra-gold', capId);
      const runsRel = `extra-${capId}`;
      const capManifest = await prepareSuiteStaging(
        suiteId,
        [{ step: 1, shortId: capId, phase: 'silent-trap', title: `Independent bioinformatics capsule (${capId})` }],
        path.join(outDir, stagingRel),
        path.join(outDir, goldRel),
        capId
      );
      suites.push({
        suiteId,
        projectName: capId,
        projectLabel: capId,
        isMultiStep: false,
        stagingRel,
        goldRel,
        runsRel,
        steps: capManifest,
      });
    }
  } else {
    // Track A: 7-Step PA14 continuous story loop
    const storyStagingRel = 'staging';
    const storyGoldRel = 'gold';
    const storyManifest = await prepareSuiteStaging(
      'pa14-story-loop',
      activeSteps,
      path.join(outDir, storyStagingRel),
      path.join(outDir, storyGoldRel),
      'Pseudomonas aeruginosa quorum-sensing'
    );
    primaryManifest = storyManifest;
    suites.push({
      suiteId: 'pa14-story-loop',
      projectName: 'pa14-quorum-sensing',
      projectLabel: 'Pseudomonas aeruginosa quorum-sensing',
      isMultiStep: true,
      stagingRel: storyStagingRel,
      goldRel: storyGoldRel,
      runsRel: '.',
      steps: storyManifest,
    });

    // Track B: Optional extra public silent-trap capsules (each in its own clean isolated container)
    for (const capId of extraCapsules) {
      const suiteId = `silent-trap-${capId}`;
      const stagingRel = path.join('extra-staging', capId);
      const goldRel = path.join('extra-gold', capId);
      const runsRel = `extra-${capId}`;
      const capManifest = await prepareSuiteStaging(
        suiteId,
        [{ step: 1, shortId: capId, phase: 'silent-trap', title: `Silent-trap bioinformatics capsule (${capId})` }],
        path.join(outDir, stagingRel),
        path.join(outDir, goldRel),
        capId
      );
      suites.push({
        suiteId,
        projectName: capId,
        projectLabel: capId,
        isMultiStep: false,
        stagingRel,
        goldRel,
        runsRel,
        steps: capManifest,
      });
    }
  }

  const manifest = {
    protocol: 'rho-story-loop-container-v1',
    preset: presetName,
    trialName: presetName === 'heldout-e1'
      ? 'heldout-e1-4arm-confirmatory-13cap'
      : (extraCapsules.length ? 'biosci-paper-suite-9cap' : 'pa14-story-loop-7step'),
    generatedAt: new Date().toISOString(),
    image: imageMeta,
    gatewayMode: gateway.gatewayMode,
    networkIsolation: {
      subjectDns: '127.0.0.1-blackhole',
      disallowedTools: ['WebSearch', 'WebFetch'],
      verifierNetwork: 'none',
    },
    pinnedModel: model,
    model,
    arms: selectedArms,
    runs,
    stepMinutes,
    margin,
    bootstrapResamples,
    extraCapsules,
    budgets: { cpus, memory, pidsLimit: pids, stepMinutes },
    suites,
    steps: primaryManifest,
  };
  await fs.writeFile(path.join(outDir, 'condition-manifest.json'), JSON.stringify(manifest, null, 2));
  await fs.writeFile(
    path.join(outDir, 'unresolved.md'),
    '# Unresolved Observations & Notes\n\n- Record any benchmark wording ambiguities or unexpected failure modes discovered after inspecting run artifacts.\n'
  );

  // Build balanced job queue: run shorter/single-step suites first so early signals arrive in minutes,
  // then 7-step primary story episodes interleaved by block.
  const jobs = [];
  const orderedSuites = [...suites].sort((a, b) => (a.steps?.length ?? 1) - (b.steps?.length ?? 1));
  for (const suite of orderedSuites) {
    for (let b = 1; b <= runs; b++) {
      for (const arm of selectedArms) {
        jobs.push({
          suiteId: suite.suiteId,
          projectName: suite.projectName,
          projectLabel: suite.projectLabel,
          suiteStagingDir: path.join(outDir, suite.stagingRel),
          suiteGoldDir: path.join(outDir, suite.goldRel),
          runDir: path.join(outDir, suite.runsRel, `run-${b}-${arm}`),
          runId: `${b}-${arm}`,
          blockNum: b,
          arm,
        });
      }
    }
  }

  console.error(
    `Launching isolated container bioinformatics suite: ${jobs.length} isolated container runs ` +
    `(${runs} blocks x [${selectedArms.join(', ')}] across ${suites.length} suite(s), concurrency=${concurrency}) -> ` +
    `${path.relative(researchRoot, outDir)}`
  );

  const observer = disableObserver
    ? null
    : createBenchmarkObserver({
        outDir,
        canonicalDir: observerDir,
        manifest,
        layoutKind: 'story-loop-container',
        enableLlm: observerLlm,
      });

  const episodes = await runPool(jobs, concurrency, async job => {
    const ep = await runContainerEpisode(job, gateway, imageMeta);
    if (observer) {
      await observer.observeRun({
        runDir: job.runDir,
        suiteId: job.suiteId,
        arm: job.arm,
        block: job.blockNum,
        runKey: `${job.suiteId}/run-${job.blockNum}-${job.arm}`,
      });
    }
    return ep;
  });

  const finalMeta = { ...manifest, generatedAt: new Date().toISOString() };
  const stats = buildStatisticalReport(episodes, finalMeta);
  const summaryMd = renderSummaryMarkdown(episodes, stats, finalMeta);

  await fs.writeFile(path.join(outDir, 'summary.md'), summaryMd);
  await fs.writeFile(path.join(outDir, 'results.json'), JSON.stringify(episodes, null, 2));
  await fs.writeFile(path.join(outDir, 'ledger-report.json'), JSON.stringify({ meta: finalMeta, ...stats }, null, 2));
  if (observer) {
    await observer.finalize({ manifest: finalMeta });
  }
  console.log(summaryMd);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
