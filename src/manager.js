// Trang quản lý (giai đoạn 0): kiểm tra bản cài, lịch sử cập nhật, lưu dữ liệu bền, sao lưu.
import { api, isFirefox, browserLabel } from './lib/adapter.js';
import { BUILD } from './lib/buildinfo.js';
import { bumpOpens, getMeta } from './lib/meta.js';
import { exportAll, importAll, hasStash, undoImport } from './lib/backup.js';
import { setupShortcutDialog } from './shortcuts-ui.js';

const $ = (id) => document.getElementById(id);
const fmt = (ts) => new Date(ts).toLocaleString('vi-VN');

const REASON_LABEL = {
  install: 'Cài mới',
  update: 'Cập nhật',
  browser_update: 'Trình duyệt cập nhật',
  chrome_update: 'Trình duyệt cập nhật',
  shared_module_update: 'Module chung cập nhật',
};

async function renderStatus() {
  const manifest = api.runtime.getManifest();
  $('f-version').textContent = manifest.version;
  $('f-browser').textContent = browserLabel();
  $('f-id').textContent = api.runtime.id;
  $('f-build').textContent = BUILD.time === 'dev' ? 'chạy trực tiếp từ mã nguồn' : fmt(BUILD.time);
  $('f-kind').textContent = BUILD.release ? 'bản phát hành' : 'bản thử (chưa cấu hình phát hành)';

  $('update-hint').textContent = isFirefox
    ? 'Firefox tự kiểm tra cập nhật khoảng mỗi ngày một lần. Muốn kiểm tra ngay: mở about:addons, bấm biểu tượng bánh răng, chọn “Check for Updates”.'
    : 'Edge tự cập nhật extension từ cửa hàng, thường vài lần mỗi ngày. Có thể bấm nút bên dưới để kiểm tra ngay.';

  if (typeof api.runtime.requestUpdateCheck === 'function') {
    $('btn-check-update').hidden = false;
  }
}

async function renderHistory() {
  const meta = await getMeta();
  const body = $('history-body');
  body.replaceChildren();
  const rows = [...meta.history].reverse();
  if (rows.length === 0) {
    const tr = body.insertRow();
    const td = tr.insertCell();
    td.colSpan = 3;
    td.textContent = 'Chưa có ghi nhận nào.';
  }
  for (const h of rows) {
    const tr = body.insertRow();
    tr.insertCell().textContent = fmt(h.at);
    tr.insertCell().textContent = REASON_LABEL[h.reason] ?? h.reason;
    tr.insertCell().textContent = h.previousVersion ? `${h.previousVersion} → ${h.version}` : h.version;
  }
  const last = [...meta.history].reverse().find((h) => h.reason === 'update');
  const banner = $('update-banner');
  if (last) {
    banner.hidden = false;
    banner.textContent = `Đã tự cập nhật từ ${last.previousVersion} lên ${last.version} lúc ${fmt(last.at)}.`;
  }
  $('f-opens').textContent = String(meta.opens);
  $('f-startups').textContent = String(meta.startups);
}

async function wireNote() {
  const { scratch } = await api.storage.local.get('scratch');
  if (scratch) {
    $('note').value = scratch.text;
    $('note-status').textContent = `Đã lưu lúc ${fmt(scratch.at)}.`;
  }
  $('btn-save-note').addEventListener('click', async () => {
    const value = { text: $('note').value, at: Date.now() };
    await api.storage.local.set({ scratch: value });
    $('note-status').textContent = `Đã lưu lúc ${fmt(value.at)}.`;
  });
  $('btn-clear-note').addEventListener('click', async () => {
    await api.storage.local.remove('scratch');
    $('note').value = '';
    $('note-status').textContent = 'Đã xóa ghi chú.';
  });
}

async function refreshUndo() {
  $('btn-undo-import').hidden = !(await hasStash());
}

function say(el, text, isError = false) {
  el.textContent = text;
  el.classList.toggle('error', isError);
}

async function wireBackup() {
  const status = $('backup-status');
  await refreshUndo();

  $('btn-export').addEventListener('click', async () => {
    const backup = await exportAll();
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `dhltab-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
    say(status, 'Đã xuất sao lưu.');
  });

  $('file-import').addEventListener('change', async (ev) => {
    const file = ev.target.files[0];
    ev.target.value = '';
    if (!file) return;
    try {
      const obj = JSON.parse(await file.text());
      if (!window.confirm('Nhập bản sao lưu này? Dữ liệu hiện tại sẽ được cất đi để bạn có thể hoàn tác.')) return;
      const n = await importAll(obj);
      say(status, `Đã nhập ${n} mục. Có thể hoàn tác bằng nút bên cạnh.`);
      await refreshUndo();
      await renderHistory();
    } catch (err) {
      say(status, `Không nhập được: ${err.message}`, true);
    }
  });

  $('btn-undo-import').addEventListener('click', async () => {
    try {
      const n = await undoImport();
      say(status, `Đã hoàn tác, khôi phục ${n} mục.`);
      await refreshUndo();
      await renderHistory();
    } catch (err) {
      say(status, err.message, true);
    }
  });
}

async function wireUpdateCheck() {
  const btn = $('btn-check-update');
  btn.addEventListener('click', async () => {
    try {
      const result = await api.runtime.requestUpdateCheck();
      const status = Array.isArray(result) ? result[0] : result?.status;
      say($('update-result'), `Kết quả kiểm tra: ${status ?? 'không rõ'}.`);
    } catch (err) {
      say($('update-result'), `Không kiểm tra được: ${err.message}`, true);
    }
  });
}

// Trạng thái Collapse/Expand được nhớ giữa các lần mở.
async function wireCollapsible() {
  const { ui = {} } = await api.storage.local.get('ui');
  const sections = document.querySelectorAll('main > details');
  for (const d of sections) {
    if (d.id in (ui.open ?? {})) d.open = ui.open[d.id];
    d.addEventListener('toggle', async () => {
      const cur = (await api.storage.local.get('ui')).ui ?? {};
      cur.open = { ...(cur.open ?? {}), [d.id]: d.open };
      await api.storage.local.set({ ui: cur });
    });
  }
}

async function init() {
  setupShortcutDialog($('btn-shortcuts'));
  $('btn-open-options').addEventListener('click', () => api.runtime.openOptionsPage());
  await bumpOpens();
  await wireCollapsible();
  await renderStatus();
  await renderHistory();
  await wireNote();
  await wireBackup();
  await wireUpdateCheck();
}

init().catch((err) => {
  console.error('DHLtab: lỗi khởi tạo trang quản lý', err);
  document.body.append(Object.assign(document.createElement('p'), { className: 'error', textContent: `Lỗi: ${err.message}` }));
});
