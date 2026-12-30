// There are no files in here. The tests that need them are left out, see build.mjs.
const none = () => { throw new Error('there are no files in here'); };
export const readFileSync = none;
export default { readFileSync: none };
