// The steps of undo, as text. Kept as they are, forty copies of a big show take hundreds of megabytes. Text is much
// smaller, and what didn't change since the step before, mostly the fixtures and their types, is the same piece of text.

const OTHERS = ['selection', 'via', 'programmer', 'blind', 'aside', 'preview'];

export function createPacker() {
  let last = {};
  return (state) => {
    const pieces = {};
    const piece = (name, value) => {
      const text = JSON.stringify(value);
      if (text !== undefined) pieces[name] = text === last[name] ? last[name] : text;
    };
    for (const name of Object.keys(state.show)) piece(`show.${name}`, state.show[name]);
    for (const name of OTHERS) piece(name, state[name]);
    last = pieces;
    return { pieces };
  };
}

export function unpack({ pieces }) {
  const step = { show: {} };
  for (const name of OTHERS) step[name] = pieces[name] === undefined ? undefined : JSON.parse(pieces[name]);
  for (const [name, text] of Object.entries(pieces)) if (name.startsWith('show.')) step.show[name.slice(5)] = JSON.parse(text);
  return step;
}

// Only reads what is asked for, to say what a step was
export function peek({ pieces }) {
  const read = {};
  const from = (prefix) => new Proxy({}, { get: (_, name) => (read[prefix + String(name)] ??= pieces[prefix + String(name)] === undefined ? undefined : JSON.parse(pieces[prefix + String(name)])) });
  const show = from('show.');
  const others = from('');
  return new Proxy({}, { get: (_, name) => (name === 'show' ? show : others[name]) });
}
