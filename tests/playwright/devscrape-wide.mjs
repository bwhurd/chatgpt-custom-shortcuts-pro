import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { createInterface } from 'node:readline/promises';

import { chromium } from 'playwright';
import { closeCdpBrowser } from './lib/cdp-browser-lifecycle.mjs';
import {
  buildCheckReport,
  buildCurrentShortcutInventory,
  createUniqueRunDirectory,
  ensureInspectorCapturesRoot,
  evaluateWideScrapePageInfo,
  getInspectorCapturesRoot,
  getProbeOnlyCaptureActionIds,
  getRepoRoot,
  injectDevScrapeWideIntoPage,
  loadAuditOwnedFixtureFromRun,
  loadDevScrapeWideContract,
  normalizeArtifactsInPage,
  prepareFreshAuditOwnedFixture,
  prepareNewConversationProbeState,
  refreshModelCatalogForValidation,
  requiresAuditOwnedTwoTurnFixture,
  runLiveShortcutActivationProbes,
  runWideScrapeWithPlaywright,
  verifyExtensionRuntimeReachable,
  waitForAuditOwnedFixtureContent,
  waitForEndpointReady,
  waitForFixtureConversationReady,
  writeCheckReportFiles,
  writeInventoryOnlyShortcutAuditRun,
  writeLiveProbeReport,
  writeScrapeRun,
} from './lib/devscrape-wide-core.mjs';
import {
  buildShortcutAuditReport,
  buildStorageRecoveryReport,
  evaluateShortcutAuditExit,
  writeShortcutAuditArtifacts,
} from './lib/shortcut-audit-artifacts.mjs';
import {
  inspectInstalledShortcutTargets,
  inspectionExitCode,
  validateInspectionArgs,
} from './lib/shortcut-target-inspection.mjs';
import {
  buildSourceSelectorInventory,
  runSourceSelectorAudit,
  writeSourceSelectorReport,
} from './lib/source-selector-audit.mjs';

const args = process.argv.slice(2);
const currentPageCaptureResultPrefix = 'CGCSP_CURRENT_PAGE_RESULT_V1 ';

function getArgValue(flag, fallback = null) {
  const index = args.indexOf(flag);
  if (index === -1 || index === args.length - 1) return fallback;
  return args[index + 1];
}

function getArgValues(flag) {
  const values = [];
  for (let index = 0; index < args.length - 1; index += 1) {
    if (args[index] === flag) values.push(args[index + 1]);
  }
  return values;
}

function hasFlag(flag) {
  return args.includes(flag);
}

function getChromeBinary() {
  const candidates = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  ];
  const explicit = getArgValue('--chrome-path', null);
  if (explicit) return explicit;
  return candidates[0];
}

function getExtensionDir() {
  return path.join(getRepoRoot(), 'extension');
}

function getUserDataDirRoot() {
  const explicit = getArgValue('--user-data-dir-root', null);
  if (explicit) return explicit;
  return path.join(
    process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'),
    'Google',
    'Chrome',
    'User Data',
  );
}

function getProfileName() {
  return getArgValue('--profile-name', 'CodexCleanProfile');
}

function getProfileDir() {
  return path.join(getUserDataDirRoot(), getProfileName());
}

function getCdpEndpoint() {
  return getArgValue('--cdp-endpoint', 'http://127.0.0.1:9333');
}

function getCandidateCdpEndpoints() {
  const explicit = getArgValue('--cdp-endpoint', null);
  if (explicit) return [explicit];
  return ['http://127.0.0.1:9333', 'http://127.0.0.1:9222', 'http://127.0.0.1:9223'];
}

function getAction() {
  return getArgValue('--action', 'scrape-wide');
}

function shouldAutoLaunchChrome() {
  return !hasFlag('--no-auto-launch');
}

function shouldProbeShortcuts() {
  return hasFlag('--probe-shortcuts');
}

function shouldPrepareCaptureOnly() {
  return hasFlag('--prepare-capture-only');
}

function shouldPauseForExtensionSetup() {
  return hasFlag('--pause-for-extension-setup');
}

function getAuditPhase() {
  const phase = getArgValue('--phase', 'all');
  if (!['global', 'model', 'all'].includes(phase)) {
    throw new Error(`Unknown audit phase "${phase}". Use global, model, or all.`);
  }
  return phase;
}

function getAuditActionIds() {
  return getArgValues('--shortcut-action-id');
}

function printUsage() {
  console.log(`Usage:
  node tests/playwright/devscrape-wide.mjs --action setup-login
  node tests/playwright/devscrape-wide.mjs --action scrape-wide
  node tests/playwright/devscrape-wide.mjs --action validate-wide --prepare-capture-only
  node tests/playwright/devscrape-wide.mjs --action check-wide [--folder FOLDER_NAME]
  node tests/playwright/devscrape-wide.mjs --action validate-wide
  node tests/playwright/devscrape-wide.mjs --action probe-shortcuts [--shortcut-action-id ACTION_ID]
  node tests/playwright/devscrape-wide.mjs --action audit-shortcuts [--inventory-only]
  node tests/playwright/devscrape-wide.mjs --action audit-selectors

Options:
  --fast                  Run admitted cheap keys without wide scraping/setup messages.
  --provision-fixtures    Prepare the reusable private fixture registry (fast mode only).
  --fixture-id <id>      Open a prepared direct-URL fixture; repeat for concurrent fast focus checks.
  --cdp-endpoint URL       Force one CDP endpoint instead of probing the usual candidates
  --profile-name NAME      Default: CodexCleanProfile
  --chrome-path PATH       Override the Chrome binary used by setup-login
  --user-data-dir-root DIR Override the Chrome user data root used by setup-login
  --no-auto-launch         Require an already-running CDP Chrome for scrape/validate
  --probe-shortcuts        Opt into live probes, including disposable test prompts and state captures
  --prepare-capture-only   Prepare and capture required probe-only states without shortcut activation
  --shortcut-action-id ID  Limit probe-shortcuts or --prepare-capture-only in scrape-wide/validate-wide
                           to selected shortcuts. May be repeated.
  --phase PHASE            audit-shortcuts phase: global, model, or all (default: all)
  --audit-owned-fixture-from-run NAME
                           Reuse a recovered audit-owned conversation from a prior run for captures
  --fixed-contract-id ID   Limit a fixed-contract rerun to one contract.
  --defer-shortcut-action-id ID
                           Capture the target but skip activation; requires an activation-enabled probe run.
  --model-profile NAME     Limit a model rerun to legacy or latest.
  --model-slot N           Limit a model rerun to one zero-based slot.
  --model-action-id ID     Limit a model rerun to one action id.
  --inventory-only         Build the audit universe and artifacts without browser access.
  --open-report            Open an inventory-only HTML report explicitly.
  --no-open-report         Do not open the generated check-report.html.
  --pause-for-extension-setup
                           Pause after Chrome/CDP startup so the unpacked extension can be loaded manually
  --folder NAME            Folder to check instead of the newest scrape
`);
}

function describeFixtureError(error) {
  return error?.message || String(error) || 'Unknown fixture readiness failure';
}

async function settleFixturePage(
  page,
  { fixtureUrl, readyTimeout = 12000, retryReadyTimeout = 30000 } = {},
) {
  await page.waitForLoadState('domcontentloaded');
  try {
    await waitForFixtureConversationReady(page, readyTimeout, { fixtureUrl });
  } catch (error) {
    if (!retryReadyTimeout) throw error;
    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitForFixtureConversationReady(page, retryReadyTimeout, { fixtureUrl });
  }
  await page.waitForTimeout(500);
}

async function gotoAndSettleFixturePage(page, fixtureUrl, options = {}) {
  await page.goto(fixtureUrl, {
    waitUntil: 'domcontentloaded',
    timeout: options.gotoTimeout || 45000,
  });
  await settleFixturePage(page, {
    fixtureUrl,
    readyTimeout: options.readyTimeout,
    retryReadyTimeout: options.retryReadyTimeout,
  });
}

async function chooseAvailableFixtureUrl(page, exports) {
  const primaryFixtureUrl = exports.DEV_SCRAPE_WIDE_FIXTURE_URL;
  const fallbackFixtureUrl = exports.DEV_SCRAPE_WIDE_FALLBACK_FIXTURE_URL;

  try {
    await gotoAndSettleFixturePage(page, primaryFixtureUrl, {
      readyTimeout: 8000,
      retryReadyTimeout: 0,
    });
    return primaryFixtureUrl;
  } catch (error) {
    if (!fallbackFixtureUrl || fallbackFixtureUrl === primaryFixtureUrl) {
      throw error;
    }
    console.warn(
      `Primary fixture was not ready immediately; falling back to ${fallbackFixtureUrl}.`,
    );
    console.warn(`Primary fixture readiness error: ${describeFixtureError(error)}`);
    await gotoAndSettleFixturePage(page, fallbackFixtureUrl, {
      readyTimeout: 12000,
      retryReadyTimeout: 30000,
    });
    return fallbackFixtureUrl;
  }
}

async function refreshModelCatalogBeforeValidation(page, context, { required = false } = {}) {
  try {
    const result = await refreshModelCatalogForValidation(page, context, {
      extensionProfileDir: getProfileDir(),
    });
    const configureCount = Array.isArray(result.modelCatalog?.configureOptions)
      ? result.modelCatalog.configureOptions.length
      : 0;
    const effortCount = Array.isArray(result.modelCatalog?.thinkingEffortIds)
      ? result.modelCatalog.thinkingEffortIds.length
      : 0;
    console.log(
      `Model catalog refreshed: ${configureCount} configure option(s), ${effortCount} thinking effort option(s).`,
    );
    return result;
  } catch (error) {
    const message = `Model catalog refresh failed before validation: ${error?.message || error}`;
    if (required) throw new Error(message);
    console.warn(`${message}. Continuing with direct scrape checks.`);
    return null;
  }
}

async function launchSetupLogin() {
  const preferredEndpoint = getCdpEndpoint();
  const profileDir = getProfileDir();
  const chromeBinary = getChromeBinary();

  await mkdir(profileDir, { recursive: true });

  const existing = await findReachableEndpoint();
  if (existing) {
    console.log(`Reusing live CDP endpoint: ${existing.endpoint}`);
    console.log(`Browser: ${existing.version.Browser}`);
    console.log(`Chrome profile: ${profileDir}`);
    console.log('Open ChatGPT manually in that Chrome window and log in there if needed.');
    if (shouldPauseForExtensionSetup()) {
      const browser = await chromium.connectOverCDP(existing.endpoint);
      try {
        const context = browser.contexts()[0];
        if (!context) {
          throw new Error('No browser context was available over CDP');
        }
        await pauseForExtensionSetupIfNeeded(context, existing.endpoint);
      } finally {
        await closeCdpBrowser(browser).catch(() => {});
      }
    }
    return;
  }

  await launchChromeForCdp({
    initialUrl: shouldPauseForExtensionSetup() ? 'chrome://extensions' : 'about:blank',
    loadExtension: !shouldPauseForExtensionSetup(),
  });

  console.log(`Launched Chrome for manual login.`);
  console.log(`Chrome binary: ${chromeBinary}`);
  console.log(`Profile dir: ${profileDir}`);
  console.log(`CDP endpoint: ${preferredEndpoint}`);
  console.log('Open ChatGPT manually in that Chrome window and log in there if needed.');
  if (shouldPauseForExtensionSetup()) {
    console.log(
      'Chrome was launched without extension override flags for manual Developer Mode setup.',
    );
  } else {
    console.log('The local unpacked extension is loaded for the validation-only topbar capture.');
  }
  if (shouldPauseForExtensionSetup()) {
    const browser = await chromium.connectOverCDP(preferredEndpoint);
    try {
      const context = browser.contexts()[0];
      if (!context) {
        throw new Error('No browser context was available over CDP');
      }
      await pauseForExtensionSetupIfNeeded(context, preferredEndpoint);
    } finally {
      await closeCdpBrowser(browser).catch(() => {});
    }
  }
}

async function pauseForManualExtensionSetup({ cdpEndpoint, profileDir, extensionDir }) {
  console.log('');
  console.log('Manual extension setup pause requested.');
  console.log(`CDP endpoint: ${cdpEndpoint}`);
  console.log(`Chrome profile: ${profileDir}`);
  console.log(`Unpacked extension folder: ${extensionDir}`);
  console.log(
    'In the launched Chrome window, open chrome://extensions, enable Developer mode, and load or enable that unpacked extension folder.',
  );
  console.log('After it is loaded and enabled, return here and press Enter to continue.');

  if (!process.stdin.isTTY) {
    console.log('No interactive stdin is available; waiting 90 seconds before continuing.');
    await new Promise((resolve) => setTimeout(resolve, 90000));
    return;
  }

  const readline = createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  try {
    await readline.question('Press Enter after the extension is loaded...');
  } finally {
    readline.close();
  }
}

async function pauseForExtensionSetupIfNeeded(context, cdpEndpoint) {
  try {
    const result = await verifyExtensionRuntimeReachable(context, {
      extensionProfileDir: getProfileDir(),
    });
    console.log(`Extension already reachable: ${result.extensionId}`);
    return;
  } catch (error) {
    console.log(`Extension setup check failed: ${error?.message || error}`);
  }

  await pauseForManualExtensionSetup({
    cdpEndpoint,
    profileDir: getProfileDir(),
    extensionDir: getExtensionDir(),
  });

  const result = await verifyExtensionRuntimeReachable(context, {
    extensionProfileDir: getProfileDir(),
  });
  console.log(`Extension reachable after setup: ${result.extensionId}`);
}

async function launchChromeForCdp({ initialUrl = 'about:blank', loadExtension = false } = {}) {
  const chromeBinary = getChromeBinary();
  const profileDir = getProfileDir();
  const preferredEndpoint = getCdpEndpoint();
  const endpointUrl = new URL(preferredEndpoint);

  await mkdir(profileDir, { recursive: true });

  const launchArgs = [
    `--remote-debugging-address=${endpointUrl.hostname}`,
    `--remote-debugging-port=${endpointUrl.port}`,
    `--user-data-dir=${profileDir}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--new-window',
  ];
  if (loadExtension) {
    const extensionDir = getExtensionDir();
    // Keep Developer Mode repair usable in the persistent CodexCleanProfile.
    launchArgs.push(`--load-extension=${extensionDir}`);
  }
  launchArgs.push(initialUrl);

  const child = spawn(chromeBinary, launchArgs, {
    detached: true,
    stdio: 'ignore',
  });
  child.unref();

  await waitForEndpointReady(preferredEndpoint, 15000);
  return {
    endpoint: preferredEndpoint,
    chromeBinary,
    profileDir,
    child,
  };
}

async function waitForExistingEndpoint(endpoint) {
  try {
    return await waitForEndpointReady(endpoint, 1000);
  } catch {
    return null;
  }
}

async function findReachableEndpoint() {
  const candidates = getCandidateCdpEndpoints();
  const results = await Promise.all(
    candidates.map(async (endpoint) => ({
      endpoint,
      version: await waitForExistingEndpoint(endpoint),
    })),
  );
  return results.find((result) => result.version) || null;
}

async function connectToAttachedBrowser({
  autoLaunch = false,
  initialUrl = 'about:blank',
  loadExtension = false,
  pauseForExtensionSetup = false,
} = {}) {
  const discovered = await findReachableEndpoint();
  let cdpEndpoint = discovered?.endpoint || null;
  let launched = null;
  if (!cdpEndpoint && autoLaunch) {
    launched = await launchChromeForCdp({ initialUrl, loadExtension });
    cdpEndpoint = launched.endpoint;
    console.log(`Launched Chrome for validation: ${launched.chromeBinary}`);
    console.log(`Chrome profile: ${launched.profileDir}`);
  }
  cdpEndpoint = cdpEndpoint || getCdpEndpoint();
  await waitForEndpointReady(cdpEndpoint, 5000);
  const browser = await chromium.connectOverCDP(cdpEndpoint);
  const context = browser.contexts()[0];
  if (!context) {
    await closeCdpBrowser(browser, { keepBrowserOpen: !launched?.child?.pid }).catch(() => {});
    throw new Error('No browser context was available over CDP');
  }
  if (pauseForExtensionSetup) {
    await pauseForExtensionSetupIfNeeded(context, cdpEndpoint);
  }
  return { browser, context, cdpEndpoint, launched };
}

async function scrapeWide({
  autoLaunch = shouldAutoLaunchChrome(),
  requireFreshModelCatalog = false,
  probeShortcuts = shouldProbeShortcuts(),
  prepareCaptureOnly = shouldPrepareCaptureOnly(),
  phase = 'all',
  onlyActionIds = [],
  fixedContractIds = [],
  deferredActivationActionIds = getArgValues('--defer-shortcut-action-id'),
  fixtureOwnership = null,
} = {}) {
  if (probeShortcuts && prepareCaptureOnly) {
    throw new Error('--prepare-capture-only cannot be combined with --probe-shortcuts.');
  }
  if (deferredActivationActionIds.length && (!probeShortcuts || prepareCaptureOnly)) {
    throw new Error(
      '--defer-shortcut-action-id requires --probe-shortcuts and cannot be combined with --prepare-capture-only.',
    );
  }
  const captureOnlyActionIds = prepareCaptureOnly
    ? getProbeOnlyCaptureActionIds(getArgValues('--shortcut-action-id'))
    : [];
  const capturesProbeOnlyStates = probeShortcuts || prepareCaptureOnly;
  const { exports } = await loadDevScrapeWideContract();
  const fixtureActionIds = prepareCaptureOnly ? captureOnlyActionIds : onlyActionIds;
  const fixtureShortcutInventory = fixtureActionIds.length
    ? await buildCurrentShortcutInventory(exports.DUMP_REGISTRY)
    : null;
  const needsTwoTurnFixture = capturesProbeOnlyStates
    ? requiresAuditOwnedTwoTurnFixture({
        onlyActionIds: fixtureActionIds,
        fixedContractIds: prepareCaptureOnly ? [] : fixedContractIds,
        phase,
        shortcuts: fixtureShortcutInventory?.shortcuts || [],
        wideConversationCaptureRequired: true,
      })
    : false;
  await ensureInspectorCapturesRoot();
  const { browser, context, cdpEndpoint, launched } = await connectToAttachedBrowser({
    autoLaunch,
    initialUrl: shouldPauseForExtensionSetup()
      ? 'chrome://extensions'
      : exports.DEV_SCRAPE_WIDE_FIXTURE_URL,
    loadExtension: !shouldPauseForExtensionSetup(),
    pauseForExtensionSetup: shouldPauseForExtensionSetup(),
  });
  const page =
    (fixtureOwnership
      ? context.pages().find((candidate) => candidate.url() === fixtureOwnership.fixtureUrl)
      : null) || (await context.newPage());

  try {
    const invocationStartedAt = new Date().toISOString();
    let runDirectory = null;
    await prepareNewConversationProbeState(page, null, { reportSettle: true });
    if (capturesProbeOnlyStates && !fixtureOwnership) {
      runDirectory = await createUniqueRunDirectory(exports.buildRunFolderName(new Date()));
      if (needsTwoTurnFixture) {
        console.log('Preparing a fresh disposable two-turn fixture before evidence capture.');
        fixtureOwnership = await prepareFreshAuditOwnedFixture(page, { runDirectory });
      }
    }
    const fixtureUrl =
      fixtureOwnership?.fixtureUrl || (await chooseAvailableFixtureUrl(page, exports));
    if (fixtureOwnership) {
      if (page.url() !== fixtureUrl) {
        await page.goto(fixtureUrl, { waitUntil: 'domcontentloaded', timeout: 45000 });
      }
      await waitForFixtureConversationReady(page, 30000, { fixtureUrl });
      await waitForAuditOwnedFixtureContent(page, fixtureUrl);
    }
    const freshCatalogResult = await refreshModelCatalogBeforeValidation(page, context, {
      required: requireFreshModelCatalog && phase !== 'global',
    });
    await injectDevScrapeWideIntoPage(page);

    const pageInfo = await evaluateWideScrapePageInfo(page, { fixtureUrl });
    console.log(`CDP endpoint: ${cdpEndpoint}`);
    if (prepareCaptureOnly) {
      console.log(
        `Fixture: ${fixtureOwnership ? 'fresh audit-owned disposable conversation' : 'configured validation fixture'}`,
      );
    } else {
      console.log(
        `Fixture URL: ${fixtureUrl}${fixtureOwnership ? ` (audit-owned from ${fixtureOwnership.sourceRunFolder})` : fixtureUrl === exports.DEV_SCRAPE_WIDE_FIXTURE_URL ? '' : ' (fallback)'}`,
      );
    }
    console.log(`Require fresh model catalog: ${requireFreshModelCatalog ? 'yes' : 'no'}`);
    console.log(`Probe shortcuts: ${probeShortcuts ? 'yes' : 'no'}`);
    console.log(`Prepare/capture-only: ${prepareCaptureOnly ? 'yes' : 'no'}`);
    console.log(
      `Conversation turns detected: ${pageInfo.turnCount} (assistant=${pageInfo.assistantTurnCount}, user=${pageInfo.userTurnCount})`,
    );

    const scrapeResult = await runWideScrapeWithPlaywright(page, context, {
      fixtureUrl,
      fixtureOwnership,
      freshModelCatalog: freshCatalogResult?.modelCatalog,
      freshModelCatalogRefresh: freshCatalogResult,
      extensionProfileDir: getProfileDir(),
    });
    if (!scrapeResult?.artifacts) {
      throw new Error(scrapeResult?.error || 'Scrape did not return artifacts');
    }
    scrapeResult.startedAt = invocationStartedAt;

    await injectDevScrapeWideIntoPage(page);
    const artifactsToNormalize = scrapeResult.artifacts.filter(
      (artifact) => artifact.status === 'captured' || artifact.status === 'alias',
    );
    const normalizedArtifacts = await normalizeArtifactsInPage(page, artifactsToNormalize);
    const writeResult = await writeScrapeRun({ scrapeResult, normalizedArtifacts, runDirectory });
    let liveProbeReport = null;
    if (capturesProbeOnlyStates) {
      try {
        liveProbeReport = await runLiveShortcutActivationProbes(page, context, {
          fixtureUrl,
          fixtureOwnership,
          extensionProfileDir: getProfileDir(),
          extensionDir: getExtensionDir(),
          runFolderPath: writeResult.folderPath,
          phase,
          onlyActionIds: prepareCaptureOnly ? captureOnlyActionIds : onlyActionIds,
          fixedContractIds: prepareCaptureOnly ? [] : fixedContractIds,
          deferredActivationActionIds,
          collectTargetArtifacts: true,
          prepareCaptureOnly,
          includeFixedContracts: !prepareCaptureOnly,
        });
      } catch (error) {
        liveProbeReport = {
          schemaVersion: 1,
          mode: prepareCaptureOnly ? 'prepare-capture-only' : 'shortcut-activation',
          activationStatus: prepareCaptureOnly ? 'not-live-probed' : 'probed',
          generatedAt: new Date().toISOString(),
          fixtureUrl,
          phase,
          runStatus: 'failed',
          rows: [],
          summary: {
            runStatus: 'failed',
            total: 0,
            executable: 0,
            passed: 0,
            failed: 0,
            skipped: 0,
            environmentFailed: 1,
            manual: 0,
            notApplicable: 0,
            notLiveProbed: 0,
          },
          storageRecovery: buildStorageRecoveryReport({
            status: 'failed',
            reason: error?.message || String(error) || 'Live probe execution failed.',
          }),
        };
        console.error(
          prepareCaptureOnly
            ? 'Prepared-state capture pass failed; preserving local partial evidence.'
            : `Live shortcut probes failed; preserving partial evidence: ${error?.message || error}`,
        );
      }
      const { supplementalArtifacts = [], ...persistedLiveProbeReport } = liveProbeReport;
      if (supplementalArtifacts.length) {
        const { appendSupplementalProbeArtifacts } = await import('./lib/devscrape-wide-core.mjs');
        await injectDevScrapeWideIntoPage(page);
        const normalizedSupplementalArtifacts = await normalizeArtifactsInPage(
          page,
          supplementalArtifacts.filter((artifact) => artifact.status === 'captured'),
        );
        Object.assign(
          writeResult,
          await appendSupplementalProbeArtifacts({
            runFolderPath: writeResult.folderPath,
            supplementalArtifacts,
            normalizedArtifacts: normalizedSupplementalArtifacts,
          }),
        );
      }
      liveProbeReport = persistedLiveProbeReport;
      const liveProbePath = await writeLiveProbeReport(writeResult.folderPath, liveProbeReport);
      if (prepareCaptureOnly) {
        const preparedStateCounts = {
          captured: supplementalArtifacts.filter((artifact) => artifact.status === 'captured')
            .length,
          failed: supplementalArtifacts.filter((artifact) => artifact.status === 'failed').length,
          deferred: supplementalArtifacts.filter((artifact) => artifact.status === 'deferred')
            .length,
        };
        console.log(
          `Prepared-state captures: ${preparedStateCounts.captured} captured, ${preparedStateCounts.failed} failed, ${preparedStateCounts.deferred} deferred; shortcut activations were not dispatched.`,
        );
      } else {
        console.log(
          `Live shortcut probes: ${liveProbeReport.summary.passed} passed, ${liveProbeReport.summary.failed} failed, ${liveProbeReport.summary.environmentFailed} environment-failed, ${liveProbeReport.summary.notLiveProbed} not live-probed.`,
        );
      }
      console.log(`Live probe report: ${liveProbePath}`);
    }
    const summary = exports.summarizeScrapeWriteResult(writeResult);

    console.log(summary);
    console.log(`Run folder: ${writeResult.folderPath}`);
    console.log(`Capture root: ${getInspectorCapturesRoot()}`);
    return { ...writeResult, liveProbeReport };
  } finally {
    await page.close().catch(() => {});
    await closeCdpBrowser(browser, { keepBrowserOpen: !launched?.child?.pid }).catch(() => {});
    if (launched?.child?.pid) {
      try {
        launched.child.kill();
      } catch {}
    }
  }
}

async function checkWide() {
  const folderName = getArgValue('--folder', null);
  return checkWideForFolder(folderName);
}

function openLocalFile(filePath) {
  if (process.platform === 'win32') {
    const child = spawn('cmd', ['/c', 'start', '', filePath], {
      detached: true,
      stdio: 'ignore',
    });
    child.unref();
    return;
  }
  if (process.platform === 'darwin') {
    const child = spawn('open', [filePath], { detached: true, stdio: 'ignore' });
    child.unref();
    return;
  }
  const child = spawn('xdg-open', [filePath], { detached: true, stdio: 'ignore' });
  child.unref();
}

async function validateWide() {
  const parentInvocationId = getArgValue('--current-page-parent-invocation-id', null);
  if (
    parentInvocationId &&
    !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      parentInvocationId,
    )
  ) {
    throw new Error('Invalid current-page parent invocation ID.');
  }
  const writeResult = await scrapeWide({
    autoLaunch: shouldAutoLaunchChrome(),
    probeShortcuts: shouldProbeShortcuts(),
    prepareCaptureOnly: shouldPrepareCaptureOnly(),
    onlyActionIds: getArgValues('--shortcut-action-id'),
    fixedContractIds: getArgValues('--fixed-contract-id'),
    deferredActivationActionIds: getArgValues('--defer-shortcut-action-id'),
  });
  const { reportFiles } = await checkWideForFolder(
    writeResult.folderName,
    parentInvocationId
      ? (report, files) => {
          console.log(
            currentPageCaptureResultPrefix +
              JSON.stringify({
                schemaVersion: 1,
                parentInvocationId,
                runFolder: path.resolve(report.folderPath),
                reportPath: path.resolve(files.jsonPath),
              }),
          );
        }
      : undefined,
  );
  if (!hasFlag('--no-open-report')) openLocalFile(reportFiles.htmlPath);
  return { folderName: writeResult.folderName, reportFiles };
}

function getAuditFilters() {
  const modelProfile = getArgValue('--model-profile', '');
  if (modelProfile && !['legacy', 'latest'].includes(modelProfile)) {
    throw new Error(`Unknown model profile "${modelProfile}". Use legacy or latest.`);
  }
  const modelSlotText = getArgValue('--model-slot', null);
  const modelSlot = modelSlotText === null ? null : Number.parseInt(modelSlotText, 10);
  if (modelSlotText !== null && (!Number.isInteger(modelSlot) || modelSlot < 0 || modelSlot > 14)) {
    throw new Error(
      `Invalid --model-slot "${modelSlotText}". Use a zero-based slot from 0 through 14.`,
    );
  }
  return {
    onlyActionIds: getAuditActionIds(),
    fixedContractIds: getArgValues('--fixed-contract-id'),
    modelProfile,
    modelSlot,
    modelActionId: getArgValue('--model-action-id', ''),
  };
}

async function writeAuditArtifactsForRun({
  folderName,
  folderPath,
  liveProbeReport = null,
  phase,
  runMode = 'live',
  filters,
} = {}) {
  const { exports } = await loadDevScrapeWideContract();
  const scrapeStateRegistry = [
    ...(exports.DUMP_REGISTRY || []),
    ...(exports.DEFERRED_ARTIFACTS || []),
  ];
  const inventory = await buildCurrentShortcutInventory(scrapeStateRegistry);
  const recoveryReport =
    liveProbeReport?.storageRecovery ||
    buildStorageRecoveryReport({
      status: 'not-needed',
      reason: 'No validation-only shortcut assignments were written.',
    });
  const auditReport = buildShortcutAuditReport({
    inventory,
    liveProbeReport,
    phase,
    runMode,
    runFolderName: folderName,
    runFolderPath: folderPath,
    recoveryStatus: recoveryReport.status,
    ...filters,
  });
  const artifactResult = await writeShortcutAuditArtifacts(folderPath, auditReport, recoveryReport);
  const checkReport = await buildCheckReport({ folderName });
  checkReport.auditArtifacts = Object.fromEntries(
    Object.entries(artifactResult.paths)
      .filter(([key]) => key.endsWith('Path'))
      .map(([key, value]) => [key, value]),
  );
  checkReport.storageRecovery = recoveryReport;
  checkReport.auditPhase = phase;
  checkReport.inventoryOnly = false;
  checkReport.auditReportSchemaVersion = artifactResult.report.schemaVersion;
  const checkReportFiles = await writeCheckReportFiles(checkReport);
  return {
    inventory,
    auditReport: artifactResult.report,
    recoveryReport,
    checkReport,
    checkReportFiles,
    artifactPaths: artifactResult.paths,
  };
}

async function auditShortcuts() {
  if (hasFlag('--inspect-targets')) {
    validateInspectionArgs(args);
    const filters = getAuditFilters();
    const inventory = await buildCurrentShortcutInventory([]);
    const actionIds = filters.onlyActionIds.length
      ? filters.onlyActionIds
      : inventory.shortcuts.map((row) => row.actionId);
    const endpoint = getCdpEndpoint();
    const browser = await chromium.connectOverCDP(endpoint);
    try {
      const context = browser.contexts()[0];
      const pages =
        context?.pages().filter((page) => {
          try {
            return (
              new URL(page.url()).hostname === 'chatgpt.com' &&
              (!hasFlag('--page-url') || page.url() === getArgValue('--page-url'))
            );
          } catch {
            return false;
          }
        }) || [];
      if (pages.length !== 1)
        throw new Error(
          'Inspection requires one existing ChatGPT page; use --page-url to select it. No page was opened.',
        );
      const targetInspection = await inspectInstalledShortcutTargets(context, pages[0], actionIds);
      const result = await writeInventoryOnlyShortcutAuditRun({ ...filters, targetInspection });
      console.log(`Read-only target inspection: ${result.artifactPaths.jsonPath}`);
      console.log(`HTML report: ${result.checkReportFiles.htmlPath}`);
      console.log(JSON.stringify(targetInspection, null, 2));
      process.exitCode = inspectionExitCode(targetInspection.rows);
      return result;
    } finally {
      await closeCdpBrowser(browser);
    }
  }
  if (hasFlag('--provision-fixtures') && !hasFlag('--fast')) {
    throw new Error('--provision-fixtures requires --fast');
  }
  if (hasFlag('--fixture-id') && !hasFlag('--fast')) {
    throw new Error(
      '--fixture-id requires --fast; prepared fixtures must not enter the wide setup path',
    );
  }
  if (hasFlag('--fast')) {
    const { runFastLive } = await import('./lib/shortcut-fast-cases.mjs');
    return runFastLive(args);
  }
  const phase = getAuditPhase();
  const filters = getAuditFilters();
  const inventoryOnly = hasFlag('--inventory-only');
  if (inventoryOnly) {
    const result = await writeInventoryOnlyShortcutAuditRun({ phase, ...filters });
    console.log(`Shortcut audit inventory-only run: ${result.folderName}`);
    console.log(`Audit JSON: ${result.artifactPaths.jsonPath}`);
    console.log(`Audit CSV: ${result.artifactPaths.csvPath}`);
    console.log(`Repair backlog: ${result.artifactPaths.backlogPath}`);
    console.log(`Recovery report: ${result.artifactPaths.recoveryPath}`);
    console.log(`HTML report: ${result.checkReportFiles.htmlPath}`);
    if (hasFlag('--open-report') && !hasFlag('--no-open-report')) {
      openLocalFile(result.checkReportFiles.htmlPath);
    }
    const decision = evaluateShortcutAuditExit(result.auditReport, result.recoveryReport, {
      inventoryOnly: true,
    });
    if (!decision.ok) throw new Error(`Shortcut audit failed: ${decision.reasons.join('; ')}`);
    return result;
  }

  const fixtureSourceRun = getArgValue('--audit-owned-fixture-from-run', '');
  const fixtureOwnership = fixtureSourceRun
    ? await loadAuditOwnedFixtureFromRun(fixtureSourceRun)
    : null;

  let scrapeResult = null;
  try {
    scrapeResult = await scrapeWide({
      autoLaunch: shouldAutoLaunchChrome(),
      requireFreshModelCatalog: true,
      probeShortcuts: true,
      phase,
      onlyActionIds: filters.onlyActionIds,
      fixedContractIds: filters.fixedContractIds,
      fixtureOwnership,
    });
    const result = await writeAuditArtifactsForRun({
      folderName: scrapeResult.folderName,
      folderPath: scrapeResult.folderPath,
      liveProbeReport: scrapeResult.liveProbeReport,
      phase,
      filters,
    });
    console.log(`Shortcut audit run: ${scrapeResult.folderName}`);
    console.log(`Audit JSON: ${result.artifactPaths.jsonPath}`);
    console.log(`Audit CSV: ${result.artifactPaths.csvPath}`);
    console.log(`Repair backlog: ${result.artifactPaths.backlogPath}`);
    console.log(`Recovery report: ${result.artifactPaths.recoveryPath}`);
    console.log(`HTML report: ${result.checkReportFiles.htmlPath}`);
    if (!hasFlag('--no-open-report')) openLocalFile(result.checkReportFiles.htmlPath);
    const decision = evaluateShortcutAuditExit(result.auditReport, result.recoveryReport);
    const artifactFailures =
      (result.checkReport.missingArtifacts || []).length +
      (result.checkReport.missingExpectedFiles || []).length;
    if (artifactFailures)
      decision.reasons.push(`${artifactFailures} required scrape artifact failure(s)`);
    if (artifactFailures) decision.ok = false;
    if (!decision.ok) throw new Error(`Shortcut audit failed: ${decision.reasons.join('; ')}`);
    return result;
  } catch (error) {
    const reason =
      error?.message || String(error) || 'Shortcut audit failed before artifacts were finalized.';
    if (scrapeResult?.folderName && scrapeResult?.folderPath) {
      try {
        const result = await writeAuditArtifactsForRun({
          folderName: scrapeResult.folderName,
          folderPath: scrapeResult.folderPath,
          liveProbeReport: scrapeResult.liveProbeReport || {
            schemaVersion: 1,
            generatedAt: new Date().toISOString(),
            fixtureUrl: '',
            phase,
            runStatus: 'failed',
            rows: [],
            summary: {
              runStatus: 'failed',
              total: 0,
              executable: 0,
              passed: 0,
              failed: 0,
              skipped: 0,
              environmentFailed: 1,
              manual: 0,
              notApplicable: 0,
              notLiveProbed: 0,
            },
            storageRecovery: buildStorageRecoveryReport({
              status: 'failed',
              reason,
            }),
          },
          phase,
          runMode: 'environment-fail',
          filters,
        });
        console.error(
          `Shortcut audit retained partial evidence in ${result.artifactPaths.jsonPath}`,
        );
      } catch (artifactError) {
        console.error(
          `Could not finalize partial shortcut audit artifacts: ${artifactError?.message || artifactError}`,
        );
      }
    } else {
      try {
        const fallback = await writeInventoryOnlyShortcutAuditRun({
          phase,
          runMode: 'environment-fail',
          reason,
          ...filters,
        });
        console.error(`Shortcut audit fallback evidence: ${fallback.artifactPaths.jsonPath}`);
      } catch (fallbackError) {
        console.error(
          `Could not write fallback shortcut audit artifacts: ${fallbackError?.message || fallbackError}`,
        );
      }
    }
    throw error;
  }
}

async function probeShortcutsOnly() {
  const { exports } = await loadDevScrapeWideContract();
  const onlyActionIds = getArgValues('--shortcut-action-id');
  const { browser, context, cdpEndpoint, launched } = await connectToAttachedBrowser({
    autoLaunch: shouldAutoLaunchChrome(),
    initialUrl: exports.DEV_SCRAPE_WIDE_FIXTURE_URL,
    loadExtension: false,
  });
  const page = await context.newPage();
  try {
    await prepareNewConversationProbeState(page, null, { reportSettle: true });
    await refreshModelCatalogBeforeValidation(page, context);
    const fixtureUrl = await chooseAvailableFixtureUrl(page, exports);
    const liveProbeReport = await runLiveShortcutActivationProbes(page, context, {
      fixtureUrl,
      extensionProfileDir: getProfileDir(),
      includeFixedContracts: false,
      onlyActionIds,
      deferredActivationActionIds: getArgValues('--defer-shortcut-action-id'),
    });
    console.log(
      `Live shortcut probes: ${liveProbeReport.summary.passed} passed, ${liveProbeReport.summary.failed} failed, ${liveProbeReport.summary.skipped} skipped, ${liveProbeReport.summary.environmentFailed} environment-failed.`,
    );
    for (const row of liveProbeReport.rows.filter((item) =>
      ['fail', 'skipped', 'environment-fail'].includes(item.status),
    )) {
      const studyMetrics =
        row.actionId === 'shortcutKeyStudy'
          ? `; proofObserved=${row.semantic?.observed || 'unavailable'}; selectedControls=${row.afterSnapshot?.selectedStudyControlCount ?? 'unavailable'}; footerControls=${row.afterSnapshot?.selectedStudyFooterControlCount ?? 'unavailable'}; pillNodes=${row.afterSnapshot?.inlineSelectionPillCount ?? 'unavailable'}; studyIconUses=${row.afterSnapshot?.studyIconUseCount ?? 'unavailable'}; globalPillNodes=${row.afterSnapshot?.globalStudyPillCount ?? 'unavailable'}; globalStudyIconUses=${row.afterSnapshot?.globalStudyIconUseCount ?? 'unavailable'}; iconAncestors=${JSON.stringify(row.afterSnapshot?.studyIconAncestorPaths || []).slice(0, 520)}; composerHasText=${row.afterSnapshot?.composerHasText ?? 'unavailable'}`
          : '';
      const composerSearchCounts =
        row.actionId === 'shortcutKeyDeepResearch'
          ? `; targetGroups=${row.studyTargetPresence?.matchedGroups ?? 'unavailable'}/${row.studyTargetPresence?.requiredGroups ?? 'unavailable'}; openPlusButtons=${row.studyTargetPresence?.openPlusButtonCount ?? 'unavailable'}; deepResearchRows=${row.studyTargetPresence?.deepResearchRowCount ?? 'unavailable'}; deepResearchIcons=${row.studyTargetPresence?.deepResearchIconCount ?? 'unavailable'}; visibleListItems=${row.studyTargetPresence?.visibleListNavigationButtonCount ?? 'unavailable'}`
          : '';
      const activationObservation = [
        'shortcutKeyNewConversation',
        'shortcutKeyToggleCodeboxWrap',
        'shortcutKeyClickStopButton',
      ].includes(row.actionId)
        ? `; observed=${String(row.semantic?.observed || 'unavailable').slice(0, 420)}`
        : '';
      const keydown = row.routingProof?.keydown;
      const keydownObservation = keydown
        ? `; keydown=${keydown.code || 'unknown'} ctrl=${keydown.ctrlKey === true} alt=${keydown.altKey === true} shift=${keydown.shiftKey === true} trusted=${keydown.isTrusted === true} prevented=${keydown.defaultPrevented === true}`
        : '';
      const dispatchDiagnostics = row.routingProof?.dispatchDiagnostics;
      const dispatchDiagnosticSummary = dispatchDiagnostics
        ? `; dispatchRuntime=${JSON.stringify(dispatchDiagnostics)}`
        : '';
      console.log(
        `${row.status.toUpperCase()}: ${row.actionId} (${row.dispatchCode || row.defaultCode || 'none'}) - ${row.reason} [route=${row.routingProof?.status || 'not-observed'}; clickObserved=${row.routingProof?.clickObserved === true}; keydownObserved=${row.routingProof?.keydownObserved === true}; keydownPrevented=${row.routingProof?.keydownDefaultPrevented === true}; proof=${row.semantic?.proofMethod || 'none'}; stage=${row.failureStage || 'none'}${studyMetrics}${composerSearchCounts}${activationObservation}${keydownObservation}${dispatchDiagnosticSummary}]`,
      );
    }
    console.log(`CDP endpoint: ${cdpEndpoint}`);
    return liveProbeReport;
  } finally {
    await page.close().catch(() => {});
    await closeCdpBrowser(browser, { keepBrowserOpen: !launched?.child?.pid }).catch(() => {});
    if (launched?.child?.pid) {
      try {
        launched.child.kill();
      } catch {}
    }
  }
}

async function checkWideForFolder(folderName, onReportWritten) {
  const { exports } = await loadDevScrapeWideContract();
  const report = await buildCheckReport({ folderName });
  const reportFiles = await writeCheckReportFiles(report);
  const summary = exports.summarizeCheckResult(report);

  console.log(summary);
  console.log(`Run folder: ${report.folderPath}`);
  console.log(`JSON report: ${reportFiles.jsonPath}`);
  console.log(`HTML report: ${reportFiles.htmlPath}`);
  onReportWritten?.(report, reportFiles);
  if (Array.isArray(report.inventoryIssues) && report.inventoryIssues.length > 0) {
    throw new Error(
      `Shortcut metadata guard failed with ${report.inventoryIssues.length} issue(s). See ${reportFiles.htmlPath}`,
    );
  }
  return { report, reportFiles };
}

async function auditSelectors() {
  const inventory = await buildSourceSelectorInventory(getRepoRoot());
  const { browser, context, launched } = await connectToAttachedBrowser({
    autoLaunch: shouldAutoLaunchChrome(),
    initialUrl: 'https://chatgpt.com/',
  });
  let page;
  try {
    const conversation = context
      .pages()
      .find((candidate) => /^https:\/\/chatgpt\.com\/c\/[^/?]+/.test(candidate.url()));
    const fixtureUrl =
      conversation?.url() ||
      (await loadDevScrapeWideContract()).exports.DEV_SCRAPE_WIDE_FIXTURE_URL;
    page = await context.newPage();
    await page.goto(fixtureUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page
      .locator('form[data-chatgpt-composer], form[data-type="unified-composer"]')
      .first()
      .waitFor({ state: 'visible', timeout: 15000 });
    const report = await runSourceSelectorAudit(page, inventory);
    const files = await writeSourceSelectorReport(report, getInspectorCapturesRoot());
    console.log(`Source selectors: ${JSON.stringify(report.summary)}`);
    console.log(`JSON report: ${files.jsonPath}`);
    console.log(`HTML report: ${files.htmlPath}`);
    if (!hasFlag('--no-open-report')) openLocalFile(files.htmlPath);
    if (report.sourceErrors.length || report.summary.invalid) process.exitCode = 1;
  } finally {
    if (page) await page.close().catch(() => {});
    await closeCdpBrowser(browser, { keepBrowserOpen: !launched?.child?.pid }).catch(() => {});
    if (launched?.child?.pid) {
      try {
        launched.child.kill();
      } catch {}
    }
  }
}

async function main() {
  const action = getAction();
  if (hasFlag('--help') || hasFlag('-h')) {
    printUsage();
    return;
  }

  if (shouldPrepareCaptureOnly() && !['scrape-wide', 'validate-wide'].includes(action)) {
    throw new Error('--prepare-capture-only is supported with scrape-wide or validate-wide.');
  }
  const deferredActivationActionIds = getArgValues('--defer-shortcut-action-id');
  if (
    deferredActivationActionIds.length &&
    !(action === 'probe-shortcuts' || (action === 'validate-wide' && shouldProbeShortcuts()))
  ) {
    throw new Error(
      '--defer-shortcut-action-id requires an activation-enabled probe-shortcuts or validate-wide run.',
    );
  }
  if (deferredActivationActionIds.length && shouldPrepareCaptureOnly()) {
    throw new Error('--defer-shortcut-action-id cannot be combined with --prepare-capture-only.');
  }

  if (action === 'setup-login') {
    await launchSetupLogin();
    return;
  }

  if (action === 'scrape-wide') {
    await scrapeWide({ prepareCaptureOnly: shouldPrepareCaptureOnly() });
    return;
  }

  if (action === 'check-wide') {
    await checkWide();
    return;
  }

  if (action === 'validate-wide') {
    await validateWide();
    return;
  }

  if (action === 'audit-shortcuts') {
    await auditShortcuts();
    return;
  }

  if (action === 'audit-selectors') {
    await auditSelectors();
    return;
  }

  if (action === 'probe-shortcuts') {
    await probeShortcutsOnly();
    return;
  }

  throw new Error(`Unknown action "${action}"`);
}

async function flushProcessOutput() {
  await Promise.all(
    [process.stdout, process.stderr].map(
      (stream) => new Promise((resolve) => stream.write('', resolve)),
    ),
  );
}

main()
  .catch((error) => {
    console.error(`[DevScrapeWide Playwright] ${error?.message || error}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    await flushProcessOutput().catch(() => {});
    process.exit(process.exitCode || 0);
  });
