import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import bindings from '../extension/shared/shortcut-bindings.js';

const content = await readFile(new URL('../extension/content.js', import.meta.url), 'utf8');
const labelsSource = await readFile(
  new URL('../extension/shared/model-picker-labels.js', import.meta.url),
  'utf8',
);
const labelsContext = vm.createContext({ window: { CSPShortcutBindings: bindings } });
vm.runInContext(labelsSource, labelsContext);
const labels = labelsContext.window.ModelLabels;
const extract = (start, end) => {
  const from = content.indexOf(start);
  const to = content.indexOf(end, from);
  assert.ok(from >= 0 && to > from, `Missing lifecycle boundary: ${start}`);
  return content.slice(from, to);
};
const persistence = extract(
  'const deriveFlatModelNamesFromCatalog =',
  'const getModelVersionMenuItems =',
);
const lifecycle = extract(
  'const waitForStableNativeChatWorkSurface =',
  'const getConfigureClickTargets =',
);
const profileKey = (mode) => (mode === 'work' ? 'latest' : 'legacy');
const catalog = (mode, stale = false) => ({
  version: 5,
  surfaceMode: mode,
  stale,
  scrapedAt: stale ? 1 : 2,
  integratedModelMenu: true,
  integratedEffort: true,
  integratedSpeedMenu: mode === 'work',
  integratedResetAvailable: true,
  configureOptions: [{ id: 'configure-dynamic-gpt-6-1-sol', label: 'GPT-6.1 Sol', slot: 16 }],
  frontendByConfig: {
    'configure-dynamic-gpt-6-1-sol': [{ id: 'instant', label: 'Light', slot: 0, available: true }],
  },
});

const syncItemBytes = (key, value) => Buffer.byteLength(key + JSON.stringify(value));
const largeWorkCatalog = () => {
  const models = Array.from({ length: 12 }, (_, index) => ({
    id: `configure-dynamic-model-${index}`,
    label: `Model ${index}`,
    slot: index + 16,
  }));
  const efforts = [
    ['instant', 'Light', 'low'],
    ['thinking', 'Medium', 'medium'],
    ['pro', 'High', 'high'],
    ['effort-extra-high', 'Extra High', 'xhigh'],
    ['effort-max', 'Max', 'max'],
  ].map(([id, label, effortValue], sliderValue) => ({
    id,
    label,
    effortValue,
    sliderValue,
    available: true,
    slot: labels.getActionById(id).slot,
  }));
  const speeds = [
    { id: 'speed-standard', available: true, selected: true, label: 'Standard' },
    { id: 'speed-fast', available: true, selected: false, label: '1.5x' },
  ];
  return {
    ...catalog('work'),
    selectorShape: 'integrated-model-selection',
    configureOptions: models,
    frontendByConfig: Object.fromEntries(
      models.map(({ id }, i) => [id, i === 1 ? efforts.slice(0, 3) : efforts]),
    ),
    speedByConfig: Object.fromEntries(models.map(({ id }, i) => [id, i === 2 ? [] : speeds])),
    recommendedPairs: efforts.map(({ label, effortValue, sliderValue }) => ({
      modelLabel: models[sliderValue].label,
      label,
      effortValue,
      sliderValue,
    })),
  };
};

async function run({
  initialMode,
  initialMenuOpen = false,
  failedSurface = '',
  restoreFails = false,
  restoreUnstable = false,
  storageFailsOnce = '',
  restoreWriteFails = false,
  workCatalog = catalog('work'),
}) {
  let mode = initialMode;
  let now = 0;
  let menuOpen = initialMenuOpen;
  let scansComplete = false;
  let rejectedStorage = false;
  const scans = [];
  const writes = [];
  const callbacks = [];
  const priorCatalogs = { legacy: catalog('chat', true), latest: catalog('work', true) };
  const codes = Array.from({ length: 17 }, (_, index) => `Key${index}`);
  const stored = {
    modelCatalog: priorCatalogs[profileKey(initialMode)],
    modelCatalogLegacy: priorCatalogs.legacy,
    modelCatalogLatest: priorCatalogs.latest,
    modelPickerKeyCodesLegacy: codes.slice(),
    modelPickerKeyCodesLatest: codes.slice(),
  };
  class FixtureElement {}
  const button = new FixtureElement();
  const radios = [{ mode: 'chat' }, { mode: 'work' }];
  const context = vm.createContext({
    Element: FixtureElement,
    Date: { now: () => now },
    MAX_SLOTS: 15,
    MODEL_PICKER_PROFILE_LATEST: 'latest',
    MODEL_PICKER_PROFILE_LEGACY: 'legacy',
    MODEL_CATALOG_STORAGE_KEY: 'modelCatalog',
    ACTIVE_MODEL_PICKER_PROFILE: profileKey(initialMode),
    MODEL_CATALOG_BY_PROFILE: { ...priorCatalogs },
    MODEL_NAMES_BY_PROFILE: { latest: [], legacy: [] },
    getProfileForChatWorkMode: profileKey,
    getVisibleModelMenuButton: () => button,
    sleepAsync: async (ms) => {
      now += ms;
    },
    collapseOpenModelPickerUiAfterScrape: async () => {
      menuOpen = false;
    },
    setCachedActiveModelConfigId: (id) => {
      context.window.__activeModelConfigId = id;
    },
    chrome: {
      runtime: {},
      storage: {
        sync: {
          set(values, callback) {
            assert.ok(!Object.keys(values).some((key) => key.startsWith('modelPickerKeyCodes')));
            writes.push(structuredClone(values));
            const oversized = Object.entries(values).some(
              ([key, value]) => syncItemBytes(key, value) > 8192,
            );
            if (
              oversized ||
              (restoreWriteFails && writes.length === 3) ||
              (!rejectedStorage && values.modelCatalog.surfaceMode === storageFailsOnce)
            ) {
              rejectedStorage = true;
              callbacks.push(
                Promise.resolve().then(() => {
                  context.chrome.runtime.lastError = {
                    message: oversized ? 'QUOTA_BYTES_PER_ITEM' : 'Injected storage failure',
                  };
                  callback();
                  delete context.chrome.runtime.lastError;
                }),
              );
              return;
            }
            Object.assign(stored, structuredClone(values));
            // Storage acknowledgment is asynchronous, as in the extension API.
            callbacks.push(Promise.resolve().then(callback));
          },
        },
      },
    },
    window: {
      ModelLabels: labels,
      __activeModelConfigId: 'configure-dynamic-gpt-6-1-sol',
      CSPModelPickerSelectors: { isChatWorkSurfaceSelected: (radio) => radio.mode === mode },
      getNativeChatWorkSurfaceMode: () => mode,
      triggerNativeNewConversationButton: () => {
        mode = 'work';
        menuOpen = false;
      },
      waitForNativeChatWorkSurfaceRadios: async () => radios,
      selectNativeChatWorkSurfaceMode: async (nextMode) => {
        if (scansComplete && restoreFails) return false;
        if (scansComplete && restoreUnstable) return true;
        mode = nextMode;
        return true;
      },
    },
    scrapeModelCatalogOnce: async ({ profile }) => {
      assert.equal(menuOpen, false, 'each surface must begin with stale menus collapsed');
      scans.push(profile);
      menuOpen = true;
      scansComplete = scans.length === 2;
      if (profile === failedSurface)
        return { ok: false, error: 'MODEL_REFRESH_EFFORT_STEP_FAILED' };
      const modelCatalog = profile === 'work' ? workCatalog : catalog(profile);
      const activeModelConfigId = modelCatalog.configureOptions[0].id;
      const pending = context.persist(modelCatalog, {
        profile,
        activeModelConfigId,
        waitForStorage: true,
      });
      assert.equal(
        context.MODEL_CATALOG_BY_PROFILE[profileKey(profile)].stale,
        true,
        'profile caches must not publish before storage acknowledgment',
      );
      let modelNames;
      try {
        modelNames = await pending;
      } catch (error) {
        return { ok: false, error: error.message };
      }
      return { ok: true, modelCatalog, modelNames, activeModelConfigId };
    },
  });
  vm.runInContext(
    `${persistence}
    globalThis.persist = persistScrapedModelCatalog;
    ${lifecycle}
    globalThis.refresh = refreshChatWorkModelCatalogsOnce;`,
    context,
  );
  const result = await context.refresh();
  await Promise.all(callbacks);
  assert.deepEqual(scans, ['chat', 'work'], 'one failed surface must not skip the other');
  assert.equal(menuOpen, false, 'cleanup must close the model menus');
  assert.deepEqual(stored.modelPickerKeyCodesLegacy, codes);
  assert.deepEqual(stored.modelPickerKeyCodesLatest, codes);
  if (!restoreFails && !restoreUnstable && !restoreWriteFails) {
    assert.equal(mode, initialMode);
    const initialKey = initialMode === 'work' ? 'modelCatalogLatest' : 'modelCatalogLegacy';
    assert.deepEqual(
      stored.modelCatalog,
      stored[initialKey],
      'compatibility catalog follows restored mode',
    );
  }
  const failedMode = failedSurface || storageFailsOnce;
  if (failedMode) {
    const failedKey = failedMode === 'work' ? 'modelCatalogLatest' : 'modelCatalogLegacy';
    assert.equal(stored[failedKey].stale, true, 'failed scans must retain the last valid profile');
    assert.equal(result.ok, false);
    assert.equal(
      result.error,
      storageFailsOnce
        ? 'MODEL_CATALOG_STORAGE_FAILED (Injected storage failure)'
        : 'MODEL_REFRESH_EFFORT_STEP_FAILED',
    );
  }
  return { result, stored, writes };
}

for (const initialMode of ['chat', 'work']) {
  const success = await run({ initialMode, initialMenuOpen: true });
  assert.equal(success.result.ok, true);
  assert.equal(success.result.profiles.chat.ok, true);
  assert.equal(success.result.profiles.work.ok, true);
  assert.equal(success.stored.modelNames.length, 17, 'catalog names retain slots beyond 15');
  await run({ initialMode, failedSurface: initialMode, initialMenuOpen: true });
}
const failedRestore = await run({ initialMode: 'chat', restoreFails: true });
assert.equal(
  failedRestore.result.ok,
  false,
  'a refused initial-mode restoration cannot report success',
);
assert.equal(failedRestore.result.error, 'CHAT_WORK_INITIAL_MODE_RESTORE_FAILED');
const unstableRestore = await run({ initialMode: 'chat', restoreUnstable: true });
assert.equal(
  unstableRestore.result.ok,
  false,
  'an accepted click without stable mode state is a failure',
);
assert.equal(unstableRestore.result.error, 'CHAT_WORK_INITIAL_MODE_RESTORE_FAILED');
await run({ initialMode: 'chat', storageFailsOnce: 'chat' });
const failedWrite = await run({ initialMode: 'chat', restoreWriteFails: true });
assert.equal(failedWrite.result.ok, false);
assert.match(failedWrite.result.error, /Injected storage failure/);
assert.equal(failedWrite.result.profiles.work.ok, true);
assert.equal(failedWrite.result.profiles.chat.ok, true);

const large = largeWorkCatalog();
assert.ok(syncItemBytes('modelCatalogLatest', large) > 8192, 'exercise a real sync item overflow');
const refreshed = await run({ initialMode: 'work', workCatalog: large });
assert.equal(refreshed.result.ok, true, refreshed.result.error);
assert.deepEqual(refreshed.result.modelCatalog, large, 'refresh returns full rows');
const saved = refreshed.stored.modelCatalogLatest;
assert.ok(syncItemBytes('modelCatalogLatest', saved) <= 8192);
assert.deepEqual(structuredClone(labels.expandStoredCatalog(saved)), large);
assert.deepEqual(
  refreshed.stored.modelNamesLatest.slice(16),
  large.configureOptions.map(({ label }) => label),
);
assert.equal(labels.hasProFrontendOption(saved), true);
for (const { id } of large.configureOptions) {
  assert.deepEqual(
    labels.getPopupPresentationGroups(id, [], saved),
    labels.getPopupPresentationGroups(id, [], large),
    'persisted and in-memory models must expose the same actions',
  );
}
assert.equal(labels.expandStoredCatalog(large), large, 'existing catalogs remain readable');

// Popup startup owns unavailable-slot cleanup independently of catalog refresh.
const priorChatCodes = Array(17).fill('');
priorChatCodes[0] = 'F1';
priorChatCodes[13] = 'Digit6';
priorChatCodes[16] = 'Digit1';
const filtered = labels.filterProfileKeyCodesToCatalog(priorChatCodes, 'legacy', catalog('chat'));
assert.equal(filtered[13], '', 'Chat startup drops its stale, unavailable speed binding');
assert.equal(filtered[0], 'F1');
assert.equal(filtered[16], 'Digit1');
assert.equal(priorChatCodes[13], 'Digit6', 'filtering must not mutate its input snapshot');

console.log(
  'Model refresh lifecycle, failure retention, restoration, storage and assignment boundaries pass.',
);
