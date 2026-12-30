// Finding a fixture in the library by a part of its name. The maker comes before a model that only has the
// letters somewhere in it, and what people call a maker works too.

const SHORT = {
  adj: 'American DJ', 'clay paky': 'Clay Paky', claypaky: 'Clay Paky', chauvetdj: 'Chauvet', hes: 'High End Systems', jbl: 'JB-Lighting', jb: 'JB-Lighting', prolights: 'Pro-Lights',
  varilite: 'Vari-Lite', vl: 'Vari-Lite', beamz: 'beamZ', img: 'IMG Stageline', fos: 'FOS Technologies', blizzard: 'Blizzard Lighting', selecon: 'Philips Selecon',
};
const plain = (text) => String(text ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const starts = (text, word) => text.startsWith(word) || text.split(/[\s-]+/).some((part) => part.startsWith(word));

// How well a word fits: 0 is best, null not at all
function fits({ maker, model, caption }, word) {
  if (starts(maker, word) || (SHORT[word] && plain(SHORT[word]) === maker)) return 0;
  if (starts(model, word)) return 1;
  if (maker.includes(word) || model.includes(word)) return 2;
  return caption.includes(word) ? 3 : null;
}

// Options are { label, caption, maker, model }. The same order stays among those that fit as well.
export function search(options, typed) {
  const words = plain(typed).split(/\s+/).filter(Boolean);
  if (!words.length) return options;
  return options.flatMap((option) => {
    const about = { maker: plain(option.maker), model: plain(option.model), caption: plain(option.caption) };
    const ranks = words.map((word) => fits(about, word));
    return ranks.includes(null) ? [] : [{ option, rank: ranks.reduce((sum, r) => sum + r, 0) }];
  }).sort((a, b) => a.rank - b.rank).map(({ option }) => option);
}
