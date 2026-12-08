// Node smoke test for js/mp modules (fish/tag/topics) against the real bundle.
const fs = require('fs'), path = require('path'), vm = require('vm');
const root = path.join(__dirname, '..');
const ctx = { window: {}, console, Math, Date };
ctx.window.KRILLION = { questions: [], add(l) { this.questions.push(...l); } };
ctx.KRILLION = ctx.window.KRILLION;
ctx.global = ctx;
vm.createContext(ctx);
const load = f => vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx, { filename: f });
load('data/questions.bundle.js');
load('js/match.js');
load('js/mp/topics.js');

const T = ctx.window.MPTopics;
if (!T) throw new Error('no MPTopics');
// generator across all slider/age combos
for (let d = 0; d < 5; d++) for (const age of [5, 6, 10, 13, 15, 18, 40, 100]) for (const topic of ['mathg', 'mathx', 'custom', 'mixed']) {
  for (let i = 0; i < 40; i++) {
    const refs = T.pickQuestions({ topic, difficulty: d, age }, 7);
    refs.forEach(r => { const q = T.resolve(r); if (!q || !q.q || !q.a || !q.a.length) throw new Error('bad q ' + topic + ' ' + d + ' ' + age + ' ' + JSON.stringify(r).slice(0, 80)); });
  }
}
// every topic pool
T.TOPICS.forEach(t => {
  const list = T.pickQuestions({ topic: t.key, difficulty: 2, age: 15 }, 7);
  if (!list.length) throw new Error('empty ' + t.key);
  list.forEach(r => { const q = T.resolve(r); if (!q) throw new Error('unresolved in ' + t.key); });
});
// custom questions
const c = T.sanitizeCustom({ q: 'Name a test thing.', a: [{ n: 'alpha' }, { n: 'beta' }, { n: 'gamma' }, { n: 'delta' }, { n: 'epsilon' }, { n: 'zeta', s: 100 }] });
if (!c || c.a.length !== 6) throw new Error('custom sanitize failed');
// tier coverage of generated name-numbers
const sample = T.resolve(T.pickQuestions({ topic: 'mathg', difficulty: 2, age: 15 }, 200).find(r => !r.id));
console.log('topic pools OK (' + T.TOPICS.length + ' topics), generator OK, custom OK, bundle =', ctx.KRILLION.questions.length, 'questions');
