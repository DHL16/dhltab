// Tạo và cập nhật file updates.json cho cơ chế tự cập nhật của Firefox.
// Định dạng: https://extensionworkshop.com/documentation/manage/updating-your-extension/
import { createHash } from 'node:crypto';

export function sha256(buffer) {
  return 'sha256:' + createHash('sha256').update(buffer).digest('hex');
}

function cmpVersion(a, b) {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

/** Gộp một bản mới vào updates.json đã có (không trùng phiên bản, sắp tăng dần). */
export function mergeUpdates(existing, { id, version, updateLink, updateHash }) {
  const doc = existing && existing.addons ? existing : { addons: {} };
  const entry = (doc.addons[id] ??= { updates: [] });
  entry.updates = entry.updates.filter((u) => u.version !== version);
  entry.updates.push({ version, update_link: updateLink, update_hash: updateHash });
  entry.updates.sort((x, y) => cmpVersion(x.version, y.version));
  return doc;
}
