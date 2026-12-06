import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const ACTION_IDS = new Set([
  'shortcutKeySearchConversationHistory',
  'shortcutKeyActivateInput',
  'shortcutKeyStudy',
]);
const STATE_IDS = new Set([
  'sidebar-expanded',
  'sidebar-collapsed',
  'sidebar-state-unknown',
  'composer-present',
  'composer-state-unknown',
  'study-selected',
  'study-menu-open',
  'study-state-unknown',
]);
const STATUSES = new Set(['ready', 'missing', 'ambiguous', 'needs-state', 'unavailable']);
const OUTCOMES = new Set(['success', 'failure', 'unobserved']);
const STOP_REASONS = new Set([
  'expired',
  'hidden',
  'explicit-stop',
  'replaced',
  'pagehide',
  'route-change',
  'attempt-limit',
]);
const METHODS = new Set(['click', 'focus', 'remove-tool']);
const STAGES = new Set([
  'sidebar-preparation',
  'search-target',
  'composer-focus',
  'study-opener',
  'study-target',
  'study-clear',
]);
const POSTCONDITIONS = new Set([
  'search-dialog-new',
  'focus-active-editor',
  'study-selected',
  'study-cleared',
]);
const REASONS = new Set([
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
const SOURCE_PATHS = new Set(['content.js', 'shortcuts/composer.js', 'shortcuts/search.js']);
const MAX_ATTEMPTS = 12;
const MAX_STEPS = 16;

function invalid() {
  throw new Error('Invalid CGCSP shortcut trace evidence.');
}

function exactKeys(value, keys) {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    Object.keys(value).sort().join('|') !== [...keys].sort().join('|')
  )
    invalid();
}

function assertCount(value, maximum = 100000) {
  if (!Number.isInteger(value) || value < 0 || value > maximum) invalid();
}

function assertCode(value) {
  if (typeof value !== 'string' || !/^[a-z][a-z0-9-]{0,79}$/.test(value)) invalid();
}

function normalizeIds(actionIds) {
  if (
    !Array.isArray(actionIds) ||
    !actionIds.length ||
    actionIds.length > ACTION_IDS.size ||
    actionIds.some((actionId) => !ACTION_IDS.has(actionId))
  )
    invalid();
  const normalized = [...new Set(actionIds)].sort();
  if (normalized.length !== actionIds.length) invalid();
  return normalized;
}

function normalizeSourceHashes(sourceHashes) {
  if (!Array.isArray(sourceHashes) || sourceHashes.length !== SOURCE_PATHS.size) invalid();
  const normalized = sourceHashes
    .map((source) => {
      exactKeys(source, ['path', 'sha256']);
      if (!SOURCE_PATHS.has(source.path) || !/^[a-f0-9]{64}$/.test(source.sha256)) invalid();
      return { path: source.path, sha256: source.sha256 };
    })
    .sort((left, right) => left.path.localeCompare(right.path));
  if (new Set(normalized.map(({ path: sourcePath }) => sourcePath)).size !== SOURCE_PATHS.size)
    invalid();
  return normalized;
}

function normalizeStep(step) {
  if (!step || typeof step !== 'object' || Array.isArray(step)) invalid();
  assertCount(step.atMs, 60000);
  if (step.phase === 'resolver') {
    exactKeys(step, [
      'phase',
      'atMs',
      'stateId',
      'status',
      'reason',
      ...(Object.hasOwn(step, 'matchingRule') ? ['matchingRule'] : []),
      ...(Object.hasOwn(step, 'candidateCount') ? ['candidateCount'] : []),
      ...(Object.hasOwn(step, 'eligibleCount') ? ['eligibleCount'] : []),
    ]);
    if (!STATE_IDS.has(step.stateId) || !STATUSES.has(step.status)) invalid();
    assertCode(step.reason);
    if (step.matchingRule !== undefined) assertCode(step.matchingRule);
    if (step.candidateCount !== undefined) assertCount(step.candidateCount);
    if (step.eligibleCount !== undefined) assertCount(step.eligibleCount);
    return { ...step };
  }
  if (step.phase === 'method') {
    exactKeys(step, ['phase', 'atMs', 'method', 'stage']);
    if (!METHODS.has(step.method) || !STAGES.has(step.stage)) invalid();
    return { ...step };
  }
  if (step.phase === 'method-result') {
    exactKeys(step, ['phase', 'atMs', 'method', 'returned']);
    if (!METHODS.has(step.method) || typeof step.returned !== 'boolean') invalid();
    return { ...step };
  }
  if (step.phase === 'postcondition') {
    exactKeys(step, ['phase', 'atMs', 'kind', 'status']);
    if (!POSTCONDITIONS.has(step.kind) || !['passed', 'failed'].includes(step.status)) invalid();
    return { ...step };
  }
  if (step.phase === 'outcome') {
    exactKeys(step, ['phase', 'atMs', 'status', 'reason']);
    if (!OUTCOMES.has(step.status)) invalid();
    if (!REASONS.has(step.reason)) invalid();
    return { ...step };
  }
  invalid();
}

function normalizeAttempts(attempts, actionIds) {
  if (!Array.isArray(attempts) || attempts.length > MAX_ATTEMPTS) invalid();
  const seenTokens = new Set();
  const normalized = attempts.map((attempt) => {
    exactKeys(attempt, [
      'actionId',
      'token',
      'stateId',
      'trusted',
      'accepted',
      'defaultPrevented',
      'steps',
      'outcome',
      'reason',
    ]);
    if (!actionIds.includes(attempt.actionId) || !STATE_IDS.has(attempt.stateId)) invalid();
    if (
      typeof attempt.token !== 'string' ||
      !/^attempt-[1-9][0-9]{0,2}$/.test(attempt.token) ||
      seenTokens.has(attempt.token)
    )
      invalid();
    seenTokens.add(attempt.token);
    if (attempt.trusted !== true || attempt.accepted !== true || attempt.defaultPrevented !== true)
      invalid();
    if (!OUTCOMES.has(attempt.outcome)) invalid();
    if (!REASONS.has(attempt.reason)) invalid();
    if (!Array.isArray(attempt.steps) || attempt.steps.length > MAX_STEPS) invalid();
    return { ...attempt, steps: attempt.steps.map(normalizeStep) };
  });
  return normalized;
}

export function validateShortcutSeamTraceSession(trace, requestedActionIds) {
  const actionIds = normalizeIds(requestedActionIds);
  exactKeys(trace, [
    'status',
    'stopReason',
    'durationMs',
    'attempts',
    'unobservedActionIds',
    'observerCountAfterStop',
  ]);
  if (trace.status !== 'observed' || !STOP_REASONS.has(trace.stopReason)) invalid();
  assertCount(trace.durationMs, 60000);
  if (trace.observerCountAfterStop !== 0) invalid();
  const attempts = normalizeAttempts(trace.attempts, actionIds);
  if (
    !Array.isArray(trace.unobservedActionIds) ||
    trace.unobservedActionIds.some((actionId) => !actionIds.includes(actionId))
  )
    invalid();
  const unobservedActionIds = [...new Set(trace.unobservedActionIds)].sort();
  if (
    unobservedActionIds.length !== trace.unobservedActionIds.length ||
    unobservedActionIds.some((actionId) =>
      attempts.some((attempt) => attempt.actionId === actionId),
    )
  )
    invalid();
  const attemptedActionIds = new Set(attempts.map((attempt) => attempt.actionId));
  if (
    actionIds.some(
      (actionId) => !attemptedActionIds.has(actionId) && !unobservedActionIds.includes(actionId),
    )
  )
    invalid();
  return {
    status: 'observed',
    stopReason: trace.stopReason,
    durationMs: trace.durationMs,
    attempts,
    unobservedActionIds,
    observerCountAfterStop: 0,
  };
}

export function validateShortcutSeamTraceEvidence(evidence) {
  exactKeys(evidence, [
    'schemaVersion',
    'capturedAt',
    'scope',
    'contractHash',
    'sourceHashes',
    'session',
    'attempts',
    'unobservedActionIds',
  ]);
  if (evidence.schemaVersion !== 1 || Number.isNaN(Date.parse(evidence.capturedAt))) invalid();
  exactKeys(evidence.scope, ['actionIds']);
  const actionIds = normalizeIds(evidence.scope.actionIds);
  if (evidence.contractHash !== null && !/^[a-f0-9]{64}$/.test(evidence.contractHash)) invalid();
  const sourceHashes = normalizeSourceHashes(evidence.sourceHashes);

  exactKeys(evidence.session, [
    'durationMs',
    'stopReason',
    'attemptCount',
    'observerCountAfterStop',
  ]);
  assertCount(evidence.session.durationMs, 60000);
  if (!STOP_REASONS.has(evidence.session.stopReason)) invalid();
  assertCount(evidence.session.attemptCount, MAX_ATTEMPTS);
  if (evidence.session.observerCountAfterStop !== 0) invalid();
  const attempts = normalizeAttempts(evidence.attempts, actionIds);
  if (attempts.length !== evidence.session.attemptCount) invalid();

  if (
    !Array.isArray(evidence.unobservedActionIds) ||
    evidence.unobservedActionIds.some((actionId) => !actionIds.includes(actionId))
  )
    invalid();
  const unobservedActionIds = [...new Set(evidence.unobservedActionIds)].sort();
  if (unobservedActionIds.length !== evidence.unobservedActionIds.length) invalid();
  if (
    unobservedActionIds.some((actionId) =>
      attempts.some((attempt) => attempt.actionId === actionId),
    )
  )
    invalid();
  const attemptedActionIds = new Set(attempts.map((attempt) => attempt.actionId));
  if (
    actionIds.some(
      (actionId) => !attemptedActionIds.has(actionId) && !unobservedActionIds.includes(actionId),
    )
  )
    invalid();

  return {
    schemaVersion: 1,
    capturedAt: new Date(evidence.capturedAt).toISOString(),
    scope: { actionIds },
    contractHash: evidence.contractHash,
    sourceHashes,
    session: { ...evidence.session },
    attempts,
    unobservedActionIds,
  };
}

export function createShortcutSeamTraceEvidence({ actionIds, trace, contractHash, sourceHashes }) {
  const safeTrace = validateShortcutSeamTraceSession(trace, actionIds);
  return validateShortcutSeamTraceEvidence({
    schemaVersion: 1,
    capturedAt: new Date().toISOString(),
    scope: { actionIds },
    contractHash,
    sourceHashes,
    session: {
      durationMs: safeTrace.durationMs,
      stopReason: safeTrace.stopReason,
      attemptCount: safeTrace.attempts.length,
      observerCountAfterStop: safeTrace.observerCountAfterStop,
    },
    attempts: safeTrace.attempts,
    unobservedActionIds: safeTrace.unobservedActionIds,
  });
}

export function renderShortcutSeamTraceMarkdown(evidence) {
  const trace = validateShortcutSeamTraceEvidence(evidence);
  const lines = [
    '# CGCSP Shortcut Outcome Trace',
    '',
    `Captured: ${trace.capturedAt}`,
    `Actions: ${trace.scope.actionIds.join(', ')}`,
    `Contract: ${trace.contractHash || 'unavailable'}`,
    `Session: ${trace.session.durationMs} ms (${trace.session.stopReason})`,
    `Attempts: ${trace.session.attemptCount}`,
    '',
    '| Attempt | Action | State | Resolver | Method | Outcome |',
    '| --- | --- | --- | --- | --- | --- |',
  ];
  for (const attempt of trace.attempts) {
    const resolver = attempt.steps.findLast((step) => step.phase === 'resolver');
    const method = attempt.steps.findLast((step) => step.phase === 'method');
    lines.push(
      `| ${attempt.token} | ${attempt.actionId} | ${attempt.stateId} | ${resolver ? `${resolver.status}/${resolver.reason}${resolver.matchingRule ? ` (${resolver.matchingRule})` : ''}` : 'unavailable'} | ${method ? `${method.method}/${method.stage}` : 'none'} | ${attempt.outcome}/${attempt.reason} |`,
    );
  }
  if (trace.unobservedActionIds.length)
    lines.push('', `No accepted attempt observed for: ${trace.unobservedActionIds.join(', ')}.`);
  if (trace.session.observerCountAfterStop !== 0) invalid();
  return `${lines.join('\n')}\n`;
}

export async function saveShortcutSeamTraceEvidence(repositoryRoot, name, evidence) {
  if (typeof name !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}$/.test(name)) invalid();
  const validated = validateShortcutSeamTraceEvidence(evidence);
  const outputRoot = path.resolve(repositoryRoot, 'test-results/shortcut-seams');
  const jsonPath = path.resolve(outputRoot, `${name}.json`);
  const markdownPath = path.resolve(outputRoot, `${name}.md`);
  if (
    !jsonPath.startsWith(`${outputRoot}${path.sep}`) ||
    !markdownPath.startsWith(`${outputRoot}${path.sep}`)
  )
    invalid();
  await mkdir(outputRoot, { recursive: true });
  await Promise.all([
    writeFile(jsonPath, `${JSON.stringify(validated, null, 2)}\n`, { encoding: 'utf8', flag: 'w' }),
    writeFile(markdownPath, renderShortcutSeamTraceMarkdown(validated), {
      encoding: 'utf8',
      flag: 'w',
    }),
  ]);
  return {
    jsonPath,
    markdownPath,
    relativeJsonPath: path.relative(repositoryRoot, jsonPath),
    relativeMarkdownPath: path.relative(repositoryRoot, markdownPath),
  };
}
