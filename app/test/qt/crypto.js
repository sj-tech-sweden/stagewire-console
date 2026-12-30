// Stands in for the two things that the tests take from node:crypto. In the program C++ gives the rules these.
let made = 0;
const mixed = (text) => {
  let h = 7;
  for (const c of String(text)) h = (h * 31 + c.charCodeAt(0)) % 4294967296;
  return `0000000${h.toString(16)}`.slice(-8).repeat(8);
};
export const randomBytes = (count) => ({ toString: () => mixed(`random ${++made}`).slice(0, count * 2) });
export function createHash() {
  let text = '';
  return { update(more) { text += more; return this; }, digest: () => mixed(text) };
}
