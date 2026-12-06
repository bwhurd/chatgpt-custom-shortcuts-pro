import composerShortcuts from '../../../extension/shortcuts/composer.js';
import nativeSearch from '../../../extension/shortcuts/search.js';

// Runs in the existing extension world. No injection, preparation or activation.
export function readInstalledTargets(actionIds, expectedSources) {
  return actionIds.map((actionId) => {
    const moduleKey =
      actionId === 'shortcutKeySearchConversationHistory'
        ? 'search'
        : ['shortcutKeyActivateInput', 'shortcutKeyStudy'].includes(actionId)
          ? 'composer'
          : null;
    const base = { actionId, implementation: moduleKey ? 'shared-resolver' : 'legacy' };
    if (!moduleKey) return { ...base, status: 'unavailable', reason: 'legacy-resolver' };
    const namespace = globalThis.CSPShortcuts;
    if (namespace?.[moduleKey]?.sourceSignature !== expectedSources[moduleKey])
      return { ...base, status: 'unavailable', reason: 'extension-module-missing-or-stale' };
    if (typeof namespace.inspect !== 'function')
      return { ...base, status: 'unavailable', reason: 'inspection-facade-unavailable' };
    return namespace.inspect(actionId);
  });
}

export function readInstalledTargetBatch(actionIds, expectedSources) {
  const namespace = globalThis.CSPShortcuts;
  const unavailable = (actionId, reason) => ({
    actionId,
    implementation: 'shared-resolver',
    status: 'unavailable',
    reason,
  });
  if (
    !Array.isArray(actionIds) ||
    actionIds.length > 64 ||
    actionIds.some((actionId) => typeof actionId !== 'string')
  )
    return [];
  for (const actionId of actionIds) {
    const moduleKey =
      actionId === 'shortcutKeySearchConversationHistory'
        ? 'search'
        : ['shortcutKeyActivateInput', 'shortcutKeyStudy'].includes(actionId)
          ? 'composer'
          : null;
    if (moduleKey && namespace?.[moduleKey]?.sourceSignature !== expectedSources[moduleKey])
      return actionIds.map((id) => unavailable(id, 'extension-module-missing-or-stale'));
  }
  if (typeof namespace?.inspectMany !== 'function')
    return actionIds.map((actionId) =>
      unavailable(actionId, 'batch-inspection-facade-unavailable'),
    );
  let rows;
  try {
    rows = namespace.inspectMany(actionIds);
  } catch {
    return actionIds.map((actionId) => unavailable(actionId, 'inspection-evaluation-failed'));
  }
  if (!Array.isArray(rows) || rows.length !== actionIds.length)
    return actionIds.map((actionId) => unavailable(actionId, 'inspection-result-invalid'));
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
  const stateIdFor = (actionId, row, studyMenuOpen = false) => {
    if (actionId === 'shortcutKeySearchConversationHistory') {
      const expanded = visible(globalThis.document?.querySelector('#sidebar-header'));
      const collapsed =
        visible(globalThis.document?.querySelector('#stage-sidebar-tiny-bar')) ||
        visible(globalThis.document?.querySelector('#stage-popover-sidebar'));
      if (expanded && !collapsed) return 'sidebar-expanded';
      if (collapsed && !expanded) return 'sidebar-collapsed';
      const navigations = [
        ...(globalThis.document?.querySelectorAll?.('nav[role="navigation"]') || []),
      ].filter(visible);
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
    if (studyMenuOpen || row.studyMenuOpen === true) return 'study-menu-open';
    if (row.status === 'ready' && row.matchingRule === 'visible-study-menu-item')
      return 'study-menu-open';
    return 'study-state-unknown';
  };
  const studyMenuIsOpen = () => {
    const selectors = namespace?.composer?.OPENER_SELECTORS;
    if (!Array.isArray(selectors) || !globalThis.document?.querySelectorAll) return false;
    const openers = [
      ...new Set(selectors.flatMap((selector) => [...document.querySelectorAll(selector)])),
    ].filter(
      (element) =>
        visible(element) && !element.disabled && element.getAttribute('aria-disabled') !== 'true',
    );
    return openers.length === 1 && openers[0].getAttribute('aria-expanded') === 'true';
  };
  return rows.map((row, index) => {
    if (
      !row ||
      typeof row !== 'object' ||
      Array.isArray(row) ||
      row.actionId !== actionIds[index] ||
      typeof row.status !== 'string' ||
      typeof row.reason !== 'string'
    )
      return unavailable(actionIds[index], 'inspection-result-invalid');
    const menuOpen = actionIds[index] === 'shortcutKeyStudy' && studyMenuIsOpen();
    const normalizedRow =
      menuOpen && row.status === 'needs-state'
        ? { ...row, status: 'missing', reason: 'study-item-missing-in-open-menu' }
        : row;
    return { ...normalizedRow, stateId: stateIdFor(actionIds[index], normalizedRow, menuOpen) };
  });
}

export function inspectionExitCode(rows) {
  if (rows.some((row) => row.status === 'missing' || row.status === 'ambiguous')) return 1;
  return rows.length && rows.every((row) => row.status === 'ready') ? 0 : 2;
}

export function validateInspectionArgs(args) {
  const flags = new Set([
    '--action',
    '--inspect-targets',
    '--shortcut-action-id',
    '--cdp-endpoint',
    '--page-url',
    '--no-open-report',
  ]);
  for (const arg of args) {
    if (arg.startsWith('--') && !flags.has(arg))
      throw new Error(
        `--inspect-targets cannot be combined with ${arg}; inspection never prepares or activates targets.`,
      );
  }
}

export async function inspectInstalledShortcutTargets(context, page, actionIds) {
  const fallback = (reason) => ({
    inspectionOnly: true,
    proofScope: 'installed-target-resolution-only',
    rows: actionIds.map((actionId) => ({ actionId, status: 'unavailable', reason })),
  });
  const session = await context.newCDPSession(page);
  const contexts = [];
  session.on('Runtime.executionContextCreated', ({ context: executionContext }) => {
    if (executionContext) contexts.push(executionContext);
  });
  try {
    await session.send('Runtime.enable');
    const matches = contexts.filter(
      (item) =>
        item.name === 'ChatGPT Custom Shortcuts Pro' &&
        String(item.origin || '').startsWith('chrome-extension://') &&
        item.auxData?.isDefault !== true,
    );
    if (matches.length !== 1) return fallback('extension-context-missing-or-ambiguous');
    const result = await session.send('Runtime.evaluate', {
      contextId: matches[0].id,
      returnByValue: true,
      expression: `(${readInstalledTargets.toString()})(${JSON.stringify(actionIds)}, ${JSON.stringify({ search: nativeSearch.sourceSignature, composer: composerShortcuts.sourceSignature })})`,
    });
    if (result.exceptionDetails || !Array.isArray(result.result?.value))
      return fallback('inspection-evaluation-failed');
    return {
      inspectionOnly: true,
      proofScope: 'installed-target-resolution-only',
      rows: result.result.value,
    };
  } finally {
    await session.detach();
  }
}
