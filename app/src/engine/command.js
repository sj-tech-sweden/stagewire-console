// The command line: "1 thru 8 at 50", "1 thru 8 at 100 thru 20", "101 + 103 at full", "group 2 at 30", "go 2", "store 5", "clear",
// "highlight", "next", "previous", "park", "park 3 + 4", "unpark all".

export function runCommand(engine, text) {
  const words = text.toLowerCase().replace(/([+@])/g, ' $1 ').replace(/@/g, 'at').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return '';
  const number = (word) => (/^\d+(\.\d+)?$/.test(word ?? '') ? Number(word) : null);
  const [verb, arg] = words;

  if (verb === 'clear') return engine.run('clear') ?? '';
  if (verb === 'undo' || verb === 'redo') return engine.run(verb) ?? '';
  if (verb === 'blind' || verb === 'highlight' || verb === 'lowlight') return engine.run(verb, arg ? { on: arg !== 'off' } : {}) ?? '';
  if (verb === 'park' || verb === 'unpark') {
    if (!arg) return engine.run(verb) ?? '';
    if (verb === 'unpark' && arg === 'all' && words.length === 2) return engine.run(verb, { all: true }) ?? '';
    const picked = pickFixtures(engine.state.show, words.slice(1), number);
    return typeof picked === 'string' ? picked : engine.run(verb, { ids: picked.ids }) ?? '';
  }
  if (words.length === 1 && ['next', 'previous'].includes(verb)) return engine.run('step', { by: verb === 'next' ? 1 : -1 }) ?? '';
  if (['go', 'back', 'off', 'store'].includes(verb)) {
    const exec = engine.executor(number(arg));
    if (!exec) return `Type a number after "${verb}", such as "${verb} 2"`;
    if (verb === 'store') return engine.run('storeCue', { exec: exec.id }) ?? '';
    if (!exec.cues.length) return `Executor ${arg} is empty`;
    return engine.run(verb, { exec: exec.id }) ?? '';
  }

  const at = words.indexOf('at');
  const pick = at < 0 ? words : words.slice(0, at);
  if (pick.length) {
    const picked = pickFixtures(engine.state.show, pick, number);
    if (typeof picked === 'string') return picked;
    engine.run('select', { ...picked, mode: 'only' });
  }
  if (at >= 0) {
    if (!engine.state.selection.length) return 'Select fixtures first';
    const level = words.slice(at + 1).join('');
    const read = (word) => (word === 'full' ? 100 : word === 'zero' ? 0 : number(word));
    if (level.includes('thru')) {
      const levels = level.split('thru').map(read);
      const [from, to] = levels;
      const back = levels.length === 3; // there and back again is from the middle
      if (levels.length > 3 || levels.some((v) => v === null || v > 100) || (back && levels[2] !== from)) return 'Type two levels to spread, such as "at 100 thru 20", or "at 20 thru 100 thru 20" for the middle';
      return engine.run('spread', { attr: 'dim', ...(back ? { from: to, to: from, middle: true } : { from, to }) }) ?? '';
    }
    const value = read(level);
    const step = /^([+-])(\d+)$/.exec(level);
    if (step) engine.run('nudge', { attr: 'dim', by: Number(level), fan: '' });
    else if (value === null || value > 100) return 'A level is 0 to 100, or "full"';
    else engine.run('set', { attr: 'dim', value });
  }
  return '';
}

function pickFixtures(show, words, number) {
  const all = show.fixtures.map((f) => f.id);
  const ids = [];
  const via = {}; // which group they came from
  let adding = true;
  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    if (word === '+') adding = true;
    else if (word === '-') adding = false;
    else {
      let found;
      let from;
      if (word === 'group') {
        const no = words[++i];
        const group = show.groups.find((g) => g.id === number(no));
        if (no === undefined) return 'Type the number of a group, such as "group 2"';
        if (!group) return `There is no group ${no}`;
        from = group.id;
        found = group.fixtures;
      } else {
        const first = number(word);
        if (first === null) return `"${word}" is not a command here`;
        if (words[i + 1] === 'thru') {
          const last = number(words[i + 2]) ?? Infinity;
          i += last === Infinity ? 1 : 2;
          found = all.filter((id) => id >= Math.min(first, last) && id <= Math.max(first, last));
        } else found = all.filter((id) => id === first);
        if (!found.length) return `There is no fixture ${first}`;
      }
      for (const id of found) {
        const index = ids.indexOf(id);
        if (adding && index < 0) ids.push(id);
        if (!adding && index >= 0) ids.splice(index, 1);
        if (adding && from) via[id] = from;
        if (!adding) delete via[id];
      }
      adding = true;
    }
  }
  return { ids, via };
}
