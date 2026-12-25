// Phần dùng chung của công cụ search: mô hình dữ liệu, giá trị mặc định, kiểm tra hợp lệ,
// dựng URL, danh sách chặn website.
//
// Viết dạng SCRIPT THƯỜNG (không dùng import/export) vì content script của extension không
// nạp được ES module. Kết quả gắn vào globalThis.DHL_SEARCH. Các file ES module khác chỉ cần
// `import './search-core.js'` rồi đọc globalThis.DHL_SEARCH.
(function (root) {
  'use strict';

  const BEHAVIORS = ['this-tab', 'new-tab', 'new-bg-tab', 'new-bg-tab-next', 'new-window'];
  const ENGINE_TYPES = ['engine', 'group', 'separator', 'special'];
  const SPECIAL_IDS = ['copyToClipboard', 'openAsLink'];
  const MAX_GROUP_TABS = 15;
  const MAX_ICON_LENGTH = 150000;

  // Mỗi cài đặt: kiểu, giá trị mặc định và giới hạn. Dùng cho kiểm tra hợp lệ và để trang cài đặt tự dựng form.
  const SETTINGS_SPEC = {
    // Hành vi popup
    popupOpenBehaviour: { type: 'enum', values: ['auto', 'auto-with-key', 'middle-click', 'shortcut-only'], def: 'auto' },
    popupOpenKey: { type: 'enum', values: ['ctrl', 'alt', 'shift'], def: 'ctrl' },
    minSelectedCharacters: { type: 'int', min: 0, max: 10000, def: 0 },
    maxSelectedCharacters: { type: 'int', min: 0, max: 100000, def: 1000 },
    popupDelay: { type: 'int', min: 0, max: 5000, def: 0 },
    popupLocation: { type: 'enum', values: ['selection-bottom-right', 'selection-top', 'selection-bottom', 'cursor', 'fixed'], def: 'selection-bottom-right' },
    popupOffsetX: { type: 'int', min: -2000, max: 2000, def: 0 },
    popupOffsetY: { type: 'int', min: -2000, max: 2000, def: 0 },
    mouseLeftButtonBehaviour: { type: 'enum', values: BEHAVIORS, def: 'new-tab' },
    mouseMiddleButtonBehaviour: { type: 'enum', values: BEHAVIORS, def: 'new-bg-tab-next' },
    mouseRightButtonBehaviour: { type: 'enum', values: BEHAVIORS, def: 'new-bg-tab' },
    shortcutBehaviour: { type: 'enum', values: BEHAVIORS, def: 'new-tab' },
    allowPopupOnEditableFields: { type: 'bool', def: true },
    hidePopupOnPageScroll: { type: 'bool', def: false },
    hidePopupOnRightClick: { type: 'bool', def: false },
    hidePopupOnSearch: { type: 'bool', def: false },
    hidePopupOnEsc: { type: 'bool', def: true },
    useEngineShortcutWithoutPopup: { type: 'bool', def: true },
    popupAnimationDuration: { type: 'int', min: 0, max: 2000, def: 0 },
    autoCopyToClipboard: { type: 'enum', values: ['off', 'on-popup'], def: 'off' },
    websiteBlocklist: { type: 'string', max: 20000, def: '' },
    blocklistMode: { type: 'enum', values: ['block', 'allow'], def: 'block' },
    middleMouseSelectionClickMargin: { type: 'int', min: 0, max: 200, def: 14 },
    autoPopupDisabled: { type: 'bool', def: false },
    // Giao diện popup
    showSelectionTextField: { type: 'bool', def: true },
    selectionTextFieldLocation: { type: 'enum', values: ['top', 'bottom'], def: 'top' },
    useSingleRow: { type: 'bool', def: false },
    nPopupIconsPerRow: { type: 'int', min: 1, max: 100, def: 14 },
    iconAlignmentInGrid: { type: 'enum', values: ['left', 'middle', 'right'], def: 'middle' },
    popupItemSize: { type: 'int', min: 8, max: 128, def: 24 },
    popupSeparatorWidth: { type: 'int', min: 0, max: 300, def: 50 },
    popupItemPadding: { type: 'int', min: 0, max: 30, def: 1 },
    popupItemVerticalPadding: { type: 'int', min: 0, max: 30, def: 1 },
    popupItemHoverBehaviour: { type: 'enum', values: ['nothing', 'highlight', 'highlight-and-move', 'move'], def: 'highlight-and-move' },
    popupItemBorderRadius: { type: 'int', min: 0, max: 64, def: 0 },
    popupBackgroundColor: { type: 'color', def: '#FFFFFF' },
    popupHighlightColor: { type: 'color', def: '#3399FF' },
    popupPaddingX: { type: 'int', min: 0, max: 40, def: 3 },
    popupPaddingY: { type: 'int', min: 0, max: 40, def: 1 },
    popupBorderRadius: { type: 'int', min: 0, max: 40, def: 4 },
    itemDisplay: { type: 'enum', values: ['icons', 'icons-names', 'names'], def: 'icons' },
    popupTheme: { type: 'enum', values: ['custom', 'auto'], def: 'custom' },
    useCustomPopupCSS: { type: 'bool', def: false },
    customPopupCSS: { type: 'string', max: 20000, def: '' },
    bubbleAlwaysVisible: { type: 'bool', def: false },
    // Ba thành phần và khi bôi đen chữ (S2)
    bubbleEnabled: { type: 'bool', def: true },
    popoutEnabled: { type: 'bool', def: true },
    floatButtonEnabled: { type: 'bool', def: true },
    selectionMode: { type: 'enum', values: ['bubble', 'popout', 'both', 'none'], def: 'bubble' },
    popoutOnSelection: { type: 'enum', values: ['full', 'compact'], def: 'full' },
    // Popout
    popoutBehaviour: { type: 'enum', values: BEHAVIORS, def: 'new-bg-tab-next' },
    popoutShortcutModifier: { type: 'enum', values: ['alt', 'ctrl', 'shift'], def: 'alt' },
    popoutCloseOnOutsideClick: { type: 'bool', def: true },
    popoutCloseOnEsc: { type: 'bool', def: true },
    popoutPrefillSelection: { type: 'bool', def: true },
    popoutResultsMax: { type: 'int', min: 5, max: 200, def: 50 },
    // Nút 🔎 nổi
    floatButtonSize: { type: 'int', min: 20, max: 80, def: 36 },
    floatButtonOpacity: { type: 'int', min: 10, max: 100, def: 70 },
    floatButtonHideInFullscreen: { type: 'bool', def: true },
    floatButtonSnapToEdge: { type: 'bool', def: true },
    floatButtonSiteMode: { type: 'enum', values: ['hide', 'only'], def: 'hide' },
    floatButtonSiteList: { type: 'string', max: 20000, def: '' },
    // Menu chuột phải
    enableEnginesInContextMenu: { type: 'bool', def: true },
    contextMenuItemBehaviour: { type: 'enum', values: BEHAVIORS, def: 'new-tab' },
    contextMenuItemMiddleButtonBehaviour: { type: 'enum', values: BEHAVIORS, def: 'new-bg-tab-next' },
    contextMenuItemRightButtonBehaviour: { type: 'enum', values: BEHAVIORS, def: 'new-bg-tab' },
    contextMenuString: { type: 'string', max: 200, def: 'Search for “%s”' },
    contextMenuNested: { type: 'bool', def: true },
    // Khác
    searchEngineIconsSource: { type: 'enum', values: ['google', 'duckduckgo', 'direct', 'none'], def: 'google' },
  };

  function defaultSettings() {
    const out = {};
    for (const [k, s] of Object.entries(SETTINGS_SPEC)) out[k] = s.def;
    return out;
  }

  const clampInt = (v, s) => {
    const n = Math.round(Number(v));
    if (!Number.isFinite(n)) return s.def;
    return Math.min(s.max, Math.max(s.min, n));
  };

  /** Trả về bộ cài đặt đầy đủ: thiếu thì lấy mặc định, sai kiểu hoặc ngoài giới hạn thì sửa lại. */
  function normalizeSettings(raw) {
    const input = raw && typeof raw === 'object' ? raw : {};
    const out = {};
    for (const [k, s] of Object.entries(SETTINGS_SPEC)) {
      const v = input[k];
      if (v === undefined) { out[k] = s.def; continue; }
      switch (s.type) {
        case 'bool': out[k] = typeof v === 'boolean' ? v : s.def; break;
        case 'int': out[k] = clampInt(v, s); break;
        case 'enum': out[k] = s.values.includes(v) ? v : s.def; break;
        case 'color': out[k] = /^#([0-9a-f]{6}|[0-9a-f]{8})$/i.test(v) ? v : s.def; break;
        case 'string': out[k] = typeof v === 'string' ? v.slice(0, s.max) : s.def; break;
        default: out[k] = s.def;
      }
    }
    return out;
  }

  // ---------- Địa chỉ ----------
  const PLACEHOLDER_RE = /\{(searchTerms|searchTermsRaw|pageUrl|pageTitle|linkUrl|imageUrl)\}/g;

  /** Chèn từ khóa vào mẫu URL. {searchTerms} được mã hóa; {searchTermsRaw} giữ nguyên. */
  function buildUrl(template, vars) {
    const v = vars || {};
    return String(template).replace(PLACEHOLDER_RE, (m, key) => {
      if (key === 'searchTermsRaw') return String(v.searchTerms ?? '');
      return encodeURIComponent(String(v[key] ?? ''));
    });
  }

  /** Chỉ cho phép http và https. Chặn javascript:, data:, file:, v.v. */
  function isSafeWebUrl(url) {
    try {
      const u = new URL(url);
      return u.protocol === 'http:' || u.protocol === 'https:';
    } catch (e) {
      return false;
    }
  }

  function isValidUrlTemplate(template) {
    if (typeof template !== 'string' || template.length === 0 || template.length > 4000) return false;
    return isSafeWebUrl(template.replace(PLACEHOLDER_RE, 'x'));
  }

  // Đuôi file thường gặp: "ten.txt" là tên tệp chứ không phải tên miền khi người dùng không gõ http(s)://.
  const FILE_EXTENSIONS = new Set(('txt pdf doc docx xls xlsx ppt pptx odt ods zip rar 7z gz tar exe dll msi js mjs json css md csv ' +
    'png jpg jpeg gif svg webp bmp ico mp3 mp4 mkv avi mov wav flac py java cpp c h sh bat ps1 log ini xml yml yaml toml ts tsx jsx').split(' '));

  /** Nếu chữ trông giống địa chỉ web thì trả về URL chuẩn, ngược lại trả null. */
  function looksLikeUrl(text) {
    const t = String(text || '').trim();
    if (!t || /\s/.test(t)) return null;
    let candidate = t;
    if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(t)) {
      const m = /^([a-z0-9-]+\.)+([a-z]{2,})(:\d+)?([/?#]\S*)?$/i.exec(t);
      if (!m) return null;
      const host = t.split(/[/?#]/)[0].replace(/:\d+$/, '');
      const tld = host.split('.').pop().toLowerCase();
      if (FILE_EXTENSIONS.has(tld) && !/[/?#]/.test(t)) return null;
      candidate = 'https://' + t;
    }
    return isSafeWebUrl(candidate) ? candidate : null;
  }

  function hostOf(urlOrTemplate) {
    try {
      return new URL(String(urlOrTemplate).replace(PLACEHOLDER_RE, 'x')).hostname;
    } catch (e) {
      return '';
    }
  }

  /** Địa chỉ icon: ưu tiên icon bạn nhập, nếu trống thì suy ra từ website theo nguồn đã chọn. */
  function iconUrlFor(engine, source) {
    if (engine.iconUrl) return engine.iconUrl;
    const host = hostOf(engine.urlTemplate);
    if (!host) return '';
    switch (source) {
      case 'google': return 'https://www.google.com/s2/favicons?domain=' + encodeURIComponent(host) + '&sz=64';
      case 'duckduckgo': return 'https://icons.duckduckgo.com/ip3/' + encodeURIComponent(host) + '.ico';
      case 'direct': return 'https://' + host + '/favicon.ico';
      default: return '';
    }
  }

  // ---------- Danh sách chặn website ----------
  function escapeRegex(s) { return s.replace(/[.+?^${}()|[\]\\]/g, '\\$&'); }

  /**
   * Mỗi dòng là một luật. Viết URL KHÔNG kèm "http://" hay "https://"; ký tự * khớp mọi chuỗi (kể cả rỗng).
   * Dòng dạng /mẫu/ là biểu thức chính quy, khớp với URL đầy đủ. Dòng bắt đầu bằng # là ghi chú.
   */
  function compileBlocklist(text) {
    const rules = [];
    for (const raw of String(text || '').split(/\r?\n/)) {
      const line = raw.trim();
      if (!line || line.startsWith('#')) continue;
      try {
        if (line.length > 2 && line.startsWith('/') && line.endsWith('/')) {
          rules.push({ re: new RegExp(line.slice(1, -1)), full: true });
        } else {
          const pattern = '^' + line.split('*').map(escapeRegex).join('.*') + '$';
          rules.push({ re: new RegExp(pattern, 'i'), full: false });
        }
      } catch (e) { /* bỏ qua luật hỏng */ }
    }
    return rules;
  }

  function matchesBlocklist(url, text) {
    const bare = String(url).replace(/^[a-z][a-z0-9+.-]*:\/\//i, '');
    return compileBlocklist(text).some((r) => r.re.test(r.full ? String(url) : bare));
  }

  /** Popup có được phép hiện trên trang này không (theo chế độ chặn hoặc chỉ cho phép). */
  function isPageAllowed(url, settings) {
    const listed = matchesBlocklist(url, settings.websiteBlocklist);
    return settings.blocklistMode === 'allow' ? listed : !listed;
  }

  /** Nút 🔎 có được hiện trên trang này không (danh sách riêng, cùng cú pháp với danh sách chặn popup). */
  function isFloatButtonAllowed(url, settings) {
    if (!settings.floatButtonEnabled) return false;
    const listed = matchesBlocklist(url, settings.floatButtonSiteList);
    return settings.floatButtonSiteMode === 'only' ? listed : !listed;
  }

  // ---------- Vị trí neo vào góc màn hình (nút 🔎, bong bóng ghim) ----------
  const CORNERS = ['tl', 'tr', 'bl', 'br'];

  /** Đổi vị trí neo {corner, dx, dy} thành tọa độ trái/trên trong khung nhìn vw x vh. */
  function anchorToPoint(anchor, size, vw, vh) {
    const a = anchor && CORNERS.includes(anchor.corner) ? anchor : { corner: 'br', dx: 20, dy: 80 };
    const w = size.w || 0;
    const h = size.h || 0;
    const x = a.corner[1] === 'l' ? a.dx : vw - a.dx - w;
    const y = a.corner[0] === 't' ? a.dy : vh - a.dy - h;
    return { x: Math.max(0, Math.min(x, Math.max(0, vw - w))), y: Math.max(0, Math.min(y, Math.max(0, vh - h))) };
  }

  /** Ngược lại: từ tọa độ trái/trên suy ra góc gần nhất và độ lệch từ góc đó (bền khi đổi kích thước cửa sổ). */
  function pointToAnchor(point, size, vw, vh, { snap = false, snapPx = 24, edgePx = 8 } = {}) {
    const w = size.w || 0;
    const h = size.h || 0;
    const left = point.x + w / 2 < vw / 2;
    const top = point.y + h / 2 < vh / 2;
    let dx = Math.round(left ? point.x : vw - point.x - w);
    let dy = Math.round(top ? point.y : vh - point.y - h);
    if (snap && dx < snapPx) dx = edgePx;
    return { corner: (top ? 't' : 'b') + (left ? 'l' : 'r'), dx: Math.max(0, dx), dy: Math.max(0, dy) };
  }

  // ---------- Công cụ ----------
  const newId = () => 'e' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

  function cleanShortcut(v) {
    const s = String(v ?? '').trim().slice(0, 1).toUpperCase();
    return /^[A-Z0-9]$/.test(s) ? s : '';
  }

  const ICON_OK = /^(https?:\/\/|data:image\/(png|jpeg|gif|webp|svg\+xml|x-icon|vnd\.microsoft\.icon);)/i;

  /** Làm sạch một công cụ. Trả về { engine, problems }; engine = null nếu không dùng được. */
  function normalizeEngine(raw) {
    const problems = [];
    if (!raw || typeof raw !== 'object') return { engine: null, problems: ['Không phải đối tượng công cụ'] };
    const type = ENGINE_TYPES.includes(raw.type) ? raw.type : 'engine';
    const e = {
      id: typeof raw.id === 'string' && raw.id ? raw.id.slice(0, 80) : newId(),
      type,
      name: String(raw.name ?? '').trim().slice(0, 100),
      enabledInPopup: raw.enabledInPopup !== false,
      enabledInContextMenu: raw.enabledInContextMenu !== false,
      shortcut: cleanShortcut(raw.shortcut),
    };
    if (type === 'separator') {
      e.name = e.name || 'Separator';
      return { engine: e, problems };
    }
    if (!e.name) { problems.push('Công cụ thiếu tên'); e.name = type === 'group' ? 'Nhóm' : 'Công cụ'; }
    const icon = String(raw.iconUrl ?? '').trim();
    if (icon && (!ICON_OK.test(icon) || icon.length > MAX_ICON_LENGTH)) {
      problems.push(`Icon của “${e.name}” không hợp lệ hoặc quá lớn, đã bỏ`);
      e.iconUrl = '';
    } else {
      e.iconUrl = icon;
    }
    if (type === 'engine') {
      e.urlTemplate = String(raw.urlTemplate ?? '').trim();
      if (!isValidUrlTemplate(e.urlTemplate)) {
        return { engine: null, problems: [...problems, `“${e.name}”: địa chỉ tìm kiếm phải bắt đầu bằng http:// hoặc https://`] };
      }
    } else if (type === 'group') {
      e.members = Array.isArray(raw.members) ? raw.members.filter((m) => typeof m === 'string').slice(0, 100) : [];
      e.color = /^#[0-9a-f]{6}$/i.test(raw.color ?? '') ? raw.color : '#3399ff';
    } else if (type === 'special') {
      if (!SPECIAL_IDS.includes(raw.specialId)) {
        return { engine: null, problems: [...problems, `Mục đặc biệt không hỗ trợ: ${raw.specialId}`] };
      }
      e.specialId = raw.specialId;
    }
    return { engine: e, problems };
  }

  /** Làm sạch cả danh sách: bỏ mục hỏng, trùng ID, và bỏ thành viên nhóm không còn tồn tại. */
  function normalizeEngines(rawList) {
    const problems = [];
    const out = [];
    const seen = new Set();
    for (const raw of Array.isArray(rawList) ? rawList : []) {
      const r = normalizeEngine(raw);
      problems.push(...r.problems);
      if (!r.engine) continue;
      if (seen.has(r.engine.id)) r.engine.id = newId();
      seen.add(r.engine.id);
      out.push(r.engine);
    }
    const plain = new Set(out.filter((e) => e.type === 'engine').map((e) => e.id));
    for (const e of out) {
      if (e.type === 'group') e.members = e.members.filter((m) => plain.has(m));
    }
    return { engines: out, problems };
  }

  const mk = (id, name, urlTemplate, shortcut) =>
    ({ id, type: 'engine', name, urlTemplate, iconUrl: '', shortcut, enabledInPopup: true, enabledInContextMenu: true });

  function defaultEngines() {
    return [
      mk('default-google', 'Google', 'https://www.google.com/search?q={searchTerms}', 'G'),
      mk('default-ddg', 'DuckDuckGo', 'https://duckduckgo.com/?q={searchTerms}', 'D'),
      mk('default-bing', 'Bing', 'https://www.bing.com/search?q={searchTerms}', 'B'),
      mk('default-youtube', 'YouTube', 'https://www.youtube.com/results?search_query={searchTerms}', 'Y'),
      mk('default-wiki-vi', 'Wikipedia (vi)', 'https://vi.wikipedia.org/w/index.php?search={searchTerms}', 'W'),
      mk('default-wiki-en', 'Wikipedia (en)', 'https://en.wikipedia.org/w/index.php?search={searchTerms}', 'E'),
      mk('default-github', 'GitHub', 'https://github.com/search?q={searchTerms}', 'H'),
      mk('default-gimages', 'Google Images', 'https://www.google.com/search?tbm=isch&q={searchTerms}', 'I'),
      mk('default-gmaps', 'Google Maps', 'https://www.google.com/maps/search/{searchTerms}', 'M'),
      { id: 'default-sep', type: 'separator', name: 'Separator', iconUrl: '', shortcut: '', enabledInPopup: true, enabledInContextMenu: true },
      { id: 'default-copy', type: 'special', specialId: 'copyToClipboard', name: 'Copy to clipboard', iconUrl: '', shortcut: 'C', enabledInPopup: true, enabledInContextMenu: false },
      { id: 'default-openlink', type: 'special', specialId: 'openAsLink', name: 'Open as link', iconUrl: '', shortcut: 'O', enabledInPopup: true, enabledInContextMenu: false },
    ];
  }

  function defaultSearchData() {
    return { version: 1, updatedAt: 0, settings: defaultSettings(), engines: defaultEngines() };
  }

  function normalizeSearchData(raw) {
    const input = raw && typeof raw === 'object' ? raw : {};
    const { engines, problems } = normalizeEngines(input.engines ?? defaultEngines());
    return {
      data: {
        version: 1,
        updatedAt: Number.isFinite(input.updatedAt) ? input.updatedAt : 0,
        settings: normalizeSettings(input.settings),
        engines,
      },
      problems,
    };
  }

  // ---------- Tra cứu ----------
  function findByShortcut(engines, key) {
    const k = cleanShortcut(key);
    if (!k) return null;
    return engines.find((e) => e.shortcut === k && e.type !== 'separator' && e.enabledInPopup) || null;
  }

  /** Danh sách công cụ thật sự cần mở khi bấm một mục (nhóm thì mở các thành viên, tối đa MAX_GROUP_TABS). */
  function resolveTargets(item, engines) {
    if (item.type === 'engine') return [item];
    if (item.type !== 'group') return [];
    const byId = new Map(engines.map((e) => [e.id, e]));
    const out = [];
    for (const id of item.members || []) {
      const m = byId.get(id);
      if (m && m.type === 'engine' && !out.includes(m)) out.push(m);
    }
    return out.slice(0, MAX_GROUP_TABS);
  }

  root.DHL_SEARCH = {
    BEHAVIORS, ENGINE_TYPES, SPECIAL_IDS, MAX_GROUP_TABS, SETTINGS_SPEC,
    defaultSettings, normalizeSettings, defaultEngines, defaultSearchData,
    normalizeEngine, normalizeEngines, normalizeSearchData,
    buildUrl, isSafeWebUrl, isValidUrlTemplate, looksLikeUrl, hostOf, iconUrlFor,
    compileBlocklist, matchesBlocklist, isPageAllowed, isFloatButtonAllowed, anchorToPoint, pointToAnchor, CORNERS,
    cleanShortcut, findByShortcut, resolveTargets, newId,
  };
})(globalThis);
