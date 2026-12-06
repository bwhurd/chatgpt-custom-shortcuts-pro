import { createHash } from 'node:crypto';
import { lstat, mkdir, readFile, realpath, writeFile } from 'node:fs/promises';
import path from 'node:path';

export const EVIDENCE_SCHEMA_VERSION = 1;
export const EVIDENCE_DIRECTORY = path.join('test-results', 'shortcut-seams');
export const EVIDENCE_SOURCE_PATHS = Object.freeze([
  'content.js',
  'shortcuts/search.js',
  'shortcuts/composer.js',
]);

const ACTION_IDS = new Set([
  'shortcutKeySearchConversationHistory',
  'shortcutKeyActivateInput',
  'shortcutKeyStudy',
]);
const STATUSES = new Set(['ready', 'missing', 'ambiguous', 'needs-state', 'unavailable']);
const REASONS = new Set([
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
const WATCH_STOP_REASONS = new Set([
  'not-watched',
  'expired',
  'hidden',
  'explicit-stop',
  'replaced',
  'pagehide',
  'route-change',
  'scan-limit',
  'mutation-overflow',
]);
const WATCH_GROUPS = new Set(['search', 'composer']);
const MAX_BYTES = 262144;
const MAX_ACTIONS = 64;
const MAX_RULES = 32;
const MAX_CHANGES = 100;
const MAX_COUNT = 100000;
const ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,79}$/;
const HASH_PATTERN = /^[a-f0-9]{64}$/;
const TIMESTAMP_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

export class ShortcutSeamEvidenceError extends Error {
  constructor(code = 'invalid-evidence') {
    super(code);
    this.name = 'ShortcutSeamEvidenceError';
    this.code = code;
  }
}

function invalid() {
  throw new ShortcutSeamEvidenceError();
}

function assertExactKeys(value, required, optional = []) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalid();
  const allowed = new Set([...required, ...optional]);
  const keys = Object.keys(value);
  if (required.some((key) => !Object.hasOwn(value, key))) invalid();
  if (keys.some((key) => !allowed.has(key))) invalid();
}

function assertSafeId(value) {
  if (typeof value !== 'string' || !ID_PATTERN.test(value)) invalid();
}

function assertCount(value) {
  if (!Number.isInteger(value) || value < 0 || value > MAX_COUNT) invalid();
}

function assertStringEnum(value, values) {
  if (typeof value !== 'string' || !values.has(value)) invalid();
}

function sortedUnique(values, allowed) {
  if (!Array.isArray(values) || !values.length || values.length > MAX_ACTIONS) invalid();
  const copy = [...values];
  for (const item of copy) assertStringEnum(item, allowed);
  const sorted = [...new Set(copy)].sort();
  if (sorted.length !== copy.length || sorted.some((item, index) => item !== copy[index]))
    invalid();
  return sorted;
}

export function stableStringify(value) {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

export function sha256(value) {
  return createHash('sha256').update(value).digest('hex');
}

export function hashSourceText(source) {
  return sha256(
    String(source)
      .replace(/^\uFEFF/, '')
      .replace(/\r\n?/g, '\n'),
  );
}

export function createContractHash(contract) {
  return sha256(stableStringify(contract));
}

function cloneAllowlistedRow(row) {
  if (!row || typeof row !== 'object' || Array.isArray(row)) invalid();
  const output = {
    actionId: row.actionId,
    stateId: row.stateId,
    implementation: row.implementation,
    status: row.status,
    reason: row.reason,
    rules: Array.isArray(row.rules)
      ? row.rules.map(({ id, candidateCount, eligibleCount }) => ({
          id,
          candidateCount,
          eligibleCount,
        }))
      : [],
  };
  for (const key of ['candidateCount', 'eligibleCount', 'matchingRule'])
    if (row[key] !== undefined) output[key] = row[key];
  if (row.selected) {
    output.selected = {
      tag: row.selected.tag,
      ...(row.selected.role ? { role: row.selected.role } : {}),
      ...(row.selected.rule ? { rule: row.selected.rule } : {}),
      ...(row.selected.kind ? { kind: row.selected.kind } : {}),
    };
  }
  if (row.preparation)
    output.preparation = {
      targetId: row.preparation.targetId,
      eligibleCount: row.preparation.eligibleCount,
    };
  return output;
}

function normalizeWatch(watch = {}) {
  return {
    enabled: watch.enabled === true,
    durationMs: watch.durationMs ?? 0,
    stopReason: watch.stopReason || 'not-watched',
    scanCount: watch.scanCount ?? 1,
    mutationBatchCount: watch.mutationBatchCount ?? 0,
    changes: (watch.changes || []).map((change, index) => ({
      sequence: change.sequence ?? index + 1,
      row: cloneAllowlistedRow(change.row || change),
    })),
    uncoveredGroups: [...new Set(watch.uncoveredGroups || [])].sort(),
  };
}

export function createShortcutSeamEvidence({
  rows,
  contractHash,
  sourceHashes,
  capturedAt = new Date().toISOString(),
  watch,
}) {
  const sanitizedRows = rows.map(cloneAllowlistedRow);
  const actionIds = [...new Set(sanitizedRows.map((row) => row.actionId))].sort();
  const stateIds = [...new Set(sanitizedRows.map((row) => row.stateId))].sort();
  const evidence = {
    schemaVersion: EVIDENCE_SCHEMA_VERSION,
    capturedAt,
    scope: {
      kind: 'installed-read-only',
      actionIds,
      stateIds,
    },
    contractHash,
    sourceHashes: sourceHashes
      .map(({ path: sourcePath, sha256: digest }) => ({ path: sourcePath, sha256: digest }))
      .sort((left, right) => left.path.localeCompare(right.path)),
    rows: sanitizedRows.sort((left, right) =>
      `${left.actionId}:${left.stateId}`.localeCompare(`${right.actionId}:${right.stateId}`),
    ),
    watch: normalizeWatch(watch),
  };
  return validateShortcutSeamEvidence(evidence);
}

function validateEvidenceRow(row) {
  assertExactKeys(
    row,
    ['actionId', 'stateId', 'implementation', 'status', 'reason', 'rules'],
    ['candidateCount', 'eligibleCount', 'matchingRule', 'selected', 'preparation'],
  );
  assertStringEnum(row.actionId, ACTION_IDS);
  assertStringEnum(row.stateId, STATE_IDS);
  assertStringEnum(row.status, STATUSES);
  assertStringEnum(row.reason, REASONS);
  if (!['shared-resolver', 'legacy'].includes(row.implementation)) invalid();
  for (const key of ['candidateCount', 'eligibleCount'])
    if (Object.hasOwn(row, key)) assertCount(row[key]);
  if (Object.hasOwn(row, 'matchingRule')) assertSafeId(row.matchingRule);
  if (!Array.isArray(row.rules) || row.rules.length > MAX_RULES) invalid();
  const ruleIds = new Set();
  for (const rule of row.rules) {
    assertExactKeys(rule, ['id', 'candidateCount', 'eligibleCount']);
    assertSafeId(rule.id);
    if (ruleIds.has(rule.id)) invalid();
    ruleIds.add(rule.id);
    assertCount(rule.candidateCount);
    assertCount(rule.eligibleCount);
  }
  if (Object.hasOwn(row, 'selected')) {
    assertExactKeys(row.selected, ['tag'], ['role', 'rule', 'kind']);
    if (!['a', 'button', 'div', 'input', 'span', 'textarea', 'other'].includes(row.selected.tag))
      invalid();
    if (row.selected.role && !['button', 'menuitem', 'textbox'].includes(row.selected.role))
      invalid();
    if (row.selected.rule) assertSafeId(row.selected.rule);
    if (row.selected.kind) assertSafeId(row.selected.kind);
  }
  if (Object.hasOwn(row, 'preparation')) {
    assertExactKeys(row.preparation, ['targetId', 'eligibleCount']);
    if (row.preparation.targetId !== 'narrow-sidebar-popover') invalid();
    assertCount(row.preparation.eligibleCount);
  }
}

export function validateShortcutSeamEvidence(evidence) {
  assertExactKeys(evidence, [
    'schemaVersion',
    'capturedAt',
    'scope',
    'contractHash',
    'sourceHashes',
    'rows',
    'watch',
  ]);
  if (evidence.schemaVersion !== EVIDENCE_SCHEMA_VERSION) invalid();
  if (typeof evidence.capturedAt !== 'string' || !TIMESTAMP_PATTERN.test(evidence.capturedAt))
    invalid();
  if (!evidence.scope || typeof evidence.scope !== 'object') invalid();
  assertExactKeys(evidence.scope, ['kind', 'actionIds', 'stateIds']);
  if (evidence.scope.kind !== 'installed-read-only') invalid();
  const actionIds = sortedUnique(evidence.scope.actionIds, ACTION_IDS);
  const stateIds = sortedUnique(evidence.scope.stateIds, STATE_IDS);
  if (typeof evidence.contractHash !== 'string' || !HASH_PATTERN.test(evidence.contractHash))
    invalid();
  if (
    !Array.isArray(evidence.sourceHashes) ||
    evidence.sourceHashes.length !== EVIDENCE_SOURCE_PATHS.length
  )
    invalid();
  const sourcePaths = [];
  for (const source of evidence.sourceHashes) {
    assertExactKeys(source, ['path', 'sha256']);
    if (!EVIDENCE_SOURCE_PATHS.includes(source.path)) invalid();
    if (typeof source.sha256 !== 'string' || !HASH_PATTERN.test(source.sha256)) invalid();
    sourcePaths.push(source.path);
  }
  if (
    new Set(sourcePaths).size !== EVIDENCE_SOURCE_PATHS.length ||
    sourcePaths.some((sourcePath, index) => sourcePath !== [...EVIDENCE_SOURCE_PATHS].sort()[index])
  )
    invalid();
  if (!Array.isArray(evidence.rows) || !evidence.rows.length || evidence.rows.length > MAX_ACTIONS)
    invalid();
  const seenRows = new Set();
  for (const row of evidence.rows) {
    validateEvidenceRow(row);
    const key = `${row.actionId}:${row.stateId}`;
    if (seenRows.has(key)) invalid();
    seenRows.add(key);
  }
  const actualActions = [...new Set(evidence.rows.map((row) => row.actionId))].sort();
  const actualStates = [...new Set(evidence.rows.map((row) => row.stateId))].sort();
  if (stableStringify(actualActions) !== stableStringify(actionIds)) invalid();
  if (stableStringify(actualStates) !== stableStringify(stateIds)) invalid();
  assertExactKeys(evidence.watch, [
    'enabled',
    'durationMs',
    'stopReason',
    'scanCount',
    'mutationBatchCount',
    'changes',
    'uncoveredGroups',
  ]);
  if (typeof evidence.watch.enabled !== 'boolean') invalid();
  assertCount(evidence.watch.durationMs);
  if (evidence.watch.durationMs > 60000) invalid();
  assertStringEnum(evidence.watch.stopReason, WATCH_STOP_REASONS);
  assertCount(evidence.watch.scanCount);
  if (evidence.watch.scanCount > 300) invalid();
  assertCount(evidence.watch.mutationBatchCount);
  if (evidence.watch.mutationBatchCount > 10000) invalid();
  if (!Array.isArray(evidence.watch.changes) || evidence.watch.changes.length > MAX_CHANGES)
    invalid();
  let expectedSequence = 1;
  for (const change of evidence.watch.changes) {
    assertExactKeys(change, ['sequence', 'row']);
    if (change.sequence !== expectedSequence++) invalid();
    validateEvidenceRow(change.row);
  }
  if (!Array.isArray(evidence.watch.uncoveredGroups) || evidence.watch.uncoveredGroups.length > 2)
    invalid();
  const groups = evidence.watch.uncoveredGroups.length
    ? sortedUnique(evidence.watch.uncoveredGroups, WATCH_GROUPS)
    : [];
  if (stableStringify(groups) !== stableStringify(evidence.watch.uncoveredGroups)) invalid();
  if (Buffer.byteLength(JSON.stringify(evidence), 'utf8') > MAX_BYTES) invalid();
  return evidence;
}

function ruleIndex(row, ruleId) {
  return row.rules.findIndex((rule) => rule.id === ruleId);
}

function rowClassification(current, baseline) {
  if (current.stateId.endsWith('unknown')) return 'unknown-state';
  if (!baseline) {
    if (current.status === 'unavailable' || current.status === 'needs-state')
      return 'state-unavailable';
    if (current.status === 'ambiguous' || current.status === 'missing') return 'structural-failure';
    if (
      current.actionId === 'shortcutKeySearchConversationHistory' &&
      current.matchingRule !== 'named-search-sprites'
    )
      return current.status === 'ready' ? 'fallback-without-baseline' : 'structural-failure';
    return current.status === 'ready' ? 'healthy-uncompared' : 'structural-failure';
  }
  if (current.stateId !== baseline.stateId) return 'unknown-state';
  if (current.status === 'unavailable' || current.status === 'needs-state')
    return 'state-unavailable';
  if (current.status === 'ambiguous' || current.status === 'missing') return 'structural-failure';
  if (current.status !== 'ready' || baseline.status !== 'ready') return 'not-comparable';
  if (current.matchingRule === baseline.matchingRule) return 'healthy';
  if (current.actionId === 'shortcutKeySearchConversationHistory') {
    const oldIndex = ruleIndex(baseline, baseline.matchingRule);
    const newIndex = ruleIndex(current, current.matchingRule);
    if (newIndex >= 0 && oldIndex >= 0 && newIndex > oldIndex) return 'degraded-fallback';
  }
  if (current.actionId === 'shortcutKeyActivateInput') {
    const order = ['active-editor', 'active-form', 'one-visible-composer'];
    if (order.indexOf(current.matchingRule) > order.indexOf(baseline.matchingRule))
      return 'degraded-fallback';
  }
  return 'healthy';
}

export function compareShortcutSeamEvidence(currentInput, baselineInput = null) {
  const current = validateShortcutSeamEvidence(currentInput);
  const baseline = baselineInput ? validateShortcutSeamEvidence(baselineInput) : null;
  if (baseline) {
    if (current.scope.kind !== baseline.scope.kind) return { status: 'scope-mismatch', rows: [] };
    if (stableStringify(current.scope.actionIds) !== stableStringify(baseline.scope.actionIds))
      return { status: 'scope-mismatch', rows: [] };
    if (current.contractHash !== baseline.contractHash)
      return { status: 'contract-mismatch', rows: [] };
    if (stableStringify(current.sourceHashes) !== stableStringify(baseline.sourceHashes))
      return { status: 'source-mismatch', rows: [] };
  }
  const baselineRows = new Map(
    (baseline?.rows || []).map((row) => [`${row.actionId}:${row.stateId}`, row]),
  );
  return {
    status: 'comparable',
    rows: current.rows.map((row) => {
      const stateUnknown = row.stateId.endsWith('unknown');
      const match = baselineRows.get(`${row.actionId}:${row.stateId}`) || null;
      const baselineHasOtherState =
        baseline?.rows.some((baselineRow) => baselineRow.actionId === row.actionId) && !match;
      return {
        actionId: row.actionId,
        stateId: row.stateId,
        classification:
          stateUnknown || baselineHasOtherState ? 'unknown-state' : rowClassification(row, match),
        status: row.status,
        reason: row.reason,
        matchingRule: row.matchingRule || null,
      };
    }),
  };
}

export function renderEvidenceMarkdown(evidence, comparison = null) {
  const snapshot = validateShortcutSeamEvidence(evidence);
  const lines = [
    '# CGCSP Structural Seam Evidence',
    '',
    `Captured: ${snapshot.capturedAt}`,
    `Actions: ${snapshot.scope.actionIds.join(', ')}`,
    `States: ${snapshot.scope.stateIds.join(', ')}`,
    `Contract: ${snapshot.contractHash}`,
    `Watch: ${snapshot.watch.enabled ? `${snapshot.watch.durationMs} ms (${snapshot.watch.stopReason})` : 'disabled'}`,
    '',
    '| Action | State | Status | Reason | Winning rule | Comparison |',
    '| --- | --- | --- | --- | --- | --- |',
  ];
  const classifications = new Map(
    (comparison?.rows || []).map((row) => [`${row.actionId}:${row.stateId}`, row.classification]),
  );
  for (const row of snapshot.rows) {
    lines.push(
      `| ${row.actionId} | ${row.stateId} | ${row.status} | ${row.reason} | ${row.matchingRule || 'none'} | ${classifications.get(`${row.actionId}:${row.stateId}`) || 'not compared'} |`,
    );
  }
  if (comparison && comparison.status !== 'comparable') {
    lines.push('', `Comparison unavailable: ${comparison.status}.`);
  }
  if (snapshot.watch.changes.length) {
    lines.push('', '## Changed observations', '');
    for (const change of snapshot.watch.changes)
      lines.push(
        `- ${change.sequence}. ${change.row.actionId} · ${change.row.stateId} · ${change.row.status}/${change.row.reason}${change.row.matchingRule ? ` · ${change.row.matchingRule}` : ''}`,
      );
  }
  lines.push('');
  return `${lines.join('\n')}`;
}

function isWithin(parent, child) {
  const relative = path.relative(parent, child);
  return (
    relative === '' ||
    (!relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative))
  );
}

async function evidenceRoot(repositoryRoot, create = false) {
  const root = path.resolve(repositoryRoot, EVIDENCE_DIRECTORY);
  if (create) await mkdir(root, { recursive: true });
  let canonical;
  try {
    canonical = await realpath(root);
  } catch {
    throw new ShortcutSeamEvidenceError('evidence-path-invalid');
  }
  const expected = path.resolve(repositoryRoot, EVIDENCE_DIRECTORY);
  if (canonical.toLowerCase() !== expected.toLowerCase())
    throw new ShortcutSeamEvidenceError('evidence-path-invalid');
  return canonical;
}

async function resolveInputPath(repositoryRoot, requestedPath) {
  if (typeof requestedPath !== 'string' || !requestedPath)
    throw new ShortcutSeamEvidenceError('evidence-path-invalid');
  const allowedRoot = path.resolve(repositoryRoot, EVIDENCE_DIRECTORY);
  const candidate = path.resolve(repositoryRoot, requestedPath);
  if (!isWithin(allowedRoot, candidate) || path.extname(candidate).toLowerCase() !== '.json')
    throw new ShortcutSeamEvidenceError('evidence-path-invalid');
  const parent = await evidenceRoot(repositoryRoot);
  const canonicalParent = await realpath(path.dirname(candidate)).catch(() => null);
  if (!canonicalParent || canonicalParent.toLowerCase() !== parent.toLowerCase())
    throw new ShortcutSeamEvidenceError('evidence-path-invalid');
  const info = await lstat(candidate).catch(() => null);
  if (!info?.isFile() || info.isSymbolicLink() || info.size > MAX_BYTES)
    throw new ShortcutSeamEvidenceError('evidence-path-invalid');
  return candidate;
}

export async function saveShortcutSeamEvidence(repositoryRoot, name, evidence) {
  if (typeof name !== 'string' || !/^[a-z0-9][a-z0-9_-]{0,79}$/i.test(name))
    throw new ShortcutSeamEvidenceError('evidence-path-invalid');
  const snapshot = validateShortcutSeamEvidence(evidence);
  const directory = await evidenceRoot(repositoryRoot, true);
  const jsonPath = path.join(directory, `${name}.json`);
  const markdownPath = path.join(directory, `${name}.md`);
  for (const target of [jsonPath, markdownPath]) {
    const existing = await lstat(target).catch(() => null);
    if (existing?.isSymbolicLink() || (existing && !existing.isFile()))
      throw new ShortcutSeamEvidenceError('evidence-path-invalid');
  }
  const json = `${JSON.stringify(snapshot, null, 2)}\n`;
  if (Buffer.byteLength(json, 'utf8') > MAX_BYTES) invalid();
  await writeFile(jsonPath, json, { encoding: 'utf8', flag: 'w' });
  await writeFile(markdownPath, renderEvidenceMarkdown(snapshot), { encoding: 'utf8', flag: 'w' });
  return {
    jsonPath,
    markdownPath,
    relativeJsonPath: path.relative(repositoryRoot, jsonPath),
    relativeMarkdownPath: path.relative(repositoryRoot, markdownPath),
  };
}

export async function loadShortcutSeamEvidence(repositoryRoot, requestedPath) {
  const filename = await resolveInputPath(repositoryRoot, requestedPath);
  let parsed;
  try {
    parsed = JSON.parse(await readFile(filename, 'utf8'));
  } catch {
    throw new ShortcutSeamEvidenceError('invalid-evidence');
  }
  return validateShortcutSeamEvidence(parsed);
}
