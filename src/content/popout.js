// Nút 🔎 nổi và popout tìm kiếm: ô nhập, hàng icon công cụ (gần nút), kết quả tìm trong các tab đang mở (phía xa nút).
// Chỉ chạy ở khung chính của trang. Là script thường (không import). Cần search-core.js và common.js nạp trước.
(() => {
  'use strict';

  const D = globalThis.DHL_CONTENT;
  if (!D) return;
  const { api, C, ctx, safe } = D;
  if (!ctx.isTop) return;

  const HOST_TAG = 'dhltab-search-popout';
  const MIN_W = 300;
  const MIN_H = 190;
  const DRAG_THRESHOLD = 4;

  let host = null;
  let root = null;
  const el = {};            // các phần tử chính: fab, panel, far, near, input, grid, results, divider, resize, close, menu
  let isOpen = false;
  let compact = false;
  let results = [];
  let activeIndex = -1;
  let findSeq = 0;
  let findTimer = 0;
  let floatPos = { global: null, sites: {} };
  let popState = { w: 440, h: 400, nearHeight: null };
  let lastMouse = { x: 0, y: 0 };
  let openAnchor = null;    // vùng neo khi không có nút (ví dụ mở từ vùng chọn)
  let fullscreen = false;

  // Giữ nút khi trang tự xóa phần tử của nó (một số trang dựng lại <html> hoặc dọn phần tử lạ).
  const observer = new MutationObserver(() => {
    if (!ctx.dead && host && !host.isConnected && ctx.search && (fabVisible() || isOpen)) document.documentElement.append(host);
  });

  const settings = () => ctx.search.settings;
  const viewport = () => ({
    vw: document.documentElement.clientWidth || window.innerWidth,
    vh: document.documentElement.clientHeight || window.innerHeight,
  });

  // ---------- dựng giao diện (một lần) ----------
  const CSS = `
    :host { all: initial; }
    * { box-sizing: border-box; }
    .panel, .fab, .menu {
      --bg: #ffffff; --fg: #1d2430; --muted: #5d6677; --line: #d9dce3; --soft: #f1f3f7; --accent: #1c5fc2; --mark: #ffe08a;
      font: 13px/1.35 "Segoe UI", system-ui, sans-serif; color: var(--fg);
    }
    @media (prefers-color-scheme: dark) {
      .panel, .fab, .menu { --bg: #1d2027; --fg: #e8eaee; --muted: #9aa3b2; --line: #2e323c; --soft: #262a33; --accent: #7db4ff; --mark: #6b5a1d; }
    }
    .fab { position: fixed; z-index: 2147483647; border: 0; border-radius: 50%; padding: 0; cursor: pointer; display: flex; align-items: center; justify-content: center;
      background: #ffb02e; color: #1a1305; box-shadow: 0 2px 8px rgba(0,0,0,.35); touch-action: none; transition: opacity .12s; }
    .fab:hover, .fab.dragging, .fab.open { opacity: 1 !important; }
    .fab svg { width: 56%; height: 56%; pointer-events: none; }
    .panel { position: fixed; z-index: 2147483646; display: none; background: var(--bg); border: 1px solid var(--line); border-radius: 10px;
      box-shadow: 0 8px 28px rgba(0,0,0,.38); overflow: hidden; flex-direction: column; }
    .panel.open { display: flex; }
    .inner { flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; }
    .panel.down .inner { flex-direction: column-reverse; }
    .far { flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; }
    .chips { display: flex; gap: 6px; padding: 8px 40px 6px 10px; align-items: center; flex: none; }
    .chip { border: 1px solid var(--line); background: transparent; color: var(--muted); border-radius: 999px; padding: 1px 10px; font: inherit; }
    .chip.on { background: var(--accent); border-color: var(--accent); color: #fff; }
    .chip[disabled] { opacity: .5; }
    .count { margin-left: auto; color: var(--muted); font-size: 12px; }
    .results { flex: 1 1 auto; min-height: 0; overflow-y: auto; margin: 0; padding: 0 6px 6px; list-style: none; }
    .row { display: grid; grid-template-columns: 20px 1fr; gap: 0 8px; padding: 5px 6px; border-radius: 6px; cursor: pointer; }
    .row:hover, .row.active { background: var(--soft); }
    .row.active { outline: 1px solid var(--accent); outline-offset: -1px; }
    .fav { width: 18px; height: 18px; border-radius: 3px; grid-row: span 2; align-self: center; object-fit: contain; }
    .fav.badge { display: flex; align-items: center; justify-content: center; color: #fff; font-size: 11px; font-weight: 600; }
    .t, .u { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .u { color: var(--muted); font-size: 12px; }
    .t.dim { opacity: .6; }
    mark { background: var(--mark); color: inherit; border-radius: 2px; }
    .empty { color: var(--muted); padding: 10px; }
    .divider { flex: none; height: 7px; cursor: row-resize; display: flex; align-items: center; justify-content: center; touch-action: none; }
    .divider::before { content: ""; width: 36px; height: 3px; border-radius: 2px; background: var(--line); }
    .near { flex: 0 0 auto; max-height: 70%; overflow: auto; padding: 6px 8px 8px; background: var(--bg); }
    .field { width: 100%; padding: 6px 9px; font: inherit; color: var(--fg); background: var(--soft); border: 1px solid var(--line); border-radius: 6px; }
    .field:focus { outline: 2px solid var(--accent); outline-offset: -1px; }
    .grid { display: flex; flex-wrap: wrap; gap: 2px; margin-top: 6px; }
    .item { display: flex; align-items: center; gap: 5px; border: 0; background: transparent; color: inherit; font: inherit; border-radius: 6px; padding: 3px; cursor: pointer; }
    .item:hover, .item.active { background: var(--soft); outline: 1px solid var(--line); }
    .item img, .item .badge { width: var(--isize); height: var(--isize); object-fit: contain; border-radius: 4px; flex: none; }
    .badge { display: flex; align-items: center; justify-content: center; color: #fff; font-weight: 600; font-size: 12px; }
    .sep { width: 1px; height: var(--isize); background: var(--line); margin: 0 4px; }
    .iconbtn { position: absolute; top: 4px; border: 0; background: transparent; color: var(--muted); border-radius: 6px; width: 26px; height: 26px; font: inherit; font-size: 15px; cursor: pointer; z-index: 2; }
    .iconbtn:hover { background: var(--soft); color: var(--fg); }
    .close { right: 6px; }
    .compactbtn { right: 34px; }
    .resize { position: absolute; width: 16px; height: 16px; z-index: 3; touch-action: none; }
    .resize.tl { top: 0; left: 0; cursor: nwse-resize; } .resize.tr { top: 0; right: 0; cursor: nesw-resize; }
    .resize.bl { bottom: 0; left: 0; cursor: nesw-resize; } .resize.br { bottom: 0; right: 0; cursor: nwse-resize; }
    .resize::after { content: ""; position: absolute; inset: 3px; border: 0 solid var(--muted); opacity: .6; }
    .resize.tl::after { border-top-width: 2px; border-left-width: 2px; } .resize.tr::after { border-top-width: 2px; border-right-width: 2px; }
    .resize.bl::after { border-bottom-width: 2px; border-left-width: 2px; } .resize.br::after { border-bottom-width: 2px; border-right-width: 2px; }
    .panel.compact .far, .panel.compact .divider, .panel.compact .grid, .panel.compact .resize { display: none; }
    .menu { position: fixed; z-index: 2147483647; min-width: 230px; padding: 4px; background: var(--bg); border: 1px solid var(--line); border-radius: 8px; box-shadow: 0 6px 22px rgba(0,0,0,.4); }
    .menu button { display: block; width: 100%; text-align: left; border: 0; background: transparent; color: inherit; font: inherit; padding: 6px 10px; border-radius: 5px; cursor: pointer; }
    .menu button:hover { background: var(--soft); }
    .menu .note { color: var(--muted); font-size: 12px; padding: 4px 10px 6px; }
  `;

  function svgSearch() {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2.6');
    svg.setAttribute('stroke-linecap', 'round');
    const c = document.createElementNS(ns, 'circle');
    c.setAttribute('cx', '10.5'); c.setAttribute('cy', '10.5'); c.setAttribute('r', '6.5');
    const l = document.createElementNS(ns, 'path');
    l.setAttribute('d', 'M15.5 15.5L21 21');
    svg.append(c, l);
    return svg;
  }

  const make = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };

  function ensureHost() {
    if (host && host.isConnected) return;
    if (!host) {
      host = document.createElement(HOST_TAG);
      root = host.attachShadow({ mode: 'open' });
      root.append(make('style', { textContent: CSS }));

      el.fab = make('button', { type: 'button', className: 'fab', title: 'Tìm kiếm (DHLtab)', tabIndex: -1 }, svgSearch());
      el.panel = make('div', { className: 'panel', role: 'dialog' });
      el.panel.setAttribute('aria-label', 'Tìm kiếm DHLtab');
      el.close = make('button', { type: 'button', className: 'iconbtn close', textContent: '✕', title: 'Đóng' });
      el.compactBtn = make('button', { type: 'button', className: 'iconbtn compactbtn', textContent: '▾', title: 'Mở rộng / thu gọn' });
      el.inner = make('div', { className: 'inner' });
      el.far = make('div', { className: 'far' });
      el.chips = make('div', { className: 'chips' });
      el.results = make('ul', { className: 'results' });
      el.far.append(el.chips, el.results);
      el.divider = make('div', { className: 'divider', title: 'Kéo để đổi tỷ lệ hai phần' });
      el.near = make('div', { className: 'near' });
      el.input = make('input', { type: 'text', className: 'field', placeholder: 'Nhập từ khóa…', spellcheck: false });
      el.grid = make('div', { className: 'grid' });
      el.near.append(el.input, el.grid);
      el.inner.append(el.far, el.divider, el.near);
      el.resize = make('div', { className: 'resize' });
      el.panel.append(el.inner, el.compactBtn, el.close, el.resize);
      root.append(el.fab, el.panel);
      wireEvents();
    }
    document.documentElement.append(host);
    observer.observe(document.documentElement, { childList: true });
  }

  // ---------- nút nổi ----------
  const fabSize = () => settings().floatButtonSize;
  const hostName = () => location.host;

  function currentAnchor() {
    return floatPos.sites[hostName()] || floatPos.global || { corner: 'br', dx: 20, dy: 80 };
  }

  function fabVisible() {
    if (!ctx.search) return false;
    const s = settings();
    if (!s.popoutEnabled || !s.floatButtonEnabled) return false;
    if (fullscreen && s.floatButtonHideInFullscreen) return false;
    return C.isFloatButtonAllowed(location.href, s);
  }

  function layoutFab() {
    if (!host) return;
    const s = settings();
    const size = s.floatButtonSize;
    const visible = fabVisible();
    el.fab.style.display = visible ? 'flex' : 'none';
    if (!visible) return;
    const { vw, vh } = viewport();
    const p = C.anchorToPoint(currentAnchor(), { w: size, h: size }, vw, vh);
    Object.assign(el.fab.style, { width: `${size}px`, height: `${size}px`, left: `${Math.round(p.x)}px`, top: `${Math.round(p.y)}px`, opacity: String(s.floatButtonOpacity / 100) });
  }

  function fabRect() {
    const r = el.fab.getBoundingClientRect();
    return r.width ? r : null;
  }

  function saveFloat() {
    D.uiSet('float', floatPos).catch(() => {});
  }

  let fabDrag = null;
  function wireFab() {
    el.fab.addEventListener('pointerdown', safe((e) => {
      if (e.button !== 0) return;
      const r = el.fab.getBoundingClientRect();
      fabDrag = { sx: e.clientX, sy: e.clientY, ox: e.clientX - r.left, oy: e.clientY - r.top, moved: false };
      try { el.fab.setPointerCapture(e.pointerId); } catch (err) { /* không bắt buộc */ }
    }));
    el.fab.addEventListener('pointermove', safe((e) => {
      if (!fabDrag) return;
      if (!fabDrag.moved && Math.hypot(e.clientX - fabDrag.sx, e.clientY - fabDrag.sy) < DRAG_THRESHOLD) return;
      fabDrag.moved = true;
      el.fab.classList.add('dragging');
      const size = fabSize();
      const { vw, vh } = viewport();
      const x = Math.max(0, Math.min(e.clientX - fabDrag.ox, vw - size));
      const y = Math.max(0, Math.min(e.clientY - fabDrag.oy, vh - size));
      el.fab.style.left = `${Math.round(x)}px`;
      el.fab.style.top = `${Math.round(y)}px`;
      if (isOpen) layoutPanel();
    }));
    const end = safe(() => {
      if (!fabDrag) return;
      const wasMoved = fabDrag.moved;
      fabDrag = null;
      el.fab.classList.remove('dragging');
      if (!wasMoved) { toggle(); return; }
      const size = fabSize();
      const { vw, vh } = viewport();
      const anchor = C.pointToAnchor({ x: parseFloat(el.fab.style.left) || 0, y: parseFloat(el.fab.style.top) || 0 }, { w: size, h: size }, vw, vh, { snap: settings().floatButtonSnapToEdge });
      if (floatPos.sites[hostName()]) floatPos.sites[hostName()] = anchor; else floatPos.global = anchor;
      saveFloat();
      layoutFab();
      if (isOpen) layoutPanel();
    });
    el.fab.addEventListener('pointerup', end);
    el.fab.addEventListener('pointercancel', () => { fabDrag = null; el.fab.classList.remove('dragging'); });
    el.fab.addEventListener('contextmenu', safe((e) => { e.preventDefault(); e.stopPropagation(); showFabMenu(e.clientX, e.clientY); }));
  }

  function closeMenu() {
    if (el.menu) { el.menu.remove(); el.menu = null; }
  }

  function showFabMenu(x, y) {
    closeMenu();
    const s = settings();
    const own = !!floatPos.sites[hostName()];
    const menu = make('div', { className: 'menu', role: 'menu' });
    const add = (label, fn) => {
      const b = make('button', { type: 'button', textContent: label });
      b.addEventListener('click', safe(() => { closeMenu(); fn(); }));
      menu.append(b);
    };
    add('Ẩn nút trên trang này', () => {
      const line = `${location.host}/*`;
      if (s.floatButtonSiteMode === 'hide') {
        const lines = s.floatButtonSiteList.split(/\r?\n/);
        if (!lines.includes(line)) lines.push(line);
        D.updateSettings({ floatButtonSiteList: lines.filter(Boolean).join('\n') });
      } else {
        D.updateSettings({ floatButtonSiteList: s.floatButtonSiteList.split(/\r?\n/).filter((l) => l.trim() !== line).join('\n') });
      }
    });
    add('Ẩn nút trên mọi trang', () => D.updateSettings({ floatButtonEnabled: false }));
    add(own ? 'Dùng vị trí chung cho trang này' : 'Dùng vị trí riêng cho trang này', () => {
      if (own) delete floatPos.sites[hostName()]; else floatPos.sites[hostName()] = { ...currentAnchor() };
      saveFloat();
      layoutFab();
    });
    add('Mở cài đặt…', () => api.runtime.sendMessage({ type: 'dhl:options:open' }).catch(() => {}));
    menu.append(make('div', { className: 'note', textContent: 'Bật lại nút trong cài đặt hoặc bằng phím tắt “Hiện/ẩn nút 🔎”.' }));
    root.append(menu);
    const { vw, vh } = viewport();
    menu.style.left = `${Math.max(4, Math.min(x, vw - 250))}px`;
    menu.style.top = `${Math.max(4, Math.min(y, vh - 190))}px`;
    el.menu = menu;
  }

  // ---------- popout ----------
  function anchorRect() {
    const r = fabVisible() ? fabRect() : null;
    if (r) return r;
    if (openAnchor && (openAnchor.width || openAnchor.height)) return openAnchor;
    return { left: lastMouse.x, right: lastMouse.x, top: lastMouse.y, bottom: lastMouse.y, width: 0, height: 0 };
  }

  function layoutPanel() {
    const { vw, vh } = viewport();
    const a = anchorRect();
    const cx = (a.left + a.right) / 2;
    const cy = (a.top + a.bottom) / 2;
    const openLeft = cx > vw / 2;
    const openUp = cy > vh / 2;
    const w = Math.max(MIN_W, Math.min(popState.w, vw - 16));
    const h = compact ? 0 : Math.max(MIN_H, Math.min(popState.h, vh - 16));
    const gap = 8;
    let left = openLeft ? a.right - w : a.left;
    let top = openUp ? a.top - h - gap : a.bottom + gap;
    left = Math.max(8, Math.min(left, vw - w - 8));
    if (!compact) top = Math.max(8, Math.min(top, vh - h - 8));
    Object.assign(el.panel.style, { width: `${w}px`, left: `${Math.round(left)}px` });
    if (compact) {
      el.panel.style.height = 'auto';
      el.panel.style.top = `${Math.round(Math.max(8, Math.min(openUp ? a.top - 70 - gap : a.bottom + gap, vh - 80)))}px`;
    } else {
      Object.assign(el.panel.style, { height: `${h}px`, top: `${Math.round(top)}px` });
    }
    el.panel.classList.toggle('up', openUp);
    el.panel.classList.toggle('down', !openUp);
    el.panel.classList.toggle('compact', compact);
    el.resize.className = `resize ${openUp ? 't' : 'b'}${openLeft ? 'l' : 'r'}`;
    el.panel.dataset.dir = `${openUp ? 'up' : 'down'}-${openLeft ? 'left' : 'right'}`;
    if (popState.nearHeight && !compact) el.near.style.height = `${Math.max(70, Math.min(popState.nearHeight, h - 90))}px`;
    else el.near.style.height = '';
    el.compactBtn.textContent = compact ? '▸' : '▾';
  }

  function renderEngines() {
    const s = settings();
    el.panel.style.setProperty('--isize', `${Math.max(20, Math.min(s.popupItemSize, 40))}px`);
    el.grid.replaceChildren();
    for (const item of ctx.search.engines.filter((e) => e.type === 'separator' || e.enabledInPopup)) {
      if (item.type === 'separator') { el.grid.append(make('div', { className: 'sep' })); continue; }
      const btn = make('button', { type: 'button', className: 'item', title: item.shortcut ? `${item.name}  (${modLabel()}+${item.shortcut})` : item.name });
      btn.dataset.id = item.id;
      btn.append(D.makeIcon(item));
      if (s.itemDisplay !== 'icons') btn.append(make('span', { textContent: item.name }));
      el.grid.append(btn);
    }
  }

  const modLabel = () => ({ alt: 'Alt', ctrl: 'Ctrl', shift: 'Shift' }[settings().popoutShortcutModifier]);

  function renderChips(count) {
    el.chips.replaceChildren(
      make('button', { type: 'button', className: 'chip on', textContent: 'Đang mở' }),
      make('button', { type: 'button', className: 'chip', textContent: 'Web đã lưu', disabled: true, title: 'Có sau khi làm xong phần lưu tab (giai đoạn 1)' }),
      make('button', { type: 'button', className: 'chip', textContent: 'Bookmark', disabled: true, title: 'Có sau khi làm xong phần bookmark (giai đoạn 3)' }),
      make('span', { className: 'count', textContent: count == null ? '' : `${count} kết quả` }),
    );
  }

  function highlight(text, tokens) {
    const frag = document.createDocumentFragment();
    if (!tokens.length) { frag.append(text); return frag; }
    const lower = text.toLowerCase();
    const spans = [];
    for (const tok of tokens) {
      let from = 0;
      for (;;) {
        const i = lower.indexOf(tok, from);
        if (i < 0) break;
        spans.push([i, i + tok.length]);
        from = i + tok.length;
      }
    }
    spans.sort((a, b) => a[0] - b[0]);
    const merged = [];
    for (const sp of spans) {
      const last = merged[merged.length - 1];
      if (last && sp[0] <= last[1]) last[1] = Math.max(last[1], sp[1]); else merged.push([...sp]);
    }
    let pos = 0;
    for (const [a, b] of merged) {
      if (a > pos) frag.append(text.slice(pos, a));
      frag.append(make('mark', { textContent: text.slice(a, b) }));
      pos = b;
    }
    if (pos < text.length) frag.append(text.slice(pos));
    return frag;
  }

  function favNode(r) {
    if (r.favIconUrl && /^(https?:|data:image\/)/i.test(r.favIconUrl)) {
      const img = make('img', { className: 'fav', alt: '', referrerPolicy: 'no-referrer', src: r.favIconUrl });
      img.addEventListener('error', () => img.replaceWith(badgeFor(r)), { once: true });
      return img;
    }
    return badgeFor(r);
  }
  function badgeFor(r) {
    const b = D.letterBadge((r.title || r.url || '?'));
    b.className = 'fav badge';
    return b;
  }

  function renderResults(query) {
    const tokens = String(query).toLowerCase().split(/\s+/).filter(Boolean);
    renderChips(results.length);
    el.results.replaceChildren();
    if (results.length === 0) {
      el.results.append(make('li', { className: 'empty', textContent: tokens.length ? 'Không có tab nào khớp.' : 'Không có tab nào.' }));
      return;
    }
    results.forEach((r, i) => {
      const li = make('li', { className: `row${i === activeIndex ? ' active' : ''}`, title: r.title });
      li.dataset.index = String(i);
      const t = make('div', { className: `t${r.discarded ? ' dim' : ''}` });
      t.append(highlight(r.title || r.url, tokens));
      const u = make('div', { className: 'u' });
      u.append(highlight(r.url, tokens));
      li.append(favNode(r), t, u);
      el.results.append(li);
    });
  }

  function refreshResults(immediate = false) {
    clearTimeout(findTimer);
    const run = safe(async () => {
      const query = el.input.value.trim();
      const seq = ++findSeq;
      const reply = await api.runtime.sendMessage({ type: 'dhl:find', query, limit: settings().popoutResultsMax });
      if (seq !== findSeq || !isOpen) return;
      results = reply && Array.isArray(reply.results) ? reply.results : [];
      activeIndex = query && results.length ? 0 : -1;
      renderResults(query);
    });
    if (immediate) run(); else findTimer = setTimeout(run, 120);
  }

  function setActive(i) {
    if (!results.length) return;
    activeIndex = (i + results.length) % results.length;
    [...el.results.children].forEach((li, idx) => li.classList.toggle('active', idx === activeIndex));
    const li = el.results.children[activeIndex];
    if (li && li.scrollIntoView) li.scrollIntoView({ block: 'nearest' });
  }

  function openResult(i) {
    const r = results[i];
    if (!r) return;
    api.runtime.sendMessage({ type: 'dhl:tab:focus', tabId: r.tabId, windowId: r.windowId }).catch(() => {});
    close();
  }

  function runEngine(item, behaviour) {
    D.runItem(item, el.input.value, behaviour);
    el.input.focus({ preventScroll: true });   // popout giữ focus để bấm tiếp công cụ khác
  }

  function firstEngine() {
    return ctx.search.engines.find((e) => (e.type === 'engine' || e.type === 'group') && e.enabledInPopup) || null;
  }

  // ---------- mở / đóng ----------
  function open(text, opts = {}) {
    if (!ctx.search || !ctx.search.settings.popoutEnabled) return;
    const s = settings();
    if (opts.fromSelection && !opts.force && (s.autoPopupDisabled || !D.pageAllowed())) return;
    ensureHost();
    layoutFab();
    openAnchor = opts.rect || null;
    compact = !!(opts.fromSelection && !opts.force && s.popoutOnSelection === 'compact');
    renderEngines();
    let initial = typeof text === 'string' ? text.trim() : '';
    if (!initial && s.popoutPrefillSelection && !opts.fromSelection) {
      const sel = D.readSelection();
      if (sel) initial = sel.text.trim();
    }
    if (!isOpen || initial) el.input.value = initial;
    isOpen = true;
    el.panel.classList.add('open');
    el.fab.classList.add('open');
    layoutPanel();
    refreshResults(true);
    el.input.focus({ preventScroll: true });
    if (initial) el.input.select();
  }

  function close() {
    if (!isOpen) return;
    isOpen = false;
    clearTimeout(findTimer);
    findSeq += 1;
    closeMenu();
    if (host) { el.panel.classList.remove('open'); el.fab.classList.remove('open'); }
  }

  function toggle() {
    if (isOpen) close(); else open('', { force: true });
  }

  const owns = (e) => !!host && e.composedPath().includes(host);

  // ---------- sự kiện của popout ----------
  function wireEvents() {
    wireFab();
    el.close.addEventListener('click', safe(close));
    el.compactBtn.addEventListener('click', safe(() => { compact = !compact; layoutPanel(); if (!compact) refreshResults(true); el.input.focus({ preventScroll: true }); }));
    el.input.addEventListener('input', safe(() => refreshResults()));

    el.results.addEventListener('click', safe((e) => {
      const li = e.target.closest ? e.target.closest('.row') : null;
      if (li) openResult(Number(li.dataset.index));
    }));

    const itemClick = (e) => {
      const btn = e.target.closest ? e.target.closest('.item') : null;
      if (!btn) return;
      const item = ctx.search.engines.find((x) => x.id === btn.dataset.id);
      if (!item) return;
      const s = settings();
      const behaviour = e.button === 1 ? s.mouseMiddleButtonBehaviour : e.button === 2 ? s.mouseRightButtonBehaviour : s.popoutBehaviour;
      runEngine(item, behaviour);
    };
    el.grid.addEventListener('mouseup', safe(itemClick));
    el.grid.addEventListener('mousedown', (e) => e.preventDefault());   // giữ focus ở ô nhập
    el.grid.addEventListener('contextmenu', (e) => e.preventDefault());

    // Bàn phím: chặn mọi phím lọt ra trang, rồi xử lý riêng.
    el.panel.addEventListener('keydown', safe((e) => {
      e.stopPropagation();
      const s = settings();
      if (e.key === 'Escape') { if (s.popoutCloseOnEsc) { e.preventDefault(); close(); } return; }
      if (e.key === 'ArrowDown') { e.preventDefault(); setActive(activeIndex + 1); return; }
      if (e.key === 'ArrowUp') { e.preventDefault(); setActive(activeIndex - 1); return; }
      if (e.key === 'Enter') {
        e.preventDefault();
        if (e.ctrlKey || e.metaKey) {
          const first = firstEngine();
          if (first) runEngine(first, s.popoutBehaviour);
        } else if (activeIndex >= 0) {
          openResult(activeIndex);
        }
        return;
      }
      const mod = { alt: e.altKey, ctrl: e.ctrlKey, shift: e.shiftKey }[s.popoutShortcutModifier];
      const others = { alt: e.altKey, ctrl: e.ctrlKey, shift: e.shiftKey };
      others[s.popoutShortcutModifier] = false;
      if (mod && !others.alt && !others.ctrl && !others.shift) {
        const k = e.code && /^Key[A-Z]$/.test(e.code) ? e.code.slice(3) : e.code && /^Digit\d$/.test(e.code) ? e.code.slice(5) : e.key;
        const item = C.findByShortcut(ctx.search.engines, k);
        if (item) { e.preventDefault(); runEngine(item, s.popoutBehaviour); }
      }
    }));
    for (const type of ['keyup', 'keypress']) el.panel.addEventListener(type, (e) => e.stopPropagation());

    // Kéo đường ngăn để đổi tỷ lệ hai phần.
    let dividerDrag = false;
    el.divider.addEventListener('pointerdown', safe((e) => { dividerDrag = true; try { el.divider.setPointerCapture(e.pointerId); } catch (err) { /* không bắt buộc */ } e.preventDefault(); }));
    el.divider.addEventListener('pointermove', safe((e) => {
      if (!dividerDrag) return;
      const r = el.panel.getBoundingClientRect();
      const up = el.panel.classList.contains('up');
      const raw = up ? r.bottom - e.clientY : e.clientY - r.top;
      popState.nearHeight = Math.max(70, Math.min(raw, r.height - 90));
      el.near.style.height = `${Math.round(popState.nearHeight)}px`;
    }));
    const endDivider = safe(() => { if (dividerDrag) { dividerDrag = false; D.uiSet('popout', popState).catch(() => {}); } });
    el.divider.addEventListener('pointerup', endDivider);
    el.divider.addEventListener('pointercancel', endDivider);

    // Kéo góc để đổi kích thước (góc xa nút, nên cạnh gần nút đứng yên).
    let resizeDrag = false;
    el.resize.addEventListener('pointerdown', safe((e) => { resizeDrag = true; try { el.resize.setPointerCapture(e.pointerId); } catch (err) { /* không bắt buộc */ } e.preventDefault(); }));
    el.resize.addEventListener('pointermove', safe((e) => {
      if (!resizeDrag) return;
      const { vw, vh } = viewport();
      const r = el.panel.getBoundingClientRect();
      const [vert, horiz] = el.panel.dataset.dir.split('-');
      const fixedX = horiz === 'left' ? r.right : r.left;
      const fixedY = vert === 'up' ? r.bottom : r.top;
      popState.w = Math.max(MIN_W, Math.min(Math.abs(e.clientX - fixedX), vw - 16));
      popState.h = Math.max(MIN_H, Math.min(Math.abs(e.clientY - fixedY), vh - 16));
      layoutPanel();
    }));
    const endResize = safe(() => { if (resizeDrag) { resizeDrag = false; D.uiSet('popout', popState).catch(() => {}); } });
    el.resize.addEventListener('pointerup', endResize);
    el.resize.addEventListener('pointercancel', endResize);
  }

  // ---------- sự kiện toàn trang ----------
  function listen(target, type, fn, opts) {
    target.addEventListener(type, fn, opts);
    D.onShutdown(() => target.removeEventListener(type, fn, opts));
  }

  listen(document, 'mousemove', (e) => { lastMouse = { x: e.clientX, y: e.clientY }; }, { capture: true, passive: true });
  listen(document, 'mousedown', safe((e) => {
    lastMouse = { x: e.clientX, y: e.clientY };
    if (el.menu && !owns(e)) closeMenu();
    if (isOpen && settings().popoutCloseOnOutsideClick && !owns(e)) close();
  }), true);
  listen(window, 'resize', safe(() => { layoutFab(); if (isOpen) layoutPanel(); }));
  listen(document, 'fullscreenchange', safe(() => { fullscreen = !!document.fullscreenElement; layoutFab(); if (fullscreen && fabVisible() === false && isOpen && settings().floatButtonHideInFullscreen) close(); }));

  api.runtime.onMessage.addListener(safe((msg) => {
    if (!msg || typeof msg.type !== 'string') return;
    if (msg.type === 'dhl:cmd:open-popout') open('', { force: true });
    if (msg.type === 'dhl:popout:open') open(msg.text, { fromSelection: !!msg.fromSelection });
  }));

  observer.observe(document, { childList: true, subtree: false });
  D.onShutdown(() => { observer.disconnect(); close(); if (host) host.remove(); });

  // ---------- cấu hình ----------
  async function loadUiState() {
    const f = await D.uiGet('float');
    if (f && typeof f === 'object') floatPos = { global: f.global || null, sites: f.sites && typeof f.sites === 'object' ? f.sites : {} };
    const p = await D.uiGet('popout');
    if (p && typeof p === 'object') popState = { ...popState, ...p };
  }

  D.onConfig(() => {
    loadUiState().catch(() => {}).then(() => {
      const s = settings();
      if (s.popoutEnabled && (s.floatButtonEnabled || isOpen)) { ensureHost(); layoutFab(); if (isOpen) { renderEngines(); layoutPanel(); } }
      else if (host) { layoutFab(); if (!s.popoutEnabled) close(); }
    });
  });

  ctx.popout = { open, close, isOpen: () => isOpen, owns, toggle, state: () => ({ compact, popState, floatPos }) };
})();
