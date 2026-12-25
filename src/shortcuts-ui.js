// Hộp thoại ShortcutKey: liệt kê mọi phím tắt, tìm kiếm, và (trên Firefox) sửa phím tắt toàn trình duyệt.
import { api } from './lib/adapter.js';
import { buildShortcutGroups, filterGroups, validateShortcut } from './lib/shortcuts.js';
import './lib/search-core.js';
import { loadSearch } from './lib/search-store.js';

const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };

export function setupShortcutDialog(button, { getEngines, getSettings } = {}) {
  const dialog = el('dialog', { className: 'shortcut-dialog' });
  const filter = el('input', { type: 'search', placeholder: 'Tìm phím tắt hoặc tên lệnh…', className: 'sk-filter' });
  const body = el('div', { className: 'sk-body' });
  const status = el('p', { className: 'hint', role: 'status' });
  const close = el('button', { type: 'button', className: 'quiet', textContent: 'Đóng' });
  dialog.append(el('h2', { textContent: 'ShortcutKey' }), filter, body, status, el('div', { className: 'row' }, close));
  document.body.append(dialog);
  close.addEventListener('click', () => dialog.close());

  const canEdit = typeof api.commands?.update === 'function';
  let groups = [];

  function render() {
    body.replaceChildren();
    for (const g of filterGroups(groups, filter.value)) {
      body.append(el('h3', { textContent: g.title }));
      if (g.note) body.append(el('p', { className: 'hint', textContent: g.note }));
      const table = el('table');
      for (const r of g.rows) {
        const tr = table.insertRow();
        tr.insertCell().textContent = r.name;
        const keyCell = tr.insertCell();
        keyCell.append(el('kbd', { textContent: r.keys || '(chưa gán)' }));
        const act = tr.insertCell();
        if (r.command && canEdit) {
          const edit = el('button', { type: 'button', className: 'quiet', textContent: 'Sửa' });
          edit.addEventListener('click', () => editCommand(r, keyCell, act));
          act.append(edit);
        }
      }
      body.append(table);
    }
    if (!body.children.length) body.append(el('p', { className: 'hint', textContent: 'Không có phím tắt nào khớp.' }));
  }

  function editCommand(row, keyCell, act) {
    const input = el('input', { type: 'text', value: row.keys, placeholder: 'Ví dụ Ctrl+Shift+Y', size: 18 });
    const save = el('button', { type: 'button', textContent: 'Lưu' });
    const reset = el('button', { type: 'button', className: 'quiet', textContent: 'Mặc định' });
    keyCell.replaceChildren(input);
    act.replaceChildren(save, reset);
    save.addEventListener('click', async () => {
      const err = validateShortcut(input.value);
      if (err) { status.textContent = err; status.classList.add('error'); return; }
      try {
        await api.commands.update({ name: row.command, shortcut: input.value.trim() });
        status.textContent = `Đã đặt ${input.value.trim()} cho “${row.name}”.`;
        status.classList.remove('error');
        await load();
      } catch (e) {
        status.textContent = `Không đặt được: ${e.message}`;
        status.classList.add('error');
      }
    });
    reset.addEventListener('click', async () => {
      try { await api.commands.reset(row.command); status.textContent = 'Đã đặt lại về mặc định.'; status.classList.remove('error'); await load(); } catch (e) { status.textContent = `Không đặt lại được: ${e.message}`; status.classList.add('error'); }
    });
  }

  async function load() {
    let commands = [];
    try { commands = await api.commands.getAll(); } catch (e) { /* không đọc được thì để trống */ }
    const data = getEngines && getSettings ? { engines: getEngines(), settings: getSettings() } : await loadSearch();
    groups = buildShortcutGroups({ commands, engines: data.engines, settings: data.settings });
    if (!canEdit) groups[0].note = 'Do trình duyệt quản lý. Trên Edge, đổi ở edge://extensions/shortcuts.';
    render();
  }

  filter.addEventListener('input', render);
  button.addEventListener('click', async () => {
    status.textContent = '';
    await load();
    filter.value = '';
    render();
    dialog.showModal();
    filter.focus();
  });
  return { dialog, load };
}
