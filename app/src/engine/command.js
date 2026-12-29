// The command line: "1 thru 8 at 50", "101 + 103 at full", "group 2 at 30", "go 2", "store 5", "clear",
// "highlight", "next", "previous".

export function runCommand(engine, text) {
  const words = text.toLowerCase().replace(/([+@])/g, ' $1 ').replace(/@/g, 'at').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return '';
  const number = (word) => (/^\d+(\.\d+)?$/.test(word ?? '') ? Number(word) : null);
  const [verb, arg] = words;

  if (verb === 'clear') return engine.run('clear') ?? '';
  if (verb === 'undo') return engine.run('undo') ?? '';
  if (verb === 'blind' || verb === 'highlight' || verb === 'lowlight') return engine.run(verb, arg ? { on: arg !== 'off' } : {}) ?? '';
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
    const ids = pickFixtures(engine.state.show, pick, number);
    if (typeof ids === 'string') return ids;
    engine.run('select', { ids, mode: 'only' });
  }
  if (at >= 0) {
    if (!engine.state.selection.length) return 'Select fixtures first';
    const level = words.slice(at + 1).join('');
    const value = level === 'full' ? 100 : level === 'zero' ? 0 : number(level);
    const step = /^([+-])(\d+)$/.exec(level);
    if (step) engine.run('nudge', { attr: 'dim', by: Number(level) });
    else if (value === null || value > 100) return 'A level is 0 to 100, or "full"';
    else engine.run('set', { attr: 'dim', value });
  }
  return '';
}

function pickFixtures(show, words, number) {
  const all = show.fixtures.map((f) => f.id);
  const ids = [];
  let adding = true;
  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    if (word === '+') adding = true;
    else if (word === '-') adding = false;
    else {
      let found;
      if (word === 'group') {
        const group = show.groups.find((g) => g.id === number(words[++i]));
        if (!group) return `There is no group ${words[i] ?? ''}`.trim();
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
      }
      adding = true;
    }
  }
  return ids;
}
