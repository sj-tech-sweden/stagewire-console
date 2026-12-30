import test from 'node:test';
import assert from 'node:assert/strict';
import { isNewer } from '../src/version.js';

test('a newer version is told from an older one', () => {
  for (const [one, than] of [['v0.2.0', '0.1.0'], ['0.10.0', '0.9.9'], ['1.0.0', '0.99.99'], ['0.2.1', '0.2.0']]) {
    assert.equal(isNewer(one, than), true, `${one} after ${than}`);
    assert.equal(isNewer(than, one), false, `${than} after ${one}`);
  }
  for (const odd of ['0.2.0', 'v0.2.0', 'try', '', undefined, null, '1.0', '1.0.0-beta']) assert.equal(isNewer(odd, '0.2.0'), false, String(odd));
});
