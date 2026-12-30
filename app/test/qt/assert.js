// Stands in for node:assert/strict, which Qt doesn't have.
const show = (value) => String(JSON.stringify(value) ?? value).slice(0, 400);
const plain = (value) => (value instanceof Map || value instanceof Set ? [...value] : value);
function same(a, b) {
  if (Object.is(a, b)) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Object.getPrototypeOf(a) !== Object.getPrototypeOf(b)) return false;
  const [x, y] = [plain(a), plain(b)];
  const names = Object.keys(x);
  return names.length === Object.keys(y).length && names.every((name) => Object.prototype.hasOwnProperty.call(y, name) && same(x[name], y[name]));
}
const check = (right, message, what) => { if (!right) throw new Error(message ? `${message}: ${what}` : what); };

const assert = (value, message) => check(value, message, `${show(value)} is not true`);
Object.assign(assert, {
  ok: assert,
  equal: (a, b, message) => check(Object.is(a, b), message, `${show(a)} is not ${show(b)}`),
  notEqual: (a, b, message) => check(!Object.is(a, b), message, `it is ${show(a)}`),
  deepEqual: (a, b, message) => check(same(a, b), message, `${show(a)} is not ${show(b)}`),
  notDeepEqual: (a, b, message) => check(!same(a, b), message, `it is ${show(a)}`),
  match: (text, pattern, message) => check(pattern.test(text), message, `${show(text)} does not fit ${pattern}`),
  doesNotMatch: (text, pattern, message) => check(!pattern.test(text), message, `${show(text)} fits ${pattern}`),
  throws(run, pattern) {
    let thrown = null;
    try { run(); } catch (e) { thrown = e; }
    check(thrown, '', 'it did not throw');
    if (pattern instanceof RegExp) check(pattern.test(String(thrown)), '', `${thrown} does not fit ${pattern}`);
  },
});
export default assert;
