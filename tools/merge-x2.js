#!/usr/bin/env node
// Wave-2 question merge: for every x2-* question whose text already exists in
// the database, fold its answers into the ORIGINAL question (in its source
// file) and drop the x2 duplicate. Questions with unique text are kept as-is.
// Run from the repo root:  node tools/merge-x2.js
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const Match = require('../js/match.js');

const dir = path.join(__dirname, '..', 'data', 'questions');
const files = fs.readdirSync(dir).filter(f => f.endsWith('.js')).sort();
const ctx = { window: {} };
ctx.window.KRILLION = ctx.KRILLION = { questions: [], add(l) { for (const q of l) this.questions.push(q); } };
vm.createContext(ctx);
for (const f of files) vm.runInContext(fs.readFileSync(path.join(dir, f), 'utf8'), ctx, { filename: f });

const all = ctx.KRILLION.questions;
const byText = new Map(); // norm(q) -> question (first wins; x2 files sort after existing ones)
for (const q of all) {
  const k = Match.norm(q.q);
  if (!byText.has(k)) byText.set(k, q);
}

// which of my answers get inserted into an original question
const inserts = new Map(); // orig id -> [{raw, file}]
let kept = 0, merged = 0, dupQ = 0, newAnswers = 0;
for (const q of all.filter(q => /^x2/.test(q.id))) {
  const orig = byText.get(Match.norm(q.q));
  if (!orig || orig.id === q.id) { kept++; continue; } // unique text — stays in the x2 file
  dupQ++; merged++;
  const have = new Set();
  for (const raw of orig.a) for (const part of String(raw).split('|')) have.add(Match.norm(part));
  const has100 = orig.a.some(r => Number(String(r).split('|')[1]) === 100);
  const add = [];
  for (const raw of q.a) {
    const [name, sc] = String(raw).split('|');
    if (have.has(Match.norm(name))) continue;          // already known
    if (Number(sc) === 100 && has100) continue;        // exactly one 100 stays
    add.push(raw);
    have.add(Match.norm(name));
    for (const p of String(raw).split('|').slice(2)) if (p) have.add(Match.norm(p));
  }
  if (add.length) {
    inserts.set(orig.id, (inserts.get(orig.id) || []).concat(add));
    newAnswers += add.length;
  }
}

// splice the new answers into the original source files (same trick as tools/add.js)
for (const f of files) {
  if (/^x2-/.test(f)) continue;
  const p = path.join(dir, f);
  let s = fs.readFileSync(p, 'utf8'), changed = false;
  for (const [id, answers] of inserts) {
    const i = s.search(new RegExp(`id:\\s*\\W?${id}\\W?`));
    const i2 = s.indexOf(`"${id}"`);
    const at = i2 >= 0 ? i2 : i;
    if (at < 0) continue;
    const j = s.indexOf('a:[', at);
    if (j < 0) continue;
    const ins = answers.map(e => JSON.stringify(e) + ',').join('');
    s = s.slice(0, j + 3) + ins + s.slice(j + 3);
    changed = true;
    console.log(`merged ${answers.length} answers into ${id} (${f})`);
  }
  if (changed) fs.writeFileSync(p, s);
}

// rewrite the x2 files without the duplicate questions
for (const f of files.filter(f => /^x2-/.test(f))) {
  const p = path.join(dir, f);
  const orig = fs.readFileSync(p, 'utf8');
  const c2 = { window: {} };
  c2.window.KRILLION = c2.KRILLION = { questions: [], add(l) { for (const q of l) this.questions.push(q); } };
  vm.createContext(c2);
  vm.runInContext(orig, c2, { filename: f });
  const keep = c2.KRILLION.questions.filter(q => !inserts.has(q.id) && q.id);
  // a question whose TEXT matched an original got merged even if it added nothing — drop it too
  const keepIds = new Set();
  for (const q of keep) keepIds.add(q.id);
  const dropIds = new Set();
  for (const q of c2.KRILLION.questions) {
    const orig2 = byText.get(Match.norm(q.q));
    if (orig2 && orig2.id !== q.id) dropIds.add(q.id);
  }
  const finalQs = c2.KRILLION.questions.filter(q => !dropIds.has(q.id));
  const out = '// Krillion question expansion — wave 2 (duplicates merged into the originals by tools/merge-x2.js)\nKRILLION.add([\n' +
    finalQs.map(q => '  ' + JSON.stringify(q)).join(',\n') + '\n]);\n';
  fs.writeFileSync(p, out);
  console.log(`${f}: kept ${finalQs.length} of ${c2.KRILLION.questions.length}`);
}

console.log(`\nunique kept: ${kept} · merged into originals: ${merged} · new answers added: ${newAnswers}`);
