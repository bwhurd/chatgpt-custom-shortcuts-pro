import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { loadFastCatalogue } from '../tests/playwright/lib/shortcut-fast-cases.mjs';
import { buildShortcutSeamGraph } from '../tests/playwright/lib/shortcut-seam-graph.mjs';
import { shortcutSeamContractHash } from './lib/shortcut-seam-contract.mjs';
import {
  compareShortcutSeamEvidence,
  createShortcutSeamEvidence,
  hashSourceText,
  loadShortcutSeamEvidence,
  renderEvidenceMarkdown,
  saveShortcutSeamEvidence,
} from './lib/shortcut-seam-evidence.mjs';
import {
  liveInspectionExitCode,
  PILOT_ACTION_IDS,
  runLiveShortcutInspection,
} from './lib/shortcut-seam-live.mjs';
import {
  createShortcutSeamTraceEvidence,
  saveShortcutSeamTraceEvidence,
} from './lib/shortcut-seam-trace-evidence.mjs';

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const resolverFiles = ['extension/shortcuts/search.js', 'extension/shortcuts/composer.js'];

function parseArguments(args) {
  const selectedActions = [];
  let live = false;
  let pageUrl = null;
  let targetId = null;
  let watch = false;
  let watchMs = 10000;
  let watchMsSupplied = false;
  let trace = false;
  let traceMs = 10000;
  let traceMsSupplied = false;
  let snapshotPath = null;
  let comparePath = null;
  let snapshotOut = null;
  for (let index = 0; index < args.length; index += 1) {
    if (args[index] === '--live') {
      live = true;
      continue;
    }
    if (args[index] === '--watch') {
      watch = true;
      continue;
    }
    if (args[index] === '--trace') {
      trace = true;
      continue;
    }
    if (args[index] === '--watch-ms') {
      const value = args[index + 1];
      if (!value || !/^\d+$/.test(value) || watchMsSupplied)
        throw new Error('--watch-ms requires one integer duration.');
      watchMs = Number(value);
      watchMsSupplied = true;
      index += 1;
      continue;
    }
    if (args[index] === '--trace-ms') {
      const value = args[index + 1];
      if (!value || !/^\d+$/.test(value) || traceMsSupplied)
        throw new Error('--trace-ms requires one integer duration.');
      traceMs = Number(value);
      traceMsSupplied = true;
      index += 1;
      continue;
    }
    if (args[index] === '--snapshot') {
      const value = args[index + 1];
      if (!value || value.startsWith('--') || snapshotPath)
        throw new Error('--snapshot requires one evidence JSON path.');
      snapshotPath = value;
      index += 1;
      continue;
    }
    if (args[index] === '--compare') {
      const value = args[index + 1];
      if (!value || value.startsWith('--') || comparePath)
        throw new Error('--compare requires one baseline evidence JSON path.');
      comparePath = value;
      index += 1;
      continue;
    }
    if (args[index] === '--snapshot-out') {
      const value = args[index + 1];
      if (!value || value.startsWith('--') || snapshotOut)
        throw new Error('--snapshot-out requires one local evidence filename.');
      snapshotOut = value;
      index += 1;
      continue;
    }
    if (args[index] === '--shortcut-action-id') {
      const actionId = args[index + 1];
      if (!actionId || actionId.startsWith('--'))
        throw new Error('--shortcut-action-id requires an action ID.');
      selectedActions.push(actionId);
      index += 1;
      continue;
    }
    if (args[index] === '--page-url') {
      const value = args[index + 1];
      if (!value || value.startsWith('--') || pageUrl)
        throw new Error('--page-url requires one exact ChatGPT page URL.');
      pageUrl = value;
      index += 1;
      continue;
    }
    if (args[index] === '--target-id') {
      const value = args[index + 1];
      if (!value || value.startsWith('--') || targetId)
        throw new Error('--target-id requires one exact Chrome DevTools target ID.');
      targetId = value;
      index += 1;
      continue;
    }
    if (args[index] === '--help') return { help: true, selectedActions: [] };
    throw new Error(`Unknown option ${args[index]}.`);
  }
  if ((pageUrl || targetId) && !live) throw new Error('--page-url and --target-id require --live.');
  if (watch && !live) throw new Error('--watch requires --live.');
  if (trace && !live) throw new Error('--trace requires --live.');
  if (watch && trace) throw new Error('--watch and --trace are separate live modes.');
  if (watchMsSupplied && !watch) throw new Error('--watch-ms requires --watch.');
  if (traceMsSupplied && !trace) throw new Error('--trace-ms requires --trace.');
  if (watch && (watchMs < 1000 || watchMs > 60000))
    throw new Error('--watch-ms must be between 1000 and 60000.');
  if (trace && (traceMs < 1000 || traceMs > 60000))
    throw new Error('--trace-ms must be between 1000 and 60000.');
  if (snapshotPath && live) throw new Error('--snapshot replay cannot be combined with --live.');
  if (snapshotPath && trace) throw new Error('--snapshot replay cannot be combined with --trace.');
  if (comparePath && !snapshotPath) throw new Error('--compare requires --snapshot.');
  if (snapshotOut && !live) throw new Error('--snapshot-out requires --live.');
  if (snapshotPath && snapshotOut)
    throw new Error('--snapshot replay cannot be combined with --snapshot-out.');
  return {
    help: false,
    selectedActions: [...new Set(selectedActions)],
    live,
    pageUrl,
    targetId,
    watch,
    watchMs,
    trace,
    traceMs,
    snapshotPath,
    comparePath,
    snapshotOut,
  };
}

function printHelp() {
  console.log(
    'Usage: npm run seams:scan [-- --shortcut-action-id ACTION_ID] [--live [--watch [--watch-ms N] | --trace [--trace-ms N]] [--snapshot-out NAME] [--page-url URL] [--target-id ID]]',
  );
  console.log(
    'Source mode is browser-free. --live reads one existing CodexCleanProfile tab; --watch captures passive state, and --trace records trusted, accepted pilot shortcut outcomes.',
  );
  console.log(
    'Replay: npm run seams:scan -- --snapshot <evidence.json> [--compare <baseline.json>].',
  );
  console.log(
    'Evidence is restricted to validated local files under test-results/shortcut-seams/.',
  );
}

function formatSource(source) {
  return source?.line ? `${source.file}:${source.line}` : source?.file || 'source not indexed';
}

function describeAction(action) {
  const targets = action.targetRefs?.length ? `targets ${action.targetRefs.join(', ')}` : '';
  const detail = [formatSource(action.source), targets].filter(Boolean).join(' · ');
  return `  ${action.status.padEnd(15)} ${action.rowId} · ${detail}`;
}

function printGraph(graph, selectedActions, elapsedMs) {
  const selected = selectedActions.length
    ? graph.actions.filter((action) => selectedActions.includes(action.actionId))
    : graph.actions;
  console.log('CGCSP shortcut seam scan');
  console.log('Source only. Live DOM and shortcut activation are unverified.');
  console.log(
    `Catalogue ${graph.summary.catalogueRows} · indexed ${graph.summary.indexed} · ` +
      `legacy/unported ${graph.summary.legacyUnported} · contract failures ${graph.summary.contractFailed} · ` +
      `errors ${graph.summary.errors} · ${elapsedMs.toFixed(1)} ms`,
  );

  for (const dependency of graph.sharedDependencies) {
    const affected = dependency.affectedActions.length
      ? dependency.affectedActions.join(', ')
      : 'no mapped shortcut actions';
    console.log(`Shared dependency ${dependency.id} affects ${affected} · ${dependency.owner}`);
  }

  if (selectedActions.length) console.log(`Selected ${selectedActions.join(', ')}`);
  console.log('Source catalogue rows');
  for (const action of selected) console.log(describeAction(action));
  if (!selected.length) console.log('  No catalogue rows matched the selected action IDs.');

  for (const issue of graph.issues)
    console.error(
      `ERROR ${issue.code}${issue.actionId ? ` ${issue.actionId}` : ''}: ${issue.message}`,
    );
}

function printLiveResult(result) {
  if (result.status !== 'observed') {
    const prerequisites = {
      'standard-profile-unverified':
        'requires the existing local CodexCleanProfile Chrome process on 127.0.0.1:9333',
      'chatgpt-tab-unavailable':
        'requires one already-open eligible ChatGPT tab; the scanner does not navigate or create tabs',
      'chatgpt-tab-ambiguous':
        'select one already-open eligible ChatGPT tab with --page-url or --target-id',
      'installed-manifest-evaluation-exception-error':
        'reload the selected ChatGPT tab after reloading the unpacked extension',
      'extension-context-unavailable':
        'requires the extension isolated world in the selected top frame',
      'extension-context-ambiguous':
        'requires exactly one matching extension isolated world in the selected top frame',
      'installed-manifest-mismatch':
        'the installed content-script manifest must match the local checkout',
      'installed-source-mismatch':
        'the installed content-script sources must match the local checkout',
      'debug-endpoint-unavailable': 'requires the configured localhost Chrome debugging endpoint',
    };
    const prerequisite = prerequisites[result.reasonCode];
    console.log(
      `Live inspection unavailable · reason=${result.reasonCode}${result.matchingWorldCount ? ` · matching worlds ${result.matchingWorldCount}` : ''}${prerequisite ? ` · ${prerequisite}` : ''}`,
    );
    return;
  }
  console.log(
    result.trace
      ? 'Live opt-in outcome trace · installed isolated world · raw shortcut chords are not recorded'
      : 'Live read-only inspection · installed isolated world · no shortcut activation',
  );
  for (const row of result.rows) {
    const details = [
      row.matchingRule ? `rule ${row.matchingRule}` : '',
      row.stateId ? `state ${row.stateId}` : '',
      row.candidateCount !== undefined ? `candidates ${row.candidateCount}` : '',
      row.eligibleCount !== undefined ? `eligible ${row.eligibleCount}` : '',
      row.selected
        ? `selected ${row.selected.tag}${row.selected.role ? `/${row.selected.role}` : ''}`
        : '',
      row.preparation ? `preparation opener ${row.preparation.eligibleCount}` : '',
    ].filter(Boolean);
    console.log(
      `  ${row.status.padEnd(12)} ${row.actionId} · ${row.reason}${details.length ? ` · ${details.join(' · ')}` : ''}`,
    );
    for (const rule of row.rules || [])
      console.log(
        `    ${rule.id}: ${rule.candidateCount} candidate(s), ${rule.eligibleCount} eligible`,
      );
  }
  console.log(
    `Attested manifest ${result.attestation.manifestVersion}/${result.attestation.extensionVersion} · ` +
      `${result.attestation.sourceFiles.length} source files matched`,
  );
  if (result.watch) {
    console.log(
      `Watch stopped · ${result.watch.stopReason} · ${result.watch.scanCount} scans · ` +
        `${result.watch.mutationBatchCount} relevant mutation batches · ` +
        `${result.watch.observerCountAfterStop} observers after cleanup`,
    );
    if (result.watch.uncoveredGroups.length)
      console.log(`Watch scope unavailable · ${result.watch.uncoveredGroups.join(', ')}`);
  }
  if (result.trace) {
    console.log(
      `Trace stopped · ${result.trace.stopReason} · ${result.trace.durationMs} ms · ` +
        `${result.trace.attempts.length} accepted attempts · ${result.trace.observerCountAfterStop} observers after cleanup`,
    );
    for (const attempt of result.trace.attempts) {
      console.log(
        `  ${attempt.token} ${attempt.actionId} · ${attempt.stateId} · outcome ${attempt.outcome}/${attempt.reason}`,
      );
      for (const step of attempt.steps) {
        if (step.phase === 'resolver')
          console.log(
            `    +${step.atMs} ms resolver ${step.stateId} · ${step.status}/${step.reason}${step.matchingRule ? ` · ${step.matchingRule}` : ''}`,
          );
        else if (step.phase === 'method')
          console.log(`    +${step.atMs} ms method ${step.method}/${step.stage}`);
        else if (step.phase === 'method-result')
          console.log(`    +${step.atMs} ms ${step.method} returned ${step.returned}`);
        else if (step.phase === 'postcondition')
          console.log(`    +${step.atMs} ms postcondition ${step.kind}/${step.status}`);
        else console.log(`    +${step.atMs} ms outcome ${step.status}/${step.reason}`);
      }
    }
    if (result.trace.unobservedActionIds.length)
      console.log(
        `No trusted accepted attempt observed for ${result.trace.unobservedActionIds.join(', ')}`,
      );
  }
}

function sourceHashRows(sourceTexts) {
  return [
    ['content.js', sourceTexts['extension/content.js']],
    ['shortcuts/search.js', sourceTexts['extension/shortcuts/search.js']],
    ['shortcuts/composer.js', sourceTexts['extension/shortcuts/composer.js']],
  ]
    .map(([sourcePath, source]) => ({ path: sourcePath, sha256: hashSourceText(source) }))
    .sort((left, right) => left.path.localeCompare(right.path));
}

function currentContractHash(graph, actionIds) {
  return shortcutSeamContractHash(graph, actionIds);
}

function sameSourceHashes(left, right) {
  return JSON.stringify(left) === JSON.stringify(right);
}

function printEvidenceComparison(evidence, comparison) {
  console.log(`Structural evidence · ${evidence.capturedAt}`);
  if (comparison.status !== 'comparable') {
    console.log(`Comparison unavailable · ${comparison.status}`);
    return;
  }
  for (const row of comparison.rows) {
    console.log(
      `  ${row.classification.padEnd(24)} ${row.actionId} · ${row.stateId} · ${row.status}/${row.reason}${row.matchingRule ? ` · ${row.matchingRule}` : ''}`,
    );
  }
}

function evidenceExitCode(comparison) {
  if (comparison.status !== 'comparable') return 2;
  if (
    comparison.rows.some((row) =>
      ['structural-failure', 'degraded-fallback'].includes(row.classification),
    )
  )
    return 1;
  if (
    comparison.rows.some((row) =>
      ['unknown-state', 'state-unavailable', 'not-comparable'].includes(row.classification),
    )
  )
    return 2;
  return 0;
}

async function replayEvidence(args, graph, sourceTexts) {
  const evidence = await loadShortcutSeamEvidence(repositoryRoot, args.snapshotPath);
  const localSources = sourceHashRows(sourceTexts);
  if (!sameSourceHashes(evidence.sourceHashes, localSources)) {
    const mismatch = { status: 'source-mismatch', rows: [] };
    printEvidenceComparison(evidence, mismatch);
    return 2;
  }
  if (evidence.contractHash !== currentContractHash(graph, evidence.scope.actionIds)) {
    const mismatch = { status: 'contract-mismatch', rows: [] };
    printEvidenceComparison(evidence, mismatch);
    return 2;
  }
  const baseline = args.comparePath
    ? await loadShortcutSeamEvidence(repositoryRoot, args.comparePath)
    : null;
  let comparison = compareShortcutSeamEvidence(evidence, baseline);
  if (baseline && !sameSourceHashes(baseline.sourceHashes, localSources))
    comparison = { status: 'source-mismatch', rows: [] };
  else if (
    baseline &&
    baseline.contractHash !== currentContractHash(graph, baseline.scope.actionIds)
  )
    comparison = { status: 'contract-mismatch', rows: [] };
  printEvidenceComparison(evidence, comparison);
  console.log(renderEvidenceMarkdown(evidence, comparison));
  return evidenceExitCode(comparison);
}

async function main() {
  const args = parseArguments(process.argv.slice(2));
  if (args.help) {
    printHelp();
    return 0;
  }

  const startedAt = performance.now();
  const [{ inventory, report }, contentSource, resolverSources] = await Promise.all([
    loadFastCatalogue(),
    readFile(path.join(repositoryRoot, 'extension/content.js'), 'utf8'),
    Promise.all(
      resolverFiles.map(async (filename) => [
        filename,
        await readFile(path.join(repositoryRoot, filename), 'utf8'),
      ]),
    ).then(Object.fromEntries),
  ]);
  const graph = buildShortcutSeamGraph({
    contentSource,
    resolverSources,
    shortcuts: inventory.shortcuts,
    targets: inventory.targets,
    catalogueRows: report.rows,
    fixedKeyboardContracts: inventory.fixedKeyboardContracts,
    modelPickerSlotRows: inventory.modelPickerSlotRows,
  });
  const unknownActions = args.selectedActions.filter(
    (actionId) => !graph.actions.some((action) => action.actionId === actionId),
  );
  if (unknownActions.length) {
    console.error(`Unknown shortcut action ID(s): ${unknownActions.join(', ')}.`);
    return 2;
  }
  printGraph(graph, args.selectedActions, performance.now() - startedAt);
  if (graph.issues.some((issue) => issue.severity === 'error')) return 1;
  if (args.snapshotPath) {
    const sourceTexts = {
      'extension/content.js': contentSource,
      'extension/shortcuts/search.js': resolverSources['extension/shortcuts/search.js'],
      'extension/shortcuts/composer.js': resolverSources['extension/shortcuts/composer.js'],
    };
    return replayEvidence(args, graph, sourceTexts);
  }
  if (!args.live) return 0;
  const actionIds = args.selectedActions.length ? args.selectedActions : PILOT_ACTION_IDS;
  const liveController = args.watch || args.trace ? new AbortController() : null;
  const onInterrupt = () => liveController?.abort();
  if (liveController) process.once('SIGINT', onInterrupt);
  let liveResult;
  try {
    liveResult = await runLiveShortcutInspection({
      actionIds,
      pageUrl: args.pageUrl,
      targetId: args.targetId,
      watchMs: args.watch ? args.watchMs : 0,
      watchAbortSignal: args.watch ? liveController?.signal || null : null,
      traceMs: args.trace ? args.traceMs : 0,
      traceAbortSignal: args.trace ? liveController?.signal || null : null,
    });
  } finally {
    if (liveController) process.removeListener('SIGINT', onInterrupt);
  }
  printLiveResult(liveResult);
  if (liveResult.status === 'observed' && args.trace) {
    const evidence = createShortcutSeamTraceEvidence({
      actionIds,
      trace: liveResult.trace,
      contractHash: currentContractHash(graph, actionIds),
      sourceHashes: liveResult.attestation.sourceFiles,
    });
    const defaultName = `trace-${new Date().toISOString().replace(/[.:]/g, '-')}`;
    const saved = await saveShortcutSeamTraceEvidence(
      repositoryRoot,
      args.snapshotOut || defaultName,
      evidence,
    );
    console.log(`Validated JSON trace · ${saved.relativeJsonPath}`);
    console.log(`Markdown trace report · ${saved.relativeMarkdownPath}`);
    if (liveResult.trace.observerCountAfterStop !== 0) {
      console.error('Trace cleanup failed: observers remain connected.');
      return 1;
    }
  } else if (liveResult.status === 'observed' && (args.watch || args.snapshotOut)) {
    const sourceHashes = liveResult.attestation.sourceFiles.map(({ path: sourcePath, sha256 }) => ({
      path: sourcePath,
      sha256,
    }));
    const evidence = createShortcutSeamEvidence({
      rows: liveResult.rows,
      contractHash: currentContractHash(graph, actionIds),
      sourceHashes,
      watch: liveResult.watch,
    });
    const defaultName = args.watch
      ? `watch-${new Date().toISOString().replace(/[.:]/g, '-')}`
      : `observation-${new Date().toISOString().replace(/[.:]/g, '-')}`;
    const saved = await saveShortcutSeamEvidence(
      repositoryRoot,
      args.snapshotOut || defaultName,
      evidence,
    );
    console.log(`Validated JSON evidence · ${saved.relativeJsonPath}`);
    console.log(`Markdown report · ${saved.relativeMarkdownPath}`);
    if (args.watch && liveResult.watch.observerCountAfterStop !== 0) {
      console.error('Watch cleanup failed: observers remain connected.');
      return 1;
    }
  }
  return liveInspectionExitCode(liveResult);
}

main().then(
  (exitCode) => {
    process.exitCode = exitCode;
  },
  (error) => {
    console.error(`Shortcut seam scan unavailable: ${error.message}`);
    process.exitCode = 2;
  },
);
