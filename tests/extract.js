// Pulls named functions and constants out of ../index.html, unchanged, so the
// tests run against the exact code the live page ships. No copy to drift.
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const SRC = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

function grabFunction(name) {
  const m = new RegExp('(?:^|\\n)(?:async\\s+)?function\\s+' + name + '\\s*\\(').exec(SRC);
  if (!m) throw new Error('function not found in index.html: ' + name);
  const start = m.index + (SRC[m.index] === '\n' ? 1 : 0);
  let depth = 0;
  for (let i = SRC.indexOf('{', start); i < SRC.length; i++) {
    if (SRC[i] === '{') depth++;
    else if (SRC[i] === '}' && --depth === 0) return SRC.slice(start, i + 1);
  }
  throw new Error('unbalanced braces in function: ' + name);
}

function grabConst(name) {
  const m = new RegExp('(?:^|\\n)const\\s+' + name + '\\s*=\\s*([^\\n]*?);[ \\t]*(?:\\n|$)').exec(SRC);
  if (!m) throw new Error('const not found in index.html: ' + name);
  return 'var ' + name + ' = ' + m[1] + ';';
}

function load({ functions = [], consts = [] }) {
  const code = consts.map(grabConst).concat(functions.map(grabFunction)).join('\n');
  const ctx = vm.createContext({ Math, Number, String, Object, Infinity });
  vm.runInContext(code, ctx);
  // Round-trip plain data so deepStrictEqual is not tripped by vm prototypes.
  for (const c of consts) ctx[c] = JSON.parse(JSON.stringify(ctx[c]));
  return ctx;
}

module.exports = { load };
