// Danh sách mọi phím tắt của DHLtab (cho bảng ShortcutKey) và kiểm tra phím tắt toàn trình duyệt.
const NAMED_KEYS = ['Comma', 'Period', 'Home', 'End', 'PageUp', 'PageDown', 'Space', 'Insert', 'Delete', 'Up', 'Down', 'Left', 'Right'];
const MODIFIERS = ['Ctrl', 'Alt', 'Command', 'MacCtrl', 'Shift'];

/** Kiểm tra phím tắt toàn trình duyệt theo quy tắc của Firefox. Trả về null nếu hợp lệ, hoặc câu báo lỗi. */
export function validateShortcut(text) {
  const s = String(text ?? '').trim();
  if (!s) return 'Chưa nhập phím tắt.';
  const parts = s.split('+').map((p) => p.trim());
  const key = parts.pop();
  const isFunctionKey = /^F([1-9]|1[0-2])$/.test(key);
  const validKey = /^[A-Z0-9]$/.test(key) || isFunctionKey || NAMED_KEYS.includes(key);
  if (!validKey) return `Phím “${key}” không hợp lệ. Dùng chữ cái hoa, chữ số, F1 đến F12 hoặc: ${NAMED_KEYS.join(', ')}.`;
  if (parts.some((m) => !MODIFIERS.includes(m))) return 'Phím bổ trợ chỉ gồm: Ctrl, Alt, Command, MacCtrl, Shift.';
  if (new Set(parts).size !== parts.length) return 'Phím bổ trợ bị lặp.';
  if (parts.length > 2) return 'Tối đa hai phím bổ trợ.';
  if (!isFunctionKey && !parts.some((m) => m !== 'Shift')) return 'Cần Ctrl hoặc Alt (hoặc Command) đi kèm; Shift một mình thì không đủ.';
  return null;
}

const MOD_LABEL = { alt: 'Alt', ctrl: 'Ctrl', shift: 'Shift' };

/** Gom mọi phím tắt thành các nhóm để hiển thị. */
export function buildShortcutGroups({ commands = [], engines = [], settings }) {
  const mod = MOD_LABEL[settings.popoutShortcutModifier] ?? 'Alt';
  const cmdRows = commands
    .filter((c) => c.name && !c.name.startsWith('_'))
    .map((c) => ({ name: c.description || c.name, keys: c.shortcut || '', command: c.name }));
  const withKey = engines.filter((e) => e.shortcut && e.type !== 'separator');
  return [
    {
      id: 'commands',
      title: 'Phím tắt toàn trình duyệt',
      note: 'Do trình duyệt quản lý. Trên Firefox có thể sửa ngay tại đây.',
      rows: cmdRows,
    },
    {
      id: 'bubble',
      title: 'Bong bóng icon (khi có chữ đang chọn)',
      rows: [
        { name: 'Tìm bằng công cụ có phím tắt (một chữ cái, không cần giữ phím nào)', keys: 'A–Z, 0–9' },
        { name: 'Chọn icon kế tiếp / trước đó', keys: 'Tab / Shift+Tab' },
        { name: 'Mở icon đang chọn', keys: 'Enter' },
        { name: 'Đóng bong bóng', keys: 'Esc' },
        { name: 'Kéo bong bóng đã ghim', keys: 'Kéo tay nắm ⠿' },
      ],
    },
    {
      id: 'popout',
      title: 'Popout tìm kiếm',
      rows: [
        { name: 'Mở tab đang chọn trong kết quả', keys: 'Enter' },
        { name: 'Tìm bằng công cụ đầu tiên với từ khóa đang nhập', keys: 'Ctrl+Enter' },
        { name: 'Di chuyển giữa các kết quả', keys: '↑ / ↓' },
        { name: 'Tìm bằng công cụ có phím tắt', keys: `${mod}+chữ cái` },
        { name: 'Đóng popout', keys: 'Esc (nếu bật) hoặc nút ✕' },
        { name: 'Thu gọn / mở rộng', keys: 'Nút ▾ ở góc' },
      ],
    },
    {
      id: 'engines',
      title: 'Phím tắt từng công cụ',
      note: 'Đặt ở bảng công cụ trong cài đặt.',
      rows: withKey.map((e) => ({ name: e.name, keys: e.shortcut })),
    },
  ];
}

/** Lọc các hàng theo từ khóa (tên hoặc phím). */
export function filterGroups(groups, query) {
  const q = String(query ?? '').trim().toLowerCase();
  if (!q) return groups;
  return groups
    .map((g) => ({ ...g, rows: g.rows.filter((r) => `${r.name} ${r.keys}`.toLowerCase().includes(q)) }))
    .filter((g) => g.rows.length > 0);
}
