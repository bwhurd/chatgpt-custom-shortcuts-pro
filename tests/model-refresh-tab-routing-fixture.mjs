import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const background = await readFile(new URL('../extension/background.js', import.meta.url), 'utf8');
const popup = await readFile(new URL('../extension/popup.js', import.meta.url), 'utf8');
const content = await readFile(new URL('../extension/content.js', import.meta.url), 'utf8');
const start = background.indexOf('const getRememberedActionTabId =');
const end = background.indexOf('const findExistingActionPopupWindowId =', start);
assert.ok(start >= 0 && end > start);

async function route({
  preferred = 0,
  remembered = 42,
  current = [90],
  lastFocused = [90],
  tabs = [90, 42, 7],
  ready = [7],
  readyAfter = 1,
  payloadError = '',
} = {}) {
  const calls = [];
  const attempts = new Map();
  const context = vm.createContext({
    LAST_ACTION_TAB_KEY: 'last',
    S: { get: async () => ({ last: remembered }) },
    isChatGptUrl: (url) => /^https?:\/\/([^.]+\.)?chatgpt\.com\//i.test(String(url || '')),
    setTimeout: (callback) => queueMicrotask(callback),
    chrome: {
      tabs: {
        get: async (id) => {
          if (!tabs.includes(id)) throw new Error('No tab with id');
          return { id }; // No URL metadata: manifest has neither tabs nor host permissions.
        },
        query: async (query) => {
          calls.push({ query });
          if (query.url) return [];
          const ids = query.currentWindow ? current : query.lastFocusedWindow ? lastFocused : tabs;
          return ids.map((id) => ({ id }));
        },
        sendMessage: async (id, message) => {
          calls.push({ id, type: message.type });
          if (message.type === 'CSP_MODEL_PICKER_PING') {
            attempts.set(id, (attempts.get(id) || 0) + 1);
            if (ready.includes(id) && attempts.get(id) >= readyAfter) {
              return { ok: true, modelPickerReady: true };
            }
            throw new Error('Could not establish connection. Receiving end does not exist.');
          }
          assert.ok(
            ready.includes(id),
            'state-changing payload must only target a verified receiver',
          );
          if (payloadError) throw new Error(payloadError);
          return { ok: false, error: 'MODEL_REFRESH_TEST_FAILURE' };
        },
      },
    },
  });
  vm.runInContext(
    `${background.slice(start, end)}
    globalThis.relay = relayToChatGptTab;`,
    context,
  );
  const result = await context.relay({ type: 'CSP_REFRESH_CHAT_WORK_MODEL_CATALOGS' }, preferred);
  return {
    result,
    calls,
    deliveries: calls.filter((call) => call.type === 'CSP_REFRESH_CHAT_WORK_MODEL_CATALOGS'),
  };
}

const detached = await route();
assert.equal(detached.result.fromChatGptTab, true, 'URL-hidden tabs must remain discoverable');
assert.deepEqual(detached.deliveries, [{ id: 7, type: 'CSP_REFRESH_CHAT_WORK_MODEL_CATALOGS' }]);
assert.ok(
  detached.calls.every((call) => !call.query?.url),
  'discovery cannot require URL-filtered queries',
);
assert.equal(
  detached.result.error,
  'MODEL_REFRESH_TEST_FAILURE',
  'delivered scan failures remain distinct',
);

const active = await route({ current: [7], remembered: 42, ready: [7, 42] });
assert.equal(
  active.deliveries[0].id,
  7,
  'the active browser tab takes precedence over remembered tabs',
);
assert.equal(active.deliveries.length, 1);

const delayed = await route({ preferred: 7, readyAfter: 3 });
assert.equal(
  delayed.result.fromChatGptTab,
  true,
  'bounded readiness retries cover initial content loading',
);
assert.equal(delayed.deliveries.length, 1, 'readiness retries must never repeat a refresh payload');

const staleExplicit = await route({ preferred: 42 });
assert.equal(staleExplicit.result.error, 'CHATGPT_TAB_RELOAD_REQUIRED');
assert.deepEqual(
  staleExplicit.deliveries,
  [],
  'a stale explicit source must not refresh a different tab',
);

const unavailable = await route({ ready: [] });
assert.equal(unavailable.result.error, 'NO_RESPONSIVE_CHATGPT_TAB');
assert.deepEqual(unavailable.deliveries, []);
const empty = await route({ tabs: [], current: [], lastFocused: [], remembered: 0 });
assert.equal(empty.result.error, 'NO_CHATGPT_TAB');

const disconnected = await route({ preferred: 7, payloadError: 'Receiving end does not exist.' });
assert.equal(disconnected.result.error, 'CHATGPT_TAB_RELOAD_REQUIRED');
assert.equal(
  disconnected.deliveries.length,
  1,
  'a lost response must not repeat a potentially started scan',
);

const popupStart = popup.indexOf('const sendModelMessageToTab =');
const popupEnd = popup.indexOf('const getDynamicModelNameSlotStart =', popupStart);
let relayed;
const popupContext = vm.createContext({
  POPUP_SOURCE_TAB_ID: 7,
  chrome: {
    runtime: {
      sendMessage: async (message) => {
        relayed = message;
        return { ok: true };
      },
    },
  },
});
vm.runInContext(
  `${popup.slice(popupStart, popupEnd)}
  globalThis.send = sendModelMessageToTab;`,
  popupContext,
);
assert.equal((await popupContext.send({ type: 'CSP_REFRESH_CHAT_WORK_MODEL_CATALOGS' })).ok, true);
assert.equal(relayed.targetTabId, 7);
assert.equal(relayed.type, 'csp.relayToChatGptTab');

const pingStart = content.indexOf('function handleModelPickerRuntimeMessage(');
const pingEnd = content.indexOf(
  "if (msg && msg.type === 'CSP_REFRESH_CHAT_WORK_MODEL_CATALOGS')",
  pingStart,
);
const pingContext = vm.createContext({});
vm.runInContext(
  `${content.slice(pingStart, pingEnd)} return false; }
  globalThis.ping = handleModelPickerRuntimeMessage;`,
  pingContext,
);
let response;
pingContext.ping({ type: 'CSP_MODEL_PICKER_PING' }, {}, (value) => {
  response = value;
});
assert.equal(
  response?.modelPickerReady,
  true,
  'read-only readiness has no picker or storage dependencies',
);

console.log(
  'Permission-free model tab discovery, readiness, source targeting and reload errors pass.',
);
