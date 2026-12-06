export function readShortcutSeamWatch(actionIds, durationMs, expectedSources) {
  const watchKey = '__cgcspShortcutSeamWatch';
  const previous = globalThis[watchKey];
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
    actionIds.some((actionId) => !allowedActions.has(actionId)) ||
    !Number.isInteger(durationMs) ||
    durationMs < 1000 ||
    durationMs > 60000 ||
    !expectedSources ||
    typeof expectedSources.search !== 'string' ||
    typeof expectedSources.composer !== 'string'
  )
    return Promise.resolve({ status: 'unavailable', reasonCode: 'watch-arguments-invalid' });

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
  const studyId = 'shortcutKeyStudy';
  const composerIds = actionIds.filter(
    (actionId) => actionId === 'shortcutKeyActivateInput' || actionId === 'shortcutKeyStudy',
  );
  const groups = new Map();
  if (actionIds.includes(searchId)) groups.set('search', [searchId]);
  if (composerIds.length) groups.set('composer', composerIds);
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
  const safeId = (value) =>
    typeof value === 'string' && /^[a-z0-9][a-z0-9-]{0,79}$/.test(value) ? value : null;
  const count = (value) =>
    Number.isInteger(value) && value >= 0 && value <= 100000 ? value : null;
  const visible = (element) => {
    if (!element?.isConnected || element.hidden || element.getAttribute('aria-hidden') === 'true')
      return false;
    try {
      const rectangle = element.getBoundingClientRect();
      const style = globalThis.getComputedStyle(element);
      return (
        rectangle.width > 0 &&
        rectangle.height > 0 &&
        style.display !== 'none' &&
        style.visibility !== 'hidden'
      );
    } catch {
      return false;
    }
  };
  const stateFor = (actionId, row) => {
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
    if (actionId === 'shortcutKeyActivateInput')
      return row.status === 'ready' ? 'composer-present' : 'composer-state-unknown';
    if (row.status === 'ready' && row.matchingRule === 'selected-tool') return 'study-selected';
    if (row.studyMenuOpen === true) return 'study-menu-open';
    if (row.status === 'ready' && row.matchingRule === 'visible-study-menu-item')
      return 'study-menu-open';
    return 'study-state-unknown';
  };
  const studyMenuIsOpen = () => {
    const selectors = namespace?.composer?.OPENER_SELECTORS;
    if (!Array.isArray(selectors) || !document.querySelectorAll) return false;
    const openers = [
      ...new Set(selectors.flatMap((selector) => [...document.querySelectorAll(selector)])),
    ].filter(
      (element) =>
        visible(element) && !element.disabled && element.getAttribute('aria-disabled') !== 'true',
    );
    return openers.length === 1 && openers[0].getAttribute('aria-expanded') === 'true';
  };
  const safeRow = (row) => {
    const menuOpen = row?.actionId === studyId && studyMenuIsOpen();
    const normalizedRow =
      menuOpen && row?.status === 'needs-state'
        ? { ...row, status: 'missing', reason: 'study-item-missing-in-open-menu' }
        : row;
    if (
      !normalizedRow ||
      typeof normalizedRow !== 'object' ||
      !allowedActions.has(normalizedRow.actionId) ||
      !statuses.has(normalizedRow.status) ||
      !reasons.has(normalizedRow.reason)
    )
      return null;
    const output = {
      actionId: normalizedRow.actionId,
      stateId: stateFor(normalizedRow.actionId, { ...normalizedRow, studyMenuOpen: menuOpen }),
      implementation:
        normalizedRow.implementation === 'shared-resolver' ? 'shared-resolver' : 'legacy',
      status: normalizedRow.status,
      reason: normalizedRow.reason,
      rules: [],
    };
    if (!stateIds.has(output.stateId)) return null;
    for (const key of ['candidateCount', 'eligibleCount']) {
      const safe = count(normalizedRow[key]);
      if (safe !== null) output[key] = safe;
    }
    const matchingRule = safeId(normalizedRow.matchingRule);
    if (matchingRule) output.matchingRule = matchingRule;
    if (Array.isArray(normalizedRow.rules) && normalizedRow.rules.length <= 32) {
      const seen = new Set();
      for (const rule of normalizedRow.rules) {
        const id = safeId(rule?.id);
        const candidateCount = count(rule?.candidateCount);
        const eligibleCount = count(rule?.eligibleCount);
        if (!id || seen.has(id) || candidateCount === null || eligibleCount === null) return null;
        seen.add(id);
        output.rules.push({ id, candidateCount, eligibleCount });
      }
    }
    if (normalizedRow.selected && typeof normalizedRow.selected === 'object') {
      const tags = new Set(['a', 'button', 'div', 'input', 'span', 'textarea']);
      const roles = new Set(['button', 'menuitem', 'textbox']);
      output.selected = {
        tag: tags.has(normalizedRow.selected.tag) ? normalizedRow.selected.tag : 'other',
      };
      if (roles.has(normalizedRow.selected.role))
        output.selected.role = normalizedRow.selected.role;
      const selectedRule = safeId(normalizedRow.selected.rule);
      const kind = safeId(normalizedRow.selected.kind);
      if (selectedRule) output.selected.rule = selectedRule;
      if (kind) output.selected.kind = kind;
    }
    if (normalizedRow.preparation?.targetId === 'narrow-sidebar-popover') {
      const eligibleCount = count(normalizedRow.preparation.eligibleCount);
      if (eligibleCount === null) return null;
      output.preparation = { targetId: 'narrow-sidebar-popover', eligibleCount };
    }
    return output;
  };
  const fingerprint = (row) => JSON.stringify(row);
  const observerByRoot = new Map();
  const observedLabels = new Set();
  const uncoveredGroups = new Set();
  const scheduledGroups = new Set();
  const currentByAction = new Map();
  const initialRows = [];
  const changes = [];
  let mutationBatchCount = 0;
  let scanCount = 0;
  let pendingFrame = null;
  let stopReason = null;
  let settled = false;
  let resolveWatch;
  let timeoutId = null;
  const promise = new Promise((resolve) => {
    resolveWatch = resolve;
  });

  const searchRoots = [
    ['search-sidebar-header', '#sidebar-header'],
    ['search-tiny-sidebar', '#stage-sidebar-tiny-bar'],
    ['search-sidebar-popover', '#stage-popover-sidebar'],
    ['search-page-header', '#page-header'],
    ['search-role-navigation', 'nav[role="navigation"]'],
  ];
  const menuSelectors = [
    '[data-composer-footer-responsive]',
    '[role="menu"]',
    '[role="listbox"]',
    '[data-composer-navigation-target="add-context"]',
  ];
  const rootSelectors = searchRoots
    .map(([, selector]) => selector)
    .concat(['form[data-thread-find-composer="true"]', 'form[data-chatgpt-composer]']);
  const attributeFilter = [
    'aria-controls',
    'aria-expanded',
    'aria-hidden',
    'aria-disabled',
    'hidden',
    'disabled',
    'class',
    'style',
    'data-testid',
    'data-sidebar-item',
    'data-composer-navigation-target',
    'data-thread-find-composer',
    'data-chatgpt-composer',
    'data-composer-markdown',
    'data-composer-footer-responsive',
    'role',
    'href',
    'd',
  ];

  const matchesOrContainsKnownRoot = (node) => {
    if (!node || node.nodeType !== 1) return false;
    try {
      return rootSelectors.some(
        (selector) => node.matches(selector) || node.querySelector(selector),
      );
    } catch {
      return false;
    }
  };
  const trackedComposerInput = () => {
    try {
      const selectors = namespace?.composer?.INPUT_SELECTORS;
      if (!Array.isArray(selectors) || !document.querySelectorAll) return null;
      const candidates = [
        ...new Set(selectors.flatMap((selector) => [...document.querySelectorAll(selector)])),
      ].filter(
        (element) =>
          visible(element) && !element.disabled && element.getAttribute('aria-disabled') !== 'true',
      );
      const active = document.activeElement;
      const activeCandidates = candidates.filter(
        (element) => element === active || element.contains(active),
      );
      if (activeCandidates.length === 1) return activeCandidates[0];
      const activeForm = active?.closest?.('form');
      const scoped = activeForm
        ? candidates.filter((element) => element.closest('form') === activeForm)
        : [];
      const choices = scoped.length ? scoped : candidates;
      return choices.length === 1 ? choices[0] : null;
    } catch {
      return null;
    }
  };
  const controlledMenu = (form) => {
    const opener = form?.querySelector?.('button[data-composer-navigation-target="add-context"]');
    const controlId = opener?.getAttribute?.('aria-controls');
    return controlId ? document.getElementById(controlId) : null;
  };
  const ensureObserver = (root, label, group, kind = 'root') => {
    if (!root || root === document.body || root === document.documentElement) return false;
    const existing = observerByRoot.get(root);
    if (existing) {
      existing.groups.add(group);
      observedLabels.add(label);
      return true;
    }
    if (observerByRoot.size >= 16) return false;
    const observer = new MutationObserver((records) => {
      let relevant = false;
      for (let index = 0; index < records.length && index < 256; index += 1) {
        const record = records[index];
        if (kind === 'parent') {
          if (
            record.type === 'childList' &&
            [...record.addedNodes, ...record.removedNodes].some(matchesOrContainsKnownRoot)
          ) {
            relevant = true;
            break;
          }
          continue;
        }
        if (group === 'search') {
          relevant = true;
          break;
        }
        const input = trackedComposerInput();
        if (input && (record.target === input || input.contains(record.target))) continue;
        if (kind === 'controlled-menu' || record.target === root) {
          relevant = true;
          break;
        }
        const openerSelectors = namespace?.composer?.OPENER_SELECTORS;
        if (
          group === 'composer' &&
          record.type === 'attributes' &&
          record.attributeName === 'aria-expanded' &&
          Array.isArray(openerSelectors) &&
          openerSelectors.some((selector) => {
            try {
              return record.target?.matches?.(selector) === true;
            } catch {
              return false;
            }
          })
        ) {
          relevant = true;
          break;
        }
        if (
          menuSelectors.some((selector) => {
            try {
              return (
                record.target?.closest?.(selector) ||
                [...record.addedNodes, ...record.removedNodes].some(
                  (node) =>
                    node.nodeType === 1 && (node.matches(selector) || node.querySelector(selector)),
                )
              );
            } catch {
              return false;
            }
          })
        ) {
          relevant = true;
          break;
        }
      }
      if (!relevant) return;
      mutationBatchCount += 1;
      if (records.length > 256) {
        finish('mutation-overflow');
        return;
      }
      for (const affected of observerByRoot.get(root)?.groups || []) scheduledGroups.add(affected);
      scheduleScan();
    });
    try {
      observer.observe(root, {
        childList: true,
        subtree: kind !== 'parent',
        attributes: kind !== 'parent',
        attributeFilter: kind === 'parent' ? undefined : attributeFilter,
      });
    } catch {
      observer.disconnect();
      return false;
    }
    observerByRoot.set(root, {
      observer,
      labels: new Set([label]),
      groups: new Set([group]),
      kind,
    });
    observedLabels.add(label);
    return true;
  };
  const refreshGroupRoots = (group) => {
    for (const [root, record] of observerByRoot) {
      if (root?.nodeType === 1 && root.isConnected === false) {
        record.observer.disconnect();
        observerByRoot.delete(root);
      }
    }
    let added = 0;
    if (group === 'search') {
      for (const [label, selector] of searchRoots) {
        const root = document.querySelector(selector);
        if (!root) continue;
        if (ensureObserver(root, label, group)) added += 1;
        const parent = root.parentElement;
        if (parent && parent !== document.body && parent !== document.documentElement)
          ensureObserver(parent, `${label}-owner`, group, 'parent');
      }
    } else {
      const input = trackedComposerInput();
      const form = input?.closest?.('form');
      if (form) {
        if (ensureObserver(form, 'study-active-form', group)) added += 1;
        const parent = form.parentElement;
        if (parent && parent !== document.body && parent !== document.documentElement)
          ensureObserver(parent, 'study-form-owner', group, 'parent');
        const menu = controlledMenu(form);
        if (menu && ensureObserver(menu, 'study-controlled-menu', group, 'controlled-menu'))
          added += 1;
      }
    }
    if (!added) uncoveredGroups.add(group);
    else uncoveredGroups.delete(group);
  };
  const inspectGroup = (group) => {
    const namespace = globalThis.CSPShortcuts;
    const unavailableRows = (reason) =>
      groups.get(group).map((actionId) =>
        safeRow({
          actionId,
          stateId: actionId === searchId ? 'sidebar-state-unknown' : 'composer-state-unknown',
          implementation: 'shared-resolver',
          status: 'unavailable',
          reason,
          rules: [],
        }),
      );
    if (typeof namespace?.inspectMany !== 'function')
      return unavailableRows('batch-inspection-facade-unavailable');
    let rawRows;
    try {
      rawRows = namespace.inspectMany(groups.get(group));
    } catch {
      return unavailableRows('inspection-evaluation-failed');
    }
    if (
      !Array.isArray(rawRows) ||
      rawRows.length !== groups.get(group).length ||
      rawRows.some((row, index) => row?.actionId !== groups.get(group)[index])
    )
      return unavailableRows('inspection-result-invalid');
    const safeRows = rawRows.map(safeRow);
    return safeRows.every(Boolean) ? safeRows : unavailableRows('inspection-result-invalid');
  };
  const captureGroup = (group, initial = false) => {
    if (scanCount >= 300) {
      finish('scan-limit');
      return;
    }
    refreshGroupRoots(group);
    scanCount += 1;
    const rows = inspectGroup(group);
    for (const row of rows) {
      const previousRow = currentByAction.get(row.actionId);
      currentByAction.set(row.actionId, row);
      if (initial) {
        initialRows.push(row);
      } else if (!previousRow || fingerprint(previousRow) !== fingerprint(row)) {
        if (changes.length >= 100) {
          finish('scan-limit');
          return;
        }
        changes.push({ sequence: changes.length + 1, row });
      }
    }
  };
  const cleanup = () => {
    if (timeoutId !== null) clearTimeout(timeoutId);
    if (pendingFrame !== null) {
      try {
        cancelAnimationFrame(pendingFrame);
      } catch {}
    }
    for (const record of observerByRoot.values()) record.observer.disconnect();
    observerByRoot.clear();
    document.removeEventListener('visibilitychange', onVisibilityChange, true);
    globalThis.removeEventListener('pagehide', onPageHide, true);
    globalThis.removeEventListener('beforeunload', onPageHide, true);
    globalThis.removeEventListener('popstate', onRouteChange, true);
    globalThis.removeEventListener('hashchange', onRouteChange, true);
    globalThis.navigation?.removeEventListener?.('navigate', onRouteChange, true);
    if (globalThis[watchKey] === session) delete globalThis[watchKey];
  };
  const finish = (reason) => {
    if (settled) return;
    settled = true;
    stopReason = reason;
    cleanup();
    resolveWatch({
      status: 'observed',
      rows: actionIds
        .map((actionId) => initialRows.find((row) => row.actionId === actionId))
        .filter(Boolean),
      changes,
      durationMs: Math.min(durationMs, Math.max(0, Math.floor(performance.now() - startedAt))),
      stopReason,
      scanCount,
      mutationBatchCount,
      uncoveredGroups: [...uncoveredGroups].sort(),
      observedRoots: [...observedLabels].sort(),
      observerCountAfterStop: observerByRoot.size,
    });
  };
  const scheduleScan = () => {
    if (pendingFrame !== null || settled) return;
    const callback = () => {
      pendingFrame = null;
      const pending = [...scheduledGroups];
      scheduledGroups.clear();
      for (const group of pending) captureGroup(group);
    };
    if (typeof requestAnimationFrame === 'function') pendingFrame = requestAnimationFrame(callback);
    else pendingFrame = setTimeout(callback, 16);
  };
  const onVisibilityChange = () => {
    if (document.visibilityState === 'hidden') finish('hidden');
  };
  const onPageHide = () => finish('pagehide');
  const onRouteChange = () => finish('route-change');
  const startedAt = performance.now();
  const session = { stop: finish };
  globalThis[watchKey] = session;

  for (const group of groups.keys()) refreshGroupRoots(group);
  for (const group of groups.keys()) captureGroup(group, true);
  document.addEventListener('visibilitychange', onVisibilityChange, true);
  globalThis.addEventListener('pagehide', onPageHide, true);
  globalThis.addEventListener('beforeunload', onPageHide, true);
  globalThis.addEventListener('popstate', onRouteChange, true);
  globalThis.addEventListener('hashchange', onRouteChange, true);
  globalThis.navigation?.addEventListener?.('navigate', onRouteChange, true);
  timeoutId = setTimeout(() => finish('expired'), durationMs);
  return promise;
}
