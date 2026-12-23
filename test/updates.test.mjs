import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mergeUpdates, sha256 } from '../scripts/lib/updates.mjs';

const ID = 'dhltab@dhltab.example';
const entry = (version) => ({ id: ID, version, updateLink: `https://x.github.io/r/download/dhltab-${version}.xpi`, updateHash: 'sha256:abc' });

test('tạo updates.json mới từ trống', () => {
  const doc = mergeUpdates(null, entry('0.0.1'));
  assert.equal(doc.addons[ID].updates.length, 1);
  assert.equal(doc.addons[ID].updates[0].version, '0.0.1');
  assert.equal(doc.addons[ID].updates[0].update_hash, 'sha256:abc');
});

test('thêm bản mới, giữ bản cũ, sắp tăng dần theo số (0.0.10 sau 0.0.9)', () => {
  let doc = mergeUpdates(null, entry('0.0.9'));
  doc = mergeUpdates(doc, entry('0.0.10'));
  doc = mergeUpdates(doc, entry('0.0.2'));
  assert.deepEqual(doc.addons[ID].updates.map((u) => u.version), ['0.0.2', '0.0.9', '0.0.10']);
});

test('chạy lại cùng một phiên bản thì không bị trùng', () => {
  let doc = mergeUpdates(null, entry('0.0.1'));
  doc = mergeUpdates(doc, entry('0.0.1'));
  assert.equal(doc.addons[ID].updates.length, 1);
});

test('sha256 có tiền tố đúng định dạng của Firefox', () => {
  assert.match(sha256(Buffer.from('abc')), /^sha256:[0-9a-f]{64}$/);
  assert.equal(sha256(Buffer.from('abc')), 'sha256:ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
});
