import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { makeManifest, assertReleaseConfig, pagesBase } from '../scripts/lib/manifest.mjs';

const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
const cfg = JSON.parse(await readFile(new URL('../config/release.json', import.meta.url), 'utf8'));
const releaseCfg = { ...cfg, githubUser: 'someone', githubRepo: 'dhltab' };

test('manifest Firefox: có ID cố định, khai báo không thu thập dữ liệu, nền dạng scripts', () => {
  const m = makeManifest('firefox', { version: pkg.version, cfg });
  assert.equal(m.manifest_version, 3);
  assert.equal(m.version, pkg.version);
  assert.equal(m.browser_specific_settings.gecko.id, cfg.geckoId);
  assert.deepEqual(m.browser_specific_settings.gecko.data_collection_permissions, { required: ['none'] });
  assert.deepEqual(m.background.scripts, ['background.js']);
  assert.equal(m.background.service_worker, undefined);
});

test('manifest Edge: service worker, không có update_url, không có khóa của Firefox', () => {
  const m = makeManifest('edge', { version: pkg.version, cfg: releaseCfg, release: true });
  assert.equal(m.background.service_worker, 'background.js');
  assert.equal(m.background.scripts, undefined);
  assert.equal(m.browser_specific_settings, undefined);
  assert.equal(m.update_url, undefined);
});

test('bản phát hành Firefox có update_url trỏ tới GitHub Pages; bản thử thì không', () => {
  const rel = makeManifest('firefox', { version: pkg.version, cfg: releaseCfg, release: true });
  assert.equal(rel.browser_specific_settings.gecko.update_url, 'https://someone.github.io/dhltab/updates.json');
  const dev = makeManifest('firefox', { version: pkg.version, cfg: releaseCfg, release: false });
  assert.equal(dev.browser_specific_settings.gecko.update_url, undefined);
});

test('build phát hành báo lỗi rõ ràng khi chưa điền githubUser/githubRepo', () => {
  assert.throws(() => assertReleaseConfig({ ...cfg, githubUser: '', githubRepo: '' }), /githubUser/);
  assert.throws(() => makeManifest('firefox', { version: '1.0.0', cfg: { ...cfg, githubUser: '' }, release: true }), /githubUser/);
  assert.equal(pagesBase({ githubUser: '', githubRepo: '' }), null);
});

test('trình duyệt lạ bị từ chối', () => {
  assert.throws(() => makeManifest('safari', { version: '1.0.0', cfg }), /Không biết trình duyệt/);
});

test('mọi icon khai báo trong manifest đều tồn tại trong src', () => {
  const m = makeManifest('firefox', { version: pkg.version, cfg });
  for (const path of Object.values(m.icons)) {
    assert.ok(existsSync(new URL(`../src/${path}`, import.meta.url)), `thiếu ${path}`);
  }
});

test('phiên bản là dạng số chấm hợp lệ cho cả hai cửa hàng', () => {
  assert.match(pkg.version, /^\d+(\.\d+){1,3}$/);
});
