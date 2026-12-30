// Is there a newer version? Numbers like 1.4.0, with or without a v in front. Anything else is never newer.
const parts = (version) => /^v?(\d+)\.(\d+)\.(\d+)$/.exec(version ?? '')?.slice(1).map(Number);
export function isNewer(one, than) {
  const [a, b] = [parts(one), parts(than)];
  if (!a || !b) return false;
  const i = a.findIndex((n, at) => n !== b[at]);
  return i >= 0 && a[i] > b[i];
}
