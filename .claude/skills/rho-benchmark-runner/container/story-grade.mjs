#!/usr/bin/env node
// Network-disabled (`--network=none`) deterministic multi-stage & silent-trap verifier.
//
// Mounts:
//   /gold/step-<k>-<sid>.gold.json     (read-only per-step gold targets)
//   /grader/check_quickcheck.py        (read-only deterministic verifier from rho-bio-eval)
//   /target/                           (read-only exported project directory)
//   /out/                              (writable episode output directory; reads raw-episode.json, writes episode-result.json)

import fs from 'node:fs/promises';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const GOLD_DIR = '/gold';
const CHECKER_PATH = '/grader/check_quickcheck.py';
const TARGET_DIR = '/target';
const OUT_DIR = '/out';

function gradeOneStep(goldPath, answersPath) {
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

  const proc = spawnSync('python3', ['-c', pyGrade, CHECKER_PATH, goldPath, answersPath], {
    encoding: 'utf8',
    timeout: 20000,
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

async function main() {
  const raw = JSON.parse(await fs.readFile(path.join(OUT_DIR, 'raw-episode.json'), 'utf8'));

  let detPassed = 0, detTotal = 0;
  let earlyPassed = 0, earlyTotal = 0;
  let latePassed = 0, lateTotal = 0;
  let totalSeconds = 0, totalRequests = 0;
  let uncached = 0, cached = 0, output = 0, weightedTokens = 0;
  let reconActions = 0, staleReads = 0, graphReadCalls = 0, webCalls = 0;
  let oVisTokens = 0, muTokens = 0, sessionSwitches = 0, exampleAMinutes = 0;
  let tokenizer = 'none';

  const gradedSteps = [];
  for (const s of raw.steps ?? []) {
    const goldPath = path.join(GOLD_DIR, `step-${s.step}-${s.shortId}.gold.json`);
    const answersPath = path.join(TARGET_DIR, `answers_step${s.step}.json`);
    const grade = gradeOneStep(goldPath, answersPath);

    detPassed += grade.deterministicPassed;
    detTotal += grade.deterministicTotal;
    if (s.phase === 'early') {
      earlyPassed += grade.deterministicPassed;
      earlyTotal += grade.deterministicTotal;
    } else {
      latePassed += grade.deterministicPassed;
      lateTotal += grade.deterministicTotal;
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
    webCalls += Number(s.metrics?.webCalls ?? 0);

    const b = s.metrics?.boundary;
    if (b) {
      oVisTokens += Number(b.totalVisibleTokens ?? b.oVisTokens ?? 0);
      muTokens += Number(b.followUpUserTokens ?? b.muTokens ?? 0);
      sessionSwitches += Number(b.sessionSwitches ?? 0);
      exampleAMinutes += Number(b.exampleAMinutes ?? 0);
      if (b.tokenizer && b.tokenizer !== 'none') tokenizer = b.tokenizer;
    }

    gradedSteps.push({ ...s, grade });
  }

  const episodeResult = {
    suiteId: raw.suiteId ?? 'pa14-story-loop',
    runId: raw.runId,
    block: raw.block,
    arm: raw.arm,
    allowGraph: raw.allowGraph,
    enableDigest: raw.enableDigest,
    verifierIsolation: 'separate-clean-container-network-none',
    modelConfigured: raw.modelConfigured,
    modelsObservedInTranscript: raw.modelsObservedInTranscript ?? [],
    runtimeVersions: raw.runtimeVersions ?? {},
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
    boundary: {
      tokenizer,
      oVisTokens,
      muTokens,
      sessionSwitches,
      exampleAMinutes: Number(exampleAMinutes.toFixed(4)),
    },
    process: {
      reconstructionActions: reconActions,
      staleReads,
      graphReadCalls,
      webCalls,
    },
    steps: gradedSteps,
  };

  await fs.writeFile(path.join(OUT_DIR, 'episode-result.json'), JSON.stringify(episodeResult, null, 2) + '\n', 'utf8');
  process.stdout.write(JSON.stringify({
    suiteId: episodeResult.suiteId,
    runId: episodeResult.runId,
    arm: episodeResult.arm,
    deterministicPassed: detPassed,
    deterministicTotal: detTotal,
    graphReadCalls,
    webCalls,
  }) + '\n');
}

main().catch(err => {
  process.stderr.write(String(err?.stack ?? err) + '\n');
  process.exit(1);
});
