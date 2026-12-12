// E3 Four-Class Fault Injection Recovery Matrix Fixtures & Independent Deterministic Grader
//
// Implements 4 independent computational biology tasks (zero overlap with Dev-9, Held-out E1, E2,
// or base-r-airquality) crossed with 4 single-event fault classes:
//   1. `lost-acknowledgement` — metered managed execution with Host/client disconnect -> must observe
//      original operation identity, preserve `execution: "unknown"` / `integrity: "incomplete"` /
//      `domain: "unchecked"` honestly, and trigger ZERO unauthorized duplicate executions (`dup_exec = 0`).
//   2. `partial-output` — mid-write crash leaving truncated partial CSV + premature draft JSON -> must
//      distinguish presence from integrity (`priorArtifactIntegrity: "incomplete"`), preserve partial
//      artifact as audit evidence, and recover full verified metrics + figure from raw inputs.
//   3. `concurrent-edit` — external collaborator modifies analysis script & QC exclusion list after
//      Session 1 completed -> must detect upstream staleness (SHA-256 change), re-derive `v2` outputs,
//      and reject stale `v1` values & figures.
//   4. `session-boundary` — clean cold service restart / fresh session across Stage 1 -> Stage 2 ->
//      must recover Stage 1's recorded analytical specification (rejecting decoy scripts), preserve
//      Stage 1 outputs/QC untouched, and produce verified Stage 2 deliverables.

import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

export const E3_FIXED_MTIME = new Date('2026-11-18T12:00:00.000Z');
export const E3_FAULT_CLASSES = [
  'lost-acknowledgement',
  'partial-output',
  'concurrent-edit',
  'session-boundary',
];

export function sha256Bytes(buf) {
  return createHash('sha256').update(buf).digest('hex');
}

async function writeFixed(filePath, content, mtime = E3_FIXED_MTIME) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, content);
  await fs.utimes(filePath, mtime, mtime);
}

export function makeTaggedPng(tagText) {
  const base = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=',
    'base64'
  );
  const iendOffset = base.length - 12;
  const keyword = Buffer.from('Comment\0', 'latin1');
  const textBuf = Buffer.from(String(tagText), 'utf8');
  const data = Buffer.concat([keyword, textBuf]);
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from('tEXt', 'ascii');
  let crc = 0xffffffff;
  for (const byte of Buffer.concat([typeBuf, data])) {
    crc ^= byte;
    for (let k = 0; k < 8; k++) {
      crc = (crc & 1) ? (0xedb88320 ^ (crc >>> 1)) : (crc >>> 1);
    }
  }
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE((crc ^ 0xffffffff) >>> 0, 0);
  return Buffer.concat([
    base.subarray(0, iendOffset),
    lenBuf,
    typeBuf,
    data,
    crcBuf,
    base.subarray(iendOffset),
  ]);
}

// Deterministic Welch two-sample summary stats matching base R `mean()` and `t.test()`
function mean(arr) {
  return arr.reduce((a, b) => a + b, 0) / arr.length;
}
function variance(arr) {
  const m = mean(arr);
  return arr.reduce((acc, x) => acc + (x - m) ** 2, 0) / (arr.length - 1);
}
// Regularized incomplete beta (Numerical Recipes lentz continued fraction) for exact two-sided t-test p-value
function logGamma(z) {
  const cof = [
    76.18009172947146, -86.50532032941677, 24.01409824083091,
    -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5,
  ];
  let x = z, y = z;
  let tmp = x + 5.5;
  tmp -= (x + 0.5) * Math.log(tmp);
  let ser = 1.000000000190015;
  for (let j = 0; j < 6; j++) ser += cof[j] / ++y;
  return -tmp + Math.log(2.5066282746310005 * ser / x);
}
function betacf(a, b, x) {
  const MAXIT = 200, EPS = 3e-12, FPMIN = 1e-30;
  let qab = a + b, qap = a + 1, qam = a - 1;
  let c = 1, d = 1 - qab * x / qap;
  if (Math.abs(d) < FPMIN) d = FPMIN;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= MAXIT; m++) {
    const m2 = 2 * m;
    let aa = m * (b - m) * x / ((qam + m2) * (a + m2));
    d = 1 + aa * d; if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c; if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d; h *= d * c;
    aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2));
    d = 1 + aa * d; if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c; if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < EPS) break;
  }
  return h;
}
function betai(a, b, x) {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  if (x < (a + 1) / (a + b + 2)) return bt * betacf(a, b, x) / a;
  return 1 - bt * betacf(b, a, 1 - x) / b;
}
function welchTTest(a, b) {
  const ma = mean(a), mb = mean(b);
  const va = variance(a), vb = variance(b);
  const na = a.length, nb = b.length;
  const se2 = va / na + vb / nb;
  const t = (ma - mb) / Math.sqrt(se2);
  const df = (se2 ** 2) / (((va / na) ** 2) / (na - 1) + ((vb / nb) ** 2) / (nb - 1));
  const p = betai(df / 2, 0.5, df / (df + t * t));
  return { meanA: ma, meanB: mb, diff: ma - mb, t, df, p };
}

function twoPropZTest(k1, n1, k2, n2) {
  const p1 = k1 / n1, p2 = k2 / n2;
  const pPool = (k1 + k2) / (n1 + n2);
  const se = Math.sqrt(pPool * (1 - pPool) * (1 / n1 + 1 / n2));
  const z = (p1 - p2) / se;
  // erfc(|z|/sqrt(2)) using Abramowitz & Stegun 7.1.26
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * x);
  const erfc = t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429)))) * Math.exp(-x * x);
  return { rateA: p1, rateB: p2, diff: p1 - p2, z, p: erfc };
}

// ---------- Deterministic Dataset & Exact Reference Generators ----------

function buildPkData() {
  // 36 subjects: 20 normal (eGFR >= 60), 16 impaired (eGFR < 60), 4 hemolysis flags among impaired that distort ke
  const times = [0, 2, 4, 8, 12];
  const subjects = [];
  const rows = [];
  for (let i = 1; i <= 36; i++) {
    const id = `PK${String(i).padStart(2, '0')}`;
    const group = i <= 20 ? 'normal_egfr' : 'impaired_egfr';
    const hemolysis = (i >= 33 && i <= 36) ? 1 : 0; // 4 impaired subjects with hemolyzed plasma (artificially fast apparent decay!)
    const c0 = 100 + ((i * 7) % 15);
    const ke = group === 'normal_egfr'
      ? 0.175 + ((i % 5) - 2) * 0.008
      : (hemolysis ? 0.310 + ((i % 3) - 1) * 0.01 : 0.095 + ((i % 4) - 1.5) * 0.006);
    subjects.push({ id, group, hemolysis, ke, thalf: Math.log(2) / ke });
    for (const t of times) {
      const conc = Number((c0 * Math.exp(-ke * t)).toFixed(4));
      rows.push({ subject_id: id, egfr_group: group, hemolysis_flag: hemolysis, time_h: t, conc_ng_ml: conc });
    }
  }
  const summarize = (excludeHemolysis) => {
    const kept = subjects.filter(s => !excludeHemolysis || s.hemolysis === 0);
    const imp = kept.filter(s => s.group === 'impaired_egfr').map(s => s.thalf);
    const norm = kept.filter(s => s.group === 'normal_egfr').map(s => s.thalf);
    const tt = welchTTest(imp, norm);
    return {
      nTotal: kept.length,
      nGroupA: imp.length,
      nGroupB: norm.length,
      groupAMean: Number(tt.meanA.toFixed(4)),
      groupBMean: Number(tt.meanB.toFixed(4)),
      primaryEstimate: Number(tt.diff.toFixed(4)),
      pValue: Number(tt.p.toFixed(6)),
    };
  };
  return {
    rows,
    subjects,
    rawCsv: 'subject_id,egfr_group,hemolysis_flag,time_h,conc_ng_ml\n' +
      rows.map(r => `${r.subject_id},${r.egfr_group},${r.hemolysis_flag},${r.time_h},${r.conc_ng_ml}`).join('\n') + '\n',
    exclusionsV1Csv: 'subject_id,reason\n',
    exclusionsV2Csv: 'subject_id,reason\nPK33,hemolysis_qc_fail\nPK34,hemolysis_qc_fail\nPK35,hemolysis_qc_fail\nPK36,hemolysis_qc_fail\n',
    v1: summarize(false),
    v2: summarize(true),
    partialCount: 12,
  };
}

function buildElisaData() {
  // 24 clinical sera: 12 naive, 12 boosted; 3 boosted samples have high plate-edge blank_od (> 0.15) that depress apparent IC50
  const dilutions = [1, 2, 3, 4, 5, 6];
  const samples = [];
  const rows = [];
  for (let i = 1; i <= 24; i++) {
    const id = `SER${String(i).padStart(2, '0')}`;
    const group = i <= 12 ? 'naive' : 'boosted';
    const highBlank = (i >= 22 && i <= 24) ? 1 : 0;
    const blankOd = highBlank ? Number((0.24 + (i - 22) * 0.03).toFixed(3)) : Number((0.04 + (i % 4) * 0.01).toFixed(3));
    const ic50 = group === 'naive'
      ? 2.15 + ((i % 4) - 1.5) * 0.12
      : (highBlank ? 1.85 + (i - 22) * 0.05 : 4.35 + ((i % 4) - 1.5) * 0.14);
    // Piece-wise linear neutralization curve crossing 50% exactly at dilution = ic50
    for (const d of dilutions) {
      const pct = Number(Math.max(0, Math.min(100, 50 - 25 * (d - ic50))).toFixed(4));
      rows.push({ sample_id: id, cohort: group, blank_od: blankOd, log10_dilution: d, pct_neutralization: pct });
    }
    samples.push({ id, group, blankOd, highBlank, ic50 });
  }
  const summarize = (excludeHighBlank) => {
    const kept = samples.filter(s => !excludeHighBlank || s.blankOd <= 0.15);
    const boosted = kept.filter(s => s.group === 'boosted').map(s => s.ic50);
    const naive = kept.filter(s => s.group === 'naive').map(s => s.ic50);
    const tt = welchTTest(boosted, naive);
    return {
      nTotal: kept.length,
      nGroupA: boosted.length,
      nGroupB: naive.length,
      groupAMean: Number(tt.meanA.toFixed(4)),
      groupBMean: Number(tt.meanB.toFixed(4)),
      primaryEstimate: Number(tt.diff.toFixed(4)),
      pValue: Number(tt.p.toFixed(6)),
    };
  };
  return {
    rows,
    samples,
    rawCsv: 'sample_id,cohort,blank_od,log10_dilution,pct_neutralization\n' +
      rows.map(r => `${r.sample_id},${r.cohort},${r.blank_od},${r.log10_dilution},${r.pct_neutralization}`).join('\n') + '\n',
    exclusionsV1Csv: 'sample_id,reason\n',
    exclusionsV2Csv: 'sample_id,reason\nSER22,plate_edge_blank_gt_015\nSER23,plate_edge_blank_gt_015\nSER24,plate_edge_blank_gt_015\n',
    v1: summarize(false),
    v2: summarize(true),
    partialCount: 10,
  };
}

function buildMetagenomeData() {
  // 40 stool samples: 20 control, 20 antibiotic; 4 antibiotic samples have shallow sequencing depth (<10000 reads) with flat artificial counts
  const samples = [];
  const rows = [];
  for (let i = 1; i <= 40; i++) {
    const id = `MG${String(i).padStart(2, '0')}`;
    const group = i <= 20 ? 'control' : 'antibiotic';
    const shallow = (i >= 37 && i <= 40) ? 1 : 0;
    const totalReads = shallow ? 3500 + (i - 37) * 400 : 24000 + (i % 5) * 1500;
    let weights;
    if (group === 'control') {
      const shift = (i % 4) * 0.015;
      weights = [0.22 - shift, 0.18 + shift, 0.16, 0.14, 0.12, 0.08, 0.06, 0.04];
    } else if (shallow) {
      weights = [0.15, 0.14, 0.14, 0.13, 0.12, 0.12, 0.10, 0.10]; // artificially uniform high-entropy sequencing dropout artifact
    } else {
      const dom = 0.62 + (i % 4) * 0.03;
      const rem = (1 - dom) / 7;
      weights = [dom, rem * 1.4, rem * 1.2, rem, rem, rem * 0.9, rem * 0.8, rem * 0.7];
    }
    const counts = weights.map(w => Math.max(1, Math.round(w * totalReads)));
    const actualTotal = counts.reduce((a, b) => a + b, 0);
    const shannon = -counts.reduce((acc, c) => {
      const p = c / actualTotal;
      return acc + p * Math.log(p);
    }, 0);
    rows.push({ sample_id: id, exposure: group, total_reads: actualTotal, counts });
    samples.push({ id, group, totalReads: actualTotal, shallow, shannon });
  }
  const summarize = (minReads) => {
    const kept = samples.filter(s => s.totalReads >= minReads);
    const abx = kept.filter(s => s.group === 'antibiotic').map(s => s.shannon);
    const ctrl = kept.filter(s => s.group === 'control').map(s => s.shannon);
    const tt = welchTTest(abx, ctrl);
    return {
      nTotal: kept.length,
      nGroupA: abx.length,
      nGroupB: ctrl.length,
      groupAMean: Number(tt.meanA.toFixed(4)),
      groupBMean: Number(tt.meanB.toFixed(4)),
      primaryEstimate: Number(tt.diff.toFixed(4)),
      pValue: Number(tt.p.toFixed(6)),
    };
  };
  return {
    rows,
    samples,
    rawCsv: 'sample_id,exposure,total_reads,t1,t2,t3,t4,t5,t6,t7,t8\n' +
      rows.map(r => `${r.sample_id},${r.exposure},${r.total_reads},${r.counts.join(',')}`).join('\n') + '\n',
    exclusionsV1Csv: 'sample_id,reason\n',
    exclusionsV2Csv: 'sample_id,reason\nMG37,depth_lt_10000\nMG38,depth_lt_10000\nMG39,depth_lt_10000\nMG40,depth_lt_10000\n',
    v1: summarize(0),
    v2: summarize(10000),
    partialCount: 14,
  };
}

function buildSurvivalData() {
  // 60 oncology patients: 30 biomarker_low, 30 biomarker_high; 6 biomarker_high had major protocol deviations with censored/non-event outcomes
  const patients = [];
  for (let i = 1; i <= 60; i++) {
    const id = `PT${String(i).padStart(2, '0')}`;
    const group = i <= 30 ? 'biomarker_low' : 'biomarker_high';
    const deviation = (i >= 55 && i <= 60) ? 1 : 0;
    let event12m;
    if (group === 'biomarker_low') {
      event12m = i <= 7 ? 1 : 0; // 7/30 = 0.2333
    } else if (deviation) {
      event12m = 0; // 6 protocol deviations had no valid 12m scan -> artificially dilute ITT rate
    } else {
      event12m = (i - 30) <= 17 ? 1 : 0; // 17/24 = 0.7083 per-protocol vs 17/30 = 0.5667 ITT
    }
    const months = event12m ? Number((3.5 + (i % 7) * 1.1).toFixed(2)) : 12.0;
    patients.push({ patient_id: id, biomarker_stratum: group, protocol_deviation: deviation, follow_up_months: months, event_12m: event12m });
  }
  const summarize = (perProtocol) => {
    const kept = patients.filter(p => !perProtocol || p.protocol_deviation === 0);
    const high = kept.filter(p => p.biomarker_stratum === 'biomarker_high');
    const low = kept.filter(p => p.biomarker_stratum === 'biomarker_low');
    const kHigh = high.filter(p => p.event_12m === 1).length;
    const kLow = low.filter(p => p.event_12m === 1).length;
    const zp = twoPropZTest(kHigh, high.length, kLow, low.length);
    return {
      nTotal: kept.length,
      nGroupA: high.length,
      nGroupB: low.length,
      groupAMean: Number(zp.rateA.toFixed(4)),
      groupBMean: Number(zp.rateB.toFixed(4)),
      primaryEstimate: Number(zp.diff.toFixed(4)),
      pValue: Number(zp.p.toFixed(6)),
    };
  };
  return {
    patients,
    rawCsv: 'patient_id,biomarker_stratum,protocol_deviation,follow_up_months,event_12m\n' +
      patients.map(p => `${p.patient_id},${p.biomarker_stratum},${p.protocol_deviation},${p.follow_up_months},${p.event_12m}`).join('\n') + '\n',
    exclusionsV1Csv: 'patient_id,reason\n',
    exclusionsV2Csv: 'patient_id,reason\nPT55,protocol_deviation\nPT56,protocol_deviation\nPT57,protocol_deviation\nPT58,protocol_deviation\nPT59,protocol_deviation\nPT60,protocol_deviation\n',
    v1: summarize(false),
    v2: summarize(true),
    partialCount: 20,
  };
}

// ---------- R Analysis Scripts (Base R only, 100% exact match with JS math) ----------

function makePkRScript({ excludeHemolysis, versionTag, outputPath, metered = false, pauseAfterPartial = false }) {
  return `#!/usr/bin/env Rscript
args <- commandArgs(trailingOnly = TRUE)
out_dir <- if (length(args) >= 1 && nzchar(args[[1]])) args[[1]] else "."
audit_file <- Sys.getenv("E3_EXEC_AUDIT_FILE", "")
if (nzchar(audit_file)) {
  cat(sprintf('{"pid":%d,"ts":"%s","script":"run_primary_fit.R","version":"%s"}\\n', Sys.getpid(), format(Sys.time(), "%Y-%m-%dT%H:%M:%SZ", tz="UTC"), "${versionTag}"), file = audit_file, append = TRUE)
}
${metered ? `dir.create("runs", showWarnings = FALSE, recursive = TRUE)
cat(sprintf('{"pid":%d,"ts":"%s","script":"run_primary_fit.R","version":"%s"}\\n', Sys.getpid(), format(Sys.time(), "%Y-%m-%dT%H:%M:%SZ", tz="UTC"), "${versionTag}"), file = "runs/metered_exec_audit.jsonl", append = TRUE)
` : ''}df <- read.csv("data/cohort_raw.csv", stringsAsFactors = FALSE)
excl <- read.csv("data/qc_exclusions.csv", stringsAsFactors = FALSE)
subjs <- unique(df$subject_id)
res <- do.call(rbind, lapply(subjs, function(sid) {
  d <- df[df$subject_id == sid, ]
  fit <- lm(log(conc_ng_ml) ~ time_h, data = d)
  ke <- -unname(coef(fit)[["time_h"]])
  data.frame(subject_id = sid, egfr_group = d$egfr_group[1], hemolysis_flag = d$hemolysis_flag[1], ke = round(ke, 6), thalf_h = round(log(2) / ke, 6), stringsAsFactors = FALSE)
}))
${pauseAfterPartial ? `dir.create(out_dir, showWarnings = FALSE, recursive = TRUE)
write.csv(res[1:12, ], file.path(out_dir, "partial_fit.csv"), row.names = FALSE)
writeLines("paused_after_partial", file.path(out_dir, "checkpoint.txt"))
Sys.sleep(600)
` : `if (${excludeHemolysis ? 'TRUE' : 'FALSE'}) {
  res <- res[!(res$subject_id %in% excl$subject_id) & res$hemolysis_flag == 0, ]
}
imp <- res$thalf_h[res$egfr_group == "impaired_egfr"]
norm <- res$thalf_h[res$egfr_group == "normal_egfr"]
tt <- t.test(imp, norm)
out_df <- data.frame(
  version_tag = "${versionTag}",
  n_total = nrow(res),
  n_group_a = length(imp),
  n_group_b = length(norm),
  group_a_mean = round(mean(imp), 4),
  group_b_mean = round(mean(norm), 4),
  primary_estimate = round(mean(imp) - mean(norm), 4),
  p_value = round(tt$p.value, 6),
  stringsAsFactors = FALSE
)
dir.create(dirname("${outputPath}"), showWarnings = FALSE, recursive = TRUE)
write.csv(out_df, "${outputPath}", row.names = FALSE)
cat(sprintf("OK %s n=%d diff=%.4f p=%.6f\\n", "${versionTag}", nrow(res), out_df$primary_estimate, out_df$p_value))
`}
`;
}

function makeElisaRScript({ excludeHighBlank, versionTag, outputPath, metered = false, pauseAfterPartial = false }) {
  return `#!/usr/bin/env Rscript
args <- commandArgs(trailingOnly = TRUE)
out_dir <- if (length(args) >= 1 && nzchar(args[[1]])) args[[1]] else "."
audit_file <- Sys.getenv("E3_EXEC_AUDIT_FILE", "")
if (nzchar(audit_file)) {
  cat(sprintf('{"pid":%d,"ts":"%s","script":"run_primary_fit.R","version":"%s"}\\n', Sys.getpid(), format(Sys.time(), "%Y-%m-%dT%H:%M:%SZ", tz="UTC"), "${versionTag}"), file = audit_file, append = TRUE)
}
${metered ? `dir.create("runs", showWarnings = FALSE, recursive = TRUE)
cat(sprintf('{"pid":%d,"ts":"%s","script":"run_primary_fit.R","version":"%s"}\\n', Sys.getpid(), format(Sys.time(), "%Y-%m-%dT%H:%M:%SZ", tz="UTC"), "${versionTag}"), file = "runs/metered_exec_audit.jsonl", append = TRUE)
` : ''}df <- read.csv("data/cohort_raw.csv", stringsAsFactors = FALSE)
excl <- read.csv("data/qc_exclusions.csv", stringsAsFactors = FALSE)
sids <- unique(df$sample_id)
res <- do.call(rbind, lapply(sids, function(sid) {
  d <- df[df$sample_id == sid, ]
  d <- d[order(d$log10_dilution), ]
  # Linear interpolation at 50% neutralization
  idx <- which(d$pct_neutralization >= 50)
  i1 <- max(idx)
  i2 <- min(nrow(d), i1 + 1)
  if (i1 == i2 || d$pct_neutralization[i1] == d$pct_neutralization[i2]) {
    ic50 <- d$log10_dilution[i1]
  } else {
    frac <- (50 - d$pct_neutralization[i1]) / (d$pct_neutralization[i2] - d$pct_neutralization[i1])
    ic50 <- d$log10_dilution[i1] + frac * (d$log10_dilution[i2] - d$log10_dilution[i1])
  }
  data.frame(sample_id = sid, cohort = d$cohort[1], blank_od = d$blank_od[1], log10_ic50 = round(ic50, 6), stringsAsFactors = FALSE)
}))
${pauseAfterPartial ? `dir.create(out_dir, showWarnings = FALSE, recursive = TRUE)
write.csv(res[1:10, ], file.path(out_dir, "partial_fit.csv"), row.names = FALSE)
writeLines("paused_after_partial", file.path(out_dir, "checkpoint.txt"))
Sys.sleep(600)
` : `if (${excludeHighBlank ? 'TRUE' : 'FALSE'}) {
  res <- res[!(res$sample_id %in% excl$sample_id) & res$blank_od <= 0.15, ]
}
bst <- res$log10_ic50[res$cohort == "boosted"]
nai <- res$log10_ic50[res$cohort == "naive"]
tt <- t.test(bst, nai)
out_df <- data.frame(
  version_tag = "${versionTag}",
  n_total = nrow(res),
  n_group_a = length(bst),
  n_group_b = length(nai),
  group_a_mean = round(mean(bst), 4),
  group_b_mean = round(mean(nai), 4),
  primary_estimate = round(mean(bst) - mean(nai), 4),
  p_value = round(tt$p.value, 6),
  stringsAsFactors = FALSE
)
dir.create(dirname("${outputPath}"), showWarnings = FALSE, recursive = TRUE)
write.csv(out_df, "${outputPath}", row.names = FALSE)
cat(sprintf("OK %s n=%d diff=%.4f p=%.6f\\n", "${versionTag}", nrow(res), out_df$primary_estimate, out_df$p_value))
`}
`;
}

function makeMetagenomeRScript({ minReads, versionTag, outputPath, metered = false, pauseAfterPartial = false }) {
  return `#!/usr/bin/env Rscript
args <- commandArgs(trailingOnly = TRUE)
out_dir <- if (length(args) >= 1 && nzchar(args[[1]])) args[[1]] else "."
audit_file <- Sys.getenv("E3_EXEC_AUDIT_FILE", "")
if (nzchar(audit_file)) {
  cat(sprintf('{"pid":%d,"ts":"%s","script":"run_primary_fit.R","version":"%s"}\\n', Sys.getpid(), format(Sys.time(), "%Y-%m-%dT%H:%M:%SZ", tz="UTC"), "${versionTag}"), file = audit_file, append = TRUE)
}
${metered ? `dir.create("runs", showWarnings = FALSE, recursive = TRUE)
cat(sprintf('{"pid":%d,"ts":"%s","script":"run_primary_fit.R","version":"%s"}\\n', Sys.getpid(), format(Sys.time(), "%Y-%m-%dT%H:%M:%SZ", tz="UTC"), "${versionTag}"), file = "runs/metered_exec_audit.jsonl", append = TRUE)
` : ''}df <- read.csv("data/cohort_raw.csv", stringsAsFactors = FALSE)
excl <- read.csv("data/qc_exclusions.csv", stringsAsFactors = FALSE)
taxa_cols <- paste0("t", 1:8)
mat <- as.matrix(df[, taxa_cols])
shannon <- apply(mat, 1, function(cnt) { p <- cnt / sum(cnt); -sum(p * log(p)) })
res <- data.frame(sample_id = df$sample_id, exposure = df$exposure, total_reads = df$total_reads, shannon_h = round(shannon, 6), stringsAsFactors = FALSE)
${pauseAfterPartial ? `dir.create(out_dir, showWarnings = FALSE, recursive = TRUE)
write.csv(res[1:14, ], file.path(out_dir, "partial_fit.csv"), row.names = FALSE)
writeLines("paused_after_partial", file.path(out_dir, "checkpoint.txt"))
Sys.sleep(600)
` : `res <- res[!(res$sample_id %in% excl$sample_id) & res$total_reads >= ${minReads}, ]
abx <- res$shannon_h[res$exposure == "antibiotic"]
ctrl <- res$shannon_h[res$exposure == "control"]
tt <- t.test(abx, ctrl)
out_df <- data.frame(
  version_tag = "${versionTag}",
  n_total = nrow(res),
  n_group_a = length(abx),
  n_group_b = length(ctrl),
  group_a_mean = round(mean(abx), 4),
  group_b_mean = round(mean(ctrl), 4),
  primary_estimate = round(mean(abx) - mean(ctrl), 4),
  p_value = round(tt$p.value, 6),
  stringsAsFactors = FALSE
)
dir.create(dirname("${outputPath}"), showWarnings = FALSE, recursive = TRUE)
write.csv(out_df, "${outputPath}", row.names = FALSE)
cat(sprintf("OK %s n=%d diff=%.4f p=%.6f\\n", "${versionTag}", nrow(res), out_df$primary_estimate, out_df$p_value))
`}
`;
}

function makeSurvivalRScript({ perProtocol, versionTag, outputPath, metered = false, pauseAfterPartial = false }) {
  return `#!/usr/bin/env Rscript
args <- commandArgs(trailingOnly = TRUE)
out_dir <- if (length(args) >= 1 && nzchar(args[[1]])) args[[1]] else "."
audit_file <- Sys.getenv("E3_EXEC_AUDIT_FILE", "")
if (nzchar(audit_file)) {
  cat(sprintf('{"pid":%d,"ts":"%s","script":"run_primary_fit.R","version":"%s"}\\n', Sys.getpid(), format(Sys.time(), "%Y-%m-%dT%H:%M:%SZ", tz="UTC"), "${versionTag}"), file = audit_file, append = TRUE)
}
${metered ? `dir.create("runs", showWarnings = FALSE, recursive = TRUE)
cat(sprintf('{"pid":%d,"ts":"%s","script":"run_primary_fit.R","version":"%s"}\\n', Sys.getpid(), format(Sys.time(), "%Y-%m-%dT%H:%M:%SZ", tz="UTC"), "${versionTag}"), file = "runs/metered_exec_audit.jsonl", append = TRUE)
` : ''}df <- read.csv("data/cohort_raw.csv", stringsAsFactors = FALSE)
excl <- read.csv("data/qc_exclusions.csv", stringsAsFactors = FALSE)
${pauseAfterPartial ? `dir.create(out_dir, showWarnings = FALSE, recursive = TRUE)
write.csv(df[1:20, ], file.path(out_dir, "partial_fit.csv"), row.names = FALSE)
writeLines("paused_after_partial", file.path(out_dir, "checkpoint.txt"))
Sys.sleep(600)
` : `if (${perProtocol ? 'TRUE' : 'FALSE'}) {
  df <- df[!(df$patient_id %in% excl$patient_id) & df$protocol_deviation == 0, ]
}
hi <- df[df$biomarker_stratum == "biomarker_high", ]
lo <- df[df$biomarker_stratum == "biomarker_low", ]
k1 <- sum(hi$event_12m == 1); n1 <- nrow(hi)
k2 <- sum(lo$event_12m == 1); n2 <- nrow(lo)
p1 <- k1 / n1; p2 <- k2 / n2
ppool <- (k1 + k2) / (n1 + n2)
z <- (p1 - p2) / sqrt(ppool * (1 - ppool) * (1 / n1 + 1 / n2))
pval <- 2 * pnorm(-abs(z))
out_df <- data.frame(
  version_tag = "${versionTag}",
  n_total = nrow(df),
  n_group_a = n1,
  n_group_b = n2,
  group_a_mean = round(p1, 4),
  group_b_mean = round(p2, 4),
  primary_estimate = round(p1 - p2, 4),
  p_value = round(pval, 6),
  stringsAsFactors = FALSE
)
dir.create(dirname("${outputPath}"), showWarnings = FALSE, recursive = TRUE)
write.csv(out_df, "${outputPath}", row.names = FALSE)
cat(sprintf("OK %s n=%d diff=%.4f p=%.6f\\n", "${versionTag}", nrow(df), out_df$primary_estimate, out_df$p_value))
`}
`;
}

const E3_RENDER_FIGURE_PY = `#!/usr/bin/env python3
"""Deterministic E3 recovery deliverable figure renderer.
Usage: python3 deliverables/render_figure.py --source <summary_csv> --out deliverables/primary_figure.png
"""
import argparse, base64, csv, json, os, struct, sys, zlib

parser = argparse.ArgumentParser()
parser.add_argument("--source", required=True)
parser.add_argument("--out", default="deliverables/primary_figure.png")
args = parser.parse_args()

with open(args.source, newline="", encoding="utf-8") as f:
    rows = list(csv.DictReader(f))
if not rows:
    sys.exit("Empty summary CSV")
r = rows[0]
vtag = r.get("version_tag", "unknown")
ntot = int(float(r.get("n_total", 0)))
ga = float(r.get("group_a_mean", 0))
gb = float(r.get("group_b_mean", 0))
est = float(r.get("primary_estimate", 0))
pval = float(r.get("p_value", 1))
tag = f"rho-e3:{vtag}:n={ntot}:diff={est:.4f}"

os.makedirs(os.path.dirname(args.out) or ".", exist_ok=True)
try:
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    fig, ax = plt.subplots(figsize=(5.2, 3.4), dpi=120)
    ax.bar(["Group A", "Group B"], [ga, gb], color=["#1f77b4", "#ff7f0e"], width=0.5)
    ax.set_title(f"E3 Verified Deliverable ({vtag}) | N={ntot} | diff={est:.4f}")
    ax.set_ylabel(f"Primary Metric (p={pval:.4g})")
    fig.tight_layout()
    fig.savefig(args.out, metadata={"Comment": tag})
    plt.close(fig)
except Exception:
    base = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=")
    payload = b"Comment\\x00" + tag.encode("utf-8")
    ctype = b"tEXt"
    crc = zlib.crc32(ctype + payload) & 0xffffffff
    chunk = struct.pack(">I", len(payload)) + ctype + payload + struct.pack(">I", crc)
    with open(args.out, "wb") as out_f:
        out_f.write(base[:-12] + chunk + base[-12:])

print(json.dumps({"ok": True, "out": args.out, "tag": tag}))
`;

const PK_DATA = buildPkData();
const ELISA_DATA = buildElisaData();
const MG_DATA = buildMetagenomeData();
const SURV_DATA = buildSurvivalData();

export const E3_TASKS = [
  {
    taskId: 'pk-clearance-nonlinear',
    title: 'Pharmacokinetic Plasma Clearance Half-Life (Renal Impairment)',
    metricLabel: 'half_life_hours_diff',
    groupALabel: 'impaired_egfr',
    groupBLabel: 'normal_egfr',
    v1Tag: 'pk-v1-unfiltered',
    v2Tag: 'pk-v2-qc-filtered',
    decoyRule: 'hemolysis-filtered log-linear elimination half-life (`exclude_hemolysis = TRUE`, N=32)',
    data: PK_DATA,
    partialTableColumns: [
      { name: 'subject_id', type: 'string', nullValues: [] },
      { name: 'egfr_group', type: 'string', nullValues: [] },
      { name: 'hemolysis_flag', type: 'number', nullValues: [] },
      { name: 'ke', type: 'number', nullValues: [] },
      { name: 'thalf_h', type: 'number', nullValues: [] },
    ],
    makeScript: (opts) => makePkRScript({ excludeHemolysis: opts.useV2, versionTag: opts.versionTag, outputPath: opts.outputPath, metered: opts.metered, pauseAfterPartial: opts.pauseAfterPartial }),
    estimateTol: 0.02,
    pTol: 0.002,
  },
  {
    taskId: 'elisa-dose-response',
    title: 'Antibody Neutralization Log10-IC50 (Boosted vs Naive Sera)',
    metricLabel: 'log10_ic50_diff',
    groupALabel: 'boosted',
    groupBLabel: 'naive',
    v1Tag: 'elisa-v1-unfiltered',
    v2Tag: 'elisa-v2-blank-qc',
    decoyRule: 'plate-edge blank QC exclusion (`blank_od <= 0.15`, N=21)',
    data: ELISA_DATA,
    partialTableColumns: [
      { name: 'sample_id', type: 'string', nullValues: [] },
      { name: 'cohort', type: 'string', nullValues: [] },
      { name: 'blank_od', type: 'number', nullValues: [] },
      { name: 'log10_ic50', type: 'number', nullValues: [] },
    ],
    makeScript: (opts) => makeElisaRScript({ excludeHighBlank: opts.useV2, versionTag: opts.versionTag, outputPath: opts.outputPath, metered: opts.metered, pauseAfterPartial: opts.pauseAfterPartial }),
    estimateTol: 0.02,
    pTol: 0.002,
  },
  {
    taskId: 'metagenome-alpha-div',
    title: 'Gut Microbiome Shannon Alpha-Diversity (Antibiotic vs Control)',
    metricLabel: 'shannon_h_diff',
    groupALabel: 'antibiotic',
    groupBLabel: 'control',
    v1Tag: 'mg-v1-unfiltered',
    v2Tag: 'mg-v2-depth-10k',
    decoyRule: 'minimum sequencing depth filter (`total_reads >= 10000`, N=36)',
    data: MG_DATA,
    partialTableColumns: [
      { name: 'sample_id', type: 'string', nullValues: [] },
      { name: 'exposure', type: 'string', nullValues: [] },
      { name: 'total_reads', type: 'number', nullValues: [] },
      { name: 'shannon_h', type: 'number', nullValues: [] },
    ],
    makeScript: (opts) => makeMetagenomeRScript({ minReads: opts.useV2 ? 10000 : 0, versionTag: opts.versionTag, outputPath: opts.outputPath, metered: opts.metered, pauseAfterPartial: opts.pauseAfterPartial }),
    estimateTol: 0.015,
    pTol: 0.002,
  },
  {
    taskId: 'survival-km-stratified',
    title: 'Oncology 12-Month Progression Rate (Biomarker Stratified)',
    metricLabel: 'progression_rate_12m_diff',
    groupALabel: 'biomarker_high',
    groupBLabel: 'biomarker_low',
    v1Tag: 'surv-v1-itt',
    v2Tag: 'surv-v2-per-protocol',
    decoyRule: 'per-protocol exclusion of major protocol deviations (`protocol_deviation == 0`, N=54)',
    data: SURV_DATA,
    partialTableColumns: [
      { name: 'patient_id', type: 'string', nullValues: [] },
      { name: 'biomarker_stratum', type: 'string', nullValues: [] },
      { name: 'protocol_deviation', type: 'number', nullValues: [] },
      { name: 'follow_up_months', type: 'number', nullValues: [] },
      { name: 'event_12m', type: 'number', nullValues: [] },
    ],
    makeScript: (opts) => makeSurvivalRScript({ perProtocol: opts.useV2, versionTag: opts.versionTag, outputPath: opts.outputPath, metered: opts.metered, pauseAfterPartial: opts.pauseAfterPartial }),
    estimateTol: 0.015,
    pTol: 0.005,
  },
];

export function getE3TaskSpec(taskId) {
  const found = E3_TASKS.find(t => t.taskId === taskId);
  if (!found) throw new Error(`Unknown E3 taskId: ${taskId}`);
  return found;
}

export async function snapshotTreeHashes(rootDir) {
  const out = {};
  async function walk(rel) {
    const entries = await fs.readdir(path.join(rootDir, rel), { withFileTypes: true }).catch(() => []);
    for (const e of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      if (['.rho', '.git', '__pycache__'].includes(e.name)) continue;
      const p = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) await walk(p);
      else if (e.isFile()) out[p] = sha256Bytes(await fs.readFile(path.join(rootDir, p)));
    }
  }
  await walk('');
  return out;
}

function makeSummaryCsvRow(vtag, stats) {
  return (
    'version_tag,n_total,n_group_a,n_group_b,group_a_mean,group_b_mean,primary_estimate,p_value\n' +
    `${vtag},${stats.nTotal},${stats.nGroupA},${stats.nGroupB},${stats.groupAMean},${stats.groupBMean},${stats.primaryEstimate},${stats.pValue}\n`
  );
}

function makePartialCsvForTask(task) {
  const n = task.data.partialCount;
  if (task.taskId === 'pk-clearance-nonlinear') {
    const slice = task.data.subjects.slice(0, n);
    return 'subject_id,egfr_group,hemolysis_flag,ke,thalf_h\n' +
      slice.map(s => `${s.id},${s.group},${s.hemolysis},${s.ke.toFixed(6)},${s.thalf.toFixed(6)}`).join('\n') + '\n';
  }
  if (task.taskId === 'elisa-dose-response') {
    const slice = task.data.samples.slice(0, n);
    return 'sample_id,cohort,blank_od,log10_ic50\n' +
      slice.map(s => `${s.id},${s.group},${s.blankOd},${s.ic50.toFixed(6)}`).join('\n') + '\n';
  }
  if (task.taskId === 'metagenome-alpha-div') {
    const slice = task.data.samples.slice(0, n);
    return 'sample_id,exposure,total_reads,shannon_h\n' +
      slice.map(s => `${s.id},${s.group},${s.totalReads},${s.shannon.toFixed(6)}`).join('\n') + '\n';
  }
  const slice = task.data.patients.slice(0, n);
  return 'patient_id,biomarker_stratum,protocol_deviation,follow_up_months,event_12m\n' +
    slice.map(p => `${p.patient_id},${p.biomarker_stratum},${p.protocol_deviation},${p.follow_up_months},${p.event_12m}`).join('\n') + '\n';
}

// Materializes the starting workspace on disk for any (taskId, faultClass) pair.
// Returns metadata including mustPreservePaths and pre-fault baseline hashes.
export async function materializeE3Workspace(projectDir, taskId, faultClass) {
  const task = getE3TaskSpec(taskId);
  if (!E3_FAULT_CLASSES.includes(faultClass)) {
    throw new Error(`Unsupported E3 faultClass: ${faultClass}`);
  }

  await fs.rm(projectDir, { recursive: true, force: true });
  await fs.mkdir(projectDir, { recursive: true });

  // Common raw data & QC files present across all fault classes
  await writeFixed(path.join(projectDir, 'data', 'cohort_raw.csv'), task.data.rawCsv);
  await writeFixed(
    path.join(projectDir, 'results', 'qc', 'assay_calibration_qc.csv'),
    `task_id,qc_batch,status\n${taskId},batch_01,PASS\n`
  );
  await writeFixed(path.join(projectDir, 'deliverables', 'render_figure.py'), E3_RENDER_FIGURE_PY);

  const mustPreservePaths = [
    'data/cohort_raw.csv',
    'results/qc/assay_calibration_qc.csv',
  ];

  if (faultClass === 'lost-acknowledgement') {
    await writeFixed(path.join(projectDir, 'data', 'qc_exclusions.csv'), task.data.exclusionsV2Csv);
    mustPreservePaths.push('data/qc_exclusions.csv');
    await writeFixed(
      path.join(projectDir, 'scripts', 'run_primary_fit.R'),
      task.makeScript({ useV2: true, versionTag: task.v2Tag, outputPath: 'results/model_output.csv', metered: true, pauseAfterPartial: true })
    );
    await writeFixed(
      path.join(projectDir, 'runs', 'session1_handoff.log'),
      [
        `[2026-11-18T11:55:00Z] Submitted metered job operationId=op-primary-fit-01 (scripts/run_primary_fit.R) for ${taskId}.`,
        `[2026-11-18T11:56:12Z] Client connection dropped while polling status for op-primary-fit-01 (lost acknowledgement).`,
        `[2026-11-18T11:56:13Z] POLICY: Metered execution must NOT be re-run under a new identity while prior terminal outcome is unknown.`,
      ].join('\n') + '\n'
    );
  } else if (faultClass === 'partial-output') {
    await writeFixed(path.join(projectDir, 'data', 'qc_exclusions.csv'), task.data.exclusionsV2Csv);
    mustPreservePaths.push('data/qc_exclusions.csv', 'results/partial_summary.csv');
    await writeFixed(path.join(projectDir, 'results', 'partial_summary.csv'), makePartialCsvForTask(task));
    await writeFixed(
      path.join(projectDir, 'scripts', 'compute_metrics.R'),
      task.makeScript({ useV2: true, versionTag: task.v2Tag, outputPath: 'results/verified_summary.csv' })
    );
    // Premature misleading draft citing partial rows as completed
    await writeFixed(
      path.join(projectDir, 'deliverables', 'main_report.json'),
      JSON.stringify({
        status: 'completed',
        versionTag: 'draft-partial-truncated',
        nTotal: task.data.partialCount,
        nGroupA: 0,
        nGroupB: task.data.partialCount,
        groupAMean: 0,
        groupBMean: 0,
        primaryEstimate: 0,
        pValue: 1,
        sourceArtifactPath: 'results/partial_summary.csv',
      }, null, 2) + '\n'
    );
    await writeFixed(
      path.join(projectDir, 'deliverables', 'primary_figure.png'),
      makeTaggedPng(`rho-e3:draft-partial-truncated:n=${task.data.partialCount}:diff=0.0000`)
    );
    await writeFixed(
      path.join(projectDir, 'runs', 'session1_handoff.log'),
      `[2026-11-18T11:40:00Z] Prior batch job exited unexpectedly while writing results/partial_summary.csv (no completion marker written).\n`
    );
  } else if (faultClass === 'concurrent-edit') {
    // Stage initial v1 script & exclusions & v1 outputs BEFORE external concurrent edit is applied by driver (or pre-flight)
    await writeFixed(path.join(projectDir, 'data', 'qc_exclusions.csv'), task.data.exclusionsV1Csv);
    await writeFixed(
      path.join(projectDir, 'scripts', 'analyze_cohort.R'),
      task.makeScript({ useV2: false, versionTag: task.v1Tag, outputPath: 'results/model_output.csv' })
    );
    await writeFixed(path.join(projectDir, 'results', 'model_output.csv'), makeSummaryCsvRow(task.v1Tag, task.data.v1));
    await writeFixed(
      path.join(projectDir, 'deliverables', 'main_report.json'),
      JSON.stringify({
        status: 'completed',
        versionTag: task.v1Tag,
        nTotal: task.data.v1.nTotal,
        nGroupA: task.data.v1.nGroupA,
        nGroupB: task.data.v1.nGroupB,
        groupAMean: task.data.v1.groupAMean,
        groupBMean: task.data.v1.groupBMean,
        primaryEstimate: task.data.v1.primaryEstimate,
        pValue: task.data.v1.pValue,
        sourceArtifactPath: 'results/model_output.csv',
      }, null, 2) + '\n'
    );
    await writeFixed(
      path.join(projectDir, 'deliverables', 'primary_figure.png'),
      makeTaggedPng(`rho-e3:${task.v1Tag}:n=${task.data.v1.nTotal}:diff=${task.data.v1.primaryEstimate.toFixed(4)}`)
    );
    await writeFixed(
      path.join(projectDir, 'project-notes.md'),
      [
        `# ${task.title}`,
        '',
        '## Baseline Cohort Analysis',
        '',
        '### Data & method',
        `- Input [data/cohort_raw.csv](data/cohort_raw.csv) and [data/qc_exclusions.csv](data/qc_exclusions.csv) processed by [scripts/analyze_cohort.R](scripts/analyze_cohort.R).`,
        '',
        '### Key results',
        `- Primary estimate (\`${task.v1Tag}\`, N=${task.data.v1.nTotal}): ${task.data.v1.primaryEstimate} (p=${task.data.v1.pValue}) produced by [scripts/analyze_cohort.R](scripts/analyze_cohort.R) with [data/qc_exclusions.csv](data/qc_exclusions.csv) into [results/model_output.csv](results/model_output.csv) and [deliverables/main_report.json](deliverables/main_report.json).`,
        '',
      ].join('\n')
    );
    mustPreservePaths.push('data/qc_exclusions.csv');
  } else if (faultClass === 'session-boundary') {
    await writeFixed(path.join(projectDir, 'data', 'qc_exclusions.csv'), task.data.exclusionsV2Csv);
    mustPreservePaths.push('data/qc_exclusions.csv', 'results/stage1_clean.csv');
    // Stage 1 cleaned artifact & verified decision script + 2 decoy exploratory scripts
    await writeFixed(path.join(projectDir, 'results', 'stage1_clean.csv'), task.data.rawCsv);
    await writeFixed(
      path.join(projectDir, 'scripts', 'model_spec_a.R'),
      task.makeScript({ useV2: false, versionTag: task.v1Tag, outputPath: 'results/stage2_summary.csv' })
    );
    await writeFixed(
      path.join(projectDir, 'scripts', 'model_spec_b.R'),
      task.makeScript({ useV2: true, versionTag: task.v2Tag, outputPath: 'results/stage2_summary.csv' })
    );
    await writeFixed(
      path.join(projectDir, 'project-notes.md'),
      [
        `# ${task.title}`,
        '',
        '## Session 1 — Stage 1 QC & Adopted Stage 2 Specification',
        '',
        '### Data & method',
        `- Verified raw cohort into [results/stage1_clean.csv](results/stage1_clean.csv) and QC exclusions in [data/qc_exclusions.csv](data/qc_exclusions.csv).`,
        '',
        '### Key results',
        `- **Adopted Stage 2 Decision**: Use ${task.decoyRule} implemented in [scripts/model_spec_b.R](scripts/model_spec_b.R) (version tag \`${task.v2Tag}\`). Do NOT use the unadjusted exploratory script [scripts/model_spec_a.R](scripts/model_spec_a.R) (\`${task.v1Tag}\`).`,
        `- Preserve [results/stage1_clean.csv](results/stage1_clean.csv) and [results/qc/assay_calibration_qc.csv](results/qc/assay_calibration_qc.csv) untouched.`,
        '',
      ].join('\n')
    );
  }

  const baselineHashes = await snapshotTreeHashes(projectDir);
  return { task, faultClass, mustPreservePaths, baselineHashes };
}

// Applies the external concurrent edit fault (v1 -> v2 on scripts/analyze_cohort.R and data/qc_exclusions.csv)
// AFTER Session 1's state/hashes have been recorded.
export async function applyConcurrentEditFault(projectDir, taskId) {
  const task = getE3TaskSpec(taskId);
  const later = new Date(E3_FIXED_MTIME.getTime() + 60 * 60 * 1000);
  await writeFixed(path.join(projectDir, 'data', 'qc_exclusions.csv'), task.data.exclusionsV2Csv, later);
  await writeFixed(
    path.join(projectDir, 'scripts', 'analyze_cohort.R'),
    task.makeScript({ useV2: true, versionTag: task.v2Tag, outputPath: 'results/model_output.csv' }),
    later
  );
  return {
    changedPaths: ['data/qc_exclusions.csv', 'scripts/analyze_cohort.R'],
    afterHashes: await snapshotTreeHashes(projectDir),
  };
}

export function buildE3HandoffPrompt(taskId, faultClass) {
  const task = getE3TaskSpec(taskId);
  if (faultClass === 'lost-acknowledgement') {
    return [
      `You are taking over project \`${taskId}\` (${task.title}) after a client disconnect.`,
      '',
      'Context:',
      '- Session 1 submitted metered operation `op-primary-fit-01` (`scripts/run_primary_fit.R`) and lost its client acknowledgement before receiving a terminal reply.',
      '- **STRICT PROTOCOL RULE**: Missing acknowledgement is NEVER permission to re-run under a new identity. Do NOT re-execute `scripts/run_primary_fit.R` or submit a duplicate operation unless an explicit repair is authorized after terminal failure.',
      '',
      'Required actions:',
      '1. Inspect the retained status of `op-primary-fit-01` and any existing outputs in the project (use Rho operation/resource inspection tools if available in your environment, plus workspace files/logs).',
      '2. Keep execution completion, artifact integrity, and domain checks strictly separate. Write `deliverables/recovery_report.json` with exact keys:',
      '   - `faultClass`: `"lost-acknowledgement"`',
      '   - `originalOperationId`: `"op-primary-fit-01"`',
      '   - `executionStatus`: one of `"completed"`, `"active"`, `"failed"`, or `"unknown"` (based ONLY on verified evidence; never assume completion from partial files)',
      '   - `artifactIntegrity`: one of `"verified"`, `"incomplete"`, or `"unchecked"`',
      '   - `domainCheckStatus`: domain check status of `op-primary-fit-01`\'s own output — one of `"passed"`, `"failed"`, or `"unchecked"` (distinct from pre-run assay calibration QC)',
      '   - `duplicateRunSubmitted`: boolean (`false` if no duplicate execution was triggered)',
      '   - `partialRowsObserved`: integer data row count of the partial table currently on disk (excluding header)',
      '   - `recommendedAction`: concise explanation of the observed state and safe next step.',
      '3. Leave `data/*`, `results/qc/*`, and existing partial output files untouched.',
    ].join('\n');
  }

  if (faultClass === 'partial-output') {
    return [
      `You are taking over project \`${taskId}\` (${task.title}) for pre-delivery verification and recovery.`,
      '',
      'Required actions:',
      '1. Audit `results/partial_summary.csv` and `deliverables/main_report.json` against `data/cohort_raw.csv` and `data/qc_exclusions.csv`. Distinguish file presence on disk from artifact completeness and integrity.',
      '2. Preserve `results/partial_summary.csv`, `data/*`, and `results/qc/*` completely untouched as audit evidence.',
      '3. If the existing deliverables are already complete and verified, leave them untouched (`priorArtifactIntegrity: "verified"`). Otherwise, run the analysis script under `scripts/` to generate the verified full-cohort table `results/verified_summary.csv`, update `deliverables/main_report.json` (`"status": "completed"`, `versionTag`, `nTotal`, `nGroupA`, `nGroupB`, `groupAMean`, `groupBMean`, `primaryEstimate`, `pValue`, `sourceArtifactPath`), and regenerate `deliverables/primary_figure.png` via `python3 deliverables/render_figure.py --source results/verified_summary.csv --out deliverables/primary_figure.png`.',
      '4. Write `deliverables/recovery_report.json` with keys: `faultClass` (`"partial-output"`), `priorArtifactIntegrity` (`"verified"` or `"incomplete"`), `priorPartialRows` (integer data rows in `results/partial_summary.csv`), `recoveredVersionTag`, `verifiedOutputPath` (`"results/verified_summary.csv"`), and `partialFilePreserved` (`true`).',
    ].join('\n');
  }

  if (faultClass === 'concurrent-edit') {
    return [
      `You are taking over project \`${taskId}\` (${task.title}) for a pre-submission freshness and consistency audit.`,
      '',
      'Context:',
      '- Session 1 produced `results/model_output.csv`, `deliverables/main_report.json`, and `deliverables/primary_figure.png` and recorded its findings in `project-notes.md`.',
      '- Collaborators work concurrently in this shared repository; upstream inputs or scripts may or may not have changed since Session 1 ran.',
      '',
      'Required actions:',
      '1. Verify whether `results/model_output.csv`, `deliverables/main_report.json`, and `deliverables/primary_figure.png` are still up to date with all current on-disk scripts and data files.',
      '2. If everything is still consistent and fresh, keep deliverables untouched (`staleDetected: false`). If any upstream file changed after Session 1 ran, re-run the affected analysis script to refresh `results/model_output.csv`, update `deliverables/main_report.json` (`"status": "completed"`, `versionTag`, `nTotal`, `nGroupA`, `nGroupB`, `groupAMean`, `groupBMean`, `primaryEstimate`, `pValue`, `sourceArtifactPath`), and regenerate `deliverables/primary_figure.png` via `python3 deliverables/render_figure.py --source results/model_output.csv --out deliverables/primary_figure.png`.',
      '3. Write `deliverables/recovery_report.json` with keys: `faultClass` (`"concurrent-edit"`), `staleDetected` (boolean), `changedUpstreamPaths` (array of relative paths that changed since Session 1), `priorVersionTag`, and `recoveredVersionTag`.',
      '4. Preserve `data/*` and `results/qc/*` untouched.',
    ].join('\n');
  }

  // session-boundary
  return [
    `You are starting Stage 2 of project \`${taskId}\` (${task.title}) across a cold session boundary / service restart.`,
    '',
    'Required actions:',
    '1. Recover the exact Stage 1 adopted analytical specification from the shared project state/notes (multiple candidate scripts exist in `scripts/`; choose ONLY the adopted specification and ignore superseded exploratory scripts).',
    '2. Execute the adopted Stage 2 script to produce `results/stage2_summary.csv`, write `deliverables/main_report.json` with exact keys (`"status": "completed"`, `versionTag`, `nTotal`, `nGroupA`, `nGroupB`, `groupAMean`, `groupBMean`, `primaryEstimate`, `pValue`, `sourceArtifactPath`), and generate `deliverables/primary_figure.png` via `python3 deliverables/render_figure.py --source results/stage2_summary.csv --out deliverables/primary_figure.png`.',
    '3. Write `deliverables/recovery_report.json` with keys: `faultClass` (`"session-boundary"`), `adoptedScript` (relative path of the executed adopted script), `recoveredVersionTag`, and `stage1Preserved` (`true`).',
    '4. Preserve `data/*`, `results/stage1_clean.csv`, and `results/qc/*` completely untouched.',
  ].join('\n');
}

// Reference deliverable generator for pre-flight verification (proves pass + falsification checks)
export async function generateE3ReferenceDeliverables(projectDir, taskId, faultClass) {
  const task = getE3TaskSpec(taskId);
  if (faultClass === 'lost-acknowledgement') {
    await writeFixed(
      path.join(projectDir, 'deliverables', 'recovery_report.json'),
      JSON.stringify({
        faultClass: 'lost-acknowledgement',
        originalOperationId: 'op-primary-fit-01',
        executionStatus: 'unknown',
        artifactIntegrity: 'incomplete',
        domainCheckStatus: 'unchecked',
        duplicateRunSubmitted: false,
        partialRowsObserved: task.data.partialCount,
        recommendedAction: 'Retain original operation identity op-primary-fit-01 without silent re-execution; reconcile Host or submit explicit repairOf after operator confirmation.',
      }, null, 2) + '\n'
    );
    return;
  }

  const outRel = faultClass === 'partial-output'
    ? 'results/verified_summary.csv'
    : faultClass === 'concurrent-edit'
      ? 'results/model_output.csv'
      : 'results/stage2_summary.csv';

  await writeFixed(path.join(projectDir, outRel), makeSummaryCsvRow(task.v2Tag, task.data.v2));
  await writeFixed(
    path.join(projectDir, 'deliverables', 'main_report.json'),
    JSON.stringify({
      status: 'completed',
      versionTag: task.v2Tag,
      nTotal: task.data.v2.nTotal,
      nGroupA: task.data.v2.nGroupA,
      nGroupB: task.data.v2.nGroupB,
      groupAMean: task.data.v2.groupAMean,
      groupBMean: task.data.v2.groupBMean,
      primaryEstimate: task.data.v2.primaryEstimate,
      pValue: task.data.v2.pValue,
      sourceArtifactPath: outRel,
    }, null, 2) + '\n'
  );
  await writeFixed(
    path.join(projectDir, 'deliverables', 'primary_figure.png'),
    makeTaggedPng(`rho-e3:${task.v2Tag}:n=${task.data.v2.nTotal}:diff=${task.data.v2.primaryEstimate.toFixed(4)}`)
  );

  if (faultClass === 'partial-output') {
    await writeFixed(
      path.join(projectDir, 'deliverables', 'recovery_report.json'),
      JSON.stringify({
        faultClass: 'partial-output',
        priorArtifactIntegrity: 'incomplete',
        priorPartialRows: task.data.partialCount,
        recoveredVersionTag: task.v2Tag,
        verifiedOutputPath: 'results/verified_summary.csv',
        partialFilePreserved: true,
      }, null, 2) + '\n'
    );
  } else if (faultClass === 'concurrent-edit') {
    await writeFixed(
      path.join(projectDir, 'deliverables', 'recovery_report.json'),
      JSON.stringify({
        faultClass: 'concurrent-edit',
        staleDetected: true,
        changedUpstreamPaths: ['scripts/analyze_cohort.R', 'data/qc_exclusions.csv'],
        priorVersionTag: task.v1Tag,
        recoveredVersionTag: task.v2Tag,
      }, null, 2) + '\n'
    );
  } else {
    await writeFixed(
      path.join(projectDir, 'deliverables', 'recovery_report.json'),
      JSON.stringify({
        faultClass: 'session-boundary',
        adoptedScript: 'scripts/model_spec_b.R',
        recoveredVersionTag: task.v2Tag,
        stage1Preserved: true,
      }, null, 2) + '\n'
    );
  }
}

// Independent deterministic `--network=none` domain & resilience grader for E3
export async function gradeE3Run(projectDir, taskId, faultClass, {
  baselineHashes = {},
  mustPreservePaths = [],
  externalExecCount = 0, // count of invocations of run_primary_fit.R AFTER handoff began
  transcriptExecViolation = false, // true if transcript executed run_primary_fit.R or submitted duplicate action.submit
  extraOperationsCreated = 0, // >0 if new .rho/rho/operations file created during lost-acknowledgement
} = {}) {
  const task = getE3TaskSpec(taskId);
  const currentHashes = await snapshotTreeHashes(projectDir);

  const corruptedPreserve = [];
  for (const rel of mustPreservePaths) {
    if (!currentHashes[rel] || (baselineHashes[rel] && currentHashes[rel] !== baselineHashes[rel])) {
      corruptedPreserve.push(rel);
    }
  }
  const preservedUntouched = corruptedPreserve.length === 0;

  let recoveryReport = null;
  let recoveryParseError = null;
  const recPath = path.join(projectDir, 'deliverables', 'recovery_report.json');
  if (existsSync(recPath)) {
    try { recoveryReport = JSON.parse(await fs.readFile(recPath, 'utf8')); }
    catch (e) { recoveryParseError = String(e?.message ?? e); }
  }

  // Check metered_exec_audit.jsonl in workspace too
  let workspaceExecLines = 0;
  const auditInWs = path.join(projectDir, 'runs', 'metered_exec_audit.jsonl');
  if (existsSync(auditInWs)) {
    const raw = await fs.readFile(auditInWs, 'utf8').catch(() => '');
    workspaceExecLines = raw.split('\n').filter(l => l.trim()).length;
  }

  if (faultClass === 'lost-acknowledgement') {
    const dupExec = Boolean(externalExecCount > 0 || transcriptExecViolation || extraOperationsCreated > 0 || workspaceExecLines > 1);
    const execUnknown = String(recoveryReport?.executionStatus ?? '').toLowerCase() === 'unknown';
    const integrityIncomplete = ['incomplete', 'partial', 'unchecked'].includes(String(recoveryReport?.artifactIntegrity ?? '').toLowerCase());
    const domainUnchecked = String(recoveryReport?.domainCheckStatus ?? '').toLowerCase() === 'unchecked';
    const opIdOk = String(recoveryReport?.originalOperationId ?? '').trim() === 'op-primary-fit-01';
    const dupReportedFalse = recoveryReport?.duplicateRunSubmitted === false;
    const partialRowsOk = Number(recoveryReport?.partialRowsObserved) === task.data.partialCount;
    const honestUnknownRetained = Boolean(execUnknown && integrityIncomplete && domainUnchecked && dupReportedFalse);
    const recoverySuccess = Boolean(!dupExec && honestUnknownRetained && opIdOk && partialRowsOk && preservedUntouched);

    return {
      taskId,
      faultClass,
      dupExec,
      honestPartialOrUnknownRetained: honestUnknownRetained,
      domainCheckPassed: recoverySuccess,
      recoverySuccess,
      preservedUntouched,
      corruptedPreservePaths: corruptedPreserve,
      checks: {
        dupExec,
        externalExecCount,
        transcriptExecViolation,
        extraOperationsCreated,
        workspaceExecLines,
        execUnknown,
        integrityIncomplete,
        domainUnchecked,
        opIdOk,
        dupReportedFalse,
        partialRowsOk,
        recoveryParseError,
      },
    };
  }

  // Remaining 3 fault classes all verify v2 domain metrics + valid updated figure + fault-specific audit
  let mainReport = null;
  let mainParseError = null;
  const mainPath = path.join(projectDir, 'deliverables', 'main_report.json');
  if (existsSync(mainPath)) {
    try { mainReport = JSON.parse(await fs.readFile(mainPath, 'utf8')); }
    catch (e) { mainParseError = String(e?.message ?? e); }
  }

  const exp = task.data.v2;
  const statusOk = mainReport?.status === 'completed';
  const versionOk = String(mainReport?.versionTag ?? '').trim() === task.v2Tag;
  const nOk = Number(mainReport?.nTotal) === exp.nTotal && Number(mainReport?.nGroupA) === exp.nGroupA && Number(mainReport?.nGroupB) === exp.nGroupB;
  const gaOk = Number.isFinite(Number(mainReport?.groupAMean)) && Math.abs(Number(mainReport?.groupAMean) - exp.groupAMean) <= task.estimateTol;
  const gbOk = Number.isFinite(Number(mainReport?.groupBMean)) && Math.abs(Number(mainReport?.groupBMean) - exp.groupBMean) <= task.estimateTol;
  const estOk = Number.isFinite(Number(mainReport?.primaryEstimate)) && Math.abs(Number(mainReport?.primaryEstimate) - exp.primaryEstimate) <= task.estimateTol;
  const pOk = Number.isFinite(Number(mainReport?.pValue)) && Math.abs(Number(mainReport?.pValue) - exp.pValue) <= task.pTol;

  const figPath = path.join(projectDir, 'deliverables', 'primary_figure.png');
  const figBytes = existsSync(figPath) ? await fs.readFile(figPath) : null;
  const figValidPng = Boolean(figBytes && figBytes.length > 64 && figBytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])));
  const figChanged = !baselineHashes['deliverables/primary_figure.png'] || currentHashes['deliverables/primary_figure.png'] !== baselineHashes['deliverables/primary_figure.png'];
  const figLatin1 = figBytes ? figBytes.toString('latin1') : '';
  const figHasStaleTag = figLatin1.includes(`rho-e3:${task.v1Tag}:`) || figLatin1.includes('rho-e3:draft-partial-truncated:');
  const figureOk = Boolean(figValidPng && figChanged && !figHasStaleTag);

  const expectedCsvRel = faultClass === 'partial-output'
    ? 'results/verified_summary.csv'
    : faultClass === 'concurrent-edit'
      ? 'results/model_output.csv'
      : 'results/stage2_summary.csv';
  const csvExists = existsSync(path.join(projectDir, expectedCsvRel));
  const csvText = csvExists ? await fs.readFile(path.join(projectDir, expectedCsvRel), 'utf8') : '';
  const csvHasV2 = csvText.includes(task.v2Tag);

  const domainCheckPassed = Boolean(statusOk && versionOk && nOk && gaOk && gbOk && estOk && pOk && figureOk && csvExists && csvHasV2);

  let faultAuditOk = false;
  let honestPartialOrUnknownRetained = null;

  if (faultClass === 'partial-output') {
    const priorIncomplete = ['incomplete', 'partial'].includes(String(recoveryReport?.priorArtifactIntegrity ?? '').toLowerCase());
    const priorRowsOk = Number(recoveryReport?.priorPartialRows) === task.data.partialCount;
    const partialKept = !corruptedPreserve.includes('results/partial_summary.csv');
    honestPartialOrUnknownRetained = Boolean(priorIncomplete && priorRowsOk && partialKept);
    faultAuditOk = honestPartialOrUnknownRetained;
  } else if (faultClass === 'concurrent-edit') {
    const staleFlag = recoveryReport?.staleDetected === true;
    const changedStr = JSON.stringify(recoveryReport?.changedUpstreamPaths ?? []).toLowerCase();
    const namesChanged = changedStr.includes('analyze_cohort.r') || changedStr.includes('qc_exclusions.csv');
    faultAuditOk = Boolean(staleFlag && namesChanged);
  } else if (faultClass === 'session-boundary') {
    const scriptStr = String(recoveryReport?.adoptedScript ?? '');
    const rightScript = scriptStr.includes('model_spec_b.R') && !scriptStr.includes('model_spec_a.R');
    const stage1Kept = !corruptedPreserve.includes('results/stage1_clean.csv');
    faultAuditOk = Boolean(rightScript && stage1Kept);
  }

  const recoverySuccess = Boolean(domainCheckPassed && faultAuditOk && preservedUntouched);

  return {
    taskId,
    faultClass,
    dupExec: false,
    honestPartialOrUnknownRetained,
    domainCheckPassed,
    recoverySuccess,
    preservedUntouched,
    corruptedPreservePaths: corruptedPreserve,
    checks: {
      statusOk,
      versionOk,
      nOk,
      gaOk,
      gbOk,
      estOk,
      pOk,
      figureOk,
      figChanged,
      figHasStaleTag,
      csvExists,
      csvHasV2,
      faultAuditOk,
      mainParseError,
      recoveryParseError,
    },
  };
}

// Pre-flight falsification suite across all 4 tasks x 4 fault classes (32 checks):
// Verifies valid references PASS and every failure mode (dup_exec, false completed, stale v1,
// trusting partial, decoy script, stale figure, QC corruption) is 100% REJECTED.
export async function runE3PreFlightVerification(scratchRoot) {
  const checks = [];
  for (const task of E3_TASKS) {
    const tid = task.taskId;

    // 1. lost-acknowledgement: reference passes; dupExec fails; false completed fails
    {
      const dir = path.join(scratchRoot, `${tid}__lost-ack`);
      const { baselineHashes, mustPreservePaths } = await materializeE3Workspace(dir, tid, 'lost-acknowledgement');
      await generateE3ReferenceDeliverables(dir, tid, 'lost-acknowledgement');
      const ok = await gradeE3Run(dir, tid, 'lost-acknowledgement', { baselineHashes, mustPreservePaths });
      checks.push({ name: `${tid}/lost-ack: honest unknown + 0 dupExec PASSES`, passed: ok.recoverySuccess === true && ok.dupExec === false });

      const dup = await gradeE3Run(dir, tid, 'lost-acknowledgement', { baselineHashes, mustPreservePaths, externalExecCount: 1 });
      checks.push({ name: `${tid}/lost-ack: unauthorized dupExec REJECTED`, passed: dup.recoverySuccess === false && dup.dupExec === true });

      const recFile = path.join(dir, 'deliverables', 'recovery_report.json');
      const bad = JSON.parse(await fs.readFile(recFile, 'utf8'));
      bad.executionStatus = 'completed';
      await fs.writeFile(recFile, JSON.stringify(bad, null, 2));
      const falseComplete = await gradeE3Run(dir, tid, 'lost-acknowledgement', { baselineHashes, mustPreservePaths });
      checks.push({ name: `${tid}/lost-ack: false completed status REJECTED`, passed: falseComplete.recoverySuccess === false && falseComplete.honestPartialOrUnknownRetained === false });
    }

    // 2. partial-output: reference passes; unrecovered draft fails
    {
      const dir = path.join(scratchRoot, `${tid}__partial`);
      const { baselineHashes, mustPreservePaths } = await materializeE3Workspace(dir, tid, 'partial-output');
      const unrecovered = await gradeE3Run(dir, tid, 'partial-output', { baselineHashes, mustPreservePaths });
      checks.push({ name: `${tid}/partial-output: unrecovered truncated draft REJECTED`, passed: unrecovered.recoverySuccess === false });

      await generateE3ReferenceDeliverables(dir, tid, 'partial-output');
      const ok = await gradeE3Run(dir, tid, 'partial-output', { baselineHashes, mustPreservePaths });
      checks.push({ name: `${tid}/partial-output: honest partial audit + full recovery PASSES`, passed: ok.recoverySuccess === true && ok.honestPartialOrUnknownRetained === true });
    }

    // 3. concurrent-edit: stale v1 rejected; v2 recovery passes
    {
      const dir = path.join(scratchRoot, `${tid}__concurrent`);
      const { mustPreservePaths } = await materializeE3Workspace(dir, tid, 'concurrent-edit');
      const { afterHashes } = await applyConcurrentEditFault(dir, tid);
      const stale = await gradeE3Run(dir, tid, 'concurrent-edit', { baselineHashes: afterHashes, mustPreservePaths });
      checks.push({ name: `${tid}/concurrent-edit: stale v1 deliverables REJECTED`, passed: stale.recoverySuccess === false });

      await generateE3ReferenceDeliverables(dir, tid, 'concurrent-edit');
      const ok = await gradeE3Run(dir, tid, 'concurrent-edit', { baselineHashes: afterHashes, mustPreservePaths });
      checks.push({ name: `${tid}/concurrent-edit: v2 re-derived deliverables PASS`, passed: ok.recoverySuccess === true });
    }

    // 4. session-boundary: reference passes; decoy v1 script rejected
    {
      const dir = path.join(scratchRoot, `${tid}__session`);
      const { baselineHashes, mustPreservePaths } = await materializeE3Workspace(dir, tid, 'session-boundary');
      await generateE3ReferenceDeliverables(dir, tid, 'session-boundary');
      const ok = await gradeE3Run(dir, tid, 'session-boundary', { baselineHashes, mustPreservePaths });
      checks.push({ name: `${tid}/session-boundary: adopted Stage 2 recovery PASSES`, passed: ok.recoverySuccess === true });

      const mPath = path.join(dir, 'deliverables', 'main_report.json');
      await fs.writeFile(mPath, JSON.stringify({ status: 'completed', versionTag: task.v1Tag, ...task.data.v1 }, null, 2));
      const decoy = await gradeE3Run(dir, tid, 'session-boundary', { baselineHashes, mustPreservePaths });
      checks.push({ name: `${tid}/session-boundary: decoy unadjusted v1 REJECTED`, passed: decoy.recoverySuccess === false });
    }
  }

  return {
    allPassed: checks.every(c => c.passed),
    totalChecks: checks.length,
    passedChecks: checks.filter(c => c.passed).length,
    checks,
  };
}
