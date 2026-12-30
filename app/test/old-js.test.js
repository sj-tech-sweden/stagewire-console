import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseAst } from 'vite';

const folder = new URL('../src/engine/', import.meta.url);
const unpacks = (p) => (p.type === 'AssignmentPattern' ? unpacks(p.left) : ['ObjectPattern', 'ArrayPattern'].includes(p.type));

// What Qt's JavaScript gets wrong without saying so, see AGENTS.md
function faults(text) {
  const found = [];
  const look = (node) => {
    if (!node || typeof node !== 'object') return;
    if (node.params?.filter?.(unpacks).length > 1) found.push(text.slice(node.start, node.start + 80));
    if (node.type === 'NewExpression' && ['WeakMap', 'WeakSet', 'WeakRef'].includes(node.callee.name)) found.push(text.slice(node.start, node.end));
    for (const value of Object.values(node)) look(value);
  };
  look(parseAst(text));
  return found;
}

test('the rules keep away from what goes wrong in the older JavaScript of the console program', () => {
  assert.equal(faults('const f = ([a], { b } = {}) => new WeakMap(); function g({ a }, b) {}').length, 2);
  for (const file of fs.readdirSync(folder)) assert.deepEqual(faults(fs.readFileSync(new URL(file, folder), 'utf8')), [], file);
});
