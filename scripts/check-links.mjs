#!/usr/bin/env node
// Verify relative Markdown links inside Rho-research (ignoring work/, runs/, data/, upstream/, node_modules/).

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const IGNORE_DIRS = new Set(['.git', 'node_modules', 'work', 'runs', 'data', 'upstream', '.scratch', 'snapshot']);

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (IGNORE_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.isFile() && entry.name.endsWith('.md')) out.push(full);
  }
  return out;
}

const files = walk(root);
const errors = [];
const linkRe = /!?\[[^\]]*\]\(([^)]+)\)/g;

for (const file of files) {
  const relFile = path.relative(root, file);
  const raw = fs.readFileSync(file, 'utf8');
  // Strip fenced code blocks so illustrative snippets are not parsed as Markdown links.
  const stripped = raw.replace(/```[\s\S]*?```/g, '');
  for (const match of stripped.matchAll(linkRe)) {
    let target = match[1].trim();
    if (!target || /^(https?:|mailto:|file:|#)/.test(target)) continue;
    if (target.startsWith('<') && target.endsWith('>')) target = target.slice(1, -1);
    const [filePart] = target.split('#');
    if (!filePart) continue;
    const resolved = path.resolve(path.dirname(file), decodeURIComponent(filePart));
    if (!fs.existsSync(resolved)) {
      errors.push(`${relFile}: broken link -> ${target}`);
    }
  }
}

if (errors.length) {
  console.error(`Link check failed (${errors.length} error(s)):`);
  for (const err of errors) console.error(`  - ${err}`);
  process.exit(1);
}
console.log(`Link check passed: ${files.length} Markdown files verified.`);
