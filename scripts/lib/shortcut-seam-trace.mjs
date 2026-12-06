export function readShortcutSeamTrace(
  actionIds,
  durationMs,
  expectedSources,
  readSearchChatsPopup,
  isNewSearchChatsPopup,
) {
  const traceKey = '__cgcspShortcutSeamTrace';
  const previous = globalThis[traceKey];
  if (previous?.stop) previous.stop('replaced');

  const allowedActions = new Set([
    'shortcutKeySearchConversationHistory',
    'shortcutKeyActivateInput',
    'shortcutKeyStudy',
  ]);
  if (
    !Array.isArray(actionIds) ||
    !actionIds.length ||
    actionIds.length > 3 ||
    new Set(actionIds).size !== actionIds.length ||
    actionIds.some((actionId) => !allowedActions.has(actionId)) ||
    !Number.isInteger(durationMs) ||
    durationMs < 1000 ||
    durationMs > 60000 ||
    !expectedSources ||
    typeof expectedSources.search !== 'string' ||
    typeof expectedSources.composer !== 'string'
  )
    return Promise.resolve({ status: 'unavailable', reasonCode: 'trace-arguments-invalid' });

  const namespace = globalThis.CSPShortcuts;
  if (
    (actionIds.includes('shortcutKeySearchConversationHistory') &&
      namespace?.search?.sourceSignature !== expectedSources.search) ||
    (actionIds.some((actionId) => actionId !== 'shortcutKeySearchConversationHistory') &&
      namespace?.composer?.sourceSignature !== expectedSources.composer)
  )
    return Promise.resolve({
      status: 'unavailable',
      reasonCode: 'extension-module-missing-or-stale',
    });

  const searchId = 'shortcutKeySearchConversationHistory';
  const focusId = 'shortcutKeyActivateInput';
  const studyId = 'shortcutKeyStudy';
  const statuses = new Set(['ready', 'missing', 'ambiguous', 'needs-state', 'unavailable']);
  const stepPhases = new Set(['resolver', 'method', 'method-result', 'postcondition', 'outcome']);
  const methodIds = new Set(['click', 'focus', 'remove-tool']);
  const stageIds = new Set([
    'sidebar-preparation',
    'search-target',
    'composer-focus',
    'study-opener',
    'study-target',
    'study-clear',
  ]);
  const postconditionIds = new Set([
    'search-dialog-new',
    'focus-active-editor',
    'study-selected',
    'study-cleared',
  ]);
  const outcomeReasons = new Set([
    'new-search-popup',
    'preexisting-search-popup',
    'multiple-search-popups',
    'search-popup-not-opened',
    'focus-active-editor',
    'focus-not-active',
    'study-selected',
    'study-cleared',
    'study-state-not-transitioned',
    'resolver-unavailable',
    'activation-failed',
    'action-busy',
    'action-cancelled',
    'observer-unavailable',
    'trace-window-ended',
  ]);
  const code = (value) =>
    typeof value === 'string' && /^[a-z][a-z0-9-]{0,79}$/.test(value) ? value : null;
  const count = (value) =>
    Number.isInteger(value) && value >= 0 && value <= 100000 ? value : null;
  const visible = (element) => {
    if (!element?.isConnected || element.hidden || element.getAttribute('aria-hidden') === 'true')
      return false;
    try {
      const bounds = element.getBoundingClientRect();
      const style = globalThis.getComputedStyle(element);
      return (
        bounds.width > 0 &&
        bounds.height > 0 &&
        style.display !== 'none' &&
        style.visibility !== 'hidden'
      );
    } catch {
      return false;
    }
  };
  const stateFor = (actionId, diagnostic, extra = {}) => {
    if (actionId === searchId) {
      const expanded = visible(document.querySelector('#sidebar-header'));
      const collapsed =
        visible(document.querySelector('#stage-sidebar-tiny-bar')) ||
        visible(document.querySelector('#stage-popover-sidebar'));
      if (expanded && !collapsed) return 'sidebar-expanded';
      if (collapsed && !expanded) return 'sidebar-collapsed';
      const navigations = [...(document.querySelectorAll?.('nav[role="navigation"]') || [])].filter(
        visible,
      );
      if (navigations.length === 1) {
        const controls = [
          ...(navigations[0].querySelectorAll?.('a, button, [role="button"]') || []),
        ].filter(visible);
        return controls.length ? 'sidebar-expanded' : 'sidebar-collapsed';
      }
      return 'sidebar-state-unknown';
    }
    if (actionId === focusId)
      return diagnostic?.status === 'ready' ? 'composer-present' : 'composer-state-unknown';
    if (extra.selected === true) return 'study-selected';
    if (extra.menuOpen === true) return 'study-menu-open';
    return 'study-state-unknown';
  };
  const attempts = [];
  const attemptByToken = new Map();
  const outcomeWatches = new Map();
  const ambiguousActions = new Set();
  const observedActions = new Set();
  const startedAt = performance.now();
  let timer = null;
  let settled = false;
  let stopReason = null;
  let resolveTrace;
  const promise = new Promise((resolve) => {
    resolveTrace = resolve;
  });
  const elapsed = (attempt) =>
    Math.max(0, Math.min(durationMs, Math.floor(performance.now() - attempt.startedAt)));
  const readSearch = () => {
    try {
      const rows = readSearchChatsPopup?.();
      return Array.isArray(rows) ? rows : null;
    } catch {
      return null;
    }
  };
  const clearWatch = (token) => {
    const watch = outcomeWatches.get(token);
    if (!watch) return;
    clearTimeout(watch.timer);
    watch.observer?.disconnect();
    outcomeWatches.delete(token);
  };
  const appendStep = (attempt, phase, data) => {
    if (!stepPhases.has(phase) || attempt.steps.length >= 16) return false;
    const step = { phase, atMs: elapsed(attempt) };
    if (phase === 'resolver') {
      if (!statuses.has(data?.status)) return false;
      step.stateId = stateFor(attempt.actionId, data, data);
      step.status = data.status;
      step.reason = code(data.reason) || 'unknown-target';
      const matchingRule = code(data.matchingRule);
      if (matchingRule) step.matchingRule = matchingRule;
      for (const key of ['candidateCount', 'eligibleCount']) {
        const safe = count(data[key]);
        if (safe !== null) step[key] = safe;
      }
      attempt.stateId = step.stateId;
    } else if (phase === 'method') {
      if (!methodIds.has(data?.method) || !stageIds.has(data?.stage)) return false;
      step.method = data.method;
      step.stage = data.stage;
    } else if (phase === 'method-result') {
      if (!methodIds.has(data?.method) || typeof data.returned !== 'boolean') return false;
      step.method = data.method;
      step.returned = data.returned;
    } else if (phase === 'postcondition') {
      if (!postconditionIds.has(data?.kind) || typeof data.passed !== 'boolean') return false;
      step.kind = data.kind;
      step.status = data.passed ? 'passed' : 'failed';
    } else {
      if (!['success', 'failure', 'unobserved'].includes(data?.status)) return false;
      step.status = data.status;
      step.reason = code(data.reason) || 'trace-window-ended';
    }
    attempt.steps.push(step);
    return true;
  };
  const finishAttempt = (attempt, status, reason, kind) => {
    if (!attempt || attempt.outcome !== null) return;
    clearWatch(attempt.token);
    attempt.outcome = status;
    attempt.reason = outcomeReasons.has(reason) ? reason : 'trace-window-ended';
    if (kind && postconditionIds.has(kind))
      appendStep(attempt, 'postcondition', { kind, passed: status === 'success' });
    else appendStep(attempt, 'outcome', { status, reason: attempt.reason });
  };
  const checkSearchOutcome = (attempt) => {
    const after = readSearch();
    if (!after) return false;
    const before = attempt.searchBefore;
    if (before?.length === 0 && isNewSearchChatsPopup?.(before, after) === true) {
      finishAttempt(attempt, 'success', 'new-search-popup', 'search-dialog-new');
      return true;
    }
    if (before?.length === 0 && after.length > 1) {
      finishAttempt(attempt, 'failure', 'multiple-search-popups', 'search-dialog-new');
      return true;
    }
    return false;
  };
  const attachWatch = (attempt, kind, root, check, expected) => {
    if (outcomeWatches.has(attempt.token) || typeof MutationObserver !== 'function') return false;
    if (kind === 'search-dialog-new' && root !== document.body) return false;
    if (
      kind !== 'search-dialog-new' &&
      (!root || root.nodeType !== 1 || root === document.body || root === document.documentElement)
    )
      return false;
    const watch = { observer: null, timer: null };
    const evaluate = () => {
      if (settled || attempt.outcome !== null) return;
      if (kind === 'search-dialog-new') {
        checkSearchOutcome(attempt);
        return;
      }
      let actual;
      try {
        actual = check();
      } catch {
        actual = null;
      }
      if (typeof actual === 'boolean' && actual === expected) {
        const passedKind = expected ? 'study-selected' : 'study-cleared';
        finishAttempt(attempt, 'success', passedKind, passedKind);
      }
    };
    try {
      watch.observer = new MutationObserver(evaluate);
      watch.observer.observe(root, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: [
          'aria-modal',
          'aria-hidden',
          'aria-pressed',
          'aria-checked',
          'aria-selected',
          'data-state',
          'hidden',
          'disabled',
          'class',
          'style',
        ],
      });
    } catch {
      watch.observer?.disconnect();
      return false;
    }
    outcomeWatches.set(attempt.token, watch);
    watch.timer = setTimeout(() => {
      if (attempt.outcome !== null) return;
      if (kind === 'search-dialog-new') {
        const reason =
          attempt.searchBefore?.length > 1
            ? 'multiple-search-popups'
            : attempt.searchBefore?.length
              ? 'preexisting-search-popup'
              : 'search-popup-not-opened';
        finishAttempt(attempt, 'failure', reason, 'search-dialog-new');
      } else {
        finishAttempt(
          attempt,
          'failure',
          'study-state-not-transitioned',
          expected ? 'study-selected' : 'study-cleared',
        );
      }
    }, 1200);
    return true;
  };
  const session = {
    begin(actionId, trusted, prevented) {
      if (settled || !actionIds.includes(actionId) || trusted !== true || prevented !== true)
        return null;
      if (attempts.length >= 12) {
        finish('attempt-limit');
        return null;
      }
      const overlapping = attempts.filter(
        (attempt) => attempt.actionId === actionId && attempt.outcome === null,
      );
      if (overlapping.length) {
        ambiguousActions.add(actionId);
        for (const attempt of overlapping) finishAttempt(attempt, 'unobserved', 'action-busy');
      }
      const token = `attempt-${attempts.length + 1}`;
      const attempt = {
        actionId,
        token,
        stateId:
          actionId === focusId
            ? 'composer-state-unknown'
            : actionId === searchId
              ? 'sidebar-state-unknown'
              : 'study-state-unknown',
        startedAt: performance.now(),
        steps: [],
        outcome: null,
        reason: null,
        searchBefore: actionId === searchId ? readSearch() : null,
      };
      attempts.push(attempt);
      attemptByToken.set(token, attempt);
      observedActions.add(actionId);
      return token;
    },
    record(token, phase, data) {
      const attempt = attemptByToken.get(token);
      if (!attempt || settled || attempt.outcome !== null) return false;
      if (phase === 'postcondition' && attempt.actionId === focusId) {
        if (typeof data?.passed !== 'boolean') return false;
        finishAttempt(
          attempt,
          data.passed ? 'success' : 'failure',
          data.passed ? 'focus-active-editor' : 'focus-not-active',
          'focus-active-editor',
        );
        return true;
      }
      if (phase === 'outcome') {
        if (!['failure', 'unobserved'].includes(data?.status)) return false;
        finishAttempt(attempt, data.status, data.reason);
        return true;
      }
      return appendStep(attempt, phase, data);
    },
    watchOutcome(token, kind, root, check, expected) {
      const attempt = attemptByToken.get(token);
      if (!attempt || settled || attempt.outcome !== null) return false;
      if (!postconditionIds.has(kind)) return false;
      if (ambiguousActions.has(attempt.actionId)) {
        finishAttempt(attempt, 'unobserved', 'action-busy');
        return false;
      }
      if (kind === 'search-dialog-new') {
        if (!Array.isArray(attempt.searchBefore)) {
          finishAttempt(attempt, 'unobserved', 'observer-unavailable');
          return false;
        }
        return attachWatch(attempt, kind, document.body, null, null);
      }
      if (attempt.actionId !== studyId || !['study-selected', 'study-cleared'].includes(kind))
        return false;
      return attachWatch(attempt, kind, root, check, expected);
    },
    stop: (reason) => finish(reason),
  };
  const cleanup = () => {
    if (timer !== null) clearTimeout(timer);
    for (const token of [...outcomeWatches.keys()]) clearWatch(token);
    document.removeEventListener('visibilitychange', onVisibilityChange, true);
    globalThis.removeEventListener('pagehide', onPageHide, true);
    globalThis.removeEventListener('beforeunload', onPageHide, true);
    globalThis.removeEventListener('popstate', onRouteChange, true);
    globalThis.removeEventListener('hashchange', onRouteChange, true);
    globalThis.navigation?.removeEventListener?.('navigate', onRouteChange, true);
    if (globalThis[traceKey] === session) delete globalThis[traceKey];
  };
  const finish = (reason) => {
    if (settled) return;
    settled = true;
    stopReason = reason;
    for (const attempt of attempts)
      if (attempt.outcome === null) finishAttempt(attempt, 'unobserved', 'trace-window-ended');
    cleanup();
    resolveTrace({
      status: 'observed',
      stopReason,
      durationMs: Math.min(durationMs, Math.max(0, Math.floor(performance.now() - startedAt))),
      attempts: attempts.map((attempt) => ({
        actionId: attempt.actionId,
        token: attempt.token,
        stateId: attempt.stateId,
        trusted: true,
        accepted: true,
        defaultPrevented: true,
        steps: attempt.steps,
        outcome: attempt.outcome,
        reason: attempt.reason,
      })),
      unobservedActionIds: actionIds.filter((actionId) => !observedActions.has(actionId)),
      observerCountAfterStop: outcomeWatches.size,
    });
  };
  const onVisibilityChange = () => {
    if (document.visibilityState === 'hidden') finish('hidden');
  };
  const onPageHide = () => finish('pagehide');
  const onRouteChange = () => finish('route-change');
  globalThis[traceKey] = session;
  document.addEventListener('visibilitychange', onVisibilityChange, true);
  globalThis.addEventListener('pagehide', onPageHide, true);
  globalThis.addEventListener('beforeunload', onPageHide, true);
  globalThis.addEventListener('popstate', onRouteChange, true);
  globalThis.addEventListener('hashchange', onRouteChange, true);
  globalThis.navigation?.addEventListener?.('navigate', onRouteChange, true);
  timer = setTimeout(() => finish('expired'), durationMs);
  return promise;
}
