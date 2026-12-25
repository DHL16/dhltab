// Bản giả lập API trình duyệt dùng chung cho các bài test (không cần mở trình duyệt thật).
export function makeFakeApi({ version = '9.9.9', id = 'dhltab@test' } = {}) {
  const store = {};
  const L = { changed: [], message: [], command: [], menuClicked: [], clicked: [], installed: [], startup: [] };
  const calls = { tabsCreate: [], tabsUpdate: [], windowsCreate: [], windowsUpdate: [], commandUpdates: [], commandResets: [], menus: [], sentToTabs: [], badge: [], runtimeMessages: [] };
  let tabList = [];
  let commandList = [];

  const emitChange = (changes) => { for (const f of L.changed) f(changes, 'local'); };

  const api = {
    runtime: {
      id,
      getManifest: () => ({ version }),
      getURL: (p) => `moz-extension://abc/${p}`,
      openOptionsPage: async () => { calls.tabsCreate.push({ options: true }); },
      onInstalled: { addListener: (f) => L.installed.push(f) },
      onStartup: { addListener: (f) => L.startup.push(f) },
      onMessage: { addListener: (f) => L.message.push(f) },
      sendMessage: async (msg) => { calls.runtimeMessages.push(msg); return { ok: true }; },
    },
    action: {
      onClicked: { addListener: (f) => L.clicked.push(f) },
      setBadgeText: async (o) => { calls.badge.push(o); },
    },
    commands: {
      onCommand: { addListener: (f) => L.command.push(f) },
      getAll: async () => commandList,
      update: async (o) => { calls.commandUpdates.push(o); const c = commandList.find((x) => x.name === o.name); if (c) c.shortcut = o.shortcut; },
      reset: async (name) => { calls.commandResets.push(name); },
    },
    contextMenus: {
      removeAll: async () => { calls.menus.length = 0; },
      create: (o) => { calls.menus.push(o); return o.id; },
      onClicked: { addListener: (f) => L.menuClicked.push(f) },
    },
    storage: {
      onChanged: { addListener: (f) => L.changed.push(f) },
      local: {
        async get(keys) {
          if (keys == null) return structuredClone(store);
          const list = typeof keys === 'string' ? [keys] : keys;
          return Object.fromEntries(list.filter((k) => k in store).map((k) => [k, structuredClone(store[k])]));
        },
        async set(obj) {
          const changes = {};
          for (const [k, v] of Object.entries(obj)) {
            changes[k] = { oldValue: store[k] === undefined ? undefined : structuredClone(store[k]), newValue: structuredClone(v) };
            store[k] = structuredClone(v);
          }
          emitChange(changes);
        },
        async remove(k) { delete store[k]; },
        async clear() { for (const k of Object.keys(store)) delete store[k]; },
      },
    },
    tabs: {
      async query() { return tabList; },
      async create(o) { calls.tabsCreate.push(o); return { id: 100 + calls.tabsCreate.length, ...o }; },
      async update(id2, o) { calls.tabsUpdate.push([id2, o]); },
      async sendMessage(id2, msg, opts) { calls.sentToTabs.push(opts ? [id2, msg, opts] : [id2, msg]); },
    },
    windows: {
      async create(o) { calls.windowsCreate.push(o); },
      async update(id2, o) { calls.windowsUpdate.push([id2, o]); },
    },
  };
  return {
    api, store, listeners: L, calls,
    setTabs: (t) => { tabList = t; },
    setCommands: (c) => { commandList = c; },
    clearCalls() {
      for (const k of Object.keys(calls)) calls[k].length = 0;
    },
    reset() {
      for (const k of Object.keys(store)) delete store[k];
      for (const k of Object.keys(calls)) calls[k].length = 0;
      tabList = [];
    },
  };
}
