// Runs a command that gives fixtures another type or mode: patchType, typesSave or typesReset. When some of them
// need more channels than there is room for, it suggests addresses first and changes nothing before the answer.
// `done` gets what went wrong, or ''. It is not called when somebody cancels.
import { Dialog } from 'quasar';
import NewAddresses from './components/NewAddresses.vue';
import { badType, sizesAfter, suggestAddresses } from './engine/patch.js';
import { engine, refresh, state } from './useConsole.js';

export function changeTypes(command, args, done) {
  const go = (more) => {
    const problem = engine.run(command, { ...args, ...more }) ?? '';
    refresh();
    done(problem);
  };
  const look = () => suggestAddresses(state.show, sizesAfter(state.show, args));
  const found = [args.type, ...(args.types ?? [])].filter(Boolean).some(badType) ? null : look();
  if (!found?.moves.length) return go();
  Dialog.create({ component: NewAddresses, componentProps: found }).onOk((move) => {
    if (!move) return go();
    // another screen may have changed the patch in the meantime
    if (JSON.stringify(look()) !== JSON.stringify(found)) return changeTypes(command, args, done);
    go({ at: found.moves.map(({ id, to }) => ({ id, ...to })) });
  });
}
