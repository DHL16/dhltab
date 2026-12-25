// Chuyển dữ liệu từ/ sang file xuất của Swift Selection Search (SSS).
// Định dạng SSS (đã kiểm tra bằng một file xuất thật): một đối tượng JSON phẳng gồm các khóa cài đặt
// và mảng `searchEngines`; mỗi phần tử có type "custom" | "group" | "sss".
import './search-core.js';

const C = globalThis.DHL_SEARCH;

const BEHAVIOUR_MAP = { 'this-tab': 'this-tab', 'new-tab': 'new-tab', 'new-bg-tab': 'new-bg-tab', 'new-bg-tab-next': 'new-bg-tab-next', 'new-window': 'new-window' };

// khóa SSS -> { key: khóa của DHLtab, map?: bảng đổi giá trị }
const SETTING_MAP = {
  popupOpenBehaviour: { key: 'popupOpenBehaviour', map: { auto: 'auto' } },
  minSelectedCharacters: { key: 'minSelectedCharacters' },
  maxSelectedCharacters: { key: 'maxSelectedCharacters' },
  popupDelay: { key: 'popupDelay' },
  popupLocation: { key: 'popupLocation', map: { selection: 'selection-bottom-right', cursor: 'cursor' } },
  popupOffsetX: { key: 'popupOffsetX' },
  popupOffsetY: { key: 'popupOffsetY' },
  mouseLeftButtonBehaviour: { key: 'mouseLeftButtonBehaviour', map: BEHAVIOUR_MAP },
  mouseMiddleButtonBehaviour: { key: 'mouseMiddleButtonBehaviour', map: BEHAVIOUR_MAP },
  mouseRightButtonBehaviour: { key: 'mouseRightButtonBehaviour', map: BEHAVIOUR_MAP },
  shortcutBehaviour: { key: 'shortcutBehaviour', map: BEHAVIOUR_MAP },
  allowPopupOnEditableFields: { key: 'allowPopupOnEditableFields' },
  hidePopupOnPageScroll: { key: 'hidePopupOnPageScroll' },
  hidePopupOnRightClick: { key: 'hidePopupOnRightClick' },
  hidePopupOnSearch: { key: 'hidePopupOnSearch' },
  useEngineShortcutWithoutPopup: { key: 'useEngineShortcutWithoutPopup' },
  popupAnimationDuration: { key: 'popupAnimationDuration' },
  autoCopyToClipboard: { key: 'autoCopyToClipboard', map: { off: 'off' }, otherwise: 'on-popup' },
  websiteBlocklist: { key: 'websiteBlocklist' },
  middleMouseSelectionClickMargin: { key: 'middleMouseSelectionClickMargin' },
  showSelectionTextField: { key: 'showSelectionTextField' },
  selectionTextFieldLocation: { key: 'selectionTextFieldLocation' },
  useSingleRow: { key: 'useSingleRow' },
  nPopupIconsPerRow: { key: 'nPopupIconsPerRow' },
  iconAlignmentInGrid: { key: 'iconAlignmentInGrid' },
  popupItemSize: { key: 'popupItemSize' },
  popupSeparatorWidth: { key: 'popupSeparatorWidth' },
  popupItemPadding: { key: 'popupItemPadding' },
  popupItemVerticalPadding: { key: 'popupItemVerticalPadding' },
  popupItemHoverBehaviour: { key: 'popupItemHoverBehaviour' },
  popupItemBorderRadius: { key: 'popupItemBorderRadius' },
  popupBackgroundColor: { key: 'popupBackgroundColor' },
  popupHighlightColor: { key: 'popupHighlightColor' },
  popupPaddingX: { key: 'popupPaddingX' },
  popupPaddingY: { key: 'popupPaddingY' },
  popupBorderRadius: { key: 'popupBorderRadius' },
  useCustomPopupCSS: { key: 'useCustomPopupCSS' },
  customPopupCSS: { key: 'customPopupCSS' },
  enableEnginesInContextMenu: { key: 'enableEnginesInContextMenu' },
  contextMenuItemBehaviour: { key: 'contextMenuItemBehaviour', map: BEHAVIOUR_MAP },
  contextMenuItemMiddleButtonBehaviour: { key: 'contextMenuItemMiddleButtonBehaviour', map: BEHAVIOUR_MAP },
  contextMenuItemRightButtonBehaviour: { key: 'contextMenuItemRightButtonBehaviour', map: BEHAVIOUR_MAP },
  contextMenuString: { key: 'contextMenuString' },
  searchEngineIconsSource: { key: 'searchEngineIconsSource' },
};

// Khóa SSS biết rõ nhưng cố ý không nhập, kèm lý do để hiện trong báo cáo.
const IGNORED = {
  sectionsExpansionState: 'trạng thái đóng/mở của trang cài đặt SSS',
  useDarkModeInOptionsPage: 'giao diện tối của trang cài đặt SSS',
  popupOpenCommand: 'phím tắt mở popup nằm ở trình duyệt, hãy đặt lại ở trang phím tắt của trình duyệt',
  popupDisableCommand: 'phím tắt bật/tắt popup nằm ở trình duyệt, hãy đặt lại ở trang phím tắt của trình duyệt',
};

export function isSssBackup(obj) {
  return !!obj && typeof obj === 'object' && Array.isArray(obj.searchEngines)
    && obj.format === undefined && ('popupOpenBehaviour' in obj || 'mouseLeftButtonBehaviour' in obj || obj.searchEngines.some((e) => e && 'uniqueId' in e));
}

/** Đọc file xuất của SSS. Không ghi gì cả, chỉ trả về dữ liệu đã chuyển và báo cáo. */
export function parseSssBackup(obj) {
  if (!isSssBackup(obj)) throw new Error('File này không phải file xuất của Swift Selection Search.');
  const report = { engines: 0, groups: 0, specials: 0, separators: 0, skipped: [], warnings: [], ignored: [], settingsMapped: 0 };

  // ---- cài đặt ----
  const settings = {};
  for (const [sssKey, value] of Object.entries(obj)) {
    if (sssKey === 'searchEngines') continue;
    if (sssKey in IGNORED) { report.ignored.push(`${sssKey}: ${IGNORED[sssKey]}`); continue; }
    const rule = SETTING_MAP[sssKey];
    if (!rule) { report.warnings.push(`Cài đặt chưa hỗ trợ, bỏ qua: ${sssKey}`); continue; }
    let v = value;
    if (rule.map) {
      if (value in rule.map) v = rule.map[value];
      else if (rule.otherwise !== undefined) v = rule.otherwise;
      else { report.warnings.push(`${sssKey}: giá trị “${value}” chưa hỗ trợ, dùng mặc định`); continue; }
    }
    settings[rule.key] = v;
    report.settingsMapped += 1;
  }
  const normalizedSettings = C.normalizeSettings(settings);
  // Phát hiện giá trị bị sửa do ngoài giới hạn hoặc sai kiểu.
  for (const [k, v] of Object.entries(settings)) {
    if (normalizedSettings[k] !== v) report.warnings.push(`${k}: giá trị “${v}” không hợp lệ, đã dùng ${JSON.stringify(normalizedSettings[k])}`);
  }

  // ---- công cụ ----
  const usedIds = new Set();
  const idOf = (raw) => {
    let id = typeof raw.uniqueId === 'string' && raw.uniqueId ? raw.uniqueId : C.newId();
    while (usedIds.has(id)) id = C.newId();
    usedIds.add(id);
    return id;
  };
  const flags = (raw) => ({ enabledInPopup: raw.isEnabled !== false, enabledInContextMenu: raw.isEnabledInContextMenu !== false });

  const converted = [];
  for (const raw of obj.searchEngines) {
    if (!raw || typeof raw !== 'object') continue;
    const label = raw.name || raw.id || raw.type;
    let item = null;
    if (raw.type === 'custom') {
      item = { id: idOf(raw), type: 'engine', name: raw.name, urlTemplate: raw.searchUrl, iconUrl: raw.iconUrl || '', shortcut: raw.shortcut || '', ...flags(raw) };
    } else if (raw.type === 'group') {
      item = { id: idOf(raw), type: 'group', name: raw.name, iconUrl: raw.iconUrl || '', color: raw.color, shortcut: raw.shortcut || '', members: Array.isArray(raw.enginesUniqueIds) ? raw.enginesUniqueIds : [], ...flags(raw) };
    } else if (raw.type === 'sss' && raw.id === 'separator') {
      item = { id: idOf(raw), type: 'separator', name: 'Separator', enabledInPopup: true, enabledInContextMenu: true };
    } else if (raw.type === 'sss' && C.SPECIAL_IDS.includes(raw.id)) {
      item = { id: idOf(raw), type: 'special', specialId: raw.id, name: raw.id === 'copyToClipboard' ? 'Copy to clipboard' : 'Open as link', shortcut: raw.shortcut || '', ...flags(raw) };
    } else {
      report.skipped.push(`${label}: loại “${raw.type}${raw.id ? '/' + raw.id : ''}” chưa hỗ trợ`);
      continue;
    }
    converted.push(item);
  }

  const { engines, problems } = C.normalizeEngines(converted);
  report.skipped.push(...problems);
  for (const e of engines) {
    if (e.type === 'engine') report.engines += 1;
    else if (e.type === 'group') report.groups += 1;
    else if (e.type === 'special') report.specials += 1;
    else report.separators += 1;
  }
  const lostMembers = converted.filter((c) => c.type === 'group').reduce((n, g) => n + g.members.length, 0)
    - engines.filter((e) => e.type === 'group').reduce((n, g) => n + g.members.length, 0);
  if (lostMembers > 0) report.warnings.push(`${lostMembers} thành viên nhóm bị bỏ vì công cụ tương ứng không nhập được`);

  return { settings: normalizedSettings, engines, report };
}

const REVERSE_BEHAVIOUR = BEHAVIOUR_MAP;

/** Xuất ngược sang định dạng SSS (cố gắng hết sức) để không bị khóa vào DHLtab. */
export function toSssFormat(data) {
  const out = {};
  for (const [sssKey, rule] of Object.entries(SETTING_MAP)) {
    let v = data.settings[rule.key];
    if (rule.map) {
      const rev = Object.entries(rule.map).find(([, ours]) => ours === v);
      if (rev) v = rev[0];
      else if (rule.otherwise !== undefined) v = rule.otherwise === v ? 'on' : v;
    }
    out[sssKey] = v;
  }
  out.searchEngines = data.engines.map((e) => {
    const base = { uniqueId: e.id, isEnabled: e.enabledInPopup, isEnabledInContextMenu: e.enabledInContextMenu };
    if (e.type === 'engine') return { type: 'custom', name: e.name, searchUrl: e.urlTemplate, iconUrl: e.iconUrl, ...(e.shortcut ? { shortcut: e.shortcut } : {}), ...base };
    if (e.type === 'group') return { type: 'group', name: e.name, enginesUniqueIds: e.members, iconUrl: e.iconUrl, color: e.color, ...(e.shortcut ? { shortcut: e.shortcut } : {}), ...base };
    if (e.type === 'separator') return { type: 'sss', id: 'separator', ...base };
    return { type: 'sss', id: e.specialId, ...(e.specialId === 'copyToClipboard' ? { isPlainText: true } : {}), ...(e.shortcut ? { shortcut: e.shortcut } : {}), ...base };
  });
  return out;
}
