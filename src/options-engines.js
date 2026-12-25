// Bảng công cụ search: thêm, sửa, xóa, kéo đổi thứ tự, bật/tắt trong popup và menu chuột phải.
import './lib/search-core.js';

const C = globalThis.DHL_SEARCH;

const el = (tag, props = {}, ...kids) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...kids);
  return node;
};

function badge(name, color) {
  const d = el('div', { className: 'badge', textContent: (name || '?').trim().charAt(0).toUpperCase() || '?' });
  let h = 0;
  for (const ch of name || '') h = (h * 31 + ch.charCodeAt(0)) % 360;
  d.style.background = color || `hsl(${h} 55% 45%)`;
  return d;
}

export function createEngineEditor({ container, getEngines, getIconSource, onChange, onDelete }) {
  let dragIndex = -1;
  const openPanels = new Set();

  function iconNode(e) {
    if (e.type === 'group') return badge(e.name, e.color);
    if (e.type === 'engine') {
      const url = C.iconUrlFor(e, getIconSource());
      if (url) {
        const img = el('img', { className: 'icon', alt: '', referrerPolicy: 'no-referrer', src: url });
        img.addEventListener('error', () => img.replaceWith(badge(e.name)), { once: true });
        return img;
      }
    }
    return badge(e.type === 'special' ? '★' : e.name);
  }

  function refreshValidity(row, e) {
    const ok = C.normalizeEngine(e).engine !== null;
    row.classList.toggle('invalid', !ok);
    let note = row.querySelector('.note');
    if (!ok && !note) row.append(el('div', { className: 'note', textContent: 'Chưa lưu: địa chỉ tìm kiếm phải bắt đầu bằng http:// hoặc https://' }));
    if (ok && note) note.remove();
  }

  function buildRow(e, index) {
    const row = el('div', { className: `engine-row ${e.type === 'separator' ? 'sep' : ''}`, role: 'listitem' });
    row.dataset.index = String(index);

    const grip = el('div', { className: 'grip', textContent: '≡', title: 'Kéo để đổi thứ tự' });
    grip.addEventListener('mousedown', () => { row.draggable = true; });
    row.addEventListener('dragend', () => { row.draggable = false; row.classList.remove('dragging'); dragIndex = -1; });
    row.addEventListener('dragstart', (ev) => {
      dragIndex = index;
      row.classList.add('dragging');
      ev.dataTransfer.effectAllowed = 'move';
      ev.dataTransfer.setData('text/plain', String(index));
    });
    row.addEventListener('dragover', (ev) => { if (dragIndex >= 0) { ev.preventDefault(); row.classList.add('drop-above'); } });
    row.addEventListener('dragleave', () => row.classList.remove('drop-above'));
    row.addEventListener('drop', (ev) => {
      ev.preventDefault();
      row.classList.remove('drop-above');
      if (dragIndex < 0 || dragIndex === index) return;
      const list = getEngines();
      const [moved] = list.splice(dragIndex, 1);
      list.splice(index > dragIndex ? index - 1 : index, 0, moved);
      onChange();
      render();
    });

    const chkPopup = el('input', { type: 'checkbox', checked: e.enabledInPopup, title: 'Hiện trong popup' });
    chkPopup.addEventListener('change', () => { e.enabledInPopup = chkPopup.checked; onChange(); });
    const chkMenu = el('input', { type: 'checkbox', checked: e.enabledInContextMenu, title: 'Hiện trong menu chuột phải' });
    chkMenu.addEventListener('change', () => { e.enabledInContextMenu = chkMenu.checked; onChange(); });

    const iconCell = el('div', {}, iconNode(e));
    row.append(grip);

    if (e.type === 'separator') {
      row.append(el('span'), chkMenu, el('span'), el('div', { className: 'fixed', textContent: '— dòng phân cách —' }), el('span'), el('span'));
    } else {
      row.append(chkPopup, chkMenu, iconCell);
      const name = el('input', { type: 'text', value: e.name, placeholder: 'Tên', className: 'name' });
      name.addEventListener('input', () => { e.name = name.value; iconCell.replaceChildren(iconNode(e)); onChange(); });
      if (e.type === 'special') {
        row.append(el('div', { className: 'fixed', textContent: `${e.name} (mục đặc biệt)` }), el('span'));
      } else if (e.type === 'engine') {
        const url = el('input', { type: 'text', value: e.urlTemplate, placeholder: 'https://…?q={searchTerms}', className: 'url', spellcheck: false });
        url.addEventListener('input', () => { e.urlTemplate = url.value; iconCell.replaceChildren(iconNode(e)); refreshValidity(row, e); onChange(); });
        const icon = el('input', { type: 'text', value: e.iconUrl, placeholder: 'Icon URL (để trống: tự lấy)', className: 'iconurl', spellcheck: false });
        icon.addEventListener('input', () => { e.iconUrl = icon.value.trim(); iconCell.replaceChildren(iconNode(e)); refreshValidity(row, e); onChange(); });
        row.append(name, url, icon);
      } else if (e.type === 'group') {
        const count = () => `${e.members.length} công cụ ▾`;
        const btn = el('button', { type: 'button', className: 'members-btn url', textContent: count(), title: 'Chọn các công cụ trong nhóm' });
        btn.addEventListener('click', () => {
          if (openPanels.has(e.id)) openPanels.delete(e.id); else openPanels.add(e.id);
          render();
        });
        const color = el('input', { type: 'color', className: 'color', value: e.color, title: 'Màu nhóm' });
        color.addEventListener('input', () => { e.color = color.value; iconCell.replaceChildren(iconNode(e)); onChange(); });
        iconCell.replaceChildren(color);
        row.append(name, btn, el('input', { type: 'text', value: e.iconUrl, placeholder: 'Icon URL (tùy chọn)', className: 'iconurl', spellcheck: false }));
        row.lastChild.addEventListener('input', (ev) => { e.iconUrl = ev.target.value.trim(); onChange(); });
      }
      const key = el('input', { type: 'text', value: e.shortcut, maxLength: 1, className: 'key', title: 'Phím tắt (một chữ cái hoặc chữ số)' });
      key.addEventListener('input', () => { e.shortcut = C.cleanShortcut(key.value); key.value = e.shortcut; onChange(); });
      row.append(key);
      const del = el('button', { type: 'button', className: 'del', textContent: '✕', title: 'Xóa' });
      del.addEventListener('click', () => {
        const list = getEngines();
        const at = list.indexOf(e);
        list.splice(at, 1);
        for (const g of list) if (g.type === 'group') g.members = g.members.filter((m) => m !== e.id);
        onDelete(e, at);
        onChange();
        render();
      });
      row.append(del);
    }
    if (e.type === 'separator') {
      const del = el('button', { type: 'button', className: 'del', textContent: '✕', title: 'Xóa' });
      del.addEventListener('click', () => { const list = getEngines(); const at = list.indexOf(e); list.splice(at, 1); onDelete(e, at); onChange(); render(); });
      row.lastChild.replaceWith(del);
    }
    if (e.type === 'engine') refreshValidity(row, e);
    return row;
  }

  function buildMembersPanel(g) {
    const panel = el('div', { className: 'members-panel' });
    const plain = getEngines().filter((x) => x.type === 'engine');
    if (plain.length === 0) panel.append(el('span', { className: 'hint', textContent: 'Chưa có công cụ nào để thêm vào nhóm.' }));
    for (const m of plain) {
      const cb = el('input', { type: 'checkbox', checked: g.members.includes(m.id) });
      cb.addEventListener('change', () => {
        g.members = cb.checked ? [...g.members, m.id] : g.members.filter((id) => id !== m.id);
        onChange();
        render();
      });
      panel.append(el('label', {}, cb, document.createTextNode(m.name)));
    }
    return panel;
  }

  function render() {
    const list = getEngines();
    container.replaceChildren();
    list.forEach((e, i) => {
      container.append(buildRow(e, i));
      if (e.type === 'group' && openPanels.has(e.id)) container.append(buildMembersPanel(e));
    });
    if (list.length === 0) container.append(el('p', { className: 'hint', textContent: 'Chưa có công cụ nào. Bấm “Thêm công cụ” hoặc “Đặt lại công cụ về mặc định”.' }));
  }

  return { render };
}

export function newEngine() {
  return { id: C.newId(), type: 'engine', name: 'Công cụ mới', urlTemplate: 'https://www.example.com/search?q={searchTerms}', iconUrl: '', shortcut: '', enabledInPopup: true, enabledInContextMenu: true };
}
export function newGroup() {
  return { id: C.newId(), type: 'group', name: 'Nhóm mới', iconUrl: '', color: '#3399ff', shortcut: '', members: [], enabledInPopup: true, enabledInContextMenu: true };
}
export function newSeparator() {
  return { id: C.newId(), type: 'separator', name: 'Separator', iconUrl: '', shortcut: '', enabledInPopup: true, enabledInContextMenu: true };
}
