import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { loadFastCatalogue } from './playwright/lib/shortcut-fast-cases.mjs';
import {
  actionsAffectedByNode,
  buildShortcutSeamGraph,
} from './playwright/lib/shortcut-seam-graph.mjs';

const repositoryRoot = new URL('../', import.meta.url);

async function loadCurrentGraph(contentSourceOverride = null) {
  const { inventory, report } = await loadFastCatalogue();
  const [contentSource, searchSource, composerSource] = await Promise.all([
    contentSourceOverride || readFile(new URL('extension/content.js', repositoryRoot), 'utf8'),
    readFile(new URL('extension/shortcuts/search.js', repositoryRoot), 'utf8'),
    readFile(new URL('extension/shortcuts/composer.js', repositoryRoot), 'utf8'),
  ]);
  return buildShortcutSeamGraph({
    contentSource,
    resolverSources: {
      'extension/shortcuts/search.js': searchSource,
      'extension/shortcuts/composer.js': composerSource,
    },
    shortcuts: inventory.shortcuts,
    targets: inventory.targets,
    catalogueRows: report.rows,
    fixedKeyboardContracts: inventory.fixedKeyboardContracts,
    modelPickerSlotRows: inventory.modelPickerSlotRows,
  });
}

function fixtureGraph({ contentSource, targets = ['composer-target'], extraShortcuts = [] }) {
  const shortcuts = [
    {
      actionId: 'shortcutKeyActivateInput',
      owner: 'extension/shortcuts/composer.js',
      targetRefs: targets,
      defaultCode: 'KeyW',
      matchingRules: ['active-form'],
      requiresHandler: true,
      requiresDefault: true,
      handlerPresent: true,
      defaultPresent: true,
    },
    ...extraShortcuts,
  ];
  return buildShortcutSeamGraph({
    contentSource,
    resolverSources: {
      'extension/shortcuts/composer.js': 'function create() { return {}; }',
      'extension/shortcuts/search.js': 'function create() { return {}; }',
    },
    shortcuts,
    targets: targets.includes('composer-target')
      ? [{ targetId: 'composer-target', usedByActionIds: ['shortcutKeyActivateInput'] }]
      : [],
    catalogueRows: shortcuts.map((item) => ({
      rowId: `global:${item.actionId}`,
      actionId: item.actionId,
    })),
  });
}

const directComposerSource = `
const shortcutDefaults = { shortcutKeyActivateInput: 'KeyW' };
const composerShortcutActions = {};
function triggerDirectComposerActivation() {
  composerShortcutActions.focus();
}
const altShortcutActions = {
  shortcutKeyActivateInput() {
    triggerDirectComposerActivation();
  },
};
`;

test('the graph accounts for every current fast catalogue row and links the three pilot actions', async () => {
  const [{ report }, graph] = await Promise.all([loadFastCatalogue(), loadCurrentGraph()]);
  assert.deepEqual(
    graph.actions.map((action) => action.rowId).sort(),
    report.rows.map((row) => row.rowId).sort(),
  );
  assert.equal(graph.summary.catalogueRows, report.rows.length);
  assert.equal(graph.summary.indexed, 3);
  assert.equal(graph.summary.contractFailed, 0);
  assert.deepEqual(graph.issues, []);
  assert.deepEqual(
    graph.sharedDependencies.find((item) => item.id === 'resolver:composer').affectedActions,
    ['shortcutKeyActivateInput', 'shortcutKeyStudy'],
  );
  assert.deepEqual(
    graph.sharedDependencies.find((item) => item.id === 'resolver:search').affectedActions,
    ['shortcutKeySearchConversationHistory'],
  );
});

test('a shared source dependency reports every action that depends on it', () => {
  const graph = fixtureGraph({ contentSource: directComposerSource });
  assert.deepEqual(actionsAffectedByNode(graph, 'resolver:composer'), ['shortcutKeyActivateInput']);
});

test('semantic IDs and fingerprints remain stable when source lines move', async () => {
  const original = await loadCurrentGraph();
  const contentSource = await readFile(new URL('extension/content.js', repositoryRoot), 'utf8');
  const shifted = await loadCurrentGraph(
    contentSource.replace(
      'function runStudyShortcut({ seamTraceToken } = {})',
      '\n\nfunction runStudyShortcut({ seamTraceToken } = {})',
    ),
  );
  assert.equal(original.semanticFingerprint, shifted.semanticFingerprint);
  const originalStudy = original.actions.find((action) => action.actionId === 'shortcutKeyStudy');
  const shiftedStudy = shifted.actions.find((action) => action.actionId === 'shortcutKeyStudy');
  assert.equal(originalStudy.id, shiftedStudy.id);
  assert.notEqual(originalStudy.source.line, shiftedStudy.source.line);
});

test('missing registered handlers and dangling targets fail the enrolled contract', () => {
  const graph = fixtureGraph({
    contentSource: directComposerSource.replace(
      'shortcutKeyActivateInput() {',
      'unrelatedAction() {',
    ),
    targets: ['missing-target'],
  });
  const action = graph.actions.find((item) => item.actionId === 'shortcutKeyActivateInput');
  assert.equal(action.status, 'contract-failed');
  assert.ok(graph.issues.some((issue) => issue.code === 'unresolved-enrolled-handler'));
  assert.ok(graph.issues.some((issue) => issue.code === 'unknown-target-reference'));
});

test('duplicate action IDs and dependency cycles are reported', () => {
  const graph = fixtureGraph({
    contentSource: directComposerSource
      .replace('composerShortcutActions.focus();', 'cycleOne(); composerShortcutActions.focus();')
      .concat('\nfunction cycleOne() { cycleTwo(); }\nfunction cycleTwo() { cycleOne(); }\n'),
    extraShortcuts: [
      {
        actionId: 'shortcutKeyActivateInput',
        targetRefs: ['composer-target'],
        requiresHandler: false,
        requiresDefault: false,
      },
    ],
  });
  assert.ok(graph.issues.some((issue) => issue.code === 'duplicate-action-id'));
  assert.ok(graph.issues.some((issue) => issue.code === 'dependency-cycle'));
});
