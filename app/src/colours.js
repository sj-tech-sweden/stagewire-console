// Colours of a colour wheel from what they are called, for files and manuals that only give a name.

const NAMED = [
  [/^\(?(open|white|clear|no colou?r|empty)/, '#ffffff'],
  [/\buv\b|ultra ?violet|black ?light|congo/, '#5a00ff'], [/turquoise|aqua|teal/, '#00e0c8'], [/lavender/, '#b98cff'],
  [/magenta|fuchsia|mauve/, '#ff00ff'], [/pink|rose/, '#ff69b4'], [/purple|violet/, '#9000ff'], [/indigo/, '#4b00ff'],
  [/cyan/, '#00ffff'], [/amber/, '#ffa500'], [/orange/, '#ff7000'], [/yellow/, '#ffff00'], [/lime/, '#b0ff00'], [/mint/, '#60ffb0'],
  [/salmon|coral/, '#ff8066'], [/straw|gold/, '#ffd060'], [/(?<!infra)red/, '#ff0000'], [/green/, '#00ff00'], [/blue/, '#0000ff'],
  [/\bcto\b|warm|tungsten/, '#ffb46b'], [/\bctb\b|cold|cool|daylight/, '#cfe2ff'], [/white/, '#ffffff'],
];
const LETTERS = { r: 'red', g: 'green', b: 'blue', w: 'white', a: 'amber' };
const MOVES = /rainbow|rotat|scroll|spin|fast|slow|random|macro|auto|music|sound|strob|speed|chase|fade|program|cycle|effect|\bcw\b|\bccw\b|→|->/;
const parts = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const hex = (rgb) => `#${rgb.map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('')}`;

function one(text) {
  const kelvin = Number(text.match(/\b(\d{4,5}) ?k\b/)?.[1]);
  if (kelvin >= 1500 && kelvin <= 12000) {
    const cold = Math.min(1, Math.max(0, (kelvin - 2700) / 3800));
    return kelvin > 7000 ? '#cfe2ff' : hex([255, 170 + 85 * cold, 87 + 168 * cold]);
  }
  const found = NAMED.find(([test]) => test.test(text))?.[1];
  if (!found) return null;
  if (/\b(light|pale|soft)\b/.test(text)) return hex(parts(found).map((v) => v + (255 - v) * 0.45));
  if (/\b(dark|deep)\b/.test(text)) return found === '#0000ff' ? '#0000c0' : hex(parts(found).map((v) => v * 0.8));
  return found;
}

// "#rrggbb", "#rrggbb/#rrggbb" for half and half, or null when the name does not tell
export function colourFrom(name) {
  const text = name.toLowerCase();
  if (MOVES.test(text)) return null;
  const words = (/^[rgbwa]{2,5}$/.test(text) ? text.split('').join('+') : text).replace(/(?<![a-z])[rgbwa](?![a-z])/g, (l) => LETTERS[l]).split(/\s*[+/&]\s*|\s+(?:and|\-)\s+/).filter(Boolean);
  if (words.length < 2) return one(text);
  const found = words.map(one);
  if (found.some((c) => !c)) return null;
  // LEDs that are on together, or two filters that share the beam
  if (words.length > 2 || (!text.includes('/') && !text.includes('&') && words.every((w) => /^(red|green|blue|white|amber|uv)$/.test(w)))) {
    const sum = found.map(parts).reduce((a, b) => a.map((v, i) => v + b[i]));
    return hex(sum.map((v) => (v * 255) / Math.max(...sum)));
  }
  return found[0] === found[1] ? found[0] : found.join('/');
}
