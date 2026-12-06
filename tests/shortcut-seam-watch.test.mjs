import assert from 'node:assert/strict';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { readShortcutSeamWatch } from '../scripts/lib/shortcut-seam-watch.mjs';

const SEARCH_ACTION = 'shortcutKeySearchConversationHistory';
const STUDY_ACTION = 'shortcutKeyStudy';
const PRIVATE_CANARIES = [
  'PRIVATE_ATTRIBUTE_4d2a',
  'PRIVATE_DRAFT_0f18',
  'PRIVATE_URL_91cc',
  'PRIVATE_ERROR_c325',
];

class FakeElement {
  constructor(id, parent = null) {
    this.id = id;
    this.nodeType = 1;
    this.parentElement = parent;
    this.isConnected = true;
    this.hidden = false;
    this.attributes = new Map();
    this.children = [];
    this.parent = parent;
    if (parent) parent.children.push(this);
  }

  getAttribute(name) {
    return this.attributes.get(name) ?? null;
  }

  getBoundingClientRect() {
    return { width: 100, height: 30 };
  }

  matches(selector) {
    return selector === `#${this.id}`;
  }

  querySelector() {
    return null;
  }

  querySelectorAll() {
    return [];
  }

  contains(node) {
    for (let current = node; current; current = current.parentElement)
      if (current === this) return true;
    return false;
  }
}

function createWatchHarness({ privateCanary = false, roleNavigation = false } = {}) {
  const body = { nodeType: 1, id: 'body', parentElement: null };
  const documentElement = { nodeType: 1, id: 'html', parentElement: null };
  const owner = new FakeElement('sidebar-owner');
  const firstRoot = roleNavigation ? null : new FakeElement('sidebar-header', owner);
  const navigationRoot = new FakeElement('role-navigation', owner);
  const navigationControls = [new FakeElement('sidebar-control', navigationRoot)];
  navigationRoot.matches = (selector) => selector === 'nav[role="navigation"]';
  navigationRoot.querySelectorAll = (selector) =>
    selector === 'a, button, [role="button"]' ? navigationControls : [];
  const form = new FakeElement('composer-form', owner);
  const input = new FakeElement('composer-input', form);
  input.closest = (selector) => (selector === 'form' ? form : null);
  const opener = new FakeElement('plus-opener', form);
  opener.matches = (selector) => selector === 'plus-opener';
  opener.attributes.set('aria-expanded', 'true');
  form.querySelector = (selector) =>
    selector === 'button[data-composer-navigation-target="add-context"]' ? opener : null;
  const rootMap = new Map([
    ['#sidebar-header', firstRoot],
    ['#stage-sidebar-tiny-bar', null],
    ['#stage-popover-sidebar', null],
    ['#page-header', null],
    ['nav[role="navigation"]', roleNavigation ? navigationRoot : null],
  ]);
  const documentListeners = new Map();
  const windowListeners = new Map();
  const frames = new Map();
  const observers = [];
  let nextFrame = 0;
  let nextObserver = 0;
  let inspectionCount = 0;
  let preferredRule = 'named-search-sprites';
  const row = (actionId = SEARCH_ACTION) =>
    actionId === STUDY_ACTION
      ? {
          actionId,
          implementation: 'shared-resolver',
          status: 'needs-state',
          reason: 'study-menu-or-query-not-ready',
          candidateCount: 0,
          eligibleCount: 0,
          matchingRule: 'visible-study-menu-item',
          rules: [
            { id: 'selected-tool', candidateCount: 0, eligibleCount: 0 },
            { id: 'visible-study-menu-item', candidateCount: 0, eligibleCount: 0 },
          ],
        }
      : {
          actionId,
          implementation: 'shared-resolver',
          status: 'ready',
          reason: 'one-eligible-candidate',
          candidateCount: 1,
          eligibleCount: 1,
          matchingRule: preferredRule,
          rules: [
            {
              id: 'named-search-sprites',
              candidateCount: preferredRule === 'named-search-sprites' ? 1 : 0,
              eligibleCount: preferredRule === 'named-search-sprites' ? 1 : 0,
            },
            {
              id: 'observed-titlebar-paths',
              candidateCount: preferredRule === 'observed-titlebar-paths' ? 1 : 0,
              eligibleCount: preferredRule === 'observed-titlebar-paths' ? 1 : 0,
            },
          ],
          selected: { tag: 'button', role: 'button', rule: preferredRule },
          ...(privateCanary
            ? {
                owner: PRIVATE_CANARIES[0],
                scope: PRIVATE_CANARIES[1],
                href: PRIVATE_CANARIES[2],
                error: PRIVATE_CANARIES[3],
              }
            : {}),
        };
  const document = {
    body,
    documentElement,
    privateAttribute: privateCanary ? PRIVATE_CANARIES[0] : '',
    privateDraft: privateCanary ? PRIVATE_CANARIES[1] : '',
    visibilityState: 'visible',
    querySelector(selector) {
      return rootMap.get(selector) || null;
    },
    querySelectorAll(selector) {
      if (selector === 'nav[role="navigation"]') {
        const navigation = rootMap.get(selector);
        return navigation ? [navigation] : [];
      }
      if (selector === 'composer-input') return [input];
      if (selector === 'plus-opener') return [opener];
      return [];
    },
    getElementById() {
      return null;
    },
    addEventListener(type, listener) {
      const listeners = documentListeners.get(type) || new Set();
      listeners.add(listener);
      documentListeners.set(type, listeners);
    },
    removeEventListener(type, listener) {
      documentListeners.get(type)?.delete(listener);
    },
  };
  class FakeMutationObserver {
    constructor(callback) {
      this.callback = callback;
      this.id = ++nextObserver;
      this.root = null;
      this.options = null;
      this.connected = false;
      observers.push(this);
    }

    observe(root, options) {
      this.root = root;
      this.options = options;
      this.connected = true;
    }

    disconnect() {
      this.connected = false;
    }

    emit(records) {
      if (this.connected) this.callback(records);
    }
  }
  const context = {
    document,
    location: { pathname: `/c/${privateCanary ? PRIVATE_CANARIES[2] : ''}` },
    MutationObserver: FakeMutationObserver,
    performance: { now: () => 100 },
    getComputedStyle: () => ({ display: 'block', visibility: 'visible' }),
    setTimeout,
    clearTimeout,
    requestAnimationFrame(callback) {
      const id = ++nextFrame;
      frames.set(id, callback);
      return id;
    },
    cancelAnimationFrame(id) {
      frames.delete(id);
    },
    addEventListener(type, listener) {
      const listeners = windowListeners.get(type) || new Set();
      listeners.add(listener);
      windowListeners.set(type, listeners);
    },
    removeEventListener(type, listener) {
      windowListeners.get(type)?.delete(listener);
    },
    CSPShortcuts: {
      search: { sourceSignature: 'search-signature' },
      composer: {
        sourceSignature: 'composer-signature',
        INPUT_SELECTORS: ['composer-input'],
        OPENER_SELECTORS: ['plus-opener'],
      },
      inspectMany(actionIds) {
        inspectionCount += 1;
        if (privateCanary && inspectionCount === 2) throw new Error(PRIVATE_CANARIES[3]);
        return actionIds.map((actionId) => row(actionId));
      },
    },
  };
  const drainFrame = () => {
    const [id, callback] = frames.entries().next().value || [];
    if (!callback) return false;
    frames.delete(id);
    callback();
    return true;
  };
  return {
    context,
    document,
    observers,
    rootMap,
    firstRoot,
    navigationRoot,
    navigationControls,
    owner,
    form,
    opener,
    documentListeners,
    windowListeners,
    inspectionCount: () => inspectionCount,
    setRule(value) {
      preferredRule = value;
    },
    drainFrame,
  };
}

function runWatch(harness, durationMs = 15000, actionIds = [SEARCH_ACTION]) {
  return runInNewContext(
    `(${readShortcutSeamWatch.toString()})(${JSON.stringify(actionIds)}, ${durationMs}, { search: 'search-signature', composer: 'composer-signature' })`,
    harness.context,
  );
}

test('watch starts with a synchronous capture and disconnects after explicit stop', async () => {
  const harness = createWatchHarness();
  const promise = runWatch(harness);
  assert.equal(harness.inspectionCount(), 1);
  assert.ok(harness.observers.some((observer) => observer.connected));
  harness.context.__cgcspShortcutSeamWatch.stop('explicit-stop');
  const result = await promise;
  assert.equal(result.stopReason, 'explicit-stop');
  assert.equal(result.scanCount, 1);
  assert.equal(result.observerCountAfterStop, 0);
  assert.equal(harness.observers.filter((observer) => observer.connected).length, 0);
});

test('semantic navigation fallback detects sidebar state changes and observes only that root', async () => {
  const harness = createWatchHarness({ roleNavigation: true });
  const promise = runWatch(harness);
  const navigationObserver = harness.observers.find(
    (observer) => observer.root === harness.navigationRoot,
  );
  assert.ok(navigationObserver);
  assert.equal(harness.inspectionCount(), 1);

  harness.navigationControls.length = 0;
  navigationObserver.emit([
    { type: 'childList', target: harness.navigationRoot, addedNodes: [], removedNodes: [] },
  ]);
  assert.equal(harness.drainFrame(), true);
  harness.context.__cgcspShortcutSeamWatch.stop('explicit-stop');

  const result = await promise;
  assert.equal(result.rows[0].stateId, 'sidebar-expanded');
  assert.equal(result.changes.length, 1);
  assert.equal(result.changes[0].row.stateId, 'sidebar-collapsed');
  assert.ok(result.observedRoots.includes('search-role-navigation'));
  assert.equal(result.uncoveredGroups.length, 0);
  assert.equal(result.observerCountAfterStop, 0);
});

test('an open composer menu reports a missing Study item and records its close', async () => {
  const harness = createWatchHarness();
  const promise = runWatch(harness, 15000, [STUDY_ACTION]);
  const formObserver = harness.observers.find((observer) => observer.root === harness.form);
  assert.ok(formObserver);
  assert.equal(harness.inspectionCount(), 1);

  harness.opener.attributes.set('aria-expanded', 'false');
  formObserver.emit([
    { type: 'attributes', target: harness.opener, attributeName: 'aria-expanded' },
  ]);
  assert.equal(harness.drainFrame(), true);
  harness.context.__cgcspShortcutSeamWatch.stop('explicit-stop');

  const result = await promise;
  assert.equal(result.rows[0].stateId, 'study-menu-open');
  assert.equal(result.rows[0].status, 'missing');
  assert.equal(result.rows[0].reason, 'study-item-missing-in-open-menu');
  assert.equal(result.changes.length, 1);
  assert.equal(result.changes[0].row.stateId, 'study-state-unknown');
  assert.equal(result.changes[0].row.status, 'needs-state');
  assert.ok(result.observedRoots.includes('study-active-form'));
  assert.equal(result.observerCountAfterStop, 0);
});

test('unrelated parent mutations are ignored and a resolver change is coalesced once', async () => {
  const harness = createWatchHarness();
  const promise = runWatch(harness);
  const parentObserver = harness.observers.find((observer) => observer.root === harness.owner);
  assert.ok(
    parentObserver,
    'the known sidebar owner is observed only for direct child replacement',
  );
  const unrelated = new FakeElement('unrelated', harness.owner);
  parentObserver.emit([
    { type: 'childList', target: harness.owner, addedNodes: [unrelated], removedNodes: [] },
  ]);
  assert.equal(harness.drainFrame(), false);
  assert.equal(harness.inspectionCount(), 1);

  harness.setRule('observed-titlebar-paths');
  const rootObserver = harness.observers.find((observer) => observer.root === harness.firstRoot);
  rootObserver.emit([
    { type: 'childList', target: harness.firstRoot, addedNodes: [], removedNodes: [] },
  ]);
  rootObserver.emit([{ type: 'attributes', target: harness.firstRoot, attributeName: 'class' }]);
  assert.equal(harness.inspectionCount(), 1, 'mutation callbacks defer one batched inspection');
  assert.equal(harness.drainFrame(), true);
  assert.equal(harness.inspectionCount(), 2);
  harness.context.__cgcspShortcutSeamWatch.stop('explicit-stop');
  const result = await promise;
  assert.equal(result.changes.length, 1);
  assert.equal(result.changes[0].row.matchingRule, 'observed-titlebar-paths');
  assert.equal(result.changes[0].row.rules[1].eligibleCount, 1);
  assert.equal(result.mutationBatchCount, 2);
  assert.equal(result.observerCountAfterStop, 0);
});

test('removed and remounted known roots are re-observed, then fully disconnected', async () => {
  const harness = createWatchHarness();
  const promise = runWatch(harness);
  const parentObserver = harness.observers.find((observer) => observer.root === harness.owner);
  const replacement = new FakeElement('sidebar-header', harness.owner);
  harness.firstRoot.isConnected = false;
  harness.rootMap.set('#sidebar-header', replacement);
  parentObserver.emit([
    {
      type: 'childList',
      target: harness.owner,
      addedNodes: [replacement],
      removedNodes: [harness.firstRoot],
    },
  ]);
  assert.equal(harness.drainFrame(), true);
  assert.ok(
    harness.observers.some((observer) => observer.root === replacement && observer.connected),
  );
  assert.equal(
    harness.observers.some((observer) => observer.root === harness.firstRoot && observer.connected),
    false,
    'detached root observers are removed during remount',
  );
  harness.context.__cgcspShortcutSeamWatch.stop('explicit-stop');
  const result = await promise;
  assert.equal(result.observerCountAfterStop, 0);
});

test('hidden pages stop observation and private page strings never enter returned evidence', async () => {
  const harness = createWatchHarness({ privateCanary: true });
  const promise = runWatch(harness);
  const rootObserver = harness.observers.find((observer) => observer.root === harness.firstRoot);
  rootObserver.emit([{ type: 'attributes', target: harness.firstRoot, attributeName: 'class' }]);
  harness.drainFrame();
  harness.document.visibilityState = 'hidden';
  for (const listener of harness.documentListeners.get('visibilitychange') || []) listener();
  const result = await promise;
  assert.equal(result.stopReason, 'hidden');
  assert.equal(result.changes[0].row.reason, 'inspection-evaluation-failed');
  const serialized = JSON.stringify(result);
  for (const canary of PRIVATE_CANARIES) assert.equal(serialized.includes(canary), false);
  assert.equal(result.observerCountAfterStop, 0);
});

test('route changes, replacement and expiry each remove their observer session', async () => {
  const routeHarness = createWatchHarness();
  const routePromise = runWatch(routeHarness);
  for (const listener of routeHarness.windowListeners.get('popstate') || []) listener();
  const routeResult = await routePromise;
  assert.equal(routeResult.stopReason, 'route-change');
  assert.equal(routeResult.observerCountAfterStop, 0);

  const replaceHarness = createWatchHarness();
  const replacedPromise = runWatch(replaceHarness);
  const replacementPromise = runWatch(replaceHarness);
  assert.equal((await replacedPromise).stopReason, 'replaced');
  replaceHarness.context.__cgcspShortcutSeamWatch.stop('explicit-stop');
  assert.equal((await replacementPromise).observerCountAfterStop, 0);

  const expiryHarness = createWatchHarness();
  const expiryResult = await runWatch(expiryHarness, 1000);
  assert.equal(expiryResult.stopReason, 'expired');
  assert.equal(expiryResult.observerCountAfterStop, 0);
  assert.equal(expiryHarness.observers.filter((observer) => observer.connected).length, 0);
});
