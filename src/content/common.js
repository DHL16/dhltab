// Phần dùng chung của các content script (bong bóng, nút 🔎 và popout): nạp cấu hình, icon, sao chép, đọc vùng chọn.
// Là script thường; kết quả gắn vào globalThis.DHL_CONTENT (các content script cùng extension dùng chung một thế giới JS).
(() => {
  'use strict';

  const api = globalThis.browser ?? globalThis.chrome;
  const C = globalThis.DHL_SEARCH;
  if (!api || !api.runtime || !api.runtime.id || !C) return;
  if (globalThis.DHL_CONTENT) return;

  const ctx = {
    api,
    C,
    search: null,   // { settings, engines }
    iconMap: {},    // url icon -> data: URI do phần nền tải sẵn (tránh bị chính sách bảo mật của trang chặn ảnh)
    dead: false,
    isTop: window.top === window,
    popout: null,   // do popout.js gắn vào (chỉ khung chính)
  };
  const subscribers = new Set();
  const cleanups = [];

  // ---------- an toàn khi extension bị cập nhật/gỡ lúc trang vẫn mở ----------
  function shutdown() {
    if (ctx.dead) return;
    ctx.dead = true;
    for (const fn of cleanups.splice(0)) { try { fn(); } catch (e) { /* bỏ qua */ } }
  }
  function safe(fn) {
    return (...args) => {
      if (ctx.dead) return undefined;
      try {
        return fn(...args);
      } catch (err) {
        if (String(err && err.message).includes('Extension context invalidated')) shutdown();
        else console.error('DHLtab search:', err);
        return undefined;
      }
    };
  }
  const onShutdown = (fn) => { cleanups.push(fn); };

  // ---------- cấu hình ----------
  function onConfig(cb) {
    subscribers.add(cb);
    if (ctx.search) cb(ctx.search);
  }

  async function loadIcons(s) {
    const urls = s.engines
      .filter((e) => e.type === 'engine' || e.type === 'group')
      .map((e) => C.iconUrlFor(e, s.settings.searchEngineIconsSource))
      .filter((u) => /^https?:\/\//i.test(u));
    if (urls.length === 0) return;
    const reply = await api.runtime.sendMessage({ type: 'dhl:icons:get', urls });
    if (reply && reply.icons && ctx.search === s) ctx.iconMap = reply.icons;
  }

  async function loadConfig() {
    const stored = (await api.storage.local.get('search')).search;
    const { data } = C.normalizeSearchData(stored ?? C.defaultSearchData());
    ctx.search = { settings: data.settings, engines: data.engines };
    for (const cb of [...subscribers]) safe(cb)(ctx.search);
    loadIcons(ctx.search).catch(() => {});
  }

  // Trạng thái giao diện lưu theo máy (vị trí nút, kích thước popout...). Không đồng bộ qua Gist.
  async function uiGet(key, fallback = null) {
    const k = `ui:${key}`;
    const v = (await api.storage.local.get(k))[k];
    return v === undefined ? fallback : v;
  }
  async function uiSet(key, value) {
    await api.storage.local.set({ [`ui:${key}`]: value });
  }

  /** Sửa cài đặt search ngay từ trang (ví dụ nút “Ẩn nút trên trang này”). Đánh dấu thời điểm sửa để đồng bộ. */
  async function updateSettings(patch) {
    const stored = (await api.storage.local.get('search')).search;
    const { data } = C.normalizeSearchData(stored ?? C.defaultSearchData());
    data.settings = C.normalizeSettings({ ...data.settings, ...patch });
    data.updatedAt = Date.now();
    await api.storage.local.set({ search: data });
  }

  // ---------- trang ----------
  const pageAllowed = () => C.isPageAllowed(location.href, ctx.search.settings);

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
        return { text: ae.value.substring(ae.selectionStart, ae.selectionEnd), editable: true, rect: ae.getBoundingClientRect() };
      }
      return null;
    }
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) return null;
    const text = sel.toString();
    if (!text.trim()) return null;
    return { text, editable: !!(ae && ae.isContentEditable), rect: sel.getRangeAt(0).getBoundingClientRect() };
  }

  // ---------- sao chép ----------
  function legacyCopy(text) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;';
    document.documentElement.append(ta);
    ta.select();
    try { document.execCommand('copy'); } catch (e) { /* không làm gì được */ }
    ta.remove();
  }
  function copyText(text) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).catch(() => legacyCopy(text));
        return;
      }
    } catch (e) { /* thử cách dự phòng */ }
    legacyCopy(text);
  }

  // ---------- icon ----------
  function letterBadge(name) {
    const d = document.createElement('div');
    d.className = 'badge';
    d.textContent = (name || '?').trim().charAt(0).toUpperCase() || '?';
    let h = 0;
    for (const ch of name || '') h = (h * 31 + ch.charCodeAt(0)) % 360;
    d.style.background = `hsl(${h} 55% 45%)`;
    return d;
  }
  function makeIcon(item) {
    const url = item.type === 'special' ? '' : C.iconUrlFor(item, ctx.search.settings.searchEngineIconsSource);
    if (!url) return letterBadge(item.name);
    const img = document.createElement('img');
    img.alt = '';
    img.draggable = false;
    img.referrerPolicy = 'no-referrer';
    img.src = ctx.iconMap[url] || url;
    img.addEventListener('error', () => img.replaceWith(letterBadge(item.name)), { once: true });
    return img;
  }

  // ---------- chạy một công cụ ----------
  /** Gửi yêu cầu tìm cho phần nền (copyToClipboard xử lý ngay tại trang). Trả về true nếu đã xử lý. */
  function runItem(item, text, behaviour) {
    const query = String(text ?? '').trim();
    if (item.type === 'special' && item.specialId === 'copyToClipboard') {
      if (query) copyText(query);
      return true;
    }
    if (!query) return false;
    api.runtime.sendMessage({
      type: 'dhl:search:run',
      itemId: item.id,
      text: query,
      behaviour,
      page: { url: location.href, title: document.title },
    }).catch(() => {});
    return true;
  }

  // ---------- khởi động ----------
  api.storage.onChanged.addListener(safe((changes, area) => {
    if (area === 'local' && changes.search) loadConfig();
  }));

  globalThis.DHL_CONTENT = {
    ctx, api, C, safe, shutdown, onShutdown, onConfig, uiGet, uiSet, updateSettings, pageAllowed,
    isEditable, readSelection, copyText, letterBadge, makeIcon, runItem,
  };
  loadConfig().catch(() => {});
})();
