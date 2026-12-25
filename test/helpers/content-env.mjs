// Môi trường jsdom dùng chung để thử các content script (bong bóng, nút 🔎, popout) với API trình duyệt giả.
import { readFile } from 'node:fs/promises';
import { JSDOM } from 'jsdom';

await import('../../src/lib/search-core.js');
export const C = globalThis.DHL_SEARCH;

const read = (p) => readFile(new URL(p, import.meta.url), 'utf8');
const SRC = {
  core: await read('../../src/lib/search-core.js'),
  common: await read('../../src/content/common.js'),
  search: await read('../../src/content/search.js'),
  popout: await read('../../src/content/popout.js'),
};

export const wait = (ms = 25) => new Promise((r) => setTimeout(r, ms));

export async function setup({ settings = {}, engines = null, url = 'https://page.example/', icons = {}, top = true, ui = {}, findResults = [] } = {}) {
  const BODY = '<p id="p">Hello world</p><input id="inp" value="typed text here"><textarea id="ta"></textarea>';
  let w;
  if (top) {
    w = new JSDOM(`<!doctype html><body>${BODY}</body>`, { url, runScripts: 'outside-only', pretendToBeVisual: true }).window;
  } else {
    // Chạy trong một iframe thật để window.top khác window
    const parent = new JSDOM('<!doctype html><body><iframe id="f"></iframe></body>', { url, runScripts: 'outside-only', pretendToBeVisual: true });
    w = parent.window.document.getElementById('f').contentWindow;
    w.document.body.innerHTML = BODY;
  }
  const store = { search: { settings: { ...C.defaultSettings(), ...settings }, engines: engines ?? C.defaultEngines(), updatedAt: 1 }, ...ui };
  const sent = [];
  const iconRequests = [];
  const findRequests = [];
  const listeners = { message: [], changed: [] };
  const state = { throwOnSend: null, icons, findResults, uiWrites: [] };
  w.browser = {
    runtime: {
      id: 'ext',
      sendMessage: (msg) => {
        if (state.throwOnSend) throw new Error(state.throwOnSend);
        if (msg.type === 'dhl:icons:get') { iconRequests.push(msg.urls); return Promise.resolve({ icons: state.icons }); }
        if (msg.type === 'dhl:find') { findRequests.push(msg); return Promise.resolve({ results: state.findResults }); }
        sent.push(msg);
        return Promise.resolve({ opened: 1 });
      },
      onMessage: { addListener: (f) => listeners.message.push(f) },
    },
    storage: {
      local: {
        get: async (k) => ({ [k]: structuredClone(store[k]) }),
        set: async (obj) => {
          for (const [k, v] of Object.entries(obj)) { store[k] = structuredClone(v); if (k.startsWith('ui:')) state.uiWrites.push([k, structuredClone(v)]); }
        },
      },
      onChanged: { addListener: (f) => listeners.changed.push(f) },
    },
  };
  w.Range.prototype.getBoundingClientRect = () => ({ left: 10, right: 100, top: 10, bottom: 30, width: 90, height: 20 });
  w.HTMLElement.prototype.scrollIntoView = () => {};
  w.eval(SRC.core);
  w.eval(SRC.common);
  w.eval(SRC.search);
  w.eval(SRC.popout);
  await wait();
  const doc = w.document;
  const select = (id = 'p') => {
    const range = doc.createRange();
    range.selectNodeContents(doc.getElementById(id).firstChild);
    const sel = w.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
  };
  const mouse = (type, target = doc.getElementById('p'), init = {}) =>
    target.dispatchEvent(new w.MouseEvent(type, { bubbles: true, composed: true, cancelable: true, button: 0, clientX: 50, clientY: 20, ...init }));
  const key = (k, target = doc.body, init = {}) =>
    target.dispatchEvent(new w.KeyboardEvent('keydown', { key: k, bubbles: true, composed: true, cancelable: true, ...init }));
  const host = () => doc.querySelector('dhltab-search-bubble');
  const items = () => [...host().shadowRoot.querySelectorAll('.item')];
  const popHost = () => doc.querySelector('dhltab-search-popout');
  const pop = (sel) => popHost().shadowRoot.querySelector(sel);
  const popAll = (sel) => [...popHost().shadowRoot.querySelectorAll(sel)];
  const send = (msg) => { for (const f of listeners.message) f(msg); };
  const reconfigure = async (patch) => {
    Object.assign(store.search.settings, patch);
    for (const f of listeners.changed) f({ search: {} }, 'local');
    await wait();
  };
  return { w, doc, sent, iconRequests, findRequests, listeners, store, state, select, mouse, key, host, items, popHost, pop, popAll, send, reconfigure };
}
