import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

import { waitForFixtureConversationReady } from './devscrape-wide-core.mjs';

const FIXTURE_URL = 'https://chatgpt.com/c/readiness-fixture';

class FakeHTMLElement {
  constructor(style = {}) {
    this.style = {
      display: 'block',
      visibility: 'visible',
      pointerEvents: 'auto',
      ...style,
    };
  }

  getBoundingClientRect() {
    return { width: 400, height: 40 };
  }
}

function makeReadinessPage({
  url = FIXTURE_URL,
  readyState = 'complete',
  hasMain = true,
  composerStyle = {},
} = {}) {
  const waitOptions = [];
  const composer = new FakeHTMLElement(composerStyle);
  const environment = {
    HTMLElement: FakeHTMLElement,
    getComputedStyle: (element) => element.style,
    window: { location: { href: url } },
    document: {
      readyState,
      querySelector: (selector) => (selector === 'main' && hasMain ? {} : null),
      querySelectorAll: () => [composer],
    },
  };

  return {
    waitOptions,
    async waitForFunction(predicate, argument, options) {
      waitOptions.push(options);
      const deadline = Date.now() + options.timeout;
      while (true) {
        const ready = runInNewContext(`(${predicate.toString()})(__argument)`, {
          ...environment,
          __argument: argument,
        });
        if (ready) return;

        const remaining = deadline - Date.now();
        if (remaining <= 0) {
          throw new Error(`Timeout ${options.timeout}ms exceeded while waiting for readiness`);
        }
        await new Promise((resolve) => setTimeout(resolve, Math.min(remaining, 1)));
      }
    },
  };
}

test('fixture readiness accepts the matching page after its main and visible composer render', async () => {
  const page = makeReadinessPage();

  await waitForFixtureConversationReady(page, 100, { fixtureUrl: FIXTURE_URL });

  assert.deepEqual(page.waitOptions, [{ timeout: 100 }]);
});

test('fixture readiness times out when the composer is unavailable', async () => {
  const page = makeReadinessPage({ composerStyle: { display: 'none' } });

  await assert.rejects(
    waitForFixtureConversationReady(page, 25, { fixtureUrl: FIXTURE_URL }),
    /Timeout 25ms exceeded while waiting for readiness/,
  );

  assert.deepEqual(page.waitOptions, [{ timeout: 25 }]);
});

test('GPT conversation preparation uses bounded semantic readiness and retains its GPT check', async () => {
  const source = await readFile(new URL('./devscrape-wide-core.mjs', import.meta.url), 'utf8');
  const start = source.indexOf('async function prepareGptConversationProbeState(');
  const end = source.indexOf('\nasync function installLiveProbeObserver(', start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const preparation = source.slice(start, end);

  assert.match(preparation, /await waitBeforeBrowserRequest\(\);/);
  assert.match(
    preparation,
    /await page\.goto\(fixtureUrl,\s*\{ waitUntil: 'domcontentloaded', timeout: 45000 \}\);/,
  );
  assert.match(
    preparation,
    /await waitForFixtureConversationReady\(page, 15000, \{ fixtureUrl \}\);/,
  );
  assert.match(
    preparation,
    /Boolean\(document\.querySelector\('#page-header'\) \|\| document\.querySelector\('main'\)\)/,
  );
  assert.doesNotMatch(preparation, /networkidle|waitForTimeout/);
});

test('fresh audit fixture verifies Chat mode and blank composer before sending prompts', async () => {
  const source = await readFile(new URL('./devscrape-wide-core.mjs', import.meta.url), 'utf8');
  const start = source.indexOf('async function createAuditOwnedFixtureConversation(');
  const end = source.indexOf('\nexport async function prepareFreshAuditOwnedFixture(', start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const preparation = source.slice(start, end);
  const modeCheck = preparation.indexOf('ensureChatModeForComposerToolProbe(page)');
  const promptLoop = preparation.indexOf('for (let index = 0; index < prompts.length; index += 1)');

  assert.ok(modeCheck >= 0 && promptLoop > modeCheck);
  assert.match(preparation, /composerMode\.chatPressed !== true/);
  assert.match(preparation, /composerMode\.workPressed !== false/);
  assert.match(preparation, /Chat mode selection changed the blank audit chat/);
  assert.match(preparation, /checkpoint\.fixtureComposerMode = \{[\s\S]*?mode: 'chat'/);
  assert.match(
    preparation,
    /index === 0 \? CODEBOX_RESPONSE_TIMEOUT_MS : AUDIT_FIXTURE_WEB_RESPONSE_TIMEOUT_MS/,
  );
  assert.match(preparation, /checkpoint\.currentCase\.responseTimeoutMs = responseTimeoutMs/);
  assert.match(preparation, /timeoutMs: responseTimeoutMs/);

  const waitStart = source.indexOf('async function waitForAssistantResponseCompletion(');
  const waitEnd = source.indexOf(
    '\nasync function createAuditOwnedFixtureConversation(',
    waitStart,
  );
  assert.notEqual(waitStart, -1);
  assert.notEqual(waitEnd, -1);
  const responseWait = source.slice(waitStart, waitEnd);
  assert.match(responseWait, /timeoutMs = 60000/);
  assert.match(responseWait, /\{ timeout: timeoutMs \}/);
  assert.match(responseWait, /returnDiagnostics \? diagnostic : completionPredicateSatisfied/);
  assert.match(responseWait, /assistantTextLength: latestText\.length/);
  assert.match(responseWait, /composerButtons: visibleButtonSummary\(visibleComposer\)/);
  assert.match(responseWait, /assistantActionButtons: visibleButtonSummary\(responseTurn\)/);
  assert.match(
    responseWait,
    /const assistantBusy = latest\?\.getAttribute\('aria-busy'\) === 'true'/,
  );
  assert.match(responseWait, /assistantAriaBusy: assistantBusy/);
  assert.match(responseWait, /responseActionControlsReady,/);
  assert.match(responseWait, /responseActionControlsReady = Array\.from\([\s\S]*?\)\.some\(/);
  assert.match(
    responseWait,
    /!assistantBusy &&\s*!stopVisible &&\s*\(sendReady \|\| responseCompleteControlVisible \|\| responseActionControlsReady\)/,
  );
  assert.match(responseWait, /stopVisible,/);
  assert.match(responseWait, /sendReady,/);
  assert.doesNotMatch(responseWait, /assistantText:\s*latestRawText/);
  assert.match(preparation, /responseWaitDiagnostics = error\?\.responseWaitDiagnostics/);
  assert.match(preparation, /phase = 'response-timeout'/);
});
