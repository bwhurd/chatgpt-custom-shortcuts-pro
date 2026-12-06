import composerShortcuts from '../../extension/shortcuts/composer.js';
import nativeSearch from '../../extension/shortcuts/search.js';
import { createContractHash } from './shortcut-seam-evidence.mjs';

export function buildShortcutSeamContract(graph, actionIds) {
  const selected = new Set(actionIds);
  const actionNodes = graph.actions.filter((action) => selected.has(action.actionId));
  const reached = new Set(actionNodes.map((node) => node.id));
  let changed = true;
  while (changed) {
    changed = false;
    for (const edge of graph.edges) {
      if (reached.has(edge.from) && !reached.has(edge.to)) {
        reached.add(edge.to);
        changed = true;
      }
    }
  }
  const nodes = graph.nodes
    .filter((node) => reached.has(node.id))
    .map((node) => ({
      id: node.id,
      type: node.type,
      ...(node.actionId ? { actionId: node.actionId } : {}),
      ...(node.rowId ? { rowId: node.rowId } : {}),
      ...(node.targetId ? { targetId: node.targetId } : {}),
      ...(node.owner ? { owner: node.owner } : {}),
      ...(node.status ? { status: node.status } : {}),
      ...(node.defaultCode ? { defaultCode: node.defaultCode } : {}),
      ...(node.targetRefs ? { targetRefs: [...node.targetRefs] } : {}),
      ...(node.matchingRules ? { matchingRules: [...node.matchingRules] } : {}),
      ...(node.helper ? { helper: node.helper } : {}),
    }))
    .sort((left, right) => left.id.localeCompare(right.id));
  const resolvers = {};
  if (selected.has('shortcutKeySearchConversationHistory')) {
    const target = nativeSearch.targets['search-conversation-button'];
    resolvers.search = {
      owner: target.owner,
      surface: target.surface,
      rules: target.rules.map(({ id, kind, selectors }) => ({
        id,
        kind,
        selectors: [...selectors],
      })),
    };
  }
  if (actionIds.some((id) => id === 'shortcutKeyActivateInput' || id === 'shortcutKeyStudy')) {
    const targetContracts = {};
    for (const [id, target] of Object.entries(composerShortcuts.targets)) {
      const descriptor = { owner: target.owner, rules: [...target.rules] };
      if (target.selectors) descriptor.selectors = [...target.selectors];
      if (target.iconTokens) descriptor.iconTokens = [...target.iconTokens];
      targetContracts[id] = descriptor;
    }
    resolvers.composer = targetContracts;
  }
  return {
    schemaVersion: graph.schemaVersion,
    actions: actionNodes
      .map(({ id, status, defaultCode, targetRefs, matchingRules }) => ({
        id,
        status,
        defaultCode,
        targetRefs,
        matchingRules,
      }))
      .sort((left, right) => left.id.localeCompare(right.id)),
    nodes,
    edges: graph.edges
      .filter((edge) => reached.has(edge.from) && reached.has(edge.to))
      .map(({ from, to, type }) => ({ from, to, type })),
    resolvers,
  };
}

export function shortcutSeamContractHash(graph, actionIds) {
  return createContractHash(buildShortcutSeamContract(graph, actionIds));
}
