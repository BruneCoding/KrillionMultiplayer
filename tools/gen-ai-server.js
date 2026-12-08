#!/usr/bin/env node
// Regenerates functions/data/questions.server.json from data/questions.bundle.js.
// The server (AI answer validation) uses this as its own trusted copy of the
// question database — clients only ever send a question ID, never question text.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');

const root = path.join(__dirname, '..');
const ctx = { window: {} };
ctx.window.KRILLION = { questions: [], add(l) { this.questions.push(...l); } };
ctx.KRILLION = ctx.window.KRILLION;
vm.runInContext(fs.readFileSync(path.join(root, 'data', 'questions.bundle.js'), 'utf8'), vm.createContext(ctx));

const out = {};
for (const q of ctx.KRILLION.questions) {
  out[q.id] = { q: q.q, c: q.cat || '', d: q.diff || 'medium', a: (q.a || []).map(String) };
}
const dest = path.join(root, 'functions', 'data', 'questions.server.json');
fs.writeFileSync(dest, JSON.stringify(out));
console.log(`wrote ${Object.keys(out).length} questions (${(fs.statSync(dest).size / 1048576).toFixed(1)} MB) -> ${path.relative(root, dest)}`);
