// Sinh manifest.json cho từng trình duyệt từ một nguồn duy nhất.
export const TARGETS = ['firefox', 'edge'];

const ICONS = {
  16: 'assets/icon-16.png',
  32: 'assets/icon-32.png',
  48: 'assets/icon-48.png',
  96: 'assets/icon-96.png',
  128: 'assets/icon-128.png',
};

// Quyền theo từng giai đoạn. Thêm quyền mới thì trình duyệt sẽ hỏi bạn xác nhận khi cập nhật.
//  - Giai đoạn 0: storage, unlimitedStorage, tabs
//  - Giai đoạn S1 (công cụ search): contextMenus (menu chuột phải), clipboardWrite (sao chép chữ),
//    và quyền truy cập mọi trang web (để hiện bong bóng khi bôi đen chữ, và gọi API của GitHub để đồng bộ).
const PERMISSIONS = ['storage', 'unlimitedStorage', 'tabs', 'contextMenus', 'clipboardWrite'];
const HOST_PERMISSIONS = ['<all_urls>'];

const COMMANDS = {
  'open-popup': {
    suggested_key: { default: 'Ctrl+Shift+Space' },
    description: 'Mở popup search cho chữ đang bôi đen',
  },
  'toggle-auto-popup': {
    suggested_key: { default: 'Ctrl+Shift+U' },
    description: 'Bật/tắt tự động hiện popup khi bôi đen chữ',
  },
  // Không gán phím gợi ý để khỏi đụng phím của trình duyệt; bạn tự gán trong ShortcutKey hoặc trang phím tắt.
  'open-popout': { description: 'Mở ô tìm kiếm (popout) ở trang hiện tại' },
  'toggle-float-button': { description: 'Hiện/ẩn nút 🔎 nổi' },
};

const CONTENT_SCRIPTS = [
  {
    matches: ['<all_urls>'],
    js: ['lib/search-core.js', 'content/common.js', 'content/search.js', 'content/popout.js'],
    run_at: 'document_idle',
    all_frames: true,
  },
];

export function pagesBase(cfg) {
  if (!cfg.githubUser || !cfg.githubRepo) return null;
  return `https://${cfg.githubUser}.github.io/${cfg.githubRepo}`;
}

export function assertReleaseConfig(cfg) {
  const problems = [];
  if (!cfg.githubUser) problems.push('config/release.json: thiếu "githubUser"');
  if (!cfg.githubRepo) problems.push('config/release.json: thiếu "githubRepo"');
  if (!/^[^@\s]+@[^@\s]+$/.test(cfg.geckoId ?? '')) problems.push('config/release.json: "geckoId" phải có dạng ten@mien');
  if (problems.length) throw new Error('Chưa thể build bản phát hành:\n - ' + problems.join('\n - '));
}

export function makeManifest(target, { version, cfg, release = false }) {
  if (!TARGETS.includes(target)) throw new Error(`Không biết trình duyệt: ${target}`);
  if (release) assertReleaseConfig(cfg);

  const manifest = {
    manifest_version: 3,
    name: cfg.name,
    version,
    description: cfg.description,
    icons: ICONS,
    action: {
      default_title: cfg.name,
      default_icon: { 16: ICONS[16], 32: ICONS[32] },
    },
    permissions: PERMISSIONS,
    host_permissions: HOST_PERMISSIONS,
    content_scripts: CONTENT_SCRIPTS,
    commands: COMMANDS,
    options_ui: { page: 'options.html', open_in_tab: true },
  };

  if (target === 'firefox') {
    manifest.background = { scripts: ['background.js'], type: 'module' };
    const gecko = {
      id: cfg.geckoId,
      strict_min_version: '142.0',
      // Từ khóa bắt buộc với add-on mới trên Firefox: extension không thu thập dữ liệu người dùng.
      data_collection_permissions: { required: ['none'] },
    };
    const base = pagesBase(cfg);
    if (release && base) gecko.update_url = `${base}/updates.json`;
    manifest.browser_specific_settings = { gecko };
  } else {
    manifest.background = { service_worker: 'background.js', type: 'module' };
    manifest.minimum_chrome_version = '116';
    // Edge/Chrome tự cập nhật từ cửa hàng nên KHÔNG khai update_url.
  }
  return manifest;
}
