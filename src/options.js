// Trang cài đặt công cụ search.
import { api } from './lib/adapter.js';
import './lib/search-core.js';
import { SECTIONS } from './options-fields.js';
import { createEngineEditor, newEngine, newGroup, newSeparator } from './options-engines.js';
import {
  loadSearch, saveSearch, resetEngines, replaceSearch, getStash, undoLastChange, SEARCH_KEY,
} from './lib/search-store.js';
import { parseSssBackup, isSssBackup, toSssFormat } from './lib/sss-import.js';
import { getSyncConfig, setSyncConfig, syncOnce } from './lib/gist-sync.js';
import { wireCollapsible } from './lib/ui-state.js';
import { setupShortcutDialog } from './shortcuts-ui.js';

const C = globalThis.DHL_SEARCH;
const $ = (id) => document.getElementById(id);
const fmt = (ts) => new Date(ts).toLocaleString('vi-VN');
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };

let model = { settings: C.defaultSettings(), engines: [] }; // cái đang hiển thị (có thể chứa dòng chưa hợp lệ)
let lastSavedAt = 0;
let editor = null;

// ---------- lưu ----------
function debounce(fn, ms) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

function say(id, text, isError = false) {
  const n = $(id);
  n.textContent = text;
  n.classList.toggle('error', isError);
}

const persist = debounce(async () => {
  try {
    const valid = model.engines.filter((e) => C.normalizeEngine(e).engine !== null);
    // Ghi nhớ thời điểm TRƯỚC khi lưu: sự kiện storage.onChanged có thể đến trước khi lệnh lưu trả về,
    // và khi đó trang không được tự nạp lại (sẽ làm mất dòng đang gõ dở).
    const now = Date.now();
    lastSavedAt = now;
    const saved = await saveSearch({ settings: model.settings, engines: valid }, { now });
    say('save-status', `Đã lưu lúc ${fmt(saved.updatedAt)}.`);
    refreshSize();
  } catch (err) {
    say('save-status', `Không lưu được: ${err.message}`, true);
  }
}, 400);

function onModelChange() {
  say('save-status', 'Đang lưu…');
  persist();
}

let noticeTimer = 0;
// Thông báo kèm nút Hoàn tác nằm ở dòng riêng, để không bị dòng "Đang lưu / Đã lưu" ghi đè.
function notifyWithUndo(text, undoFn) {
  const box = $('notice');
  clearTimeout(noticeTimer);
  box.textContent = `${text} `;
  const btn = el('button', { type: 'button', className: 'quiet', textContent: 'Hoàn tác' });
  btn.addEventListener('click', () => {
    undoFn();
    box.textContent = 'Đã hoàn tác.';
    onModelChange();
  });
  box.append(btn);
  noticeTimer = setTimeout(() => { box.textContent = ''; }, 30_000);
}

// ---------- cài đặt dạng form ----------
function buildField(key, meta) {
  const spec = C.SETTINGS_SPEC[key];
  const row = el('div', { className: 'field' });
  const id = `f-${key}`;
  const label = el('label', { htmlFor: id, textContent: meta.label });
  let control;
  const value = model.settings[key];
  const set = (v) => { model.settings[key] = v; onModelChange(); };

  if (spec.type === 'bool') {
    control = el('input', { type: 'checkbox', id, checked: value });
    control.addEventListener('change', () => set(control.checked));
  } else if (spec.type === 'enum') {
    control = el('select', { id });
    for (const v of spec.values) control.append(el('option', { value: v, textContent: meta.options?.[v] ?? v, selected: v === value }));
    control.addEventListener('change', () => set(control.value));
  } else if (spec.type === 'int') {
    control = el('input', { type: 'number', id, value: String(value), min: String(spec.min), max: String(spec.max), step: '1' });
    control.addEventListener('input', () => { if (control.value !== '') set(Number(control.value)); });
  } else if (spec.type === 'color') {
    const picker = el('input', { type: 'color', value: value.slice(0, 7) });
    const text = el('input', { type: 'text', id, value, size: 10 });
    picker.addEventListener('input', () => { text.value = picker.value.toUpperCase(); set(text.value); });
    text.addEventListener('input', () => { if (/^#([0-9a-f]{6}|[0-9a-f]{8})$/i.test(text.value)) { picker.value = text.value.slice(0, 7); set(text.value); } });
    control = el('div', { className: 'colorbox' }, picker, text);
  } else if (meta.textarea) {
    control = el('textarea', { id, value, spellcheck: false });
    control.addEventListener('input', () => set(control.value));
  } else {
    control = el('input', { type: 'text', id, value });
    control.addEventListener('input', () => set(control.value));
  }
  row.append(label, control);
  if (meta.help) row.append(el('p', { className: 'help', textContent: meta.help }));
  return row;
}

function renderSettings() {
  const host = $('settings-sections');
  host.replaceChildren();
  for (const sec of SECTIONS) {
    const d = el('details', { id: sec.id, open: true }, el('summary', { textContent: sec.title }));
    for (const [key, meta] of Object.entries(sec.fields)) d.append(buildField(key, meta));
    host.append(d);
  }
}

// ---------- nạp lại giao diện từ dữ liệu đã lưu ----------
async function reload() {
  const data = await loadSearch();
  model = { settings: { ...data.settings }, engines: data.engines.map((e) => ({ ...e, members: e.members ? [...e.members] : undefined })) };
  lastSavedAt = data.updatedAt;
  renderSettings();
  editor.render();
  await refreshUndoBar();
  await refreshSize();
}

async function refreshSize() {
  const stored = (await api.storage.local.get(SEARCH_KEY))[SEARCH_KEY];
  const kb = stored ? new Blob([JSON.stringify(stored)]).size / 1024 : 0;
  $('f-size').textContent = `${kb.toFixed(1)} KB`;
}

async function refreshUndoBar() {
  const stash = await getStash();
  $('undo-bar').hidden = !stash;
  if (stash) $('undo-text').textContent = `Thay đổi lớn gần nhất: ${stash.reason} (${fmt(stash.at)}).`;
}

// ---------- nhập / xuất ----------
function download(name, obj) {
  const blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' });
  const a = el('a', { href: URL.createObjectURL(blob), download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}

const today = () => new Date().toISOString().slice(0, 10);

function prepareImport(obj) {
  if (isSssBackup(obj)) {
    const { settings, engines, report } = parseSssBackup(obj);
    return { kind: 'Swift Selection Search', settings, engines, report };
  }
  if (obj && obj.format === 'dhltab-search-export' && obj.data) {
    const { data, problems } = C.normalizeSearchData({ settings: obj.data.settings, engines: obj.data.engines });
    const count = (t) => data.engines.filter((e) => e.type === t).length;
    return {
      kind: 'DHLtab', settings: data.settings, engines: data.engines,
      report: { engines: count('engine'), groups: count('group'), specials: count('special'), separators: count('separator'), skipped: problems, warnings: [], ignored: [], settingsMapped: Object.keys(data.settings).length },
    };
  }
  throw new Error('File này không phải file xuất của DHLtab hoặc của Swift Selection Search.');
}

function showImportDialog(prepared) {
  const { report } = prepared;
  const box = $('import-summary');
  box.replaceChildren(el('p', { textContent: `Nguồn: ${prepared.kind}` }));
  const ul = el('ul');
  ul.append(
    el('li', { textContent: `${report.engines} công cụ, ${report.groups} nhóm, ${report.specials} mục đặc biệt, ${report.separators} dòng phân cách` }),
    el('li', { textContent: `${report.settingsMapped} cài đặt được chuyển` }),
  );
  for (const w of report.warnings) ul.append(el('li', { className: 'warn', textContent: w }));
  for (const w of report.skipped) ul.append(el('li', { className: 'warn', textContent: `Bỏ qua: ${w}` }));
  for (const w of report.ignored) ul.append(el('li', { textContent: `Không nhập: ${w}` }));
  box.append(ul);
  const dlg = $('import-dialog');
  return new Promise((resolve) => {
    dlg.addEventListener('close', () => resolve(dlg.returnValue === 'ok'), { once: true });
    dlg.returnValue = '';
    dlg.showModal();
  });
}

function wireStorage() {
  $('btn-export').addEventListener('click', async () => {
    const data = await loadSearch();
    download(`dhltab-search-${today()}.json`, {
      format: 'dhltab-search-export', formatVersion: 1, exportedAt: new Date().toISOString(),
      data: { settings: data.settings, engines: data.engines },
    });
  });
  $('btn-export-sss').addEventListener('click', async () => {
    const data = await loadSearch();
    download(`sss-settings-from-dhltab-${today()}.json`, toSssFormat(data));
  });
  $('file-import').addEventListener('change', async (ev) => {
    const file = ev.target.files[0];
    ev.target.value = '';
    if (!file) return;
    try {
      const prepared = prepareImport(JSON.parse(await file.text()));
      if (!(await showImportDialog(prepared))) return;
      const data = await loadSearch();
      const next = { settings: data.settings, engines: data.engines };
      if ($('imp-settings').checked) next.settings = prepared.settings;
      if ($('imp-engines').checked) next.engines = prepared.engines;
      await replaceSearch(next, `Nhập từ file (${prepared.kind})`);
      await reload();
      say('save-status', 'Đã nhập. Bấm “Hoàn tác” ở đầu trang nếu muốn quay lại.');
    } catch (err) {
      say('save-status', `Không nhập được: ${err.message}`, true);
    }
  });
  $('btn-undo').addEventListener('click', async () => {
    try {
      await undoLastChange();
      await reload();
      say('save-status', 'Đã hoàn tác.');
    } catch (err) {
      say('save-status', err.message, true);
    }
  });
}

// ---------- Gist ----------
async function refreshSyncUi() {
  const cfg = await getSyncConfig();
  $('sync-auto').checked = cfg.auto;
  $('sync-token').placeholder = cfg.token ? '•••••••• (đã lưu, để trống nếu không đổi)' : 'dán token ở đây';
  const parts = [];
  if (cfg.lastSyncAt) parts.push(`Đồng bộ lần cuối: ${fmt(cfg.lastSyncAt)}.`);
  if (cfg.lastError) parts.push(`Lỗi gần nhất: ${cfg.lastError}`);
  $('sync-status').textContent = parts.join(' ');
  $('sync-status').classList.toggle('error', !!cfg.lastError);
}

async function runSync(mode) {
  try {
    say('sync-status', 'Đang đồng bộ…');
    const r = await syncOnce(mode);
    const text = { created: 'Đã tạo Gist mới và tải dữ liệu lên.', pushed: 'Đã đẩy dữ liệu lên Gist.', pulled: 'Đã kéo dữ liệu từ Gist về máy này (bản cũ được cất, có thể hoàn tác).', noop: 'Hai bên đã giống nhau.' }[r.action];
    await reload();
    await refreshSyncUi();
    say('sync-status', `${text} (${fmt(Date.now())})`);
  } catch (err) {
    await setSyncConfig({ lastError: err.message });
    say('sync-status', err.message, true);
  }
}

function wireSync() {
  $('btn-sync-save').addEventListener('click', async () => {
    const patch = { auto: $('sync-auto').checked };
    const t = $('sync-token').value.trim();
    if (t) patch.token = t;
    await setSyncConfig(patch);
    $('sync-token').value = '';
    await refreshSyncUi();
    say('sync-status', 'Đã lưu cài đặt đồng bộ.');
  });
  $('btn-sync-now').addEventListener('click', () => runSync('auto'));
  $('btn-sync-push').addEventListener('click', () => { if (window.confirm('Ghi đè dữ liệu trên Gist bằng dữ liệu của máy này?')) runSync('push'); });
  $('btn-sync-pull').addEventListener('click', () => { if (window.confirm('Ghi đè dữ liệu của máy này bằng dữ liệu trên Gist? Bản hiện tại được cất để hoàn tác.')) runSync('pull'); });
}

// ---------- phím tắt ----------
async function renderShortcuts() {
  const body = $('shortcut-body');
  body.replaceChildren();
  let commands = [];
  try { commands = await api.commands.getAll(); } catch (e) { /* không đọc được thì để trống */ }
  for (const c of commands) {
    if (!c.name || c.name.startsWith('_')) continue;
    const tr = body.insertRow();
    tr.insertCell().textContent = c.description || c.name;
    tr.insertCell().textContent = c.shortcut || '(chưa gán)';
  }
  if (!body.rows.length) body.insertRow().insertCell().textContent = 'Không đọc được danh sách phím tắt.';
}

// ---------- đặt lại vị trí, kích thước đã nhớ ----------
function wireResets() {
  const bind = (btnId, keys, label) => $(btnId).addEventListener('click', async () => {
    await api.storage.local.remove(keys);
    say('reset-status', `Đã đặt lại ${label}. Tải lại các trang đang mở để thấy thay đổi.`);
  });
  bind('btn-reset-float', 'ui:float', 'vị trí nút 🔎');
  bind('btn-reset-pin', 'ui:bubblePin', 'vị trí bong bóng ghim');
  bind('btn-reset-popout', 'ui:popout', 'kích thước popout');
}

// ---------- khởi tạo ----------
async function init() {
  editor = createEngineEditor({
    container: $('engine-table'),
    getEngines: () => model.engines,
    getIconSource: () => model.settings.searchEngineIconsSource,
    onChange: onModelChange,
    onDelete: (e, at) => notifyWithUndo(`Đã xóa “${e.name}”.`, () => { model.engines.splice(at, 0, e); editor.render(); }),
  });
  $('btn-add-engine').addEventListener('click', () => { model.engines.push(newEngine()); editor.render(); onModelChange(); });
  $('btn-add-group').addEventListener('click', () => { model.engines.push(newGroup()); editor.render(); onModelChange(); });
  $('btn-add-sep').addEventListener('click', () => { model.engines.push(newSeparator()); editor.render(); onModelChange(); });
  $('btn-reset-engines').addEventListener('click', async () => {
    if (!window.confirm('Đặt lại danh sách công cụ về mặc định? Danh sách hiện tại được cất để bạn hoàn tác.')) return;
    await resetEngines();
    await reload();
    say('save-status', 'Đã đặt lại công cụ về mặc định. Bấm “Hoàn tác” ở đầu trang nếu muốn quay lại.');
  });

  await reload();
  await wireCollapsible(document.body, 'options');
  wireStorage();
  wireSync();
  wireResets();
  setupShortcutDialog($('btn-shortcuts'), { getEngines: () => model.engines, getSettings: () => model.settings });
  await refreshSyncUi();
  await renderShortcuts();

  api.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !changes.search) return;
    const next = changes.search.newValue;
    if (next && next.updatedAt !== lastSavedAt) reload();
  });
}

init().catch((err) => {
  console.error('DHLtab: lỗi khởi tạo trang cài đặt', err);
  document.body.append(el('p', { className: 'error', textContent: `Lỗi: ${err.message}` }));
});
