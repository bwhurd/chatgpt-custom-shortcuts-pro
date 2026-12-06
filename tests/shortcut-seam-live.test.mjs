import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import composerShortcuts from '../extension/shortcuts/composer.js';
import nativeSearch from '../extension/shortcuts/search.js';
import { createShortcutSeamEvidence } from '../scripts/lib/shortcut-seam-evidence.mjs';
import {
  liveInspectionExitCode,
  normalizeContentScript as normalizeContentScriptFromAdapter,
  PILOT_ACTION_IDS,
  readInstalledManifestSlice,
  runLiveShortcutInspection,
  STANDARD_CDP_ENDPOINT,
} from '../scripts/lib/shortcut-seam-live.mjs';
import { readInstalledTargetBatch } from './playwright/lib/shortcut-target-inspection.mjs';

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const extensionId = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const mainFrameId = 'chatgpt-frame-1';
const sessionId = 'page-session-1';
const requiredPaths = ['content.js', 'shortcuts/search.js', 'shortcuts/composer.js'];

test('serialized installed manifest reader carries its normalization helper', async () => {
  const { manifest } = await localInputs();
  const expression = `(${readInstalledManifestSlice.toString()})(${normalizeContentScriptFromAdapter.toString()})`;
  const installed = JSON.parse(
    JSON.stringify(
      runInNewContext(expression, {
        chrome: {
          runtime: {
            id: extensionId,
            getManifest: () => manifest,
          },
        },
      }),
    ),
  );
  assert.equal(installed.extensionId, extensionId);
  assert.equal(installed.version, manifest.version);
  assert.deepEqual(
    installed.contentScripts,
    manifest.content_scripts
      .filter((script) => requiredPaths.every((requiredPath) => script.js?.includes(requiredPath)))
      .map(normalizeContentScript),
  );
});

function normalizeContentScript(script) {
  return {
    matches: script.matches || [],
    exclude_matches: script.exclude_matches || [],
    include_globs: script.include_globs || [],
    exclude_globs: script.exclude_globs || [],
    css: script.css || [],
    js: script.js || [],
    run_at: script.run_at || 'document_idle',
    all_frames: script.all_frames === true,
    match_about_blank: script.match_about_blank === true,
    match_origin_as_fallback: script.match_origin_as_fallback === true,
    world: script.world || 'ISOLATED',
  };
}

async function localInputs() {
  const manifest = JSON.parse(
    (await readFile(path.join(repositoryRoot, 'extension/manifest.json'), 'utf8')).replace(
      /^\uFEFF/,
      '',
    ),
  );
  const contentScripts = manifest.content_scripts.filter((script) =>
    requiredPaths.every((requiredPath) => script.js?.includes(requiredPath)),
  );
  const sources = Object.fromEntries(
    await Promise.all(
      requiredPaths.map(async (relativePath) => [
        relativePath,
        await readFile(path.join(repositoryRoot, 'extension', relativePath), 'utf8'),
      ]),
    ),
  );
  return {
    manifest,
    manifestSlice: {
      extensionId,
      manifestVersion: manifest.manifest_version,
      version: manifest.version,
      contentScripts: contentScripts.map(normalizeContentScript),
    },
    sources,
  };
}

const readyRows = PILOT_ACTION_IDS.map((actionId) => ({
  actionId,
  implementation: 'shared-resolver',
  status: 'ready',
  reason: 'one-eligible-candidate',
  candidateCount: 1,
  eligibleCount: 1,
  matchingRule: 'one-visible-composer',
  selected: { tag: 'button', role: 'button', rule: 'one-visible-composer' },
  rules: [],
}));

function fakeTarget(url = 'https://chatgpt.com/c/private-route-marker') {
  return { type: 'page', targetId: 'chatgpt-tab-1', url };
}

function createFakeWebSocketClass(scenario) {
  return class FakeWebSocket extends EventTarget {
    constructor(url) {
      super();
      scenario.socketCreated += 1;
      scenario.socketUrl = url;
      scenario.socket = this;
      this.listenersByType = new Map();
      this.readyState = 0;
      this.closed = false;
      queueMicrotask(() => {
        this.readyState = 1;
        this.dispatchEvent(new Event('open'));
      });
    }

    addEventListener(type, listener, options) {
      const listeners = this.listenersByType.get(type) || new Set();
      listeners.add(listener);
      this.listenersByType.set(type, listeners);
      super.addEventListener(type, listener, options);
    }

    removeEventListener(type, listener, options) {
      this.listenersByType.get(type)?.delete(listener);
      super.removeEventListener(type, listener, options);
    }

    get activeListenerCount() {
      return [...this.listenersByType.values()].reduce(
        (count, listeners) => count + listeners.size,
        0,
      );
    }

    send(payload) {
      const request = JSON.parse(payload);
      scenario.commands.push(request);
      queueMicrotask(async () => {
        if (scenario.dropMethods.includes(request.method)) return;
        const emit = (method, params, eventSessionId = sessionId) =>
          this.dispatchEvent(
            new MessageEvent('message', {
              data: JSON.stringify({ method, params, sessionId: eventSessionId }),
            }),
          );
        const respond = (result = {}) =>
          this.dispatchEvent(
            new MessageEvent('message', {
              data: JSON.stringify({ id: request.id, sessionId: request.sessionId, result }),
            }),
          );
        let result = {};
        if (request.method === 'Target.getTargets') {
          result = { targetInfos: scenario.targets };
        } else if (request.method === 'Target.attachToTarget') {
          result = { sessionId };
        } else if (request.method === 'Page.getFrameTree') {
          result = { frameTree: { frame: { id: mainFrameId } } };
        } else if (request.method === 'Runtime.enable') {
          for (const context of scenario.contexts)
            emit('Runtime.executionContextCreated', { context });
        } else if (request.method === 'Debugger.enable') {
          const scriptContextIds = scenario.scriptContextIds || [scenario.contexts[0]?.id || 7];
          for (const contextId of scriptContextIds) {
            for (const [index, relativePath] of requiredPaths.entries()) {
              const parsed = {
                executionContextId: contextId,
                scriptId: `script-${contextId}-${index}`,
                url: `chrome-extension://${extensionId}/${relativePath}`,
              };
              scenario.scriptSources.set(parsed.scriptId, relativePath);
              emit('Debugger.scriptParsed', parsed);
            }
          }
          if (scenario.duplicateContentScript)
            emit('Debugger.scriptParsed', {
              executionContextId: scenario.contexts[0]?.id || 7,
              scriptId: `script-${scenario.contexts[0]?.id || 7}-duplicate-content`,
              url: `chrome-extension://${extensionId}/content.js`,
            });
        } else if (request.method === 'Runtime.evaluate') {
          if (request.params.expression.includes('readInstalledManifestSlice')) {
            result = scenario.manifestEvaluationError
              ? { exceptionDetails: { text: 'private evaluation detail' } }
              : { result: { value: scenario.manifestSlice } };
          } else if (request.params.expression.includes('readShortcutSeamTrace')) {
            scenario.traceEvaluations += 1;
            result = { result: { value: scenario.traceResult } };
          } else if (request.params.expression.includes('readShortcutSeamWatch')) {
            scenario.watchEvaluations += 1;
            result = { result: { value: scenario.watchResult } };
          } else if (request.params.expression.includes('readInstalledTargetBatch')) {
            scenario.batchEvaluations += 1;
            if (scenario.contextLossDuringInspection)
              emit('Runtime.executionContextDestroyed', {
                executionContextId: scenario.contexts[0]?.id || 7,
              });
            result = scenario.inspectionEvaluationError
              ? { exceptionDetails: { text: 'private evaluation detail' } }
              : { result: { value: scenario.rows } };
          }
        } else if (request.method === 'Debugger.getScriptSource') {
          const relativePath = scenario.scriptSources.get(request.params.scriptId);
          result = {
            scriptSource:
              scenario.sourceOverrides[relativePath] ?? scenario.sources[relativePath] ?? '',
          };
        }
        respond(result);
      });
    }

    close() {
      this.closed = true;
      this.readyState = 3;
      this.dispatchEvent(new Event('close'));
    }
  };
}

async function runScenario(overrides = {}) {
  const local = await localInputs();
  const scenario = {
    targets: [fakeTarget()],
    contexts: [
      {
        id: 7,
        name: 'ChatGPT Custom Shortcuts Pro',
        origin: `chrome-extension://${extensionId}`,
        auxData: { frameId: mainFrameId, isDefault: false },
      },
    ],
    manifestSlice: local.manifestSlice,
    sources: local.sources,
    sourceOverrides: {},
    rows: readyRows,
    commands: [],
    scriptSources: new Map(),
    socketCreated: 0,
    socket: null,
    pageUrl: null,
    watchMs: 0,
    traceMs: 0,
    traceEvaluations: 0,
    traceResult: null,
    dropMethods: [],
    batchEvaluations: 0,
    watchEvaluations: 0,
    watchResult: {
      status: 'observed',
      rows: readyRows,
      changes: [
        {
          row: {
            actionId: PILOT_ACTION_IDS[0],
            stateId: 'sidebar-expanded',
            implementation: 'shared-resolver',
            status: 'ready',
            reason: 'one-eligible-candidate',
            matchingRule: 'named-search-sprites',
            rules: [
              { id: 'named-search-sprites', candidateCount: 1, eligibleCount: 1 },
              { id: 'observed-titlebar-paths', candidateCount: 0, eligibleCount: 0 },
            ],
          },
        },
      ],
      durationMs: 1000,
      stopReason: 'expired',
      scanCount: 3,
      mutationBatchCount: 1,
      uncoveredGroups: [],
      observedRoots: ['search-sidebar-header'],
      observerCountAfterStop: 0,
    },
    contextLossDuringInspection: false,
    duplicateContentScript: false,
    ...overrides,
  };
  const fetchImpl = async (_url, options) => {
    assert.equal(options.redirect, 'manual');
    if (scenario.httpStatus && scenario.httpStatus !== 200)
      return new Response('', {
        status: scenario.httpStatus,
        headers: { location: 'https://elsewhere.invalid/' },
      });
    return new Response(
      JSON.stringify({
        webSocketDebuggerUrl:
          scenario.socketUrlOverride || 'ws://127.0.0.1:9333/devtools/browser/test-session',
      }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    );
  };
  const result = await runLiveShortcutInspection({
    actionIds: scenario.actionIds || PILOT_ACTION_IDS,
    pageUrl: scenario.pageUrl,
    targetId: scenario.targetId,
    endpoint: STANDARD_CDP_ENDPOINT,
    root: repositoryRoot,
    fetchImpl,
    WebSocketImpl: createFakeWebSocketClass(scenario),
    watchMs: scenario.watchMs,
    traceMs: scenario.traceMs,
    profileCheck: async () => {
      if (scenario.profileFailure) throw new Error('profile check failed');
    },
    requestTimeoutMs: 300,
    socketOpenTimeoutMs: 300,
  });
  return { result, scenario };
}

test('live scan attests source before one redacted batch DOM read and cleans up CDP', async () => {
  const { result, scenario } = await runScenario();
  assert.equal(result.status, 'observed');
  assert.equal(result.proofScope, 'installed-isolated-world-target-resolution-only');
  assert.deepEqual(
    result.rows.map((row) => row.actionId),
    PILOT_ACTION_IDS,
  );
  assert.equal(scenario.batchEvaluations, 1);
  assert.equal(scenario.socketCreated, 1);
  assert.equal(
    scenario.commands.some((command) => command.method === 'Target.detachFromTarget'),
    true,
  );
  assert.equal(scenario.socket.closed, true);
  assert.equal(scenario.socket.activeListenerCount, 0);
  assert.equal(JSON.stringify(result).includes('private-route-marker'), false);
  assert.equal(scenario.socketUrl, 'ws://127.0.0.1:9333/devtools/browser/test-session');
});

test('live trace waits for the bounded session, validates outcomes and marks missed actions unobserved', async () => {
  const actionIds = [PILOT_ACTION_IDS[0], PILOT_ACTION_IDS[1]];
  const traceResult = {
    status: 'observed',
    stopReason: 'expired',
    durationMs: 5000,
    attempts: [
      {
        actionId: PILOT_ACTION_IDS[0],
        token: 'attempt-1',
        stateId: 'sidebar-expanded',
        trusted: true,
        accepted: true,
        defaultPrevented: true,
        steps: [
          {
            phase: 'resolver',
            atMs: 1,
            stateId: 'sidebar-expanded',
            status: 'ready',
            reason: 'one-eligible-candidate',
            matchingRule: 'named-search-sprites',
            candidateCount: 1,
            eligibleCount: 1,
          },
          { phase: 'method', atMs: 2, method: 'click', stage: 'search-target' },
          { phase: 'method-result', atMs: 3, method: 'click', returned: true },
          {
            phase: 'postcondition',
            atMs: 5,
            kind: 'search-dialog-new',
            status: 'passed',
          },
        ],
        outcome: 'success',
        reason: 'new-search-popup',
      },
    ],
    unobservedActionIds: [PILOT_ACTION_IDS[1]],
    observerCountAfterStop: 0,
  };
  const { result, scenario } = await runScenario({ actionIds, traceMs: 5000, traceResult });
  assert.equal(result.status, 'observed');
  assert.equal(result.proofScope, 'installed-isolated-world-shortcut-outcome');
  assert.deepEqual(result.rows, []);
  assert.equal(scenario.batchEvaluations, 0);
  assert.equal(scenario.traceEvaluations, 1);
  assert.equal(result.trace.attempts[0].outcome, 'success');
  assert.deepEqual(result.trace.unobservedActionIds, [PILOT_ACTION_IDS[1]]);
  assert.equal(result.trace.observerCountAfterStop, 0);
  assert.equal(liveInspectionExitCode(result), 2);
  assert.equal(
    scenario.commands.find((command) =>
      command.params?.expression?.includes('readShortcutSeamTrace'),
    )?.params.timeout,
    10000,
  );
  assert.equal(scenario.socket.closed, true);
  assert.equal(scenario.socket.activeListenerCount, 0);
});

test('semantic navigation and expanded composer menu produce stateful structural evidence', () => {
  const prior = new Map(
    ['CSPShortcuts', 'document', 'getComputedStyle'].map((key) => [
      key,
      Object.getOwnPropertyDescriptor(globalThis, key),
    ]),
  );
  const node = (attributes = {}) => ({
    isConnected: true,
    hidden: false,
    disabled: false,
    attributes: new Map(Object.entries(attributes)),
    getAttribute(name) {
      return this.attributes.get(name) ?? null;
    },
    getBoundingClientRect() {
      return { width: 100, height: 30 };
    },
    querySelectorAll() {
      return [];
    },
  });
  const controls = [node()];
  const navigation = node();
  navigation.querySelectorAll = (selector) =>
    selector === 'a, button, [role="button"]' ? controls : [];
  const opener = node({ 'aria-expanded': 'true' });
  const rows = new Map([
    [
      'shortcutKeySearchConversationHistory',
      {
        actionId: 'shortcutKeySearchConversationHistory',
        implementation: 'shared-resolver',
        status: 'missing',
        reason: 'no-eligible-native-search-control',
        rules: [],
      },
    ],
    [
      'shortcutKeyStudy',
      {
        actionId: 'shortcutKeyStudy',
        implementation: 'shared-resolver',
        status: 'needs-state',
        reason: 'study-menu-or-query-not-ready',
        matchingRule: 'visible-study-menu-item',
        rules: [],
      },
    ],
  ]);
  globalThis.document = {
    querySelector: () => null,
    querySelectorAll(selector) {
      if (selector === 'nav[role="navigation"]') return [navigation];
      if (selector === 'composer-plus') return [opener];
      return [];
    },
  };
  globalThis.getComputedStyle = () => ({ display: 'block', visibility: 'visible' });
  globalThis.CSPShortcuts = {
    search: { sourceSignature: 'search-signature' },
    composer: {
      sourceSignature: 'composer-signature',
      OPENER_SELECTORS: ['composer-plus'],
    },
    inspectMany(actionIds) {
      return actionIds.map((actionId) => rows.get(actionId));
    },
  };
  const restoreGlobals = () => {
    for (const [key, descriptor] of prior) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  };
  try {
    const expanded = readInstalledTargetBatch(
      ['shortcutKeySearchConversationHistory', 'shortcutKeyStudy'],
      { search: 'search-signature', composer: 'composer-signature' },
    );
    assert.equal(expanded[0].stateId, 'sidebar-expanded');
    assert.equal(expanded[1].stateId, 'study-menu-open');
    assert.equal(expanded[1].status, 'missing');
    assert.equal(expanded[1].reason, 'study-item-missing-in-open-menu');

    controls.length = 0;
    opener.attributes.set('aria-expanded', 'false');
    const collapsed = readInstalledTargetBatch(
      ['shortcutKeySearchConversationHistory', 'shortcutKeyStudy'],
      { search: 'search-signature', composer: 'composer-signature' },
    );
    assert.equal(collapsed[0].stateId, 'sidebar-collapsed');
    assert.equal(collapsed[1].stateId, 'study-state-unknown');
    assert.equal(collapsed[1].status, 'needs-state');
  } finally {
    restoreGlobals();
  }
});

test('missing native targets omit a null matching rule so live rows can be saved as evidence', async () => {
  const missingSearch = {
    ...readyRows[0],
    stateId: 'sidebar-state-unknown',
    status: 'missing',
    reason: 'no-eligible-native-search-control',
    matchingRule: null,
    selected: null,
    rules: [{ id: 'named-search-sprites', candidateCount: 0, eligibleCount: 0 }],
  };
  const { result } = await runScenario({ rows: [missingSearch, ...readyRows.slice(1)] });
  assert.equal(result.status, 'observed');
  assert.equal(result.rows[0].status, 'missing');
  assert.equal(Object.hasOwn(result.rows[0], 'matchingRule'), false);
  assert.doesNotThrow(() =>
    createShortcutSeamEvidence({
      rows: result.rows,
      contractHash: '0'.repeat(64),
      sourceHashes: result.attestation.sourceFiles,
    }),
  );
});

test('opt-in live watch uses one bounded await, reports sanitized changes and confirms observer teardown', async () => {
  const { result, scenario } = await runScenario({ watchMs: 1000 });
  assert.equal(result.status, 'observed');
  assert.equal(result.watch.stopReason, 'expired');
  assert.equal(result.watch.observerCountAfterStop, 0);
  assert.equal(result.watch.scanCount, 3);
  assert.equal(result.watch.changes.length, 1);
  assert.equal(result.watch.changes[0].row.matchingRule, 'named-search-sprites');
  assert.equal(result.watch.changes[0].row.rules[0].eligibleCount, 1);
  assert.equal(scenario.watchEvaluations, 1);
  assert.equal(scenario.batchEvaluations, 0);
  const watchCommand = scenario.commands.find(
    (request) =>
      request.method === 'Runtime.evaluate' &&
      request.params.expression.includes('readShortcutSeamWatch'),
  );
  assert.equal(watchCommand.params.awaitPromise, true);
  assert.equal(watchCommand.params.timeout, 6000);
  assert.ok(
    watchCommand.params.expression.includes(
      JSON.stringify({
        search: nativeSearch.sourceSignature,
        composer: composerShortcuts.sourceSignature,
      }),
    ),
  );
  assert.equal(scenario.socket.closed, true);
});

test('an exact page URL resolves tab ambiguity without entering the result', async () => {
  const selectedUrl = 'https://chatgpt.com/c/second-private-marker';
  const { result, scenario } = await runScenario({
    pageUrl: selectedUrl,
    targets: [fakeTarget(), { ...fakeTarget(selectedUrl), targetId: 'chatgpt-tab-2' }],
  });
  assert.equal(result.status, 'observed');
  assert.equal(
    scenario.commands.find((command) => command.method === 'Target.attachToTarget').params.targetId,
    'chatgpt-tab-2',
  );
  assert.equal(JSON.stringify(result).includes('second-private-marker'), false);
});

test('an exact target ID selects one of two identical page URLs', async () => {
  const sameUrl = 'https://chatgpt.com/';
  const selectedTargetId = 'second-chatgpt-tab';
  const { result, scenario } = await runScenario({
    pageUrl: sameUrl,
    targetId: selectedTargetId,
    targets: [fakeTarget(sameUrl), { ...fakeTarget(sameUrl), targetId: selectedTargetId }],
  });
  assert.equal(result.status, 'observed');
  assert.equal(
    scenario.commands.find((command) => command.method === 'Target.attachToTarget').params.targetId,
    selectedTargetId,
  );
  assert.equal(JSON.stringify(result).includes(selectedTargetId), false);
});

test('stale content.js is rejected even when both resolver modules match', async () => {
  const { result, scenario } = await runScenario({
    sourceOverrides: { 'content.js': 'stale content script' },
  });
  assert.deepEqual(result, { status: 'unavailable', reasonCode: 'installed-source-mismatch' });
  assert.equal(scenario.batchEvaluations, 0);
});

test('line-ending-only source changes normalize and the installed manifest must match', async (t) => {
  await t.test('CRLF source canonicalization', async () => {
    const local = await localInputs();
    const sourceOverrides = Object.fromEntries(
      requiredPaths.map((relativePath) => [
        relativePath,
        local.sources[relativePath].replace(/\n/g, '\r\n'),
      ]),
    );
    const { result } = await runScenario({ sourceOverrides });
    assert.equal(result.status, 'observed');
  });

  await t.test('installed manifest version mismatch', async () => {
    const local = await localInputs();
    const { result } = await runScenario({
      manifestSlice: { ...local.manifestSlice, version: '0.0.0' },
    });
    assert.equal(result.reasonCode, 'installed-manifest-mismatch');
  });
});

test('multiple candidate tabs and extension worlds fail closed', async (t) => {
  await t.test('multiple ChatGPT tabs', async () => {
    const { result, scenario } = await runScenario({
      targets: [fakeTarget(), { ...fakeTarget('https://chatgpt.com/'), targetId: 'chatgpt-tab-2' }],
    });
    assert.equal(result.reasonCode, 'chatgpt-tab-ambiguous');
    assert.equal(
      scenario.commands.some((command) => command.method === 'Target.attachToTarget'),
      false,
    );
  });

  await t.test('multiple source-complete extension worlds', async () => {
    const { result } = await runScenario({
      contexts: [
        {
          id: 7,
          name: 'ChatGPT Custom Shortcuts Pro',
          origin: `chrome-extension://${extensionId}`,
          auxData: { frameId: mainFrameId, isDefault: false },
        },
        {
          id: 8,
          name: 'ChatGPT Custom Shortcuts Pro',
          origin: `chrome-extension://${extensionId}`,
          auxData: { frameId: mainFrameId, isDefault: false },
        },
      ],
      scriptContextIds: [7, 8],
    });
    assert.equal(result.reasonCode, 'extension-context-ambiguous');
    assert.equal(result.matchingWorldCount, 2);
  });

  await t.test('unrelated extension world without the registered runtime sources', async () => {
    const { result, scenario } = await runScenario({
      contexts: [
        {
          id: 7,
          name: 'ChatGPT Custom Shortcuts Pro',
          origin: `chrome-extension://${extensionId}`,
          auxData: { frameId: mainFrameId, isDefault: false },
        },
        {
          id: 8,
          name: 'ChatGPT Custom Shortcuts Pro',
          origin: `chrome-extension://${extensionId}`,
          auxData: { frameId: mainFrameId, isDefault: false },
        },
      ],
      scriptContextIds: [8],
    });
    assert.equal(result.status, 'observed');
    const manifestRead = scenario.commands.find(
      (command) =>
        command.method === 'Runtime.evaluate' &&
        command.params.expression.includes('readInstalledManifestSlice'),
    );
    assert.equal(manifestRead.params.contextId, 8);
  });
});

test('wrong extension and wrong frame are reported as unavailable', async (t) => {
  await t.test('wrong extension world name', async () => {
    const { result } = await runScenario({
      contexts: [
        {
          id: 7,
          name: 'Other Extension',
          origin: `chrome-extension://${extensionId}`,
          auxData: { frameId: mainFrameId, isDefault: false },
        },
      ],
    });
    assert.equal(result.reasonCode, 'extension-context-unavailable');
  });

  await t.test('matching extension in a child frame', async () => {
    const { result } = await runScenario({
      contexts: [
        {
          id: 7,
          name: 'ChatGPT Custom Shortcuts Pro',
          origin: `chrome-extension://${extensionId}`,
          auxData: { frameId: 'nested-frame', isDefault: false },
        },
      ],
    });
    assert.equal(result.reasonCode, 'extension-context-unavailable');
  });
});

test('context loss, missing standard profile, redirects and external debugger sockets refuse the scan', async (t) => {
  await t.test('CDP command timeout closes the socket and removes listeners', async () => {
    const { result, scenario } = await runScenario({ dropMethods: ['Target.getTargets'] });
    assert.equal(result.reasonCode, 'debugger-command-timeout');
    assert.equal(scenario.socket.closed, true);
    assert.equal(scenario.socket.activeListenerCount, 0);
  });

  await t.test('context lost during the batch read', async () => {
    const { result, scenario } = await runScenario({ contextLossDuringInspection: true });
    assert.equal(result.reasonCode, 'extension-context-lost');
    assert.equal(scenario.socketCreated, 1);
  });

  await t.test('standard profile cannot be verified', async () => {
    let fetchCalls = 0;
    const local = await localInputs();
    const scenario = { profileFailure: true };
    const result = await runLiveShortcutInspection({
      actionIds: PILOT_ACTION_IDS,
      root: repositoryRoot,
      fetchImpl: async () => {
        fetchCalls += 1;
        return new Response('{}');
      },
      WebSocketImpl: createFakeWebSocketClass({
        ...local,
        commands: [],
        scriptSources: new Map(),
        socketCreated: 0,
        sources: local.sources,
      }),
      profileCheck: async () => {
        if (scenario.profileFailure) throw new Error('not the standard profile');
      },
    });
    assert.equal(result.reasonCode, 'standard-profile-unverified');
    assert.equal(fetchCalls, 0);
  });

  await t.test('HTTP redirect is refused', async () => {
    const local = await localInputs();
    const result = await runLiveShortcutInspection({
      actionIds: PILOT_ACTION_IDS,
      root: repositoryRoot,
      fetchImpl: async () =>
        new Response('', { status: 302, headers: { location: 'https://elsewhere.invalid/' } }),
      WebSocketImpl: createFakeWebSocketClass({
        ...local,
        commands: [],
        scriptSources: new Map(),
        socketCreated: 0,
        sources: local.sources,
      }),
      profileCheck: async () => {},
    });
    assert.equal(result.reasonCode, 'debug-endpoint-redirected');
  });

  await t.test('debugger socket outside 127.0.0.1:9333 is refused', async () => {
    const { result, scenario } = await runScenario({
      socketUrlOverride: 'ws://localhost:9333/devtools/browser/test-session',
    });
    assert.equal(result.reasonCode, 'debugger-socket-outside-endpoint');
    assert.equal(scenario.socketCreated, 0);
  });
});

test('invalid live diagnostic fields are rejected instead of printed', async () => {
  const { result } = await runScenario({
    rows: PILOT_ACTION_IDS.map((actionId) => ({
      actionId,
      status: 'ready',
      reason: 'page text should not become a diagnostic reason',
    })),
  });
  assert.deepEqual(result, { status: 'unavailable', reasonCode: 'inspection-result-invalid' });
});

test('manifest and target evaluation failures stay classified and redacted', async (t) => {
  await t.test('installed manifest evaluation failure', async () => {
    const { result, scenario } = await runScenario({ manifestEvaluationError: true });
    assert.deepEqual(result, {
      status: 'unavailable',
      reasonCode: 'installed-manifest-evaluation-exception',
    });
    assert.equal(scenario.batchEvaluations, 0);
  });

  await t.test('target evaluation failure', async () => {
    const { result, scenario } = await runScenario({ inspectionEvaluationError: true });
    assert.deepEqual(result, {
      status: 'unavailable',
      reasonCode: 'inspection-evaluation-exception',
    });
    assert.equal(scenario.batchEvaluations, 1);
  });
});
