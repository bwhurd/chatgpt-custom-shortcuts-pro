import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { createContext, runInNewContext } from 'node:vm';
import { chromium } from 'playwright';
import composerShortcuts from '../extension/shortcuts/composer.js';
import nativeSearch from '../extension/shortcuts/search.js';
import { liveInspectionExitCode } from '../scripts/lib/shortcut-seam-live.mjs';
import { readShortcutSeamTrace } from '../scripts/lib/shortcut-seam-trace.mjs';
import {
  validateShortcutSeamTraceEvidence,
  validateShortcutSeamTraceSession,
} from '../scripts/lib/shortcut-seam-trace-evidence.mjs';
import {
  isNewSearchChatsPopup,
  readSearchChatsPopup,
} from './playwright/lib/search-chats-popup.mjs';

const SEARCH = 'shortcutKeySearchConversationHistory';
const FOCUS = 'shortcutKeyActivateInput';
const STUDY = 'shortcutKeyStudy';
const SOURCES = {
  search: nativeSearch.sourceSignature,
  composer: composerShortcuts.sourceSignature,
};

class FakeElement {
  constructor(id, nodeType = 1) {
    this.id = id;
    this.nodeType = nodeType;
    this.isConnected = true;
    this.hidden = false;
    this.attributes = new Map();
  }

  getAttribute(name) {
    return this.attributes.get(name) ?? null;
  }

  getBoundingClientRect() {
    return { width: 20, height: 20 };
  }
}

function createTraceHarness({ actionIds = [SEARCH], durationMs = 5000, popups = [] } = {}) {
  let now = 0;
  let nextTimer = 0;
  const timers = new Map();
  const observers = [];
  const documentListeners = new Map();
  const windowListeners = new Map();
  const body = new FakeElement('body');
  const form = new FakeElement('composer-form');
  const timersApi = {
    setTimeout(callback, delay) {
      const id = ++nextTimer;
      timers.set(id, { callback, at: now + delay });
      return id;
    },
    clearTimeout(id) {
      timers.delete(id);
    },
  };
  class FakeMutationObserver {
    constructor(callback) {
      this.callback = callback;
      this.root = null;
      this.connected = false;
      observers.push(this);
    }

    observe(root) {
      this.root = root;
      this.connected = true;
    }

    disconnect() {
      this.connected = false;
    }

    emit() {
      if (this.connected) this.callback([]);
    }
  }
  const listeners = {
    add(map, type, listener) {
      const set = map.get(type) || new Set();
      set.add(listener);
      map.set(type, set);
    },
    remove(map, type, listener) {
      map.get(type)?.delete(listener);
    },
  };
  const document = {
    body,
    documentElement: new FakeElement('document-element'),
    visibilityState: 'visible',
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener: (type, listener) => listeners.add(documentListeners, type, listener),
    removeEventListener: (type, listener) => listeners.remove(documentListeners, type, listener),
  };
  const context = createContext({
    document,
    MutationObserver: FakeMutationObserver,
    performance: { now: () => now },
    getComputedStyle: () => ({ display: 'block', visibility: 'visible' }),
    ...timersApi,
    addEventListener: (type, listener) => listeners.add(windowListeners, type, listener),
    removeEventListener: (type, listener) => listeners.remove(windowListeners, type, listener),
    CSPShortcuts: {
      search: { sourceSignature: SOURCES.search },
      composer: { sourceSignature: SOURCES.composer },
    },
  });
  const reader = () => popups.map((popup) => ({ ...popup }));
  const newPopup = (before, after) => isNewSearchChatsPopup(before, after);
  const start = runInNewContext(`(${readShortcutSeamTrace.toString()})`, context);
  const promise = start(actionIds, durationMs, SOURCES, reader, newPopup);
  const session = context.__cgcspShortcutSeamTrace;
  return {
    body,
    context,
    document,
    form,
    observers,
    session,
    promise,
    popups,
    documentListeners,
    windowListeners,
    advance(milliseconds) {
      now += milliseconds;
      for (;;) {
        const due = [...timers.entries()]
          .filter(([, timer]) => timer.at <= now)
          .sort((left, right) => left[1].at - right[1].at)[0];
        if (!due) break;
        timers.delete(due[0]);
        due[1].callback();
      }
    },
  };
}

function resolverRecord(status = 'ready', reason = 'one-eligible-candidate') {
  return {
    status,
    reason,
    matchingRule: 'named-search-sprites',
    candidateCount: 1,
    eligibleCount: 1,
  };
}

test('trace ignores non-accepted events and reports requested actions with no attempt as unobserved', async () => {
  const harness = createTraceHarness();
  assert.equal(harness.session.begin(SEARCH, false, true), null);
  assert.equal(harness.session.begin(SEARCH, true, false), null);
  harness.session.stop('explicit-stop');
  const trace = await harness.promise;
  assert.deepEqual(Array.from(trace.attempts), []);
  assert.deepEqual(Array.from(trace.unobservedActionIds), [SEARCH]);
  assert.equal(validateShortcutSeamTraceSession(trace, [SEARCH]).status, 'observed');
  assert.equal(JSON.stringify(trace).includes('Alt'), false);
});

test('Search target click with no UI effect fails its checked postcondition and cleans up', async () => {
  const harness = createTraceHarness();
  const token = harness.session.begin(SEARCH, true, true);
  harness.session.record(token, 'resolver', resolverRecord());
  harness.session.record(token, 'method', { method: 'click', stage: 'search-target' });
  harness.session.record(token, 'method-result', { method: 'click', returned: true });
  assert.equal(harness.session.watchOutcome(token, 'search-dialog-new'), true);
  assert.equal(harness.observers.filter((observer) => observer.connected).length, 1);
  harness.advance(1200);
  harness.session.stop('explicit-stop');
  const trace = await harness.promise;
  const [attempt] = trace.attempts;
  assert.equal(attempt.outcome, 'failure');
  assert.equal(attempt.reason, 'search-popup-not-opened');
  assert.equal(attempt.steps.find((step) => step.phase === 'method-result').returned, true);
  assert.deepEqual(JSON.parse(JSON.stringify(attempt.steps.at(-1))), {
    phase: 'postcondition',
    atMs: 1200,
    kind: 'search-dialog-new',
    status: 'failed',
  });
  assert.equal(trace.observerCountAfterStop, 0);
  assert.equal(harness.observers.filter((observer) => observer.connected).length, 0);
  validateShortcutSeamTraceSession(trace, [SEARCH]);
});

test('Search reports a preexisting dialog instead of crediting it as a new outcome', async () => {
  const harness = createTraceHarness({ popups: [{ dialogId: 'existing' }] });
  const token = harness.session.begin(SEARCH, true, true);
  harness.session.record(token, 'resolver', resolverRecord());
  harness.session.watchOutcome(token, 'search-dialog-new');
  harness.popups.push({ dialogId: 'new-but-ambiguous' });
  harness.observers[0].emit();
  harness.advance(1200);
  harness.session.stop('explicit-stop');
  const [attempt] = (await harness.promise).attempts;
  assert.equal(attempt.outcome, 'failure');
  assert.equal(attempt.reason, 'preexisting-search-popup');
});

test('focus redirection is reported as a failed active-editor postcondition', async () => {
  const harness = createTraceHarness({ actionIds: [FOCUS] });
  const token = harness.session.begin(FOCUS, true, true);
  harness.session.record(token, 'resolver', resolverRecord());
  harness.session.record(token, 'method', { method: 'focus', stage: 'composer-focus' });
  harness.session.record(token, 'postcondition', {
    kind: 'focus-active-editor',
    passed: false,
  });
  harness.session.stop('explicit-stop');
  const trace = await harness.promise;
  assert.equal(trace.attempts[0].outcome, 'failure');
  assert.equal(trace.attempts[0].reason, 'focus-not-active');
  assert.equal(trace.attempts[0].steps.at(-1).status, 'failed');
});

test('Study observes both selected and cleared transitions only inside its owning form', async () => {
  for (const [kind, expected, initial, final] of [
    ['study-selected', true, false, true],
    ['study-cleared', false, true, false],
  ]) {
    const harness = createTraceHarness({ actionIds: [STUDY] });
    let selected = initial;
    const token = harness.session.begin(STUDY, true, true);
    harness.session.record(token, 'resolver', { ...resolverRecord(), selected: initial });
    assert.equal(
      harness.session.watchOutcome(token, kind, harness.form, () => selected, expected),
      true,
    );
    selected = final;
    harness.observers[0].emit();
    harness.session.stop('explicit-stop');
    const [attempt] = (await harness.promise).attempts;
    assert.equal(attempt.outcome, 'success');
    assert.equal(attempt.reason, kind);
    assert.equal(attempt.steps.at(-1).kind, kind);
  }
});

test('overlapping Search attempts are marked unobserved and cannot share one dialog result', async () => {
  const harness = createTraceHarness();
  const first = harness.session.begin(SEARCH, true, true);
  harness.session.watchOutcome(first, 'search-dialog-new');
  const second = harness.session.begin(SEARCH, true, true);
  assert.equal(harness.session.watchOutcome(second, 'search-dialog-new'), false);
  harness.popups.push({ dialogId: 'one-dialog' });
  for (const observer of harness.observers) observer.emit();
  harness.session.stop('explicit-stop');
  const trace = await harness.promise;
  assert.deepEqual(
    JSON.parse(JSON.stringify(trace.attempts.map(({ outcome, reason }) => [outcome, reason]))),
    [
      ['unobserved', 'action-busy'],
      ['unobserved', 'action-busy'],
    ],
  );
  assert.equal(trace.observerCountAfterStop, 0);
});

test('route changes stop the trace, clean observers and leave the pending attempt unobserved', async () => {
  const harness = createTraceHarness();
  const token = harness.session.begin(SEARCH, true, true);
  harness.session.watchOutcome(token, 'search-dialog-new');
  for (const listener of harness.windowListeners.get('popstate') || []) listener();
  const trace = await harness.promise;
  assert.equal(trace.stopReason, 'route-change');
  assert.equal(trace.attempts[0].outcome, 'unobserved');
  assert.equal(trace.observerCountAfterStop, 0);
});

test('trace expiry ends a pending attempt and disconnects its observer', async () => {
  const harness = createTraceHarness({ durationMs: 1000 });
  const token = harness.session.begin(SEARCH, true, true);
  harness.session.watchOutcome(token, 'search-dialog-new');
  harness.advance(1000);
  const trace = await harness.promise;
  assert.equal(trace.stopReason, 'expired');
  assert.equal(trace.attempts[0].outcome, 'unobserved');
  assert.equal(trace.observerCountAfterStop, 0);
  assert.equal(harness.observers.filter((observer) => observer.connected).length, 0);
});

test('trace exit status distinguishes failure, incomplete observation and success', () => {
  const result = (attempts, unobservedActionIds = []) => ({
    status: 'observed',
    trace: { attempts: attempts.map((outcome) => ({ outcome })), unobservedActionIds },
  });
  assert.equal(liveInspectionExitCode(result(['success'])), 0);
  assert.equal(liveInspectionExitCode(result(['failure'])), 1);
  assert.equal(liveInspectionExitCode(result(['unobserved'])), 2);
  assert.equal(liveInspectionExitCode(result([], [SEARCH])), 2);
  assert.equal(liveInspectionExitCode({ status: 'unavailable' }), 2);
});

test('evidence validation rejects unallowlisted fields and missing action coverage', async () => {
  const harness = createTraceHarness();
  harness.session.stop('explicit-stop');
  const trace = await harness.promise;
  const evidence = {
    schemaVersion: 1,
    capturedAt: new Date().toISOString(),
    scope: { actionIds: [SEARCH] },
    contractHash: null,
    sourceHashes: [
      { path: 'content.js', sha256: 'a'.repeat(64) },
      { path: 'shortcuts/composer.js', sha256: 'b'.repeat(64) },
      { path: 'shortcuts/search.js', sha256: 'c'.repeat(64) },
    ],
    session: {
      durationMs: trace.durationMs,
      stopReason: trace.stopReason,
      attemptCount: 0,
      observerCountAfterStop: 0,
    },
    attempts: [],
    unobservedActionIds: [SEARCH],
  };
  assert.equal(validateShortcutSeamTraceEvidence(evidence).unobservedActionIds[0], SEARCH);
  assert.throws(() =>
    validateShortcutSeamTraceEvidence({ ...evidence, privateDraft: 'PRIVATE_DRAFT_CANARY' }),
  );
  assert.throws(() =>
    validateShortcutSeamTraceSession({ ...trace, unobservedActionIds: [] }, [SEARCH, FOCUS]),
  );
});

test('browser trusted-key fixture distinguishes a no-effect click from a preexisting Search popup', async () => {
  const searchSource = await readFile(
    new URL('../extension/shortcuts/search.js', import.meta.url),
    'utf8',
  );
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.setContent(
      '<button type="button" id="search-target"><svg><use href="/cdn/assets/icons-fixture.svg#magnifying-glass-lg-light-16"></use></svg></button>',
    );
    await page.addScriptTag({ content: searchSource });
    await page.evaluate(() => {
      const visible = (element) => {
        const bounds = element.getBoundingClientRect();
        const style = getComputedStyle(element);
        return (
          element.isConnected && bounds.width > 0 && bounds.height > 0 && style.display !== 'none'
        );
      };
      window.popupEffect = true;
      window.actions = CSPShortcuts.search.create({
        document,
        isVisible: visible,
        click: (element) => {
          element.click();
          return true;
        },
      });
      document.getElementById('search-target').addEventListener('click', () => {
        if (!window.popupEffect) return;
        const dialog = document.createElement('div');
        dialog.id = `popup-${document.querySelectorAll('[role="dialog"]').length + 1}`;
        dialog.setAttribute('role', 'dialog');
        dialog.setAttribute('aria-modal', 'true');
        dialog.setAttribute('data-state', 'open');
        dialog.innerHTML = `<input id="${dialog.id}-input" role="combobox" aria-autocomplete="list" aria-expanded="true" placeholder="Search…" aria-controls="${dialog.id}-results"><div id="${dialog.id}-results" role="listbox">Result</div>`;
        document.body.append(dialog);
      });
      document.addEventListener(
        'keydown',
        (event) => {
          if (!event.isTrusted || !event.altKey || event.code !== 'KeyK') return;
          event.preventDefault();
          const token = window.__cgcspShortcutSeamTrace?.begin?.(
            'shortcutKeySearchConversationHistory',
            event.isTrusted,
            event.defaultPrevented,
          );
          void window.actions.run({ traceToken: token, signal: window.actionSignal });
        },
        true,
      );
    });

    const armTrace = async () => {
      const expression = `(${readShortcutSeamTrace.toString()})([${JSON.stringify(SEARCH)}], 4000, ${JSON.stringify(SOURCES)}, (${readSearchChatsPopup.toString()}), (${isNewSearchChatsPopup.toString()}))`;
      await page.addScriptTag({ content: `window.tracePromise = ${expression};` });
    };
    const stopAndRead = async () => {
      await page.evaluate(() => window.__cgcspShortcutSeamTrace?.stop('explicit-stop'));
      return page.evaluate(() => window.tracePromise);
    };

    await armTrace();
    await page.evaluate(() => {
      window.popupEffect = false;
    });
    await page.keyboard.press('Alt+KeyK');
    await page.waitForTimeout(1250);
    const noEffect = await stopAndRead();
    const [noEffectAttempt] = noEffect.attempts;
    assert.equal(noEffectAttempt.trusted, true);
    assert.equal(noEffectAttempt.accepted, true);
    assert.equal(
      noEffectAttempt.steps.find((step) => step.phase === 'method-result').returned,
      true,
    );
    assert.equal(noEffectAttempt.outcome, 'failure');
    assert.equal(noEffectAttempt.reason, 'search-popup-not-opened');
    assert.deepEqual(await page.evaluate(readSearchChatsPopup), []);

    await armTrace();
    await page.evaluate(() => {
      const controller = new AbortController();
      controller.abort();
      window.actionSignal = controller.signal;
    });
    await page.keyboard.press('Alt+KeyK');
    const cancelled = await stopAndRead();
    assert.equal(cancelled.attempts[0].outcome, 'failure');
    assert.equal(cancelled.attempts[0].reason, 'action-cancelled');
    assert.equal(cancelled.observerCountAfterStop, 0);

    await page.evaluate(() => {
      window.actionSignal = null;
      const dialog = document.createElement('div');
      dialog.id = 'preexisting-search';
      dialog.setAttribute('role', 'dialog');
      dialog.setAttribute('aria-modal', 'true');
      dialog.setAttribute('data-state', 'open');
      dialog.innerHTML =
        '<input id="preexisting-input" role="combobox" aria-autocomplete="list" aria-expanded="true" placeholder="Search…" aria-controls="preexisting-results"><div id="preexisting-results" role="listbox">Old result</div>';
      document.body.append(dialog);
      window.popupEffect = true;
    });
    await armTrace();
    await page.keyboard.press('Alt+KeyK');
    await page.waitForTimeout(1250);
    const preexisting = await stopAndRead();
    assert.equal(preexisting.attempts[0].outcome, 'failure');
    assert.equal(preexisting.attempts[0].reason, 'preexisting-search-popup');
    assert.equal(preexisting.observerCountAfterStop, 0);

    await page.evaluate(() => {
      document.querySelectorAll('[role="dialog"]').forEach((dialog) => {
        dialog.remove();
      });
      window.popupEffect = false;
      window.traceObserverCount = 0;
      window.traceTimerCount = 0;
      const NativeObserver = window.MutationObserver;
      window.MutationObserver = class extends NativeObserver {
        constructor(callback) {
          super(callback);
          window.traceObserverCount += 1;
        }
      };
      const nativeSetTimeout = window.setTimeout.bind(window);
      window.setTimeout = (...args) => {
        window.traceTimerCount += 1;
        return nativeSetTimeout(...args);
      };
    });
    await page.keyboard.press('Alt+KeyK');
    assert.equal(await page.evaluate(() => window.traceObserverCount), 0);
    assert.equal(await page.evaluate(() => window.traceTimerCount), 0);
    assert.equal(await page.evaluate(() => '__cgcspShortcutSeamTrace' in window), false);
  } finally {
    await browser.close();
  }
});

test('browser focus trace catches a redirected focus postcondition', async () => {
  const composerSource = await readFile(
    new URL('../extension/shortcuts/composer.js', import.meta.url),
    'utf8',
  );
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.setContent(
      '<form data-thread-find-composer="true"><div id="composer" class="ProseMirror" contenteditable="true" role="textbox">Draft</div></form><button id="redirect">Other control</button>',
    );
    await page.addScriptTag({ content: composerSource });
    await page.evaluate(() => {
      const visible = (element) => {
        const bounds = element.getBoundingClientRect();
        const style = getComputedStyle(element);
        return (
          element.isConnected && bounds.width > 0 && bounds.height > 0 && style.display !== 'none'
        );
      };
      window.actions = CSPShortcuts.composer.create({
        document,
        isVisible: visible,
        click: (element) => element.click(),
        findToolItems: () => [],
        findSelectedTool: () => ({ kind: 'none' }),
        removeTool: async () => false,
        isToolMenuOpen: () => false,
        waitFor: async () => null,
        sleep: async () => {},
        delays: {},
      });
      window.getSelection = () => ({
        removeAllRanges() {},
        addRange() {
          document.getElementById('redirect').focus();
        },
      });
    });
    const expression = `(${readShortcutSeamTrace.toString()})([${JSON.stringify(FOCUS)}], 4000, ${JSON.stringify(SOURCES)}, (${readSearchChatsPopup.toString()}), (${isNewSearchChatsPopup.toString()}))`;
    await page.addScriptTag({ content: `window.tracePromise = ${expression};` });
    const focusEvidence = await page.evaluate(() => {
      const token = window.__cgcspShortcutSeamTrace.begin('shortcutKeyActivateInput', true, true);
      return {
        focused: window.actions.focus({ traceToken: token }),
        activeElementId: document.activeElement?.id || '',
      };
    });
    assert.equal(focusEvidence.focused, false, JSON.stringify(focusEvidence));
    const trace = await page.evaluate(() => {
      window.__cgcspShortcutSeamTrace.stop('explicit-stop');
      return window.tracePromise;
    });
    assert.equal(trace.attempts[0].outcome, 'failure');
    assert.equal(trace.attempts[0].reason, 'focus-not-active');
    assert.equal(trace.attempts[0].steps.find((step) => step.phase === 'method').method, 'focus');
  } finally {
    await browser.close();
  }
});
