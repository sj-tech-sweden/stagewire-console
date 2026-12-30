// How evenly JavaScript's own timer comes every 20 ms, for five seconds. This is why the sender gives the beat.
const gaps = [];
let last = performance.now();
const timer = setInterval(() => {
  const now = performance.now();
  gaps.push(now - last);
  last = now;
  if (gaps.length < 250) return;
  clearInterval(timer);
  gaps.sort((a, b) => a - b);
  console.log(`${process.platform}: a timer of 20 ms comes after 1% ${gaps[2].toFixed(1)}, usually ${gaps[125].toFixed(1)}, 99% ${gaps[247].toFixed(1)}, longest ${gaps[249].toFixed(1)} ms`);
}, 20);
