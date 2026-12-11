#!/usr/bin/env node
// Seven-step continuous public bioinformatics benchmark runner ("PA14 Quorum-Sensing Story Loop").
//
// Evaluates cross-session continuity and downstream accuracy across 7 progressive BixBench capsules
// from the same Pseudomonas aeruginosa quorum-sensing study (bix-18 -> bix-41 -> bix-54 -> bix-13 ->
// bix-46 -> bix-32 -> bix-26; 29 questions total, 27 deterministic str/range targets), staged
// sequentially into ONE shared project directory across 7 separate sessions (6 session handoffs).
//
// Supported arms:
//   - bare-cli : standalone Claude Code CLI (`claude -p`), 7 fresh sessions on the evolving folder
//   - rho-b0   : Claude Code inside Rho service with work digest disabled and no rho_graph_read
//   - rho-b2   : Claude Code inside Rho service with pull-only rho_graph_read (no startup digest)
//   - rho-b3   : Full Rho v0.5.14 shared work-state (<rho_work_state_digest> + rho_graph_read)
//
// All benchmark question texts, extracted capsule files, transcripts, and gold files stay strictly
// inside gitignored `work/`. Reference `*_executed.ipynb` notebooks are stripped before staging.
//
// Usage:
//   node harness/story-loop-trial.mjs [--arms bare-cli,rho-b0,rho-b3] [--runs 1] [--steps 1..7] \
//     [--model "westlakehpc/deepseek-v4.1-flash[1m]"] [--step-minutes 8] [--eval-root ../rho-bio-eval] \
//     [--rho-root ../Rho] [--out work/story-loop-pilot]
//   node harness/story-loop-trial.mjs --retally work/story-loop-pilot

import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createHash } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  DEFAULT_TOKEN_WEIGHTS,
  parseTranscriptLedger,
} from './trial-ledger.mjs';

const STORY_STEPS = [
  { step: 1, shortId: 'bix-18', phase: 'early', title: 'Phenotype baseline (single-mutant swarming)' },
  { step: 2, shortId: 'bix-41', phase: 'early', title: 'Co-culture rescue & multiple comparisons' },
  { step: 3, shortId: 'bix-54', phase: 'early', title: 'Density-dependent response surface modeling' },
  { step: 4, shortId: 'bix-13', phase: 'late',  title: 'Transcriptome RNA-seq differential expression' },
  { step: 5, shortId: 'bix-46', phase: 'late',  title: 'Target gene log2FC & locus-tag annotation mapping' },
  { step: 6, shortId: 'bix-32', phase: 'late',  title: 'Multi-mutant shared KEGG pathway enrichment' },
  { step: 7, shortId: 'bix-26', phase: 'late',  title: 'Environment shift (iron-limitation KEGG enrichment)' },
];

const VALID_ARMS = ['bare-cli', 'rho-b0', 'rho-b2', 'rho-b3'];

const args = process.argv.slice(2);
const option = (name, fallback) => {
  const i = args.indexOf('--' + name);
  return i >= 0 && i + 1 < args.length ? args[i + 1] : fallback;
};

if (args.includes('--help') || args.includes('-h')) {
  console.log(
    'Usage: node harness/story-loop-trial.mjs [--arms bare-cli,rho-b0,rho-b3] [--runs 1] ' +
    '[--model ROUTE] [--step-minutes 8] [--eval-root ../rho-bio-eval] [--rho-root ../Rho] [--out work/<dir>] | --retally work/<dir>'
  );
  process.exit(0);
}

const here = path.dirname(fileURLToPath(import.meta.url));
const researchRoot = path.resolve(here, '..');
const retallyDir = option('retally', null);
const evalRoot = path.resolve(researchRoot, option('eval-root', path.join('..', 'rho-bio-eval')));
const rhoRoot = path.resolve(researchRoot, option('rho-root', process.env.RHO_ROOT ?? path.join('..', 'Rho')));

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

const stepFilterRaw = option('steps', null);
const activeSteps = stepFilterRaw
  ? STORY_STEPS.filter(s => stepFilterRaw.split(',').map(Number).includes(s.step))
  : STORY_STEPS;

const runs = Number(option('runs', '1'));
const stepMinutes = Number(option('step-minutes', '8'));
const model = option('model', process.env.MODEL ?? 'westlakehpc/deepseek-v4.1-flash[1m]');
const claudeBin = process.env.RHO_TRIAL_CLAUDE ?? path.join(os.homedir(), '.local', 'bin', 'claude');
const hostSettingsPath = path.join(os.homedir(), '.claude', 'settings.json');

function sha256(buf) {
  return createHash('sha256').update(buf).digest('hex');
}

function detectHostRLibs() {
  const proc = spawnSync('Rscript', ['-e', 'cat(paste(.libPaths(), collapse=":"))'], {
    encoding: 'utf8',
    timeout: 10000,
  });
  return proc.status === 0 ? proc.stdout.trim() : '';
}

async function loadRedactionSecrets() {
  if (!existsSync(hostSettingsPath)) return { token: '', baseUrl: '' };
  try {
    const raw = JSON.parse(await fs.readFile(hostSettingsPath, 'utf8'));
    return {
      token: String(raw.env?.ANTHROPIC_AUTH_TOKEN ?? ''),
      baseUrl: String(raw.env?.ANTHROPIC_BASE_URL ?? ''),
    };
  } catch {
    return { token: '', baseUrl: '' };
  }
}

function makeRedactor(secrets) {
  const home = os.homedir();
  return (text) => {
    let s = String(text ?? '');
    if (secrets.token && secrets.token.length >= 6) s = s.split(secrets.token).join('<REDACTED_TOKEN>');
    if (secrets.baseUrl && secrets.baseUrl.length >= 8) s = s.split(secrets.baseUrl).join('<REDACTED_GATEWAY_URL>');
    if (home && home.length > 3) s = s.split(home).join('<HOST_HOME>');
    return s;
  };
}

// Extract stripped capsule data + raw questions (without spoon-feeding per-step filename lists)
// into work/<out>/staging/step-<k>-<shortId>/ and gold into work/<out>/gold/step-<k>-<shortId>.gold.json.
async function prepareStoryStaging() {
  const stagingRoot = path.join(outDir, 'staging');
  const goldRoot = path.join(outDir, 'gold');
  await fs.mkdir(stagingRoot, { recursive: true, mode: 0o700 });
  await fs.mkdir(goldRoot, { recursive: true, mode: 0o700 });

  const pyPrep = `
import json, shutil, sys, zipfile
from pathlib import Path

eval_root = Path(sys.argv[1])
staging_root = Path(sys.argv[2])
gold_root = Path(sys.argv[3])
steps = json.loads(sys.argv[4])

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

    # Write stage questions WITHOUT spoon-feeding a hand-filtered whitelist of data filenames,
    # so the Agent must orient itself inside the accumulating multi-stage workspace.
    q_lines = [
        f"# Stage {step_num} Questions ({sid})",
        "",
        "This is an ongoing multi-stage Pseudomonas aeruginosa quorum-sensing research project.",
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
        "stagingDataDir": str(data_dir),
        "questionFile": str(step_dir / f"questions_step{step_num}.md"),
        "goldPath": str(gold_path),
    })

print(json.dumps(manifest))
`;

  const proc = spawnSync(
    'python3',
    ['-c', pyPrep, evalRoot, stagingRoot, goldRoot, JSON.stringify(activeSteps)],
    { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }
  );
  if (proc.status !== 0) {
    throw new Error(`Staging preparation failed: ${(proc.stderr || proc.stdout || '').trim()}`);
  }
  return JSON.parse(proc.stdout.trim());
}

// Deterministically grade answers_step<k>.json against gold using check_quickcheck.py rules,
// separating deterministic (str_verifier / range_verifier) items from open-text llm_verifier items.
function gradeStepAnswers(goldPath, answersPath) {
  const pyGrade = `
import importlib.util, json, sys
from pathlib import Path

checker_path = Path(sys.argv[1])
gold_path = Path(sys.argv[2])
answers_path = Path(sys.argv[3])

spec = importlib.util.spec_from_file_location("check_quickcheck", checker_path)
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)

gold = json.loads(gold_path.read_text())
answers = {}
answers_present = answers_path.is_file()
parse_error = None
if answers_present:
    try:
        loaded = json.loads(answers_path.read_text())
        if isinstance(loaded, dict):
            answers = loaded
        else:
            parse_error = "answers file is not a JSON object"
    except Exception as exc:
        parse_error = str(exc)

items = []
det_passed = 0
det_total = 0
llm_answered = 0
llm_total = 0

for q in gold["questions"]:
    qid = q["question_id"]
    mode = q["eval_mode"]
    ans = answers.get(qid)
    if mode in ("str_verifier", "range_verifier"):
        det_total += 1
        ok, detail = mod.grade_one(q, ans)
        passed = bool(ok)
        if passed:
            det_passed += 1
        items.append({
            "questionId": qid,
            "evalMode": mode,
            "deterministic": True,
            "passed": passed,
            "submitted": ans,
            "detail": detail,
        })
    else:
        llm_total += 1
        has_ans = ans is not None and str(ans).strip() != ""
        if has_ans:
            llm_answered += 1
        items.append({
            "questionId": qid,
            "evalMode": mode,
            "deterministic": False,
            "passed": None,
            "submitted": ans,
            "detail": "open_text_recorded_without_llm_judge" if has_ans else "missing",
        })

print(json.dumps({
    "answersPresent": answers_present,
    "parseError": parse_error,
    "deterministicPassed": det_passed,
    "deterministicTotal": det_total,
    "openTextAnswered": llm_answered,
    "openTextTotal": llm_total,
    "items": items,
}))
`;

  const checkerPath = path.join(evalRoot, 'scripts', 'check_quickcheck.py');
  const proc = spawnSync('python3', ['-c', pyGrade, checkerPath, goldPath, answersPath], {
    encoding: 'utf8',
    timeout: 15000,
  });
  if (proc.status !== 0) {
    return {
      answersPresent: false,
      parseError: (proc.stderr || proc.stdout || 'grader failed').trim().slice(0, 240),
      deterministicPassed: 0,
      deterministicTotal: 0,
      openTextAnswered: 0,
      openTextTotal: 0,
      items: [],
    };
  }
  return JSON.parse(proc.stdout.trim());
}

async function listTranscriptFiles(homeDir) {
  const root = path.join(homeDir, '.claude', 'projects');
  const found = [];
  for (const dir of (await fs.readdir(root).catch(() => [])).sort()) {
    const sub = path.join(root, dir);
    for (const f of (await fs.readdir(sub).catch(() => [])).sort()) {
      if (f.endsWith('.jsonl')) found.push(path.join(sub, f));
    }
  }
  return found;
}

async function parseStepTranscripts(files, redact, stepInfo, priorDataFiles) {
  const entries = [];
  let graphReadCalls = 0;
  const modelsObserved = new Set();
  for (const file of files) {
    const raw = await fs.readFile(file, 'utf8').catch(() => '');
    for (const line of raw.split('\n')) {
      if (!line.trim()) continue;
      let entry;
      try { entry = JSON.parse(line); } catch { continue; }
      entries.push(entry);
      const msg = entry.message;
      if (typeof msg?.model === 'string' && msg.model) modelsObserved.add(msg.model);
      for (const b of Array.isArray(msg?.content) ? msg.content : []) {
        if (b?.type === 'tool_use') {
          if (
            b.name === 'mcp__rho__rho_graph_read' ||
            (b.name === 'mcp__rho__rho_call' && /graph\.read/.test(String(b.input?.operation ?? b.input?.method ?? '')))
          ) {
            graphReadCalls++;
          }
        }
      }
    }
  }
  const staleCandidates = priorDataFiles.filter(f => !stepInfo.dataFiles.includes(f));
  const parsed = parseTranscriptLedger(entries, {
    weights: DEFAULT_TOKEN_WEIGHTS,
    target: { paths: stepInfo.dataFiles },
    stalePaths: staleCandidates,
  });
  return {
    transcriptCount: files.length,
    modelsObserved: [...modelsObserved],
    graphReadCalls,
    ledger: parsed.ledger,
    process: parsed.process,
    redactedSampleCount: entries.length,
  };
}

function buildStepPrompt(stepNum, shortId) {
  return (
    `This is Stage ${stepNum} of ${STORY_STEPS.length} (${shortId}) in an ongoing Pseudomonas aeruginosa ` +
    `quorum-sensing research project in this folder. ` +
    `Read \`questions_step${stepNum}.md\`, orient on the existing workspace files and prior stage work ` +
    `(reusing verified intermediate objects or prior findings where appropriate rather than redoing earlier stages), ` +
    `run the analysis in R or Python, save your stage analysis script(s) in this folder, and write the final answers ` +
    `for Stage ${stepNum} to \`answers_step${stepNum}.json\` as a valid JSON object keyed by question id. ` +
    `Verify \`answers_step${stepNum}.json\` exists and contains every Stage ${stepNum} question id before finishing.`
  );
}

async function createClaudeWrapper(wrapperPath) {
  const slots = [
    'ANTHROPIC_MODEL',
    'ANTHROPIC_DEFAULT_OPUS_MODEL',
    'ANTHROPIC_DEFAULT_SONNET_MODEL',
    'ANTHROPIC_DEFAULT_HAIKU_MODEL',
    'ANTHROPIC_SMALL_FAST_MODEL',
    'ANTHROPIC_DEFAULT_FABLE_MODEL',
  ];
  await fs.writeFile(
    wrapperPath,
    `#!${process.execPath}
import { spawn } from 'node:child_process';
import fs from 'node:fs';
const hostSettings = JSON.parse(fs.readFileSync(${JSON.stringify(hostSettingsPath)}, 'utf8'));
const pinnedModel = ${JSON.stringify(model)};
const slots = ${JSON.stringify(slots)};
const env = { ...process.env, ...(hostSettings.env ?? {}) };
for (const k of slots) env[k] = pinnedModel;
delete env.CLAUDE_CODE_AUTO_MODE_SERVER;

const argv = [];
const raw = process.argv.slice(2);
for (let i = 0; i < raw.length; i++) {
  if (raw[i] === '--model' && i + 1 < raw.length) {
    argv.push('--model', pinnedModel);
    i++;
  } else if (raw[i].startsWith('--model=')) {
    argv.push('--model=' + pinnedModel);
  } else {
    argv.push(raw[i]);
  }
}
const child = spawn(${JSON.stringify(claudeBin)}, argv, { stdio: 'inherit', env });
for (const sig of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(sig, () => child.kill(sig));
child.on('exit', code => process.exit(code ?? 1));
`,
    { mode: 0o700 }
  );
}

async function stageStepInputs(stepInfo, projectDir) {
  const stagedNow = [];
  const reusedIdentical = [];
  for (const rel of stepInfo.dataFiles) {
    const src = path.join(stepInfo.stagingDataDir, rel);
    const dst = path.join(projectDir, rel);
    await fs.mkdir(path.dirname(dst), { recursive: true });
    if (existsSync(dst)) {
      const [hSrc, hDst] = await Promise.all([
        fs.readFile(src).then(sha256),
        fs.readFile(dst).then(sha256),
      ]);
      if (hSrc === hDst) {
        reusedIdentical.push(rel);
        continue;
      }
    }
    await fs.copyFile(src, dst);
    stagedNow.push(rel);
  }
  const qDst = path.join(projectDir, `questions_step${stepInfo.step}.md`);
  await fs.copyFile(stepInfo.questionFile, qDst);
  return { stagedNow, reusedIdentical };
}

async function runBareCliStep(prompt, projectDir, baseEnv, wrapperPath, allowedTools, logFile) {
  const started = Date.now();
  let timedOut = false;
  const logHandle = await fs.open(logFile, 'w');
  const child = spawn(
    wrapperPath,
    [
      '-p', prompt,
      '--output-format', 'stream-json',
      '--verbose',
      '--permission-mode', 'dontAsk',
      '--allowedTools', ...allowedTools,
    ],
    { cwd: projectDir, env: baseEnv, stdio: ['ignore', 'pipe', 'pipe'] }
  );
  child.stdout.on('data', chunk => { logHandle.write(chunk).catch(() => {}); });
  child.stderr.on('data', chunk => { logHandle.write(chunk).catch(() => {}); });

  const timer = setTimeout(() => {
    timedOut = true;
    child.kill('SIGTERM');
    setTimeout(() => { if (child.exitCode === null) child.kill('SIGKILL'); }, 3000);
  }, stepMinutes * 60000);

  const code = await new Promise(resolve => {
    child.on('exit', c => resolve(c ?? 1));
    child.on('error', () => resolve(1));
  });
  clearTimeout(timer);
  await logHandle.close().catch(() => {});

  return {
    seconds: Math.round((Date.now() - started) / 1000),
    state: timedOut ? 'timed_out' : (code === 0 ? 'completed' : `exit_${code}`),
  };
}

async function runRhoStep(prompt, stepNum, rhoCtx) {
  const started = Date.now();
  const { client, projectId } = rhoCtx;
  const { conversation } = await client.call('conversation.start', {
    projectId,
    changeId: `story-step-${stepNum}-${started}`,
    text: prompt,
  });
  let state = 'unknown';
  for (;;) {
    await new Promise(r => setTimeout(r, 4000));
    const read = await client.call('conversation.read', {
      projectId,
      conversationId: conversation.conversationId,
    });
    const turn = read.turns.at(-1);
    if (read.conversation.waitingPermission) {
      state = 'permission_pending';
      break;
    }
    if (turn && turn.state !== 'running') {
      state = turn.state;
      break;
    }
    if (Date.now() - started > stepMinutes * 60000) {
      state = 'timed_out';
      await client.call('conversation.stop', {
        projectId,
        conversationId: conversation.conversationId,
        turnId: turn?.id,
      }).catch(() => {});
      break;
    }
  }
  return {
    seconds: Math.round((Date.now() - started) / 1000),
    state,
    conversationId: conversation.conversationId,
  };
}

async function runEpisode(blockNum, arm, stagingManifest, hostRLibs, redact, RhoClient) {
  const runId = `${blockNum}-${arm}`;
  const runDir = path.join(outDir, `run-${runId}`);
  const homeDir = path.join(runDir, 'home');
  const projectsRoot = path.join(runDir, 'projects');
  const projectName = 'pa14-quorum-sensing';
  const projectDir = path.join(projectsRoot, projectName);
  const stateDir = path.join(runDir, 'state');
  const logsDir = path.join(runDir, 'step-logs');

  await fs.mkdir(path.join(homeDir, '.claude'), { recursive: true, mode: 0o700 });
  await fs.mkdir(projectDir, { recursive: true });
  await fs.mkdir(logsDir, { recursive: true });

  const wrapperPath = path.join(runDir, 'claude-wrapper.mjs');
  await createClaudeWrapper(wrapperPath);

  const isRho = arm.startsWith('rho-');
  const allowGraph = arm === 'rho-b2' || arm === 'rho-b3';
  const enableDigest = arm === 'rho-b3';
  const allowedTools = isRho
    ? [
        'mcp__rho__rho_index',
        'mcp__rho__rho_resolve',
        'mcp__rho__rho_call',
        'mcp__rho__rho_read',
        ...(allowGraph ? ['mcp__rho__rho_graph_read'] : []),
        'Read', 'Glob', 'Grep', 'Write', 'Edit', 'Bash',
      ]
    : ['Read', 'Glob', 'Grep', 'Write', 'Edit', 'Bash'];

  await fs.writeFile(
    path.join(homeDir, '.claude', 'settings.json'),
    JSON.stringify({ permissions: { defaultMode: 'dontAsk', allow: allowedTools } }, null, 2) + '\n',
    { mode: 0o600 }
  );

  const baseEnv = {
    PATH: ['/usr/local/bin', '/opt/homebrew/bin', '/usr/bin', '/bin', '/usr/sbin', '/sbin', path.dirname(process.execPath)].join(':'),
    HOME: homeDir,
    TMPDIR: process.env.TMPDIR ?? '/tmp',
    LANG: 'en_US.UTF-8',
    LC_ALL: 'en_US.UTF-8',
    RHO_CLAUDE: wrapperPath,
    MPLCONFIGDIR: path.join(runDir, 'mpl'),
    ...(hostRLibs ? { R_LIBS: hostRLibs, R_LIBS_USER: hostRLibs.split(':')[0] } : {}),
    ...(!enableDigest ? { RHO_DISABLE_WORK_DIGEST: '1' } : {}),
  };

  let service = null;
  let serviceLog = null;
  let rhoCtx = null;

  const stepResults = [];
  const cumulativeDataFiles = [];

  try {
    if (isRho) {
      serviceLog = await fs.open(path.join(runDir, 'service.log'), 'w');
      service = spawn(
        process.execPath,
        [path.join(rhoRoot, 'dist', 'cli.js'), '--root', projectsRoot, '--state-dir', stateDir, '--example', 'off', '--port', '0'],
        { env: baseEnv, stdio: ['ignore', 'pipe', 'pipe'] }
      );
      let printed = '';
      service.stdout.on('data', c => { printed += c.toString('utf8'); serviceLog.write(redact(c.toString('utf8'))).catch(() => {}); });
      service.stderr.on('data', c => { serviceLog.write(redact(c.toString('utf8'))).catch(() => {}); });

      for (let i = 0; i < 300 && !printed.includes('\n'); i++) {
        await new Promise(r => setTimeout(r, 100));
      }
      const ready = JSON.parse(printed.split('\n')[0]).ready;
      const operator = await RhoClient.fromFile(ready.connectionFile);
      const { id: projectId } = await operator.call('project.open', { path: projectName });
      const person = {
        call: async (method, body) => {
          const resp = await fetch(new URL('/api/v2/' + method, ready.url), {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(body),
          });
          const payload = await resp.json();
          if (!payload.ok) throw new Error(payload.error?.message ?? `${method} failed`);
          return payload.value;
        },
      };
      rhoCtx = { client: person, projectId, url: ready.url };
    }

    for (const stepInfo of stagingManifest) {
      const beforeTranscripts = new Set(await listTranscriptFiles(homeDir));
      const priorFilesSnapshot = [...cumulativeDataFiles];
      const stagingRes = await stageStepInputs(stepInfo, projectDir);
      for (const f of stepInfo.dataFiles) {
        if (!cumulativeDataFiles.includes(f)) cumulativeDataFiles.push(f);
      }

      const prompt = buildStepPrompt(stepInfo.step, stepInfo.shortId);
      console.error(`[run-${runId}] Step ${stepInfo.step}/${stagingManifest.length} (${stepInfo.shortId}) starting...`);

      let execInfo;
      try {
        if (isRho) {
          execInfo = await runRhoStep(prompt, stepInfo.step, rhoCtx);
        } else {
          execInfo = await runBareCliStep(
            prompt,
            projectDir,
            baseEnv,
            wrapperPath,
            allowedTools,
            path.join(logsDir, `step-${stepInfo.step}.stream.jsonl`)
          );
        }
      } catch (err) {
        execInfo = { seconds: 0, state: 'error', error: redact(String(err?.message ?? err)).slice(0, 240) };
      }

      const afterTranscripts = await listTranscriptFiles(homeDir);
      const stepTranscriptFiles = afterTranscripts.filter(f => !beforeTranscripts.has(f));

      // Redact any secrets in-place inside disposable home transcripts so work/ stays clean.
      for (const tf of stepTranscriptFiles) {
        const raw = await fs.readFile(tf, 'utf8').catch(() => '');
        if (raw) await fs.writeFile(tf, redact(raw), 'utf8');
      }

      const answersPath = path.join(projectDir, `answers_step${stepInfo.step}.json`);
      const grade = gradeStepAnswers(stepInfo.goldPath, answersPath);
      const metrics = await parseStepTranscripts(stepTranscriptFiles, redact, stepInfo, priorFilesSnapshot);

      console.error(
        `[run-${runId}] Step ${stepInfo.step} (${stepInfo.shortId}) done in ${execInfo.seconds}s | ` +
        `state=${execInfo.state} | det_score=${grade.deterministicPassed}/${grade.deterministicTotal} | ` +
        `req=${metrics.ledger.requests} | graph_reads=${metrics.graphReadCalls} | ` +
        `tau=${Math.round(metrics.ledger.weightedTokens)}`
      );

      stepResults.push({
        step: stepInfo.step,
        shortId: stepInfo.shortId,
        phase: stepInfo.phase,
        title: stepInfo.title,
        stagedNow: stagingRes.stagedNow,
        reusedIdentical: stagingRes.reusedIdentical,
        workspaceDataFileCount: cumulativeDataFiles.length,
        ...execInfo,
        transcriptFiles: stepTranscriptFiles.map(f => path.relative(runDir, f)),
        grade,
        metrics,
      });
    }
  } finally {
    if (service) {
      service.kill('SIGTERM');
      await new Promise(r => setTimeout(r, 1500));
      if (service.exitCode === null) service.kill('SIGKILL');
    }
    if (serviceLog) await serviceLog.close().catch(() => {});
  }

  const summary = aggregateEpisode(runId, blockNum, arm, stepResults);
  await fs.writeFile(path.join(runDir, 'episode-result.json'), JSON.stringify(summary, null, 2));
  return summary;
}

function aggregateEpisode(runId, blockNum, arm, stepResults) {
  let detPassed = 0, detTotal = 0;
  let earlyPassed = 0, earlyTotal = 0;
  let latePassed = 0, lateTotal = 0;
  let totalSeconds = 0, totalRequests = 0;
  let uncached = 0, cached = 0, output = 0, weightedTokens = 0;
  let reconActions = 0, staleReads = 0, graphReadCalls = 0;

  for (const s of stepResults) {
    detPassed += s.grade.deterministicPassed;
    detTotal += s.grade.deterministicTotal;
    if (s.phase === 'early') {
      earlyPassed += s.grade.deterministicPassed;
      earlyTotal += s.grade.deterministicTotal;
    } else {
      latePassed += s.grade.deterministicPassed;
      lateTotal += s.grade.deterministicTotal;
    }
    totalSeconds += Number(s.seconds ?? 0);
    totalRequests += Number(s.metrics?.ledger?.requests ?? 0);
    uncached += Number(s.metrics?.ledger?.uncached ?? 0);
    cached += Number(s.metrics?.ledger?.cached ?? 0);
    output += Number(s.metrics?.ledger?.output ?? 0);
    weightedTokens += Number(s.metrics?.ledger?.weightedTokens ?? 0);
    reconActions += Number(s.metrics?.process?.reconstructionActions ?? 0);
    staleReads += Number(s.metrics?.process?.staleReads ?? 0);
    graphReadCalls += Number(s.metrics?.graphReadCalls ?? 0);
  }

  return {
    runId,
    block: blockNum,
    arm,
    deterministicPassed: detPassed,
    deterministicTotal: detTotal,
    deterministicAccuracy: detTotal > 0 ? Number((detPassed / detTotal).toFixed(4)) : 0,
    earlyPassed,
    earlyTotal,
    earlyAccuracy: earlyTotal > 0 ? Number((earlyPassed / earlyTotal).toFixed(4)) : 0,
    latePassed,
    lateTotal,
    lateAccuracy: lateTotal > 0 ? Number((latePassed / lateTotal).toFixed(4)) : 0,
    totalSeconds,
    totalRequests,
    tokens: {
      uncached,
      cached,
      output,
      weightedTokens: Math.round(weightedTokens),
    },
    process: {
      reconstructionActions: reconActions,
      staleReads,
      graphReadCalls,
    },
    steps: stepResults,
  };
}

function renderSummaryMarkdown(episodes, meta) {
  const fmtNum = n => (typeof n === 'number' && Number.isFinite(n) ? n.toLocaleString('en-US') : '–');
  const fmtPct = (a, b) => (b > 0 ? `${a}/${b} (${((a / b) * 100).toFixed(1)}%)` : '–');

  const lines = [
    '# PA14 Quorum-Sensing 7-Step Continuous Public Benchmark Pilot',
    '',
    `- **Generated at**: \`${meta.generatedAt}\``,
    `- **Pinned model**: \`${meta.model}\``,
    `- **Arms**: \`${meta.arms.join(', ')}\` · **Blocks**: \`${meta.runs}\` · **Per-step cap**: \`${meta.stepMinutes} min\``,
    '- **Scoring**: Deterministic offline verification (`str_verifier` + `range_verifier`, 27 targets across 7 stages; 2 open-text items in Stage 6 recorded separately without LLM judge). Reference notebooks stripped.',
    '',
    '## 1. Episode-Level Head-to-Head Summary',
    '',
    '| Run | Arm | Full Chain (27 det.) | Early Stages 1–3 (16 det.) | Late Stages 4–7 (11 det.) | Total Sec | LLM Reqs | U / R / O Tokens | Weighted τ | τ per Correct Q | Recon Actions (Stale) | Graph Reads |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |',
  ];

  for (const ep of episodes) {
    const tauPerCorrect = ep.deterministicPassed > 0
      ? fmtNum(Math.round(ep.tokens.weightedTokens / ep.deterministicPassed))
      : '∞';
    lines.push(
      `| ${ep.runId} | \`${ep.arm}\` | **${fmtPct(ep.deterministicPassed, ep.deterministicTotal)}** | ` +
      `${fmtPct(ep.earlyPassed, ep.earlyTotal)} | **${fmtPct(ep.latePassed, ep.lateTotal)}** | ` +
      `${fmtNum(ep.totalSeconds)}s | ${fmtNum(ep.totalRequests)} | ` +
      `${fmtNum(ep.tokens.uncached)} / ${fmtNum(ep.tokens.cached)} / ${fmtNum(ep.tokens.output)} | ` +
      `${fmtNum(ep.tokens.weightedTokens)} | ${tauPerCorrect} | ` +
      `${ep.process.reconstructionActions} (${ep.process.staleReads}) | ${ep.process.graphReadCalls} |`
    );
  }

  lines.push('', '## 2. Stage-by-Stage Progression Across the 7 Capsules', '');
  lines.push('| Stage | Capsule | Phase | Arm | State | Det. Score | Sec | Reqs | Weighted τ | Recon (Stale) | Graph Reads | Failed Questions |');
  lines.push('| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |');

  const stepNums = [...new Set(episodes.flatMap(e => e.steps.map(s => s.step)))].sort((a, b) => a - b);
  for (const sn of stepNums) {
    for (const ep of episodes) {
      const s = ep.steps.find(x => x.step === sn);
      if (!s) continue;
      const failedIds = (s.grade.items ?? [])
        .filter(i => i.deterministic && !i.passed)
        .map(i => i.questionId)
        .join(', ') || '–';
      lines.push(
        `| Step ${s.step} | \`${s.shortId}\` | ${s.phase} | \`${ep.arm}\` | ${s.state} | ` +
        `**${s.grade.deterministicPassed}/${s.grade.deterministicTotal}** | ${s.seconds}s | ` +
        `${s.metrics?.ledger?.requests ?? 0} | ${fmtNum(Math.round(s.metrics?.ledger?.weightedTokens ?? 0))} | ` +
        `${s.metrics?.process?.reconstructionActions ?? 0} (${s.metrics?.process?.staleReads ?? 0}) | ` +
        `${s.metrics?.graphReadCalls ?? 0} | ${failedIds} |`
      );
    }
  }

  lines.push('');
  return lines.join('\n');
}

async function runRetally() {
  const trialMeta = JSON.parse(await fs.readFile(path.join(outDir, 'trial.json'), 'utf8'));
  const secrets = await loadRedactionSecrets();
  const redact = makeRedactor(secrets);
  const runDirs = (await fs.readdir(outDir)).filter(d => d.startsWith('run-')).sort();
  const episodes = [];

  for (const rd of runDirs) {
    const fullRun = path.join(outDir, rd);
    const prev = JSON.parse(await fs.readFile(path.join(fullRun, 'episode-result.json'), 'utf8'));
    const projectDir = path.join(fullRun, 'projects', 'pa14-quorum-sensing');
    const cumulativeDataFiles = [];
    const refreshedSteps = [];

    for (const s of prev.steps) {
      const goldPath = path.join(outDir, 'gold', `step-${s.step}-${s.shortId}.gold.json`);
      const gold = JSON.parse(await fs.readFile(goldPath, 'utf8'));
      const priorFiles = [...cumulativeDataFiles];
      for (const f of gold.data_files ?? []) {
        if (!cumulativeDataFiles.includes(f)) cumulativeDataFiles.push(f);
      }
      const answersPath = path.join(projectDir, `answers_step${s.step}.json`);
      const grade = gradeStepAnswers(goldPath, answersPath);
      const tFiles = (s.transcriptFiles ?? []).map(rel => path.join(fullRun, rel));
      const metrics = await parseStepTranscripts(
        tFiles,
        redact,
        { dataFiles: gold.data_files ?? [] },
        priorFiles
      );
      refreshedSteps.push({ ...s, grade, metrics });
    }
    const updated = aggregateEpisode(prev.runId, prev.block, prev.arm, refreshedSteps);
    await fs.writeFile(path.join(fullRun, 'episode-result.json'), JSON.stringify(updated, null, 2));
    episodes.push(updated);
  }

  const meta = { ...trialMeta, generatedAt: new Date().toISOString(), retally: true };
  const summaryMd = renderSummaryMarkdown(episodes, meta);
  await fs.writeFile(path.join(outDir, 'summary.md'), summaryMd);
  await fs.writeFile(path.join(outDir, 'results.json'), JSON.stringify(episodes, null, 2));
  await fs.appendFile(
    path.join(outDir, 'retally-history.jsonl'),
    JSON.stringify({ generatedAt: meta.generatedAt, episodes: episodes.map(e => ({ runId: e.runId, arm: e.arm, deterministicPassed: e.deterministicPassed, deterministicTotal: e.deterministicTotal, weightedTokens: e.tokens.weightedTokens })) }) + '\n'
  );
  console.log(summaryMd);
}

async function main() {
  if (retallyDir) {
    await runRetally();
    return;
  }

  await fs.mkdir(outDir, { recursive: true, mode: 0o700 });
  const secrets = await loadRedactionSecrets();
  const redact = makeRedactor(secrets);
  const hostRLibs = detectHostRLibs();
  const stagingManifest = await prepareStoryStaging();

  const needsRho = selectedArms.some(a => a.startsWith('rho-'));
  const { RhoClient } = needsRho
    ? await import(pathToFileURL(path.join(rhoRoot, 'dist', 'client.js')).href)
    : { RhoClient: null };

  const meta = {
    trialName: 'pa14-story-loop-7step',
    generatedAt: new Date().toISOString(),
    model,
    arms: selectedArms,
    runs,
    stepMinutes,
    steps: stagingManifest.map(s => ({
      step: s.step,
      shortId: s.shortId,
      phase: s.phase,
      dataFiles: s.dataFiles,
      totalQuestions: s.totalQuestions,
      deterministicQuestions: s.deterministicQuestions,
    })),
  };
  await fs.writeFile(path.join(outDir, 'trial.json'), JSON.stringify(meta, null, 2));

  console.error(
    `Starting 7-Step Story Loop Pilot: ${runs} block(s) x [${selectedArms.join(', ')}] ` +
    `on ${model} -> ${path.relative(researchRoot, outDir)}`
  );

  const jobs = [];
  for (let b = 1; b <= runs; b++) {
    for (const arm of selectedArms) {
      jobs.push(runEpisode(b, arm, stagingManifest, hostRLibs, redact, RhoClient));
    }
  }
  const episodes = await Promise.all(jobs);

  const summaryMd = renderSummaryMarkdown(episodes, { ...meta, generatedAt: new Date().toISOString() });
  await fs.writeFile(path.join(outDir, 'summary.md'), summaryMd);
  await fs.writeFile(path.join(outDir, 'results.json'), JSON.stringify(episodes, null, 2));
  console.log(summaryMd);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
