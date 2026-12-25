// Content script của công cụ search: bong bóng icon hiện khi bôi đen chữ (giống Swift Selection Search).
// Là script thường (không import). Dùng globalThis.DHL_SEARCH do lib/search-core.js nạp trước.
(() => {
  'use strict';

  const api = globalThis.browser ?? globalThis.chrome;
  const C = globalThis.DHL_SEARCH;
  if (!api || !api.runtime || !api.runtime.id || !C) return;
  // Khung quá nhỏ (quảng cáo, theo dõi) thì không cần bong bóng.
  if (window.top !== window && (window.innerWidth < 120 || window.innerHeight < 60)) return;

  const HOST_TAG = 'dhltab-search-bubble';
  let search = null;        // { settings, engines }
  let iconMap = {};         // url icon -> data: URI do phần nền tải sẵn (tránh bị chính sách bảo mật của trang chặn)
  let bubble = null;        // { host, root, el, items, input, text, index }
  let showTimer = 0;
  let lastMouse = { x: 0, y: 0 };
  let dead = false;

  // ---------- tiện ích ----------
  function safe(fn) {
    return (...args) => {
      if (dead) return undefined;
      try {
        return fn(...args);
      } catch (err) {
        if (String(err && err.message).includes('Extension context invalidated')) shutdown();
        else console.error('DHLtab search:', err);
        return undefined;
      }
    };
  }

  function shutdown() {
    dead = true;
    hide();
    clearTimeout(showTimer);
  }

  function isEditable(el) {
    if (!el) return false;
    if (el.isContentEditable) return true;
    const tag = el.tagName;
    if (tag === 'TEXTAREA') return true;
    return tag === 'INPUT' && /^(text|search|url|tel|email|)$/i.test(el.type || '');
  }

  function readSelection() {
    const ae = document.activeElement;
    if (ae && (ae.tagName === 'TEXTAREA' || (ae.tagName === 'INPUT' && /^(text|search|url|tel|email|)$/i.test(ae.type || '')))) {
      if (typeof ae.selectionStart === 'number' && ae.selectionEnd > ae.selectionStart) {
        const rect = ae.getBoundingClientRect();
        return { text: ae.value.substring(ae.selectionStart, ae.selectionEnd), editable: true, rect };
      }
      return null;
    }
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) return null;
    const text = sel.toString();
    if (!text.trim()) return null;
    const rect = sel.getRangeAt(0).getBoundingClientRect();
    return { text, editable: !!(ae && ae.isContentEditable), rect };
  }

  // ---------- cấu hình ----------
  async function loadConfig() {
    const stored = (await api.storage.local.get('search')).search;
    const { data } = C.normalizeSearchData(stored ?? C.defaultSearchData());
    search = { settings: data.settings, engines: data.engines };
    if (bubble) hide();
    loadIcons().catch(() => {});
  }

  async function loadIcons() {
    const s = search;
    const urls = s.engines
      .filter((e) => e.type === 'engine' || e.type === 'group')
      .map((e) => C.iconUrlFor(e, s.settings.searchEngineIconsSource))
      .filter((u) => /^https?:\/\//i.test(u));
    if (urls.length === 0) return;
    const reply = await api.runtime.sendMessage({ type: 'dhl:icons:get', urls });
    if (reply && reply.icons && search === s) iconMap = reply.icons;
  }

  function pageAllowed() {
    return C.isPageAllowed(location.href, search.settings);
  }

  // ---------- hiển thị bong bóng ----------
  function buildCss(s) {
    const themeAuto = s.popupTheme === 'auto';
    const bg = s.popupBackgroundColor;
    const hi = s.popupHighlightColor;
    const hoverMove = s.popupItemHoverBehaviour === 'highlight-and-move' || s.popupItemHoverBehaviour === 'move';
    const hoverBg = s.popupItemHoverBehaviour === 'highlight' || s.popupItemHoverBehaviour === 'highlight-and-move';
    const align = { left: 'flex-start', middle: 'center', right: 'flex-end' }[s.iconAlignmentInGrid];
    const dur = s.popupAnimationDuration;
    let css = `
      :host { all: initial; }
      .popup {
        position: fixed; z-index: 2147483647; box-sizing: border-box;
        display: flex; flex-direction: column; gap: 2px;
        padding: ${s.popupPaddingY}px ${s.popupPaddingX}px;
        background: ${bg}; color: #111; border-radius: ${s.popupBorderRadius}px;
        box-shadow: 0 2px 8px rgba(0,0,0,.35), 0 0 0 1px rgba(0,0,0,.15);
        font: 13px/1.3 "Segoe UI", system-ui, sans-serif; user-select: none;
        ${dur ? `animation: pop ${dur}ms ease-out;` : ''}
      }
      ${themeAuto ? `@media (prefers-color-scheme: dark) { .popup { background: #23262d; color: #e8eaee; } .field { background:#15171c; color:#e8eaee; border-color:#3a3f4b; } }` : ''}
      @keyframes pop { from { opacity: 0; transform: scale(.92); } to { opacity: 1; transform: none; } }
      .field { box-sizing: border-box; width: 100%; margin: 2px 0; padding: 3px 6px; font: inherit; color: inherit;
        background: rgba(255,255,255,.9); border: 1px solid rgba(0,0,0,.25); border-radius: 3px; user-select: text; }
      .grid { display: ${s.useSingleRow ? 'flex' : 'grid'}; ${s.useSingleRow ? 'flex-wrap: nowrap;' : `grid-template-columns: repeat(${s.nPopupIconsPerRow}, auto); justify-content: ${align};`} align-items: center; }
      .item { display: flex; align-items: center; justify-content: center; gap: 6px; cursor: pointer; box-sizing: border-box;
        min-width: ${s.popupItemSize}px; min-height: ${s.popupItemSize}px;
        padding: ${s.popupItemVerticalPadding}px ${s.popupItemPadding}px; border-radius: ${s.popupItemBorderRadius}px;
        transition: transform 60ms; border: 0; background: transparent; color: inherit; font: inherit; }
      .item img, .item .badge { width: ${s.popupItemSize}px; height: ${s.popupItemSize}px; flex: none; border-radius: ${s.popupItemBorderRadius}px; object-fit: contain; }
      .badge { display: flex; align-items: center; justify-content: center; color: #fff; font-weight: 600; font-size: ${Math.round(s.popupItemSize * 0.55)}px; }
      .name { white-space: nowrap; padding-right: 4px; }
      .sep { width: ${Math.round(s.popupItemSize * s.popupSeparatorWidth / 100)}px; height: ${s.popupItemSize}px; }
      ${hoverBg ? `.item:hover, .item.active { background: ${hi}; }` : ''}
      ${hoverMove ? `.item:hover, .item.active { transform: translateY(-2px); }` : ''}
      .item:focus-visible { outline: 2px solid ${hi}; outline-offset: -2px; }
    `;
    if (s.useCustomPopupCSS && s.customPopupCSS) css += '\n' + s.customPopupCSS;
    return css;
  }

  function letterBadge(name) {
    const d = document.createElement('div');
    d.className = 'badge';
    d.textContent = (name || '?').trim().charAt(0).toUpperCase() || '?';
    let h = 0;
    for (const ch of name || '') h = (h * 31 + ch.charCodeAt(0)) % 360;
    d.style.background = `hsl(${h} 55% 45%)`;
    return d;
  }

  function makeIcon(item, source) {
    const url = item.type === 'special' ? '' : C.iconUrlFor(item, source);
    if (!url) return letterBadge(item.name);
    const img = document.createElement('img');
    img.alt = '';
    img.draggable = false;
    img.referrerPolicy = 'no-referrer';
    img.src = iconMap[url] || url;
    img.addEventListener('error', () => img.replaceWith(letterBadge(item.name)), { once: true });
    return img;
  }

  function popupItems() {
    return search.engines.filter((e) => e.type === 'separator' || e.enabledInPopup);
  }

  function show(selection, { force = false } = {}) {
    if (!search || !selection) return;
    const s = search.settings;
    if (!force) {
      if (s.autoPopupDisabled || !pageAllowed()) return;
      const n = selection.text.trim().length;
      if (n < s.minSelectedCharacters) return;
      if (s.maxSelectedCharacters > 0 && n > s.maxSelectedCharacters) return;
      if (selection.editable && !s.allowPopupOnEditableFields) return;
    }
    hide();

    const host = document.createElement(HOST_TAG);
    const root = host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = buildCss(s);
    const el = document.createElement('div');
    el.className = 'popup';
    root.append(style, el);

    const state = { host, root, el, items: [], input: null, text: selection.text.trim(), index: -1 };

    if (s.showSelectionTextField) {
      const input = document.createElement('input');
      input.type = 'text';
      input.className = 'field';
      input.value = state.text;
      input.spellcheck = false;
      input.addEventListener('input', () => { state.text = input.value; });
      input.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.key === 'Escape') hide();
      });
      state.input = input;
    }

    const grid = document.createElement('div');
    grid.className = 'grid';
    for (const item of popupItems()) {
      if (item.type === 'separator') {
        const sep = document.createElement('div');
        sep.className = 'sep';
        grid.append(sep);
        continue;
      }
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'item';
      btn.dataset.id = item.id;
      btn.title = item.shortcut ? `${item.name} (${item.shortcut})` : item.name;
      if (s.itemDisplay !== 'names') btn.append(makeIcon(item, s.searchEngineIconsSource));
      if (s.itemDisplay !== 'icons') {
        const name = document.createElement('span');
        name.className = 'name';
        name.textContent = item.name;
        btn.append(name);
      }
      grid.append(btn);
      state.items.push({ item, btn });
    }

    if (state.input && s.selectionTextFieldLocation === 'top') el.append(state.input, grid);
    else if (state.input) el.append(grid, state.input);
    else el.append(grid);

    // Giữ nguyên vùng chọn khi bấm vào bong bóng (trừ ô nhập chữ).
    el.addEventListener('mousedown', (e) => { if (e.target !== state.input) e.preventDefault(); e.stopPropagation(); }, true);
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener('mouseup', safe((e) => {
      const btn = e.target.closest ? e.target.closest('.item') : null;
      if (!btn) return;
      const entry = state.items.find((x) => x.btn === btn);
      if (!entry) return;
      const behaviour = e.button === 1 ? s.mouseMiddleButtonBehaviour : e.button === 2 ? s.mouseRightButtonBehaviour : s.mouseLeftButtonBehaviour;
      activate(entry.item, behaviour);
    }));

    document.documentElement.append(host);
    bubble = state;
    position(el, selection.rect, s);
    if (s.autoCopyToClipboard === 'on-popup') copyText(state.text);
  }

  function position(el, rect, s) {
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const vw = document.documentElement.clientWidth || window.innerWidth;
    const vh = document.documentElement.clientHeight || window.innerHeight;
    const r = rect && (rect.width || rect.height) ? rect : { left: lastMouse.x, right: lastMouse.x, top: lastMouse.y, bottom: lastMouse.y, width: 0, height: 0 };
    let x;
    let y;
    switch (s.popupLocation) {
      case 'cursor': x = lastMouse.x + 8; y = lastMouse.y + 8; break;
      case 'selection-top': x = r.left + r.width / 2 - w / 2; y = r.top - h - 6; break;
      case 'selection-bottom': x = r.left + r.width / 2 - w / 2; y = r.bottom + 6; break;
      default: x = r.right; y = r.bottom + 4; break; // góc dưới bên phải vùng chọn
    }
    x += s.popupOffsetX;
    y -= s.popupOffsetY; // như SSS: độ lệch dọc dương là đẩy lên trên
    x = Math.max(4, Math.min(x, vw - w - 4));
    y = Math.max(4, Math.min(y, vh - h - 4));
    el.style.left = `${Math.round(x)}px`;
    el.style.top = `${Math.round(y)}px`;
  }

  function hide() {
    if (!bubble) return;
    bubble.host.remove();
    bubble = null;
  }

  // ---------- hành động ----------
  function copyText(text) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).catch(() => legacyCopy(text));
        return;
      }
    } catch (e) { /* thử cách dự phòng */ }
    legacyCopy(text);
  }

  function legacyCopy(text) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;';
    document.documentElement.append(ta);
    ta.select();
    try { document.execCommand('copy'); } catch (e) { /* không làm gì được */ }
    ta.remove();
  }

  function currentText() {
    if (bubble) return bubble.text;
    const sel = readSelection();
    return sel ? sel.text.trim() : '';
  }

  function activate(item, behaviour) {
    const text = currentText();
    if (!text && item.type !== 'special') return;
    if (item.type === 'special' && item.specialId === 'copyToClipboard') {
      copyText(text);
    } else {
      api.runtime.sendMessage({
        type: 'dhl:search:run',
        itemId: item.id,
        text,
        behaviour,
        page: { url: location.href, title: document.title },
      }).catch(() => {});
    }
    if (search.settings.hidePopupOnSearch) hide();
  }

  // ---------- sự kiện ----------
  function scheduleShow(e) {
    clearTimeout(showTimer);
    const s = search.settings;
    const mode = s.popupOpenBehaviour;
    if (mode === 'shortcut-only') return;
    if (mode === 'auto-with-key') {
      const held = { ctrl: e.ctrlKey, alt: e.altKey, shift: e.shiftKey }[s.popupOpenKey];
      if (!held) return;
    }
    showTimer = setTimeout(safe(() => {
      const sel = readSelection();
      if (!sel) return;
      if (mode === 'middle-click') {
        const m = s.middleMouseSelectionClickMargin;
        const r = sel.rect;
        const near = lastMouse.x >= r.left - m && lastMouse.x <= r.right + m && lastMouse.y >= r.top - m && lastMouse.y <= r.bottom + m;
        if (!near) return;
      }
      show(sel);
    }), s.popupDelay);
  }

  function insideBubble(e) {
    return !!bubble && e.composedPath().includes(bubble.host);
  }

  document.addEventListener('mouseup', safe((e) => {
    lastMouse = { x: e.clientX, y: e.clientY };
    if (!search || insideBubble(e)) return;
    if (search.settings.popupOpenBehaviour === 'middle-click' && e.button !== 1) return;
    if (e.button === 2) return;
    scheduleShow(e);
  }), true);

  document.addEventListener('mousedown', safe((e) => {
    lastMouse = { x: e.clientX, y: e.clientY };
    if (bubble && !insideBubble(e)) hide();
  }), true);

  document.addEventListener('keyup', safe((e) => {
    if (!search || bubble || !e.shiftKey) return;
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) return;
    if (search.settings.popupOpenBehaviour !== 'auto') return;
    scheduleShow(e);
  }), true);

  window.addEventListener('scroll', safe(() => {
    if (bubble && search.settings.hidePopupOnPageScroll) hide();
  }), { capture: true, passive: true });

  document.addEventListener('contextmenu', safe((e) => {
    if (bubble && !insideBubble(e) && search.settings.hidePopupOnRightClick) hide();
  }), true);

  function moveHighlight(delta) {
    if (!bubble || bubble.items.length === 0) return;
    const n = bubble.items.length;
    bubble.index = (bubble.index + delta + n) % n;
    bubble.items.forEach((x, i) => x.btn.classList.toggle('active', i === bubble.index));
  }

  document.addEventListener('keydown', safe((e) => {
    if (!search) return;
    const s = search.settings;
    if (bubble && insideBubble(e)) return;

    if (e.key === 'Escape' && bubble && s.hidePopupOnEsc) { hide(); return; }

    // Tab / Shift+Tab chọn icon, Enter mở (khi bong bóng đang hiện và bạn không đang gõ chữ).
    if (bubble && !isEditable(document.activeElement)) {
      if (e.key === 'Tab') { e.preventDefault(); e.stopPropagation(); moveHighlight(e.shiftKey ? -1 : 1); return; }
      if (e.key === 'Enter' && bubble.index >= 0) {
        e.preventDefault(); e.stopPropagation();
        activate(bubble.items[bubble.index].item, s.shortcutBehaviour);
        return;
      }
    }

    // Phím tắt một phím của từng công cụ.
    if (e.ctrlKey || e.altKey || e.metaKey || e.key.length !== 1) return;
    if (!bubble && !s.useEngineShortcutWithoutPopup) return;
    if (!bubble && (s.autoPopupDisabled || !pageAllowed())) return;
    if (isEditable(document.activeElement) && !bubble) return;
    const engine = C.findByShortcut(search.engines, e.key);
    if (!engine) return;
    if (!bubble && !readSelection()) return;
    e.preventDefault();
    e.stopPropagation();
    activate(engine, s.shortcutBehaviour);
  }), true);

  api.runtime.onMessage.addListener(safe((msg) => {
    if (!msg || typeof msg.type !== 'string') return;
    if (msg.type === 'dhl:cmd:open-popup') {
      const sel = readSelection();
      if (sel) show(sel, { force: true });
    }
  }));

  api.storage.onChanged.addListener(safe((changes, area) => {
    if (area === 'local' && changes.search) loadConfig();
  }));

  loadConfig().catch(() => {});

  // Cho phép kiểm thử (jsdom) gọi trực tiếp; không có tác dụng gì trên trình duyệt thật.
  if (globalThis.__DHL_TEST__) globalThis.__DHL_TEST__.search = { show, hide, readSelection, state: () => bubble, config: () => search };
})();
