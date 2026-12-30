// Qt's JavaScript engine lacks a few newer functions that the console uses.
const add = (on, name, value) => { if (!on[name]) Object.defineProperty(on, name, { value, writable: true, configurable: true }); };
add(Array.prototype, 'at', function at(i) { return this[i < 0 ? this.length + i : i]; });
add(Array.prototype, 'findLast', function findLast(f) { return [...this].reverse().find(f); });
add(Array.prototype, 'flatMap', function flatMap(f) { return [].concat(...this.map(f)); });
add(Array.prototype, 'flat', function flat() { return [].concat(...this); });
add(Object, 'fromEntries', (entries) => {
  const out = {};
  for (const [key, value] of entries) out[key] = value;
  return out;
});
add(Object, 'hasOwn', (o, key) => Object.prototype.hasOwnProperty.call(o, key));
if (typeof structuredClone === 'undefined') globalThis.structuredClone = (value) => JSON.parse(JSON.stringify(value));
