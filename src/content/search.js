// Bong bóng icon hiện khi bôi đen chữ (giống Swift Selection Search), có thể ghim ở vị trí cố định.
// Là script thường (không import). Cần search-core.js và common.js nạp trước.
(() => {
  'use strict';

  const D = globalThis.DHL_CONTENT;
  if (!D) return;
  const { api, C, ctx, safe } = D;
  // Khung quá nhỏ (quảng cáo, theo dõi) thì không cần bong bóng.
  if (!ctx.isTop && (window.innerWidth < 120 || window.innerHeight < 60)) return;

  const HOST_TAG = 'dhltab-search-bubble';
  let bubble = null;        // { host, root, el, items, input, text, index, always }
  let showTimer = 0;
  let lastMouse = { x: 0, y: 0 };
  let pin = null;           // vị trí ghim {corner, dx, dy}, lưu theo máy

  const settings = () => ctx.search.settings;

  // ---------- giao diện ----------
  function buildCss(s) {
    const themeAuto = s.popupTheme === 'auto';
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
        background: ${s.popupBackgroundColor}; color: #111; border-radius: ${s.popupBorderRadius}px;
        box-shadow: 0 2px 8px rgba(0,0,0,.35), 0 0 0 1px rgba(0,0,0,.15);
        font: 13px/1.3 "Segoe UI", system-ui, sans-serif; user-select: none;
        ${dur ? `animation: pop ${dur}ms ease-out;` : ''}
      }
      ${themeAuto ? `@media (prefers-color-scheme: dark) { .popup { background: #23262d; color: #e8eaee; } .field { background:#15171c; color:#e8eaee; border-color:#3a3f4b; } }` : ''}
      @keyframes pop { from { opacity: 0; transform: scale(.92); } to { opacity: 1; transform: none; } }
      .grip { cursor: grab; text-align: center; line-height: 8px; height: 9px; color: rgba(127,127,127,.9); font-size: 12px; letter-spacing: 2px; touch-action: none; }
      .grip:active { cursor: grabbing; }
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

  const popupItems = () => ctx.search.engines.filter((e) => e.type === 'separator' || e.enabledInPopup);

  function show(selection, { force = false, always = false } = {}) {
    if (!ctx.search) return;
    const s = settings();
    if (bubble && bubble.always && !always) {
      // Bong bóng ghim luôn hiện: chỉ cập nhật chữ.
      if (selection && selection.text) { bubble.text = selection.text.trim(); if (bubble.input) bubble.input.value = bubble.text; }
      return;
    }
    if (!force && !always) {
      if (s.autoPopupDisabled || !s.bubbleEnabled || !D.pageAllowed()) return;
      const n = selection.text.trim().length;
      if (n < s.minSelectedCharacters) return;
      if (s.maxSelectedCharacters > 0 && n > s.maxSelectedCharacters) return;
      if (selection.editable && !s.allowPopupOnEditableFields) return;
    }
    hide(true);

    const host = document.createElement(HOST_TAG);
    const root = host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = buildCss(s);
    const el = document.createElement('div');
    el.className = 'popup';
    root.append(style, el);

    const state = { host, root, el, items: [], input: null, text: (selection.text || '').trim(), index: -1, always };
    const fixed = s.popupLocation === 'fixed';

    if (fixed) {
      const grip = document.createElement('div');
      grip.className = 'grip';
      grip.textContent = '⠿⠿⠿';
      grip.title = 'Kéo để di chuyển bong bóng';
      wireGripDrag(grip, el);
      el.append(grip);
    }

    if (s.showSelectionTextField || always) {
      const input = document.createElement('input');
      input.type = 'text';
      input.className = 'field';
      input.value = state.text;
      input.spellcheck = false;
      input.placeholder = always ? 'Nhập từ khóa…' : '';
      input.addEventListener('input', () => { state.text = input.value; });
      input.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.key === 'Escape' && !state.always) hide();
        if (e.key === 'Enter' && state.items.length) {
          const first = state.items.find((x) => x.item.type === 'engine' || x.item.type === 'group');
          if (first) activate(first.item, s.shortcutBehaviour);
        }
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
      if (s.itemDisplay !== 'names') btn.append(D.makeIcon(item));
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

    // Giữ nguyên vùng chọn khi bấm vào bong bóng (trừ ô nhập chữ và tay nắm kéo).
    el.addEventListener('mousedown', (e) => {
      const keep = e.target === state.input || (e.target.classList && e.target.classList.contains('grip'));
      if (!keep) e.preventDefault();
      e.stopPropagation();
    }, true);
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
    place(el, selection.rect, s);
    if (s.autoCopyToClipboard === 'on-popup' && state.text) D.copyText(state.text);
  }

  const viewport = () => ({
    vw: document.documentElement.clientWidth || window.innerWidth,
    vh: document.documentElement.clientHeight || window.innerHeight,
  });

  function place(el, rect, s) {
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const { vw, vh } = viewport();
    let x;
    let y;
    if (s.popupLocation === 'fixed') {
      ({ x, y } = C.anchorToPoint(pin, { w, h }, vw, vh));
    } else {
      const r = rect && (rect.width || rect.height) ? rect : { left: lastMouse.x, right: lastMouse.x, top: lastMouse.y, bottom: lastMouse.y, width: 0, height: 0 };
      switch (s.popupLocation) {
        case 'cursor': x = lastMouse.x + 8; y = lastMouse.y + 8; break;
        case 'selection-top': x = r.left + r.width / 2 - w / 2; y = r.top - h - 6; break;
        case 'selection-bottom': x = r.left + r.width / 2 - w / 2; y = r.bottom + 6; break;
        default: x = r.right; y = r.bottom + 4; break; // góc dưới bên phải vùng chọn
      }
      x += s.popupOffsetX;
      y -= s.popupOffsetY; // như SSS: độ lệch dọc dương là đẩy lên trên
    }
    x = Math.max(4, Math.min(x, vw - w - 4));
    y = Math.max(4, Math.min(y, vh - h - 4));
    el.style.left = `${Math.round(x)}px`;
    el.style.top = `${Math.round(y)}px`;
  }

  // Kéo bong bóng đã ghim tới vị trí mới rồi nhớ lại (theo góc gần nhất, nên bền khi đổi kích thước cửa sổ).
  function wireGripDrag(grip, el) {
    let drag = null;
    grip.addEventListener('pointerdown', safe((e) => {
      const r = el.getBoundingClientRect();
      drag = { dx: e.clientX - r.left, dy: e.clientY - r.top };
      try { grip.setPointerCapture(e.pointerId); } catch (err) { /* không bắt buộc */ }
      e.preventDefault();
    }));
    grip.addEventListener('pointermove', safe((e) => {
      if (!drag) return;
      const { vw, vh } = viewport();
      const x = Math.max(0, Math.min(e.clientX - drag.dx, vw - el.offsetWidth));
      const y = Math.max(0, Math.min(e.clientY - drag.dy, vh - el.offsetHeight));
      el.style.left = `${Math.round(x)}px`;
      el.style.top = `${Math.round(y)}px`;
    }));
    const end = safe(() => {
      if (!drag) return;
      drag = null;
      const { vw, vh } = viewport();
      const point = { x: parseFloat(el.style.left) || 0, y: parseFloat(el.style.top) || 0 };
      pin = C.pointToAnchor(point, { w: el.offsetWidth, h: el.offsetHeight }, vw, vh);
      D.uiSet('bubblePin', pin).catch(() => {});
    });
    grip.addEventListener('pointerup', end);
    grip.addEventListener('pointercancel', end);
  }

  function hide(force = false) {
    if (!bubble) return;
    if (bubble.always && !force) return;
    bubble.host.remove();
    bubble = null;
  }

  // ---------- hành động ----------
  function currentText() {
    if (bubble) return bubble.text;
    const sel = D.readSelection();
    return sel ? sel.text.trim() : '';
  }

  function activate(item, behaviour) {
    D.runItem(item, currentText(), behaviour);
    if (settings().hidePopupOnSearch) hide();
  }

  // ---------- khi bôi đen chữ: bong bóng và/hoặc popout ----------
  function reactToSelection(sel, { force = false } = {}) {
    const s = settings();
    const mode = force && s.selectionMode === 'none' ? (s.bubbleEnabled ? 'bubble' : 'popout') : s.selectionMode;
    const wantBubble = (mode === 'bubble' || mode === 'both') && s.bubbleEnabled;
    const wantPopout = (mode === 'popout' || mode === 'both') && s.popoutEnabled;
    if (wantBubble) show(sel, { force });
    if (wantPopout) {
      if (ctx.isTop && ctx.popout) ctx.popout.open(sel.text, { fromSelection: true, rect: sel.rect, force });
      else if (!ctx.isTop) api.runtime.sendMessage({ type: 'dhl:popout:forward', text: sel.text }).catch(() => {});
    }
  }

  // ---------- sự kiện ----------
  function scheduleShow(e) {
    clearTimeout(showTimer);
    const s = settings();
    const mode = s.popupOpenBehaviour;
    if (mode === 'shortcut-only' || s.selectionMode === 'none') return;
    if (mode === 'auto-with-key') {
      const held = { ctrl: e.ctrlKey, alt: e.altKey, shift: e.shiftKey }[s.popupOpenKey];
      if (!held) return;
    }
    showTimer = setTimeout(safe(() => {
      const sel = D.readSelection();
      if (!sel) return;
      if (mode === 'middle-click') {
        const m = s.middleMouseSelectionClickMargin;
        const r = sel.rect;
        const near = lastMouse.x >= r.left - m && lastMouse.x <= r.right + m && lastMouse.y >= r.top - m && lastMouse.y <= r.bottom + m;
        if (!near) return;
      }
      if (s.autoPopupDisabled || !D.pageAllowed()) return;
      const n = sel.text.trim().length;
      if (n < s.minSelectedCharacters) return;
      if (s.maxSelectedCharacters > 0 && n > s.maxSelectedCharacters) return;
      if (sel.editable && !s.allowPopupOnEditableFields) return;
      reactToSelection(sel);
    }), s.popupDelay);
  }

  const insideBubble = (e) => !!bubble && e.composedPath().includes(bubble.host);

  function listen(target, type, fn, opts) {
    target.addEventListener(type, fn, opts);
    D.onShutdown(() => target.removeEventListener(type, fn, opts));
  }

  listen(document, 'mouseup', safe((e) => {
    lastMouse = { x: e.clientX, y: e.clientY };
    if (!ctx.search || insideBubble(e)) return;
    if (settings().popupOpenBehaviour === 'middle-click' && e.button !== 1) return;
    if (e.button === 2) return;
    scheduleShow(e);
  }), true);

  listen(document, 'mousedown', safe((e) => {
    lastMouse = { x: e.clientX, y: e.clientY };
    if (bubble && !insideBubble(e)) hide();
  }), true);

  listen(document, 'keyup', safe((e) => {
    if (!ctx.search || bubble || !e.shiftKey) return;
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) return;
    if (settings().popupOpenBehaviour !== 'auto') return;
    scheduleShow(e);
  }), true);

  listen(window, 'scroll', safe(() => {
    if (bubble && settings().hidePopupOnPageScroll) hide();
  }), { capture: true, passive: true });

  listen(document, 'contextmenu', safe((e) => {
    if (bubble && !insideBubble(e) && settings().hidePopupOnRightClick) hide();
  }), true);

  function moveHighlight(delta) {
    if (!bubble || bubble.items.length === 0) return;
    const n = bubble.items.length;
    bubble.index = (bubble.index + delta + n) % n;
    bubble.items.forEach((x, i) => x.btn.classList.toggle('active', i === bubble.index));
  }

  listen(document, 'keydown', safe((e) => {
    if (!ctx.search) return;
    const s = settings();
    if (bubble && insideBubble(e)) return;
    if (ctx.popout && ctx.popout.isOpen() && ctx.popout.owns(e)) return;

    if (e.key === 'Escape' && bubble && s.hidePopupOnEsc) { hide(); return; }

    // Tab / Shift+Tab chọn icon, Enter mở (khi bong bóng đang hiện và bạn không đang gõ chữ).
    if (bubble && !bubble.always && !D.isEditable(document.activeElement)) {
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
    if (!bubble && (s.autoPopupDisabled || !D.pageAllowed())) return;
    if (D.isEditable(document.activeElement) && !bubble) return;
    const engine = C.findByShortcut(ctx.search.engines, e.key);
    if (!engine) return;
    if (!bubble && !D.readSelection()) return;
    if (bubble && bubble.always && !D.readSelection()) return;
    e.preventDefault();
    e.stopPropagation();
    activate(engine, s.shortcutBehaviour);
  }), true);

  api.runtime.onMessage.addListener(safe((msg) => {
    if (!msg || typeof msg.type !== 'string') return;
    if (msg.type === 'dhl:cmd:open-popup') {
      const sel = D.readSelection();
      if (sel) reactToSelection(sel, { force: true });
    }
  }));

  // ---------- cấu hình thay đổi ----------
  function syncAlwaysBubble() {
    const s = settings();
    const want = s.bubbleEnabled && s.bubbleAlwaysVisible && s.popupLocation === 'fixed' && D.pageAllowed();
    if (want && !bubble) show({ text: '', rect: null, editable: false }, { force: true, always: true });
    else if (!want && bubble && bubble.always) hide(true);
  }

  D.onConfig(() => {
    hide(true);
    D.uiGet('bubblePin').then((p) => { pin = p; syncAlwaysBubble(); }).catch(() => syncAlwaysBubble());
  });

  D.onShutdown(() => { clearTimeout(showTimer); hide(true); });

  // Cho phép kiểm thử (jsdom) gọi trực tiếp; không có tác dụng gì trên trình duyệt thật.
  if (globalThis.__DHL_TEST__) globalThis.__DHL_TEST__.search = { show, hide, state: () => bubble };
})();
