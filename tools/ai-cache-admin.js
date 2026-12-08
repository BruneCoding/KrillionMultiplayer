#!/usr/bin/env node
// Krillion — AI cache administration (review / invalidate AI judgements).
//
// Lists and deletes entries in the AI answer cache (mp/aiCache) and the learned
// answers (mp/aiLearned). Uses the Firebase Admin SDK, so it needs a service
// account: set GOOGLE_APPLICATION_CREDENTIALS to the downloaded JSON key
// (Firebase console → Project settings → Service accounts).
//
// Usage:
//   node tools/ai-cache-admin.js list-cache  [questionId] [max]
//   node tools/ai-cache-admin.js list-learned [questionId] [max]
//   node tools/ai-cache-admin.js drop-cache   <questionId> <normalisedAnswer>
//   node tools/ai-cache-admin.js drop-learned <questionId> <normalisedAnswer>
//   node tools/ai-cache-admin.js stats
'use strict';
const admin = require('../functions/node_modules/firebase-admin');

const DB_URL = process.env.KRILLION_DB_URL || 'https://testing-3c4e4-default-rtdb.europe-west1.firebasedatabase.app';
if (!process.env.GOOGLE_APPLICATION_CREDENTIALS) {
  console.error('Set GOOGLE_APPLICATION_CREDENTIALS to your Firebase service-account key first.');
  process.exit(1);
}
admin.initializeApp({ databaseURL: DB_URL });
const db = admin.database();
const [,, cmd, arg1, arg2] = process.argv;

(async () => {
  if (cmd === 'stats') {
    for (const node of ['aiCache', 'aiLearned', 'aiLimits']) {
      const s = await db.ref('mp/' + node).get();
      let n = 0; s.forEach(() => n++);
      console.log(`mp/${node}: ${n} ${node === 'aiCache' || node === 'aiLearned' ? 'questions' : 'games'}`);
    }
  } else if (cmd === 'list-cache' || cmd === 'list-learned') {
    const base = cmd === 'list-cache' ? 'mp/aiCache' : 'mp/aiLearned';
    const max = Number(arg2) || 20;
    if (arg1) {
      const s = await db.ref(`${base}/${arg1}`).get();
      if (!s.exists()) return console.log('no entries for', arg1);
      s.forEach(ch => {
        const v = ch.val() || {};
        console.log(`${arg1} :: ${ch.key} -> ${cmd === 'list-cache'
          ? `${v.c ? 'CORRECT' : 'INCORRECT'} | ${v.ca || '-'} | conf ${v.cf} | ${v.m} | ${new Date(v.at || 0).toISOString()} | "${v.r || ''}"`
          : `${v.n} | score ${v.s} | ${new Date(v.at || 0).toISOString()} | review: ${!!v.review}`}`);
      });
    } else {
      const s = await db.ref(base).limitToFirst(max).get();
      s.forEach(ch => console.log(ch.key, `(${ch.numChildren()} entries)`));
    }
  } else if (cmd === 'drop-cache') {
    if (!arg1 || !arg2) return console.error('drop-cache needs <questionKey> <normalisedAnswer> (as listed by list-cache)');
    await db.ref(`mp/aiCache/${arg1}/${arg2}`).remove();
    console.log('dropped cache entry', arg1, '::', arg2);
  } else if (cmd === 'drop-learned') {
    if (!arg1 || !arg2) return console.error('drop-learned needs <questionKey> <normalisedAnswer>');
    await db.ref(`mp/aiLearned/${arg1}/${arg2}`).remove();
    console.log('dropped learned answer', arg1, '::', arg2);
  } else {
    console.log('commands: stats | list-cache [qid] [max] | list-learned [qid] [max] | drop-cache <qid> <normKey> | drop-learned <qid> <normKey>');
  }
  process.exit(0);
})().catch(e => { console.error(e.message); process.exit(1); });
