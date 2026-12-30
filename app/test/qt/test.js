// Stands in for node:test, which Qt doesn't have. run.py goes through what is collected here.
globalThis.performance ??= { now: () => Date.now() };

// t.mock.method(object, name, instead), as far as the tests use it
const put = [];
const method = (on, name, instead) => {
  const [was, calls] = [on[name], []];
  on[name] = (...args) => { calls.push(args); return instead(...args); };
  put.push(() => { on[name] = was; });
  return { mock: { calls, callCount: () => calls.length } };
};

const tests = [];
const test = (name, run) => tests.push({ name, run });
export default test;
export { test };

// Runs one, and gives a text when it goes wrong
globalThis.runTest = (i) => {
  try {
    const result = tests[i].run({ mock: { method } });
    return result?.then ? 'it goes on after it is done, and nothing waits for that here' : '';
  } catch (e) {
    return `${e.message ?? e}\n${e.stack ?? ''}`;
  } finally {
    while (put.length) put.pop()();
  }
};
globalThis.testNames = () => tests.map((t) => t.name);
