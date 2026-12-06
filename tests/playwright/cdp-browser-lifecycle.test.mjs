import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { closeCdpBrowser } from './lib/cdp-browser-lifecycle.mjs';

function fakeCdpBrowser() {
  const calls = { disconnect: 0, browserClose: 0 };
  const browser = {
    _connection: {
      close() {
        calls.disconnect += 1;
      },
    },
    async close() {
      calls.browserClose += 1;
    },
  };
  return { browser, calls };
}

test('attached CDP browser cleanup disconnects Playwright without closing Chrome', async () => {
  const { browser, calls } = fakeCdpBrowser();
  await closeCdpBrowser(browser);
  assert.deepEqual(calls, { disconnect: 1, browserClose: 0 });
});

test('owned CDP browser cleanup may close the browser process', async () => {
  const { browser, calls } = fakeCdpBrowser();
  await closeCdpBrowser(browser, { keepBrowserOpen: false });
  assert.deepEqual(calls, { disconnect: 0, browserClose: 1 });
});

test('attached browser cleanup fails closed when safe disconnect is unavailable', async () => {
  let browserCloseCalls = 0;
  const browser = {
    async close() {
      browserCloseCalls += 1;
    },
  };
  await assert.rejects(closeCdpBrowser(browser), /Cannot safely disconnect/);
  assert.equal(browserCloseCalls, 0);
});

test('DevScrape routes attached-browser cleanup through the safe CDP helper', async () => {
  const source = await readFile(new URL('./devscrape-wide.mjs', import.meta.url), 'utf8');
  assert.match(source, /closeCdpBrowser/);
  assert.doesNotMatch(source, /browser\.close\s*\(/);
});
