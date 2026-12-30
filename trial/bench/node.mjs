// How long a frame takes in Node, which has the JavaScript of Chrome (V8).   node trial/bench/node.mjs <host.js> <folder with shows>
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const [host, folder] = process.argv.slice(2);
for (const name of ['demo', 'bars20', 'bars60', 'bars120']) {
  const context = vm.createContext({ console });
  vm.runInContext(fs.readFileSync(host, 'utf8'), context);
  vm.runInContext(fs.readFileSync(new URL('work.js', import.meta.url), 'utf8'), context);
  const work = context.makeWork(fs.readFileSync(path.join(folder, `${name}.json`), 'utf8'), name !== 'demo');
  const took = [];
  for (let i = 0; i < 500; i++) {
    if (i % 25 === 0) work.command(i);
    const from = performance.now();
    if (!work.frame()) throw new Error('the rules failed');
    took.push(performance.now() - from);
  }
  took.sort((a, b) => a - b);
  console.log(`V8       ${name.padEnd(8)} usually ${took[250].toFixed(2)} ms, 99% ${took[495].toFixed(2)}, longest ${took.at(-1).toFixed(2)}`);
}
