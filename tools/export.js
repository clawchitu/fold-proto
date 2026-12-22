// Export the shared level data for the native app: node tools/export.js <out-dir>
// Writes levels.json (maps + the JS solver's verdicts, which the Swift tests must match)
// and strings.json (every UI / level / accessibility string in zh, en, ja, ko from i18n.js).
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const LEVELS = require('../levels.js').filter((l) => !l.relay);   // vol. 6 is a web trial: the native app cannot play a relay yet
const { report } = require('./check.js');
const GEN = require('./gen.js');
const L = require('../logic.js');

// The verdicts a level ships with. needsPass is gen.js's, the one check.js gates on: report() ties the meet model's route with the
// real one on par, gen.js breaks that tie by steps (docs/design-ch19.md).
function expect(lv) {
  const r = report(lv);
  if ('needsPass' in r) r.needsPass = GEN.full(lv, false).needsPass;
  return r;
}
module.exports = { expect };
if (require.main !== module) return;

const out = process.argv[2] || path.join(__dirname, '..', 'export');
fs.mkdirSync(out, { recursive: true });

const levels = {
  version: 2,
  columnsPerPage: L.N,
  // Physical page angles for iOS (plan.md §12.1: 180° = flat, 90° = standing, 0° = shut). logic.js and check.js keep
  // the prototype's fold value (= 180 − physical); convert once, here (design-review-2 §4.3).
  thresholds: { closedMax: 180 - L.FOLD_MIN, popMin: 180 - L.POP_MAX, popMax: 180 - L.POP_MIN, shadeMax: 180 - L.SHADE_MIN },
  levels: LEVELS.map((lv) => ({ id: lv.id, map: lv.map, tier: lv.tier, needs: lv.needs || [], expect: expect(lv) })),
};
fs.writeFileSync(path.join(out, 'levels.json'), JSON.stringify(levels, null, 2) + '\n');

// i18n.js is a browser script: run it against a tiny fake window and read its tables.
const ctx = { window: {}, localStorage: { getItem: () => null }, navigator: { languages: ['en'] } };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'i18n.js'), 'utf8'), ctx);
const { strings, levelTexts } = ctx.window.I18N;
fs.writeFileSync(path.join(out, 'strings.json'), JSON.stringify({ strings, levelTexts }, null, 2) + '\n');
console.log(`exported ${LEVELS.length} levels and ${Object.keys(strings.en).length} strings to ${out}`);
