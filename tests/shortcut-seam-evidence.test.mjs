import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { shortcutSeamContractHash } from '../scripts/lib/shortcut-seam-contract.mjs';
import {
  compareShortcutSeamEvidence,
  createContractHash,
  createShortcutSeamEvidence,
  hashSourceText,
  loadShortcutSeamEvidence,
  renderEvidenceMarkdown,
  saveShortcutSeamEvidence,
  stableStringify,
  validateShortcutSeamEvidence,
} from '../scripts/lib/shortcut-seam-evidence.mjs';
import { loadFastCatalogue } from './playwright/lib/shortcut-fast-cases.mjs';
import { buildShortcutSeamGraph } from './playwright/lib/shortcut-seam-graph.mjs';

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sourceHashes = [
  { path: 'content.js', sha256: '1'.repeat(64) },
  { path: 'shortcuts/composer.js', sha256: '2'.repeat(64) },
  { path: 'shortcuts/search.js', sha256: '3'.repeat(64) },
];
const contractHash = createContractHash({
  target: 'search-conversation-button',
  rules: ['one', 'two'],
});

function searchRow({
  stateId = 'sidebar-expanded',
  status = 'ready',
  matchingRule = 'named-search-sprites',
  rules = [
    { id: 'named-search-sprites', candidateCount: 1, eligibleCount: 1 },
    { id: 'observed-titlebar-paths', candidateCount: 0, eligibleCount: 0 },
    { id: 'legacy-search-test-id', candidateCount: 0, eligibleCount: 0 },
    { id: 'expanded-sidebar-adjacency', candidateCount: 0, eligibleCount: 0 },
    { id: 'stage-sidebar-tiny-bar-adjacency', candidateCount: 0, eligibleCount: 0 },
    { id: 'stage-popover-sidebar-adjacency', candidateCount: 0, eligibleCount: 0 },
    { id: 'legacy-search-sprites', candidateCount: 0, eligibleCount: 0 },
  ],
} = {}) {
  return {
    actionId: 'shortcutKeySearchConversationHistory',
    stateId,
    implementation: 'shared-resolver',
    status,
    reason:
      status === 'ready'
        ? 'one-eligible-candidate'
        : status === 'ambiguous'
          ? 'multiple-equal-priority-candidates'
          : status === 'needs-state'
            ? 'sidebar-popover-not-ready'
            : 'no-eligible-native-search-control',
    candidateCount: status === 'ambiguous' ? 2 : 1,
    eligibleCount: status === 'ready' ? 1 : 0,
    matchingRule,
    rules,
    ...(status === 'ready'
      ? { selected: { tag: 'button', role: 'button', rule: matchingRule } }
      : {}),
  };
}

function evidence(row, overrides = {}) {
  return createShortcutSeamEvidence({
    rows: [row],
    contractHash: overrides.contractHash || contractHash,
    sourceHashes: overrides.sourceHashes || sourceHashes,
    capturedAt: overrides.capturedAt || '2026-11-30T20:00:00.000Z',
    watch: overrides.watch,
  });
}

test('canonical contract hashing ignores object-key insertion order', () => {
  assert.equal(
    stableStringify({ z: 1, a: { y: 2, b: 3 } }),
    stableStringify({ a: { b: 3, y: 2 }, z: 1 }),
  );
  assert.equal(createContractHash({ z: 1, a: 2 }), createContractHash({ a: 2, z: 1 }));
});

test('a comparable preferred-rule loss is reported as degraded fallback', () => {
  const baseline = evidence(searchRow());
  const fallback = evidence(
    searchRow({
      matchingRule: 'observed-titlebar-paths',
      rules: [
        { id: 'named-search-sprites', candidateCount: 0, eligibleCount: 0 },
        { id: 'observed-titlebar-paths', candidateCount: 1, eligibleCount: 1 },
        { id: 'legacy-search-test-id', candidateCount: 0, eligibleCount: 0 },
        { id: 'expanded-sidebar-adjacency', candidateCount: 0, eligibleCount: 0 },
        { id: 'stage-sidebar-tiny-bar-adjacency', candidateCount: 0, eligibleCount: 0 },
        { id: 'stage-popover-sidebar-adjacency', candidateCount: 0, eligibleCount: 0 },
        { id: 'legacy-search-sprites', candidateCount: 0, eligibleCount: 0 },
      ],
    }),
  );
  assert.equal(
    compareShortcutSeamEvidence(fallback, baseline).rows[0].classification,
    'degraded-fallback',
  );
  assert.equal(
    compareShortcutSeamEvidence(fallback).rows[0].classification,
    'fallback-without-baseline',
  );
  const otherSidebarState = evidence(searchRow({ stateId: 'sidebar-collapsed' }));
  assert.equal(
    compareShortcutSeamEvidence(otherSidebarState, baseline).rows[0].classification,
    'unknown-state',
  );
});

test('optional old fallback absence does not degrade an intact preferred rule', () => {
  const baselineRow = searchRow({
    rules: searchRow().rules.map((rule) =>
      rule.id === 'legacy-search-sprites' ? { ...rule, candidateCount: 1, eligibleCount: 1 } : rule,
    ),
  });
  const currentRow = searchRow();
  assert.equal(
    compareShortcutSeamEvidence(evidence(currentRow), evidence(baselineRow)).rows[0].classification,
    'healthy',
  );
});

test('duplicates, unknown state, root contract changes and source mismatch stay distinct', () => {
  const duplicate = evidence(searchRow({ status: 'ambiguous' }));
  assert.equal(compareShortcutSeamEvidence(duplicate).rows[0].classification, 'structural-failure');
  const unknown = evidence(searchRow({ stateId: 'sidebar-state-unknown' }));
  assert.equal(compareShortcutSeamEvidence(unknown).rows[0].classification, 'unknown-state');
  const wrongRoot = evidence(searchRow(), { contractHash: 'a'.repeat(64) });
  assert.equal(
    compareShortcutSeamEvidence(evidence(searchRow()), wrongRoot).status,
    'contract-mismatch',
  );
  const changedSource = sourceHashes.map((source) =>
    source.path === 'shortcuts/search.js' ? { ...source, sha256: '4'.repeat(64) } : source,
  );
  assert.equal(
    compareShortcutSeamEvidence(
      evidence(searchRow()),
      evidence(searchRow(), { sourceHashes: changedSource }),
    ).status,
    'source-mismatch',
  );
});

test('evidence validation rejects forged nested keys and bounds while allowlisting raw diagnostics', () => {
  const canary = 'PRIVATE_PAGE_ATTR_DRAFT_URL_ERROR_9a1e';
  const safe = evidence({
    ...searchRow(),
    owner: canary,
    scope: canary,
    error: canary,
    selected: { tag: 'button', role: 'button', rule: 'named-search-sprites', href: canary },
  });
  const serialized = JSON.stringify(safe);
  assert.equal(serialized.includes(canary), false);
  assert.equal(renderEvidenceMarkdown(safe).includes(canary), false);

  const forged = structuredClone(safe);
  forged.rows[0].selected.href = canary;
  assert.throws(() => validateShortcutSeamEvidence(forged), { code: 'invalid-evidence' });
  const tooMany = structuredClone(safe);
  tooMany.watch.scanCount = 301;
  assert.throws(() => validateShortcutSeamEvidence(tooMany), { code: 'invalid-evidence' });
});

test('JSON and Markdown evidence save and replay only inside ignored output', async (context) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'shortcut-seam-evidence-'));
  context.after(() => rm(root, { recursive: true, force: true }));
  const original = evidence(searchRow(), {
    watch: {
      enabled: true,
      durationMs: 1000,
      stopReason: 'expired',
      scanCount: 2,
      mutationBatchCount: 1,
      changes: [
        {
          sequence: 1,
          row: searchRow({
            matchingRule: 'observed-titlebar-paths',
            rules: searchRow().rules.map((rule) =>
              rule.id === 'named-search-sprites'
                ? { ...rule, candidateCount: 0, eligibleCount: 0 }
                : rule.id === 'observed-titlebar-paths'
                  ? { ...rule, candidateCount: 1, eligibleCount: 1 }
                  : rule,
            ),
          }),
        },
      ],
      uncoveredGroups: [],
    },
  });
  const saved = await saveShortcutSeamEvidence(root, 'capture-1', original);
  assert.match(saved.relativeJsonPath, /^test-results[\\/]shortcut-seams[\\/]capture-1\.json$/);
  assert.match(saved.relativeMarkdownPath, /^test-results[\\/]shortcut-seams[\\/]capture-1\.md$/);
  const replayed = await loadShortcutSeamEvidence(root, saved.relativeJsonPath);
  assert.deepEqual(replayed, original);
  assert.match(await readFile(saved.markdownPath, 'utf8'), /CGCSP Structural Seam Evidence/);
  await assert.rejects(loadShortcutSeamEvidence(root, '../capture-1.json'), {
    code: 'evidence-path-invalid',
  });
  await writeFile(saved.jsonPath, `${JSON.stringify({ ...original, extra: true })}\n`);
  await assert.rejects(loadShortcutSeamEvidence(root, saved.relativeJsonPath), {
    code: 'invalid-evidence',
  });
});

test('scanner CLI replays and compares the exact saved observation against an equivalent baseline', async (context) => {
  const { inventory, report } = await loadFastCatalogue();
  const [contentSource, searchSource, composerSource] = await Promise.all([
    readFile(path.join(repositoryRoot, 'extension/content.js'), 'utf8'),
    readFile(path.join(repositoryRoot, 'extension/shortcuts/search.js'), 'utf8'),
    readFile(path.join(repositoryRoot, 'extension/shortcuts/composer.js'), 'utf8'),
  ]);
  const graph = buildShortcutSeamGraph({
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
  const actionIds = [
    'shortcutKeyActivateInput',
    'shortcutKeySearchConversationHistory',
    'shortcutKeyStudy',
  ];
  const hashes = [
    { path: 'content.js', sha256: hashSourceText(contentSource) },
    { path: 'shortcuts/composer.js', sha256: hashSourceText(composerSource) },
    { path: 'shortcuts/search.js', sha256: hashSourceText(searchSource) },
  ];
  const activate = {
    actionId: 'shortcutKeyActivateInput',
    stateId: 'composer-present',
    implementation: 'shared-resolver',
    status: 'ready',
    reason: 'one-eligible-composer',
    candidateCount: 1,
    eligibleCount: 1,
    matchingRule: 'active-editor',
    rules: [
      { id: 'active-editor', candidateCount: 1, eligibleCount: 1 },
      { id: 'active-form', candidateCount: 1, eligibleCount: 1 },
      { id: 'one-visible-composer', candidateCount: 1, eligibleCount: 1 },
    ],
    selected: { tag: 'div', role: 'textbox', rule: 'active-editor' },
  };
  const study = {
    actionId: 'shortcutKeyStudy',
    stateId: 'study-menu-open',
    implementation: 'shared-resolver',
    status: 'ready',
    reason: 'one-eligible-study-item',
    candidateCount: 1,
    eligibleCount: 1,
    matchingRule: 'visible-study-menu-item',
    rules: [
      { id: 'selected-tool', candidateCount: 0, eligibleCount: 0 },
      { id: 'visible-study-menu-item', candidateCount: 1, eligibleCount: 1 },
    ],
    selected: { tag: 'button', role: 'menuitem', rule: 'visible-study-menu-item' },
  };
  const baselineRows = [activate, searchRow(), study];
  const fallbackSearch = searchRow({
    matchingRule: 'observed-titlebar-paths',
    rules: searchRow().rules.map((rule) =>
      rule.id === 'named-search-sprites'
        ? { ...rule, candidateCount: 0, eligibleCount: 0 }
        : rule.id === 'observed-titlebar-paths'
          ? { ...rule, candidateCount: 1, eligibleCount: 1 }
          : rule,
    ),
  });
  const contract = shortcutSeamContractHash(graph, actionIds);
  const wrongOwnerGraph = structuredClone(graph);
  wrongOwnerGraph.actions.find(
    (action) => action.actionId === 'shortcutKeySearchConversationHistory',
  ).owner = 'extension/alternate-owner.js';
  const wrongOwnerContract = shortcutSeamContractHash(wrongOwnerGraph, actionIds);
  assert.notEqual(
    wrongOwnerContract,
    contract,
    'resolver ownership participates in the contract hash',
  );
  const baseline = createShortcutSeamEvidence({
    rows: baselineRows,
    contractHash: contract,
    sourceHashes: hashes,
    capturedAt: '2026-11-30T20:00:00.000Z',
  });
  const observation = createShortcutSeamEvidence({
    rows: [activate, fallbackSearch, study],
    contractHash: contract,
    sourceHashes: hashes,
    capturedAt: '2026-11-30T20:00:01.000Z',
  });
  const wrongOwnerBaseline = createShortcutSeamEvidence({
    rows: baselineRows,
    contractHash: wrongOwnerContract,
    sourceHashes: hashes,
    capturedAt: '2026-11-30T20:00:02.000Z',
  });
  assert.equal(
    compareShortcutSeamEvidence(observation, wrongOwnerBaseline).status,
    'contract-mismatch',
  );
  const suffix = `${process.pid}-${Date.now()}`;
  const baselinePath = await saveShortcutSeamEvidence(
    repositoryRoot,
    `test-baseline-${suffix}`,
    baseline,
  );
  const observationPath = await saveShortcutSeamEvidence(
    repositoryRoot,
    `test-observation-${suffix}`,
    observation,
  );
  context.after(async () => {
    await Promise.all(
      [baselinePath, observationPath].flatMap((saved) => [
        rm(saved.jsonPath, { force: true }),
        rm(saved.markdownPath, { force: true }),
      ]),
    );
  });
  const replay = spawnSync(
    process.execPath,
    [
      path.join(repositoryRoot, 'scripts/scan-shortcut-seams.mjs'),
      '--snapshot',
      observationPath.relativeJsonPath,
      '--compare',
      baselinePath.relativeJsonPath,
    ],
    { cwd: repositoryRoot, encoding: 'utf8', maxBuffer: 1024 * 1024, windowsHide: true },
  );
  assert.equal(replay.status, 1, replay.stderr);
  assert.match(replay.stdout, /degraded-fallback/);
  assert.match(replay.stdout, /healthy/);
});
