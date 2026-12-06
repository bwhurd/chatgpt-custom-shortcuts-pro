import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import composerShortcuts from '../../extension/shortcuts/composer.js';
import nativeSearch from '../../extension/shortcuts/search.js';
import {
  isNewSearchChatsPopup,
  readSearchChatsPopup,
} from '../../tests/playwright/lib/search-chats-popup.mjs';
import { readInstalledTargetBatch } from '../../tests/playwright/lib/shortcut-target-inspection.mjs';
import { readShortcutSeamTrace } from './shortcut-seam-trace.mjs';
import { validateShortcutSeamTraceSession } from './shortcut-seam-trace-evidence.mjs';
import { readShortcutSeamWatch } from './shortcut-seam-watch.mjs';

export const STANDARD_CDP_ENDPOINT = 'http://127.0.0.1:9333';
export const PILOT_ACTION_IDS = Object.freeze([
  'shortcutKeySearchConversationHistory',
  'shortcutKeyActivateInput',
  'shortcutKeyStudy',
]);

const REQUIRED_SCRIPT_PATHS = Object.freeze([
  'content.js',
  'shortcuts/search.js',
  'shortcuts/composer.js',
]);
const EXTENSION_WORLD_NAME = 'ChatGPT Custom Shortcuts Pro';
const REQUEST_TIMEOUT_MS = 5000;
const SOCKET_OPEN_TIMEOUT_MS = 5000;
const JSON_TIMEOUT_MS = 2500;
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export class LiveInspectionError extends Error {
  constructor(reasonCode, details = {}) {
    super(reasonCode);
    this.name = 'LiveInspectionError';
    this.reasonCode = reasonCode;
    this.details = details;
  }
}

function unavailable(reasonCode, details = {}) {
  const result = { status: 'unavailable', reasonCode };
  if (
    Number.isInteger(details.matchingWorldCount) &&
    details.matchingWorldCount > 0 &&
    details.matchingWorldCount <= 100
  )
    result.matchingWorldCount = details.matchingWorldCount;
  return result;
}

function allowedEndpoint(endpoint) {
  let parsed;
  try {
    parsed = new URL(endpoint);
  } catch {
    throw new LiveInspectionError('endpoint-not-allowed');
  }
  if (
    parsed.protocol !== 'http:' ||
    parsed.hostname !== '127.0.0.1' ||
    parsed.port !== '9333' ||
    parsed.username ||
    parsed.password ||
    parsed.pathname !== '/' ||
    parsed.search ||
    parsed.hash
  )
    throw new LiveInspectionError('endpoint-not-allowed');
  return parsed;
}

function validatePageUrl(pageUrl) {
  if (!pageUrl) return null;
  let parsed;
  try {
    parsed = new URL(pageUrl);
  } catch {
    throw new LiveInspectionError('page-url-not-eligible');
  }
  if (
    parsed.protocol !== 'https:' ||
    !(parsed.hostname === 'chatgpt.com' || parsed.hostname.endsWith('.chatgpt.com')) ||
    parsed.username ||
    parsed.password
  )
    throw new LiveInspectionError('page-url-not-eligible');
  return parsed.href;
}

function isEligiblePageTarget(target) {
  if (target?.type !== 'page' || typeof target.url !== 'string') return false;
  try {
    return validatePageUrl(target.url) !== null;
  } catch {
    return false;
  }
}

function validateDebuggerSocketUrl(socketUrl, endpoint) {
  let parsed;
  try {
    parsed = new URL(socketUrl);
  } catch {
    throw new LiveInspectionError('debugger-socket-url-invalid');
  }
  if (
    parsed.protocol !== 'ws:' ||
    parsed.hostname !== endpoint.hostname ||
    parsed.port !== endpoint.port ||
    parsed.username ||
    parsed.password ||
    !/^\/devtools\/browser\/[A-Za-z0-9._-]+$/.test(parsed.pathname) ||
    parsed.search ||
    parsed.hash
  )
    throw new LiveInspectionError('debugger-socket-outside-endpoint');
  return parsed.href;
}

async function fetchJson(fetchImpl, url) {
  let response;
  try {
    response = await fetchImpl(url, {
      redirect: 'manual',
      signal: AbortSignal.timeout(JSON_TIMEOUT_MS),
    });
  } catch {
    throw new LiveInspectionError('debug-endpoint-unavailable');
  }
  if (response?.status >= 300 && response.status < 400)
    throw new LiveInspectionError('debug-endpoint-redirected');
  if (!response?.ok || response.status !== 200)
    throw new LiveInspectionError('debug-endpoint-unavailable');
  if (response.url && response.url !== url.href)
    throw new LiveInspectionError('debug-endpoint-redirected');
  let text;
  try {
    text = await response.text();
  } catch {
    throw new LiveInspectionError('debug-endpoint-response-invalid');
  }
  if (text.length > 65536) throw new LiveInspectionError('debug-endpoint-response-invalid');
  try {
    return JSON.parse(text);
  } catch {
    throw new LiveInspectionError('debug-endpoint-response-invalid');
  }
}

function openSocket(socket, timeoutMs = SOCKET_OPEN_TIMEOUT_MS) {
  if (socket.readyState === 1) return Promise.resolve();
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      socket.removeEventListener('open', onOpen);
      socket.removeEventListener('error', onError);
      socket.removeEventListener('close', onClose);
      if (error) reject(error);
      else resolve();
    };
    const onOpen = () => finish();
    const onError = () => finish(new LiveInspectionError('debugger-socket-unavailable'));
    const onClose = () => finish(new LiveInspectionError('debugger-socket-closed'));
    const timer = setTimeout(
      () => finish(new LiveInspectionError('debugger-socket-timeout')),
      timeoutMs,
    );
    socket.addEventListener('open', onOpen);
    socket.addEventListener('error', onError);
    socket.addEventListener('close', onClose);
  });
}

class CdpWebSocketClient {
  constructor(socket, requestTimeoutMs = REQUEST_TIMEOUT_MS) {
    this.socket = socket;
    this.requestTimeoutMs = requestTimeoutMs;
    this.nextId = 0;
    this.pending = new Map();
    this.listeners = new Map();
    this.disposed = false;
    this.onMessage = (event) => this.#receive(event.data);
    this.onError = () => this.#failPending(new LiveInspectionError('debugger-socket-error'));
    this.onClose = () => this.#failPending(new LiveInspectionError('debugger-socket-closed'));
    socket.addEventListener('message', this.onMessage);
    socket.addEventListener('error', this.onError);
    socket.addEventListener('close', this.onClose);
  }

  #receive(data) {
    let message;
    try {
      message = JSON.parse(typeof data === 'string' ? data : String(data));
    } catch {
      this.#failPending(new LiveInspectionError('debugger-response-invalid'));
      return;
    }
    if (Number.isInteger(message.id)) {
      const pending = this.pending.get(message.id);
      if (!pending) return;
      clearTimeout(pending.timer);
      this.pending.delete(message.id);
      if (message.error) pending.reject(new LiveInspectionError('debugger-command-failed'));
      else pending.resolve(message.result || {});
      return;
    }
    if (typeof message.method !== 'string') return;
    for (const listener of this.listeners.get(message.method) || []) {
      try {
        listener(message.params || {}, message.sessionId || null);
      } catch {
        // Event observers cannot break protocol response delivery.
      }
    }
  }

  #failPending(error) {
    for (const pending of this.pending.values()) {
      clearTimeout(pending.timer);
      pending.reject(error);
    }
    this.pending.clear();
  }

  on(method, listener) {
    const listeners = this.listeners.get(method) || new Set();
    listeners.add(listener);
    this.listeners.set(method, listeners);
    return () => {
      listeners.delete(listener);
      if (!listeners.size) this.listeners.delete(method);
    };
  }

  send(method, params = {}, sessionId = undefined) {
    if (this.disposed || this.socket.readyState !== 1)
      return Promise.reject(new LiveInspectionError('debugger-socket-closed'));
    const id = ++this.nextId;
    const packet = { id, method, params };
    if (sessionId) packet.sessionId = sessionId;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new LiveInspectionError('debugger-command-timeout'));
      }, this.requestTimeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      try {
        this.socket.send(JSON.stringify(packet));
      } catch {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(new LiveInspectionError('debugger-socket-error'));
      }
    });
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.#failPending(new LiveInspectionError('debugger-socket-closed'));
    this.listeners.clear();
    this.socket.removeEventListener('message', this.onMessage);
    this.socket.removeEventListener('error', this.onError);
    this.socket.removeEventListener('close', this.onClose);
    try {
      if (this.socket.readyState < 2) this.socket.close(1000, 'inspection complete');
    } catch {
      // Close is best-effort after all listeners and pending commands are cleared.
    }
  }
}

function normalizeLineEndings(source) {
  return String(source)
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n');
}

export function normalizeContentScript(script) {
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

function relevantContentScripts(manifest) {
  return (manifest.content_scripts || [])
    .filter((script) =>
      REQUIRED_SCRIPT_PATHS.every((requiredPath) => script.js?.includes(requiredPath)),
    )
    .map(normalizeContentScript);
}

export function readInstalledManifestSlice(normalizeContentScriptFn) {
  const manifest = globalThis.chrome?.runtime?.getManifest?.();
  if (!manifest || typeof globalThis.chrome?.runtime?.id !== 'string') return null;
  return {
    extensionId: globalThis.chrome.runtime.id,
    manifestVersion: manifest.manifest_version,
    version: manifest.version,
    contentScripts: (manifest.content_scripts || [])
      .filter((script) =>
        ['content.js', 'shortcuts/search.js', 'shortcuts/composer.js'].every((path) =>
          script.js?.includes(path),
        ),
      )
      .map(normalizeContentScriptFn),
  };
}

function requiredSourcePathFromScriptUrl(scriptUrl) {
  try {
    const parsed = new URL(scriptUrl);
    if (parsed.protocol !== 'chrome-extension:' || !/^[a-p]{32}$/.test(parsed.hostname))
      return null;
    const scriptPath = decodeURIComponent(parsed.pathname.slice(1));
    return REQUIRED_SCRIPT_PATHS.includes(scriptPath) ? scriptPath : null;
  } catch {
    return null;
  }
}

function sourcePathFromScriptUrl(scriptUrl, extensionId) {
  try {
    if (new URL(scriptUrl).hostname !== extensionId) return null;
  } catch {
    return null;
  }
  return requiredSourcePathFromScriptUrl(scriptUrl);
}

function extensionIdFromContext(context) {
  if (
    context?.name !== EXTENSION_WORLD_NAME ||
    context.auxData?.isDefault !== false ||
    typeof context.origin !== 'string'
  )
    return null;
  try {
    const origin = new URL(context.origin);
    return origin.protocol === 'chrome-extension:' && /^[a-p]{32}$/.test(origin.hostname)
      ? origin.hostname
      : null;
  } catch {
    return null;
  }
}

function hasUnambiguousRequiredSources(context, parsedScripts) {
  const extensionId = extensionIdFromContext(context);
  if (!extensionId) return false;
  return REQUIRED_SCRIPT_PATHS.every(
    (relativePath) =>
      parsedScripts.filter(
        (script) =>
          script.executionContextId === context.id &&
          sourcePathFromScriptUrl(script.url, extensionId) === relativePath,
      ).length === 1,
  );
}

function resultFromRuntimeEvaluation(response, reasonPrefix = 'inspection') {
  if (response?.exceptionDetails) {
    const exceptionClass = response.exceptionDetails.exception?.className;
    const safeExceptionClasses = {
      Error: 'error',
      EvalError: 'eval-error',
      RangeError: 'range-error',
      ReferenceError: 'reference-error',
      SyntaxError: 'syntax-error',
      TypeError: 'type-error',
      URIError: 'uri-error',
    };
    const suffix = safeExceptionClasses[exceptionClass]
      ? `-${safeExceptionClasses[exceptionClass]}`
      : '';
    throw new LiveInspectionError(`${reasonPrefix}-evaluation-exception${suffix}`);
  }
  if (!Object.hasOwn(response?.result || {}, 'value'))
    throw new LiveInspectionError(`${reasonPrefix}-evaluation-result-absent`);
  return response.result.value;
}

function sanitizeDiagnostic(row, expectedActionId) {
  const statuses = new Set(['ready', 'missing', 'ambiguous', 'needs-state', 'unavailable']);
  const reasons = new Set([
    'one-eligible-candidate',
    'multiple-equal-priority-candidates',
    'unknown-target',
    'document-unavailable',
    'ambiguous-sidebar-popover-opener',
    'sidebar-popover-not-ready',
    'no-eligible-native-search-control',
    'no-eligible-composer',
    'multiple-composers-without-active-owner',
    'one-eligible-composer',
    'multiple-selected-study-controls',
    'study-selected',
    'multiple-study-controls',
    'one-eligible-study-item',
    'study-menu-or-query-not-ready',
    'study-item-missing-in-open-menu',
    'study-opener-unavailable',
    'legacy-resolver',
    'extension-module-missing-or-stale',
    'batch-inspection-facade-unavailable',
    'inspection-evaluation-failed',
    'inspection-result-invalid',
  ]);
  const stateIds = new Set([
    'sidebar-expanded',
    'sidebar-collapsed',
    'sidebar-state-unknown',
    'composer-present',
    'composer-state-unknown',
    'study-selected',
    'study-menu-open',
    'study-state-unknown',
  ]);
  if (
    !row ||
    typeof row !== 'object' ||
    Array.isArray(row) ||
    row.actionId !== expectedActionId ||
    !statuses.has(row.status) ||
    !reasons.has(row.reason)
  )
    throw new LiveInspectionError('inspection-result-invalid');
  const count = (value) => {
    if (!Number.isInteger(value) || value < 0 || value > 100000)
      throw new LiveInspectionError('inspection-result-invalid');
    return value;
  };
  const safeId = (value) => {
    if (value === null || value === undefined) return null;
    if (typeof value !== 'string' || !/^[a-z0-9][a-z0-9-]{0,79}$/.test(value))
      throw new LiveInspectionError('inspection-result-invalid');
    return value;
  };
  const output = {
    actionId: expectedActionId,
    stateId: stateIds.has(row.stateId)
      ? row.stateId
      : expectedActionId === 'shortcutKeySearchConversationHistory'
        ? 'sidebar-state-unknown'
        : expectedActionId === 'shortcutKeyActivateInput'
          ? 'composer-state-unknown'
          : 'study-state-unknown',
    implementation: row.implementation === 'shared-resolver' ? 'shared-resolver' : 'legacy',
    status: row.status,
    reason: row.reason,
  };
  if (row.candidateCount !== undefined) output.candidateCount = count(row.candidateCount);
  if (row.eligibleCount !== undefined) output.eligibleCount = count(row.eligibleCount);
  const matchingRule = safeId(row.matchingRule);
  if (matchingRule !== null) output.matchingRule = matchingRule;
  if (Array.isArray(row.rules)) {
    if (row.rules.length > 32) throw new LiveInspectionError('inspection-result-invalid');
    output.rules = row.rules.map((rule) => ({
      id: safeId(rule?.id),
      candidateCount: count(rule?.candidateCount),
      eligibleCount: count(rule?.eligibleCount),
    }));
  }
  if (row.selected !== null && row.selected !== undefined) {
    const standardTags = new Set(['a', 'button', 'div', 'input', 'span', 'textarea']);
    const standardRoles = new Set(['button', 'menuitem', 'textbox']);
    output.selected = {
      tag: standardTags.has(row.selected.tag) ? row.selected.tag : 'other',
      ...(standardRoles.has(row.selected.role) ? { role: row.selected.role } : {}),
      ...(safeId(row.selected.rule) ? { rule: safeId(row.selected.rule) } : {}),
      ...(safeId(row.selected.kind) ? { kind: safeId(row.selected.kind) } : {}),
    };
  }
  if (row.preparation !== undefined) {
    if (row.preparation?.targetId !== 'narrow-sidebar-popover')
      throw new LiveInspectionError('inspection-result-invalid');
    output.preparation = {
      targetId: 'narrow-sidebar-popover',
      eligibleCount: count(row.preparation.eligibleCount),
    };
  }
  return output;
}

function standardProfileDirectory() {
  const appData = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  return path.join(appData, 'Google', 'Chrome', 'User Data', 'CodexCleanProfile');
}

function verifyStandardProfile(profileDirectory = standardProfileDirectory(), root = ROOT) {
  if (process.platform !== 'win32' || process.env.CI)
    throw new LiveInspectionError('standard-profile-requires-local-windows');
  const preflight = spawnSync(
    'powershell.exe',
    [
      '-NoProfile',
      '-NonInteractive',
      '-File',
      path.join(root, 'scripts', 'check-live-chrome-profile.ps1'),
      '-ProfileDirectory',
      profileDirectory,
    ],
    { encoding: 'utf8', windowsHide: true, timeout: 20000 },
  );
  if (preflight.error || preflight.status !== 0)
    throw new LiveInspectionError('standard-profile-unverified');
}

export async function runLiveShortcutInspection({
  actionIds = PILOT_ACTION_IDS,
  pageUrl = null,
  targetId = null,
  endpoint = STANDARD_CDP_ENDPOINT,
  root = ROOT,
  fetchImpl = globalThis.fetch,
  WebSocketImpl = globalThis.WebSocket,
  profileCheck = () => verifyStandardProfile(undefined, root),
  requestTimeoutMs = REQUEST_TIMEOUT_MS,
  socketOpenTimeoutMs = SOCKET_OPEN_TIMEOUT_MS,
  watchMs = 0,
  watchAbortSignal = null,
  traceMs = 0,
  traceAbortSignal = null,
} = {}) {
  let client = null;
  let detachSessionId = null;
  const removeListeners = [];
  const liveContexts = new Map();
  const parsedScripts = [];
  try {
    if (!Array.isArray(actionIds) || !actionIds.length || actionIds.length > 64)
      throw new LiveInspectionError('action-filter-invalid');
    if (watchMs && traceMs) throw new LiveInspectionError('live-mode-conflict');
    if (watchMs !== 0 && (!Number.isInteger(watchMs) || watchMs < 1000 || watchMs > 60000))
      throw new LiveInspectionError('watch-duration-invalid');
    if (traceMs !== 0 && (!Number.isInteger(traceMs) || traceMs < 1000 || traceMs > 60000))
      throw new LiveInspectionError('trace-duration-invalid');
    if (watchMs && actionIds.some((id) => !PILOT_ACTION_IDS.includes(id)))
      throw new LiveInspectionError('watch-action-filter-invalid');
    if (traceMs && (actionIds.length > 3 || actionIds.some((id) => !PILOT_ACTION_IDS.includes(id))))
      throw new LiveInspectionError('trace-action-filter-invalid');
    const selectedPageUrl = validatePageUrl(pageUrl);
    const selectedTargetId =
      targetId === null
        ? null
        : typeof targetId === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(targetId)
          ? targetId
          : (() => {
              throw new LiveInspectionError('target-id-invalid');
            })();
    const allowedCdpEndpoint = allowedEndpoint(endpoint);
    if (typeof fetchImpl !== 'function') throw new LiveInspectionError('fetch-unavailable');
    try {
      await profileCheck();
    } catch {
      throw new LiveInspectionError('standard-profile-unverified');
    }

    const [manifestText, localSources] = await Promise.all([
      readFile(path.join(root, 'extension/manifest.json'), 'utf8'),
      Promise.all(
        REQUIRED_SCRIPT_PATHS.map(async (relativePath) => [
          relativePath,
          await readFile(path.join(root, 'extension', relativePath), 'utf8'),
        ]),
      ).then(Object.fromEntries),
    ]);
    let localManifest;
    try {
      localManifest = JSON.parse(manifestText.replace(/^\uFEFF/, ''));
    } catch {
      throw new LiveInspectionError('local-manifest-invalid');
    }
    const localContentScripts = relevantContentScripts(localManifest);
    if (localContentScripts.length !== 1)
      throw new LiveInspectionError('local-content-script-contract-invalid');
    const expectedManifest = {
      manifestVersion: localManifest.manifest_version,
      version: localManifest.version,
      contentScripts: localContentScripts,
    };

    const versionUrl = new URL('/json/version', allowedCdpEndpoint);
    const version = await fetchJson(fetchImpl, versionUrl);
    if (typeof WebSocketImpl !== 'function')
      throw new LiveInspectionError('node-websocket-unavailable');
    const debuggerSocketUrl = validateDebuggerSocketUrl(
      version.webSocketDebuggerUrl,
      allowedCdpEndpoint,
    );
    let socket;
    try {
      socket = new WebSocketImpl(debuggerSocketUrl);
      await openSocket(socket, socketOpenTimeoutMs);
    } catch (error) {
      try {
        if (socket && socket.readyState < 2) socket.close();
      } catch {
        // A connecting socket may reject close; no protocol work was sent.
      }
      if (error instanceof LiveInspectionError) throw error;
      throw new LiveInspectionError('debugger-socket-unavailable');
    }
    client = new CdpWebSocketClient(
      socket,
      Math.max(requestTimeoutMs, watchMs + 10000, traceMs + 5000),
    );

    const targetResult = await client.send('Target.getTargets');
    const eligibleTargets = (targetResult.targetInfos || []).filter(isEligiblePageTarget);
    const selectedTargets = eligibleTargets.filter(
      (target) =>
        (!selectedPageUrl || target.url === selectedPageUrl) &&
        (!selectedTargetId || target.targetId === selectedTargetId),
    );
    if (selectedTargets.length !== 1)
      throw new LiveInspectionError(
        selectedTargets.length ? 'chatgpt-tab-ambiguous' : 'chatgpt-tab-unavailable',
      );
    const target = selectedTargets[0];
    const attached = await client.send('Target.attachToTarget', {
      targetId: target.targetId,
      flatten: true,
    });
    if (typeof attached.sessionId !== 'string' || !attached.sessionId)
      throw new LiveInspectionError('target-attach-failed');
    detachSessionId = attached.sessionId;

    removeListeners.push(
      client.on('Runtime.executionContextCreated', (params, sessionId) => {
        if (sessionId === detachSessionId && params.context?.id !== undefined)
          liveContexts.set(params.context.id, params.context);
      }),
      client.on('Runtime.executionContextDestroyed', (params, sessionId) => {
        if (sessionId === detachSessionId) liveContexts.delete(params.executionContextId);
      }),
      client.on('Runtime.executionContextsCleared', (_params, sessionId) => {
        if (sessionId === detachSessionId) liveContexts.clear();
      }),
      client.on('Debugger.scriptParsed', (params, sessionId) => {
        if (
          sessionId === detachSessionId &&
          requiredSourcePathFromScriptUrl(params.url) &&
          typeof params.executionContextId === 'number' &&
          typeof params.scriptId === 'string'
        )
          parsedScripts.push({
            executionContextId: params.executionContextId,
            scriptId: params.scriptId,
            url: params.url,
          });
      }),
    );

    await client.send('Page.enable', {}, detachSessionId);
    await client.send('Runtime.enable', {}, detachSessionId);
    await client.send('Debugger.enable', {}, detachSessionId);
    const frameTree = await client.send('Page.getFrameTree', {}, detachSessionId);
    const mainFrameId = frameTree.frameTree?.frame?.id;
    if (typeof mainFrameId !== 'string' || !mainFrameId)
      throw new LiveInspectionError('top-frame-unavailable');
    await new Promise((resolve) => setImmediate(resolve));

    const matchingContexts = [...liveContexts.values()].filter(
      (context) =>
        context.auxData?.frameId === mainFrameId && extensionIdFromContext(context) !== null,
    );
    const sourceContexts = matchingContexts.filter((context) =>
      hasUnambiguousRequiredSources(context, parsedScripts),
    );
    if (sourceContexts.length > 1)
      throw new LiveInspectionError('extension-context-ambiguous', {
        matchingWorldCount: sourceContexts.length,
      });
    if (sourceContexts.length === 0)
      throw new LiveInspectionError(
        matchingContexts.length
          ? 'installed-source-missing-or-ambiguous'
          : 'extension-context-unavailable',
      );
    const extensionContext = sourceContexts[0];
    const extensionId = extensionIdFromContext(extensionContext);

    const manifestExpression = `(${readInstalledManifestSlice.toString()})(${normalizeContentScript.toString()})`;
    const installedManifest = resultFromRuntimeEvaluation(
      await client.send(
        'Runtime.evaluate',
        {
          contextId: extensionContext.id,
          expression: manifestExpression,
          returnByValue: true,
          awaitPromise: false,
          silent: true,
          timeout: 1000,
        },
        detachSessionId,
      ),
      'installed-manifest',
    );
    if (!liveContexts.has(extensionContext.id))
      throw new LiveInspectionError('extension-context-lost');
    if (
      !installedManifest ||
      installedManifest.extensionId !== extensionId ||
      JSON.stringify({
        manifestVersion: installedManifest.manifestVersion,
        version: installedManifest.version,
        contentScripts: installedManifest.contentScripts,
      }) !== JSON.stringify(expectedManifest)
    )
      throw new LiveInspectionError('installed-manifest-mismatch');

    const sourceFingerprints = {};
    for (const relativePath of REQUIRED_SCRIPT_PATHS) {
      const matchingScripts = parsedScripts.filter(
        (script) =>
          script.executionContextId === extensionContext.id &&
          sourcePathFromScriptUrl(script.url, extensionId) === relativePath,
      );
      if (matchingScripts.length !== 1)
        throw new LiveInspectionError('installed-source-missing-or-ambiguous');
      const sourceResult = await client.send(
        'Debugger.getScriptSource',
        { scriptId: matchingScripts[0].scriptId },
        detachSessionId,
      );
      const installedSource = sourceResult.scriptSource;
      if (typeof installedSource !== 'string')
        throw new LiveInspectionError('installed-source-unavailable');
      if (
        normalizeLineEndings(installedSource) !== normalizeLineEndings(localSources[relativePath])
      )
        throw new LiveInspectionError('installed-source-mismatch');
      sourceFingerprints[relativePath] = createHash('sha256')
        .update(normalizeLineEndings(installedSource))
        .digest('hex');
      if (!liveContexts.has(extensionContext.id))
        throw new LiveInspectionError('extension-context-lost');
    }

    const expectedSources = {
      search: nativeSearch.sourceSignature,
      composer: composerShortcuts.sourceSignature,
    };
    let inspectionResult;
    let watchResult = null;
    let traceResult = null;
    let removeAbortListener = null;
    if (traceMs) {
      const traceExpression = `(${readShortcutSeamTrace.toString()})(${JSON.stringify(actionIds)}, ${traceMs}, ${JSON.stringify(expectedSources)}, (${readSearchChatsPopup.toString()}), (${isNewSearchChatsPopup.toString()}))`;
      const stopTrace = () => {
        client
          ?.send(
            'Runtime.evaluate',
            {
              contextId: extensionContext.id,
              expression: "globalThis.__cgcspShortcutSeamTrace?.stop('explicit-stop'); true",
              returnByValue: true,
              awaitPromise: false,
              silent: true,
              timeout: 1000,
            },
            detachSessionId,
          )
          .catch(() => {});
      };
      if (traceAbortSignal) {
        traceAbortSignal.addEventListener('abort', stopTrace, { once: true });
        removeAbortListener = () => traceAbortSignal.removeEventListener('abort', stopTrace);
      }
      let rawTraceResult;
      try {
        rawTraceResult = resultFromRuntimeEvaluation(
          await client.send(
            'Runtime.evaluate',
            {
              contextId: extensionContext.id,
              expression: traceExpression,
              returnByValue: true,
              awaitPromise: true,
              silent: true,
              timeout: traceMs + 5000,
            },
            detachSessionId,
          ),
        );
      } finally {
        removeAbortListener?.();
      }
      if (rawTraceResult?.status === 'unavailable') {
        const safeReasons = new Set([
          'trace-arguments-invalid',
          'extension-module-missing-or-stale',
        ]);
        throw new LiveInspectionError(
          safeReasons.has(rawTraceResult.reasonCode)
            ? rawTraceResult.reasonCode
            : 'trace-result-invalid',
        );
      }
      try {
        traceResult = validateShortcutSeamTraceSession(rawTraceResult, actionIds);
      } catch {
        throw new LiveInspectionError('trace-result-invalid');
      }
      inspectionResult = [];
    } else if (watchMs) {
      const watchExpression = `(${readShortcutSeamWatch.toString()})(${JSON.stringify(actionIds)}, ${watchMs}, ${JSON.stringify(expectedSources)})`;
      const stopWatch = () => {
        client
          ?.send(
            'Runtime.evaluate',
            {
              contextId: extensionContext.id,
              expression: "globalThis.__cgcspShortcutSeamWatch?.stop('explicit-stop'); true",
              returnByValue: true,
              awaitPromise: false,
              silent: true,
              timeout: 1000,
            },
            detachSessionId,
          )
          .catch(() => {});
      };
      if (watchAbortSignal) {
        watchAbortSignal.addEventListener('abort', stopWatch, { once: true });
        removeAbortListener = () => watchAbortSignal.removeEventListener('abort', stopWatch);
      }
      try {
        watchResult = resultFromRuntimeEvaluation(
          await client.send(
            'Runtime.evaluate',
            {
              contextId: extensionContext.id,
              expression: watchExpression,
              returnByValue: true,
              awaitPromise: true,
              silent: true,
              timeout: watchMs + 5000,
            },
            detachSessionId,
          ),
        );
      } finally {
        removeAbortListener?.();
      }
      if (watchResult?.status === 'unavailable') {
        const safeWatchReasons = new Set([
          'watch-arguments-invalid',
          'extension-module-missing-or-stale',
        ]);
        throw new LiveInspectionError(
          safeWatchReasons.has(watchResult.reasonCode)
            ? watchResult.reasonCode
            : 'watch-result-invalid',
        );
      }
      if (
        !watchResult ||
        watchResult.status !== 'observed' ||
        !Array.isArray(watchResult.rows) ||
        watchResult.rows.length !== actionIds.length ||
        !Array.isArray(watchResult.changes) ||
        !Array.isArray(watchResult.uncoveredGroups)
      )
        throw new LiveInspectionError('watch-result-invalid');
      inspectionResult = watchResult.rows;
    } else {
      const inspectionExpression = `(${readInstalledTargetBatch.toString()})(${JSON.stringify(actionIds)}, ${JSON.stringify(expectedSources)})`;
      inspectionResult = resultFromRuntimeEvaluation(
        await client.send(
          'Runtime.evaluate',
          {
            contextId: extensionContext.id,
            expression: inspectionExpression,
            returnByValue: true,
            awaitPromise: false,
            silent: true,
            timeout: 1500,
          },
          detachSessionId,
        ),
      );
    }
    if (!liveContexts.has(extensionContext.id))
      throw new LiveInspectionError('extension-context-lost');
    if (
      !traceResult &&
      (!Array.isArray(inspectionResult) || inspectionResult.length !== actionIds.length)
    )
      throw new LiveInspectionError('inspection-result-invalid');
    const rows = traceResult
      ? []
      : inspectionResult.map((row, index) => sanitizeDiagnostic(row, actionIds[index]));
    if (watchResult) {
      const allowedStops = new Set([
        'expired',
        'hidden',
        'explicit-stop',
        'replaced',
        'pagehide',
        'route-change',
        'scan-limit',
        'mutation-overflow',
      ]);
      const allowedGroups = new Set(['search', 'composer']);
      if (
        !allowedStops.has(watchResult.stopReason) ||
        !Number.isInteger(watchResult.durationMs) ||
        watchResult.durationMs < 0 ||
        watchResult.durationMs > watchMs ||
        !Number.isInteger(watchResult.scanCount) ||
        watchResult.scanCount < 1 ||
        watchResult.scanCount > 300 ||
        !Number.isInteger(watchResult.mutationBatchCount) ||
        watchResult.mutationBatchCount < 0 ||
        watchResult.mutationBatchCount > 10000 ||
        watchResult.changes.length > 100 ||
        watchResult.uncoveredGroups.length > 2 ||
        !Number.isInteger(watchResult.observerCountAfterStop) ||
        watchResult.observerCountAfterStop !== 0 ||
        watchResult.uncoveredGroups.some((group) => !allowedGroups.has(group)) ||
        watchResult.changes.some((change) => !PILOT_ACTION_IDS.includes(change?.row?.actionId))
      )
        throw new LiveInspectionError('watch-result-invalid');
      watchResult = {
        enabled: true,
        durationMs: watchResult.durationMs,
        stopReason: watchResult.stopReason,
        scanCount: watchResult.scanCount,
        mutationBatchCount: watchResult.mutationBatchCount,
        changes: watchResult.changes.map((change, index) => {
          const safe = sanitizeDiagnostic(change.row, change.row.actionId);
          return {
            sequence: index + 1,
            row: safe,
          };
        }),
        uncoveredGroups: [...new Set(watchResult.uncoveredGroups)].sort(),
        observerCountAfterStop: watchResult.observerCountAfterStop,
        observedRoots: Array.isArray(watchResult.observedRoots)
          ? watchResult.observedRoots
              .filter((label) => /^[a-z0-9-]{1,80}$/.test(label))
              .slice(0, 16)
          : [],
      };
    }
    const [latestManifest, latestSources] = await Promise.all([
      readFile(path.join(root, 'extension/manifest.json'), 'utf8'),
      Promise.all(
        REQUIRED_SCRIPT_PATHS.map(async (relativePath) => [
          relativePath,
          await readFile(path.join(root, 'extension', relativePath), 'utf8'),
        ]),
      ).then(Object.fromEntries),
    ]);
    if (
      normalizeLineEndings(latestManifest) !== normalizeLineEndings(manifestText) ||
      REQUIRED_SCRIPT_PATHS.some(
        (relativePath) =>
          normalizeLineEndings(latestSources[relativePath]) !==
          normalizeLineEndings(localSources[relativePath]),
      )
    )
      throw new LiveInspectionError('local-source-changed-during-inspection');
    return {
      status: 'observed',
      proofScope: traceResult
        ? 'installed-isolated-world-shortcut-outcome'
        : 'installed-isolated-world-target-resolution-only',
      rows,
      ...(watchResult ? { watch: watchResult } : {}),
      ...(traceResult ? { trace: traceResult } : {}),
      attestation: {
        manifestVersion: expectedManifest.manifestVersion,
        extensionVersion: expectedManifest.version,
        sourceFiles: REQUIRED_SCRIPT_PATHS.map((relativePath) => ({
          path: relativePath,
          sha256: sourceFingerprints[relativePath],
        })),
      },
    };
  } catch (error) {
    return unavailable(
      error instanceof LiveInspectionError ? error.reasonCode : 'live-inspection-unavailable',
      error instanceof LiveInspectionError ? error.details : {},
    );
  } finally {
    for (const removeListener of removeListeners) removeListener();
    if (client && detachSessionId) {
      await client.send('Target.detachFromTarget', { sessionId: detachSessionId }).catch(() => {});
    }
    client?.dispose();
  }
}

export function liveInspectionExitCode(result) {
  if (result.status !== 'observed') return 2;
  if (result.trace) {
    if (result.trace.attempts.some((attempt) => attempt.outcome === 'failure')) return 1;
    if (
      result.trace.attempts.length === 0 ||
      result.trace.attempts.some((attempt) => attempt.outcome === 'unobserved') ||
      result.trace.unobservedActionIds.length > 0
    )
      return 2;
    return 0;
  }
  if (result.rows.some((row) => row.status === 'missing' || row.status === 'ambiguous')) return 1;
  return result.rows.length && result.rows.every((row) => row.status === 'ready') ? 0 : 2;
}
