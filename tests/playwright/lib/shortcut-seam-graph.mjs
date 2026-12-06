import { createHash } from 'node:crypto';
import { parse } from 'acorn';

const ENROLLED_ACTIONS = Object.freeze({
  shortcutKeySearchConversationHistory: {
    resolver: 'search',
    instance: 'searchShortcutActions',
    directHelpers: [],
  },
  shortcutKeyActivateInput: {
    resolver: 'composer',
    instance: 'composerShortcutActions',
    directHelpers: ['triggerDirectComposerActivation'],
  },
  shortcutKeyStudy: {
    resolver: 'composer',
    instance: 'composerShortcutActions',
    directHelpers: ['runStudyShortcut'],
  },
});

const RESOLVER_FILES = Object.freeze({
  search: 'extension/shortcuts/search.js',
  composer: 'extension/shortcuts/composer.js',
});

function childNodes(node) {
  return Object.values(node).flatMap((value) =>
    Array.isArray(value) ? value.filter((item) => item?.type) : value?.type ? [value] : [],
  );
}

function visit(node, callback) {
  if (!node?.type) return;
  callback(node);
  for (const child of childNodes(node)) visit(child, callback);
}

function propertyKey(node) {
  if (node?.type === 'Identifier') return node.name;
  if (node?.type === 'Literal' && typeof node.value === 'string') return node.value;
  return null;
}

function parseSource(source, filename, issues) {
  try {
    return parse(source, { ecmaVersion: 'latest', sourceType: 'module', locations: true });
  } catch (error) {
    issues.push({
      code: 'source-parse-failed',
      severity: 'error',
      source: filename,
      message: error.message,
    });
    return null;
  }
}

function declarations(ast) {
  const variables = new Map();
  const functions = new Map();
  visit(ast, (node) => {
    if (node.type === 'VariableDeclarator' && node.id.type === 'Identifier') {
      variables.set(node.id.name, node);
      if (['ArrowFunctionExpression', 'FunctionExpression'].includes(node.init?.type))
        functions.set(node.id.name, node.init);
    }
    if (node.type === 'FunctionDeclaration' && node.id?.name) functions.set(node.id.name, node);
  });
  return { variables, functions };
}

function objectPropertyMap(objectExpression) {
  if (objectExpression?.type !== 'ObjectExpression') return new Map();
  return new Map(
    objectExpression.properties
      .filter((property) => property.type === 'Property')
      .map((property) => [propertyKey(property.key), property])
      .filter(([key]) => key),
  );
}

function sourceLocation(filename, node) {
  return node?.loc
    ? { file: filename, line: node.loc.start.line, column: node.loc.start.column + 1 }
    : { file: filename, line: null, column: null };
}

function functionBody(node) {
  return node?.body?.type === 'BlockStatement' ? node.body : node?.body;
}

function directCalls(node) {
  const calls = [];
  const root = functionBody(node);
  function visitBody(current) {
    if (!current?.type) return;
    if (
      current !== root &&
      ['ArrowFunctionExpression', 'FunctionDeclaration', 'FunctionExpression'].includes(
        current.type,
      )
    )
      return;
    if (current.type === 'CallExpression') calls.push(current);
    for (const child of childNodes(current)) visitBody(child);
  }
  visitBody(root);
  return calls;
}

function memberCallName(call) {
  const callee = call.callee;
  if (callee.type !== 'MemberExpression' || callee.computed) return null;
  const object = callee.object.type === 'Identifier' ? callee.object.name : null;
  const method = callee.property.type === 'Identifier' ? callee.property.name : null;
  return object && method ? { object, method } : null;
}

function stableNodeId(type, key) {
  return `${type}:${key}`;
}

function addNode(nodes, node) {
  if (!nodes.has(node.id)) nodes.set(node.id, node);
}

function addEdge(edges, edge) {
  if (!edges.has(`${edge.from}\0${edge.to}\0${edge.type}`))
    edges.set(`${edge.from}\0${edge.to}\0${edge.type}`, edge);
}

function addIssue(issues, code, message, actionId = null) {
  issues.push({ code, severity: 'error', message, ...(actionId ? { actionId } : {}) });
}

function reachableActionsFrom(nodeId, nodes, edges) {
  const reverse = new Map();
  for (const edge of edges) {
    const consumers = reverse.get(edge.to) || [];
    consumers.push(edge.from);
    reverse.set(edge.to, consumers);
  }
  const pending = [nodeId];
  const seen = new Set();
  const actionIds = new Set();
  while (pending.length) {
    const current = pending.pop();
    if (seen.has(current)) continue;
    seen.add(current);
    const node = nodes.get(current);
    if (node?.type === 'action' && node.actionId) actionIds.add(node.actionId);
    for (const parent of reverse.get(current) || []) pending.push(parent);
  }
  return [...actionIds].sort();
}

function detectCycles(nodes, edges) {
  const outgoing = new Map();
  for (const edge of edges) {
    const neighbors = outgoing.get(edge.from) || [];
    neighbors.push(edge.to);
    outgoing.set(edge.from, neighbors);
  }
  const state = new Map();
  const stack = [];
  const cycles = [];
  function walk(nodeId) {
    if (state.get(nodeId) === 1) {
      const start = stack.indexOf(nodeId);
      cycles.push([...stack.slice(start), nodeId]);
      return;
    }
    if (state.get(nodeId) === 2) return;
    state.set(nodeId, 1);
    stack.push(nodeId);
    for (const next of outgoing.get(nodeId) || []) walk(next);
    stack.pop();
    state.set(nodeId, 2);
  }
  for (const nodeId of nodes.keys()) walk(nodeId);
  return cycles;
}

export function buildShortcutSeamGraph({
  contentSource,
  resolverSources = {},
  shortcuts = [],
  targets = [],
  catalogueRows = [],
  fixedKeyboardContracts = [],
  modelPickerSlotRows = [],
}) {
  const issues = [];
  const contentAst = parseSource(contentSource, 'extension/content.js', issues);
  const contentDeclarations = declarations(contentAst);
  const resolverAsts = new Map();
  for (const [filename, source] of Object.entries(resolverSources)) {
    resolverAsts.set(filename, parseSource(source, filename, issues));
  }
  const defaults = objectPropertyMap(contentDeclarations.variables.get('shortcutDefaults')?.init);
  const handlerMap = objectPropertyMap(
    contentDeclarations.variables.get('altShortcutActions')?.init,
  );
  const targetById = new Map();
  const shortcutById = new Map();
  for (const target of targets) {
    if (targetById.has(target.targetId))
      addIssue(issues, 'duplicate-target-id', `Duplicate target descriptor ${target.targetId}.`);
    else targetById.set(target.targetId, target);
  }
  for (const shortcut of shortcuts) {
    if (shortcutById.has(shortcut.actionId)) {
      addIssue(
        issues,
        'duplicate-action-id',
        `Duplicate shortcut action ${shortcut.actionId}.`,
        shortcut.actionId,
      );
      continue;
    }
    shortcutById.set(shortcut.actionId, shortcut);
  }

  const nodes = new Map();
  const edges = new Map();
  const catalogueIds = new Set();

  for (const shortcut of shortcuts) {
    const actionId = shortcut.actionId;
    const rowId = `global:${actionId}`;
    catalogueIds.add(rowId);
    const enrolled = ENROLLED_ACTIONS[actionId];
    const handlerProperty = handlerMap.get(actionId);
    const defaultProperty = defaults.get(actionId);
    const targetRefs = shortcut.targetRefs || [];
    const missingTargets = targetRefs.filter((targetId) => !targetById.has(targetId));
    for (const targetId of missingTargets)
      addIssue(
        issues,
        'unknown-target-reference',
        `Shortcut ${actionId} references unknown target ${targetId}.`,
        actionId,
      );
    if (shortcut.requiresHandler && !shortcut.handlerPresent)
      addIssue(
        issues,
        'missing-handler',
        `Shortcut ${actionId} has no registered runtime handler.`,
        actionId,
      );
    if (shortcut.requiresDefault && !shortcut.defaultPresent)
      addIssue(
        issues,
        'missing-default',
        `Shortcut ${actionId} has no registered default binding.`,
        actionId,
      );
    if (enrolled && !handlerProperty)
      addIssue(
        issues,
        'unresolved-enrolled-handler',
        `Enrolled shortcut ${actionId} has no statically located Alt handler.`,
        actionId,
      );

    const handlerLocation = sourceLocation('extension/content.js', handlerProperty?.value);
    let resolverResolved = false;
    const sourceResolved = Boolean(enrolled && handlerProperty && !missingTargets.length);
    const actionNodeId = stableNodeId('action', rowId);
    addNode(nodes, {
      id: actionNodeId,
      type: 'action',
      actionId,
      rowId,
      status: sourceResolved ? 'indexed' : enrolled ? 'contract-failed' : 'legacy-unported',
      reason: sourceResolved
        ? 'enrolled-source-contract'
        : enrolled
          ? 'enrolled-source-contract-incomplete'
          : 'source-call-graph-not-enrolled',
      owner: shortcut.owner || 'extension/content.js',
      source: handlerLocation,
      defaultCode: shortcut.defaultCode || '',
      targetRefs,
      matchingRules: shortcut.matchingRules || [],
    });

    if (defaultProperty) {
      const bindingNodeId = stableNodeId('binding', actionId);
      addNode(nodes, {
        id: bindingNodeId,
        type: 'binding',
        actionId,
        source: sourceLocation('extension/content.js', defaultProperty.value),
      });
      addEdge(edges, { from: actionNodeId, to: bindingNodeId, type: 'default-binding' });
    }

    if (handlerProperty) {
      const handlerNodeId = stableNodeId('handler', actionId);
      addNode(nodes, {
        id: handlerNodeId,
        type: 'handler',
        actionId,
        source: handlerLocation,
      });
      addEdge(edges, { from: actionNodeId, to: handlerNodeId, type: 'dispatch' });
      if (enrolled) {
        resolverResolved = connectKnownDependencies({
          actionId,
          functionNode: handlerProperty.value,
          enrolled,
          functions: contentDeclarations.functions,
          resolverAsts,
          nodes,
          edges,
          issues,
        });
        nodes.get(actionNodeId).status =
          sourceResolved && resolverResolved ? 'indexed' : 'contract-failed';
        nodes.get(actionNodeId).reason =
          sourceResolved && resolverResolved
            ? 'enrolled-source-contract'
            : 'enrolled-source-contract-incomplete';
      }
    }

    for (const targetId of targetRefs) {
      const target = targetById.get(targetId);
      if (!target) continue;
      const targetNodeId = stableNodeId('target', targetId);
      addNode(nodes, {
        id: targetNodeId,
        type: 'target',
        targetId,
        source: targetSourceLocation(targetId, target, resolverAsts),
      });
      addEdge(edges, { from: actionNodeId, to: targetNodeId, type: 'target-contract' });
    }
  }

  for (const row of catalogueRows) {
    const rowId = row.rowId;
    if (!rowId || catalogueIds.has(rowId)) continue;
    catalogueIds.add(rowId);
    const modelRow = rowId.startsWith('model:');
    const fixedRow = rowId.startsWith('fixed:');
    const browserRow = rowId === 'browser:_execute_action';
    const nodeId = stableNodeId('action', rowId);
    addNode(nodes, {
      id: nodeId,
      type: 'action',
      actionId: row.actionId || rowId,
      rowId,
      status: browserRow ? 'browser-managed' : 'legacy-unported',
      reason: browserRow
        ? 'browser-native-command'
        : modelRow
          ? 'model-slot-dispatch-not-enrolled'
          : fixedRow
            ? 'fixed-contract-not-enrolled'
            : 'catalogue-row-not-mapped',
      owner: row.owner || (browserRow ? 'extension/manifest.json' : 'extension/content.js'),
      source: { file: row.owner || 'extension/content.js', line: null, column: null },
      defaultCode: row.code || '',
      targetRefs: row.targetRefs || [],
      matchingRules: row.matchingRules || [],
    });
  }

  const canonicalCatalogueIds = new Set(catalogueRows.map((row) => row.rowId).filter(Boolean));
  for (const shortcut of shortcuts) canonicalCatalogueIds.add(`global:${shortcut.actionId}`);
  for (const rowId of canonicalCatalogueIds) {
    if (!catalogueIds.has(rowId))
      addIssue(
        issues,
        'unrepresented-catalogue-row',
        `Source graph omitted catalogue row ${rowId}.`,
      );
  }

  for (const fixed of fixedKeyboardContracts) {
    const rowId = `fixed:${fixed.contractId}`;
    if (!catalogueIds.has(rowId)) continue;
    const contractNodeId = stableNodeId('fixed-contract', fixed.contractId);
    addNode(nodes, {
      id: contractNodeId,
      type: 'fixed-contract',
      contractId: fixed.contractId,
      source: { file: 'extension/content.js', line: fixed.line || null, column: null },
      status: fixed.status || 'unverified',
    });
    addEdge(edges, {
      from: stableNodeId('action', rowId),
      to: contractNodeId,
      type: 'fixed-source-contract',
    });
  }

  for (const modelRow of modelPickerSlotRows) {
    if (!modelRow.rowId) continue;
    const modelActionId = stableNodeId('action', modelRow.rowId);
    if (!nodes.has(modelActionId)) continue;
    addEdge(edges, {
      from: modelActionId,
      to: stableNodeId('fixed-contract', 'model-picker-slot-dispatch'),
      type: 'model-slot-dispatch',
    });
  }

  for (const cycle of detectCycles(nodes, edges.values()))
    addIssue(issues, 'dependency-cycle', `Dependency cycle detected: ${cycle.join(' → ')}.`);

  const edgeRows = [...edges.values()].sort((left, right) =>
    `${left.from}\0${left.to}\0${left.type}`.localeCompare(
      `${right.from}\0${right.to}\0${right.type}`,
    ),
  );
  const nodeRows = [...nodes.values()].sort((left, right) => left.id.localeCompare(right.id));
  const actionRows = nodeRows.filter((node) => node.type === 'action');
  const resolverRows = nodeRows.filter((node) => node.type === 'resolver');
  const semanticInput = {
    actions: actionRows.map(({ id, status, defaultCode, targetRefs, matchingRules }) => ({
      id,
      status,
      defaultCode,
      targetRefs,
      matchingRules,
    })),
    edges: edgeRows.map(({ from, to, type }) => ({ from, to, type })),
  };
  const semanticFingerprint = createHash('sha256')
    .update(JSON.stringify(semanticInput))
    .digest('hex');
  const indexedCount = actionRows.filter((row) => row.status === 'indexed').length;
  const unportedCount = actionRows.filter((row) => row.status === 'legacy-unported').length;
  const failedCount = actionRows.filter((row) => row.status === 'contract-failed').length;

  return {
    schemaVersion: 1,
    semanticFingerprint,
    nodes: nodeRows,
    edges: edgeRows,
    actions: actionRows,
    issues,
    summary: {
      catalogueRows: actionRows.length,
      indexed: indexedCount,
      legacyUnported: unportedCount,
      contractFailed: failedCount,
      errors: issues.length,
      sharedResolvers: resolverRows.length,
    },
    sharedDependencies: resolverRows.map((resolver) => ({
      id: resolver.id,
      owner: resolver.owner,
      affectedActions: reachableActionsFrom(resolver.id, nodes, edgeRows),
    })),
  };
}

function connectKnownDependencies({
  actionId,
  functionNode,
  enrolled,
  functions,
  resolverAsts,
  nodes,
  edges,
  issues,
}) {
  const resolverSource = RESOLVER_FILES[enrolled.resolver];
  const resolverId = stableNodeId('resolver', enrolled.resolver);
  const handlerId = stableNodeId('handler', actionId);
  const helperIds = new Set(enrolled.directHelpers);
  const pending = [];
  const parentByHelper = new Map();
  const visited = new Set();
  let foundResolver = false;
  if (functionNode.type === 'Identifier' && helperIds.has(functionNode.name)) {
    parentByHelper.set(functionNode.name, handlerId);
    pending.push(functionNode.name);
  } else {
    for (const call of directCalls(functionNode)) {
      const reference = memberCallName(call);
      if (reference?.object === enrolled.instance) {
        foundResolver = true;
        addResolverEdge(handlerId);
      }
      if (call.callee.type === 'Identifier' && helperIds.has(call.callee.name)) {
        parentByHelper.set(call.callee.name, handlerId);
        pending.push(call.callee.name);
      }
    }
  }

  while (pending.length) {
    const helperName = pending.pop();
    if (visited.has(helperName)) continue;
    visited.add(helperName);
    const helper = functions.get(helperName);
    if (!helper) {
      addIssue(
        issues,
        'unresolved-helper',
        `Shortcut ${actionId} calls missing helper ${helperName}.`,
        actionId,
      );
      continue;
    }
    const helperId = stableNodeId('helper', helperName);
    addNode(nodes, {
      id: helperId,
      type: 'helper',
      name: helperName,
      owner: 'extension/content.js',
      source: sourceLocation('extension/content.js', helper),
    });
    addEdge(edges, { from: parentByHelper.get(helperName), to: helperId, type: 'calls-helper' });
    for (const call of directCalls(helper)) {
      const reference = memberCallName(call);
      if (reference?.object === enrolled.instance) {
        foundResolver = true;
        addResolverEdge(helperId);
      }
      if (call.callee.type === 'Identifier' && functions.has(call.callee.name)) {
        const callerId = helperId;
        const nextHelperId = stableNodeId('helper', call.callee.name);
        addNode(nodes, {
          id: nextHelperId,
          type: 'helper',
          name: call.callee.name,
          owner: 'extension/content.js',
          source: sourceLocation('extension/content.js', functions.get(call.callee.name)),
        });
        addEdge(edges, { from: callerId, to: nextHelperId, type: 'calls-helper' });
        if (!parentByHelper.has(call.callee.name)) parentByHelper.set(call.callee.name, callerId);
        pending.push(call.callee.name);
      }
    }
  }

  if (foundResolver) {
    addNode(nodes, {
      id: resolverId,
      type: 'resolver',
      name: enrolled.resolver,
      owner: resolverSource,
      source: resolverSourceLocation(resolverSource, resolverAsts),
    });
  } else {
    addIssue(
      issues,
      'unresolved-enrolled-resolver',
      `Shortcut ${actionId} does not reach ${enrolled.instance}.`,
      actionId,
    );
  }

  for (const helperName of enrolled.directHelpers) {
    if (!functions.has(helperName))
      addIssue(
        issues,
        'unresolved-helper',
        `Shortcut ${actionId} calls missing helper ${helperName}.`,
        actionId,
      );
  }

  function addResolverEdge(from) {
    addEdge(edges, { from, to: resolverId, type: 'invokes-shared-resolver' });
  }
  return foundResolver;
}

function resolverSourceLocation(filename, resolverAsts) {
  const ast = resolverAsts.get(filename);
  let location = null;
  visit(ast, (node) => {
    if (!location && node.type === 'FunctionDeclaration' && node.id?.name === 'create')
      location = sourceLocation(filename, node);
  });
  return location || { file: filename, line: null, column: null };
}

function targetSourceLocation(targetId, target, resolverAsts) {
  const possibleOwners = new Set(
    (target.usedByActionIds || []).map((actionId) => {
      if (actionId === 'shortcutKeySearchConversationHistory') return RESOLVER_FILES.search;
      if (['shortcutKeyActivateInput', 'shortcutKeyStudy'].includes(actionId))
        return RESOLVER_FILES.composer;
      return 'extension/content.js';
    }),
  );
  for (const owner of possibleOwners) {
    const ast = resolverAsts.get(owner);
    if (!ast) continue;
    let found = null;
    visit(ast, (node) => {
      if (!found && node.type === 'Literal' && node.value === targetId)
        found = sourceLocation(owner, node);
    });
    if (found) return found;
  }
  return {
    file: target.owner || 'extension/shared/shortcut-action-metadata.js',
    line: null,
    column: null,
  };
}

export function actionsAffectedByNode(graph, nodeId) {
  const nodeById = new Map(graph.nodes.map((node) => [node.id, node]));
  const edgeById = graph.edges;
  return reachableActionsFrom(nodeId, nodeById, edgeById);
}
