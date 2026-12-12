import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

import { chromium } from 'playwright';
import {
  captureLiveProbeSemanticSnapshot,
  waitForLiveProbeTargetPresence,
} from './devscrape-wide-core.mjs';

test('Search setup proves rendered opener visibility independently of sidebar aria-expanded', async () => {
  const source = await readFile(new URL('./devscrape-wide-core.mjs', import.meta.url), 'utf8');
  const constants = source.slice(
    source.indexOf('const SEARCH_CONVERSATION_BUTTON_SELECTORS ='),
    source.indexOf('const SEARCH_DIALOG_VISIBLE_SELECTOR ='),
  );
  const sidebarState = source.slice(
    source.indexOf('async function setSidebarState('),
    source.indexOf('async function getTurnMetas('),
  );
  const helper = source.slice(
    source.indexOf('async function ensureSearchChatsOpenerVisible('),
    source.indexOf('async function captureSearchChatsDialog('),
  );
  const ensureVisible = vm.runInNewContext(
    `${constants}\n${sidebarState}\n${helper}\nensureSearchChatsOpenerVisible`,
    {
      isChatGptRootPageUrl: () => false,
      waitBeforeBrowserInteraction: async () => {},
    },
  );
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    for (const scenario of ['hidden', 'visible', 'absent']) {
      await page.setContent(`
        <button id="rail-toggle" aria-controls="app-shell-sidebar" aria-expanded="true">Toggle</button>
        ${scenario === 'absent' ? '' : `<button id="search-opener" style="${scenario === 'hidden' ? 'display:none' : ''}"><svg><path d="M9.16211 2.37976" /></svg></button>`}`);
      await page.evaluate(() => {
        window.sidebarClicks = 0;
        document.getElementById('rail-toggle').addEventListener('click', (event) => {
          window.sidebarClicks += 1;
          event.currentTarget.setAttribute('aria-expanded', 'false');
          const search = document.getElementById('search-opener');
          if (search) search.style.display = '';
        });
      });
      if (scenario === 'absent') {
        await assert.rejects(ensureVisible(page), /Could not find a Search Chats opener/);
      } else {
        const opener = await ensureVisible(page);
        assert.equal(await opener.isVisible(), true);
      }
      assert.equal(await page.evaluate(() => window.sidebarClicks), scenario === 'hidden' ? 1 : 0);
    }
    await page.setContent('<main>Collapsed app-shell rail</main>');
    await page.evaluate(() => {
      window.sidebarKeyPresses = 0;
      document.addEventListener('keydown', (event) => {
        if (event.ctrlKey && event.shiftKey && event.code === 'KeyS') {
          window.sidebarKeyPresses += 1;
          document.body.insertAdjacentHTML(
            'beforeend',
            '<button aria-controls="app-shell-sidebar" aria-expanded="true">Toggle</button><button id="search-opener"><svg><use href="#codex-icon-magnifying-glass-lg-light-16"></use></svg></button>',
          );
        }
      });
    });
    const keyboardOpened = await ensureVisible(page);
    assert.equal(await keyboardOpened.isVisible(), true);
    assert.equal(await page.evaluate(() => window.sidebarKeyPresses), 1);
  } finally {
    await browser.close();
  }
});

test('app-shell sidebar setup opens through Home peek and trusts rendered sidebar state', async () => {
  const source = await readFile(new URL('./devscrape-wide-core.mjs', import.meta.url), 'utf8');
  const sidebarState = source.slice(
    source.indexOf('async function setSidebarState('),
    source.indexOf('async function getTurnMetas('),
  );
  const setSidebar = vm.runInNewContext(`${sidebarState}\nsetSidebarState`, {
    isChatGptRootPageUrl: () => false,
    waitBeforeBrowserInteraction: async () => {},
  });
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.setContent(`
      <div data-app-shell-frame="true" data-app-shell-sidebar-open="false"></div>
      <button id="home" data-sidebar-destination="builtin:home" data-slate-sidebar-peek-area="home" aria-current="page">Home</button>
      <aside id="app-shell-sidebar" style="display:none"></aside>
      <div id="header"></div>
    `);
    await page.evaluate(() => {
      window.sidebarClicks = [];
      window.togglePointerDowns = 0;
      const frame = document.querySelector('[data-app-shell-frame="true"]');
      const home = document.getElementById('home');
      home.addEventListener('click', () => {
        window.sidebarClicks.push('home');
        let toggle = document.querySelector('button[aria-label="Toggle sidebar"]');
        if (!toggle) {
          toggle = document.createElement('button');
          toggle.setAttribute('aria-label', 'Toggle sidebar');
          toggle.setAttribute('aria-controls', 'app-shell-sidebar');
          toggle.setAttribute('aria-expanded', 'true');
          toggle.textContent = 'Toggle sidebar';
          toggle.addEventListener('pointerdown', () => {
            window.togglePointerDowns += 1;
          });
          toggle.addEventListener('click', () => {
            window.sidebarClicks.push('toggle');
            const expanded = frame.getAttribute('data-app-shell-sidebar-open') === 'true';
            frame.setAttribute('data-app-shell-sidebar-open', String(!expanded));
            toggle.setAttribute('aria-expanded', String(expanded));
            toggle.style.display = expanded ? 'none' : '';
          });
          document.getElementById('header').append(toggle);
        } else {
          toggle.style.display = '';
        }
      });
    });

    await setSidebar(page, 'expanded');
    assert.deepEqual(await page.evaluate(() => window.sidebarClicks), ['home', 'toggle']);
    assert.equal(await page.evaluate(() => window.togglePointerDowns), 0);
    assert.equal(
      await page
        .locator('[data-app-shell-frame="true"]')
        .getAttribute('data-app-shell-sidebar-open'),
      'true',
    );

    await setSidebar(page, 'collapsed');
    assert.deepEqual(await page.evaluate(() => window.sidebarClicks), ['home', 'toggle', 'toggle']);
    assert.equal(await page.evaluate(() => window.togglePointerDowns), 1);
    assert.equal(
      await page
        .locator('[data-app-shell-frame="true"]')
        .getAttribute('data-app-shell-sidebar-open'),
      'false',
    );
    assert.equal(
      await page.locator('button[aria-label="Toggle sidebar"]').getAttribute('aria-expanded'),
      'true',
    );

    await setSidebar(page, 'expanded');
    assert.deepEqual(await page.evaluate(() => window.sidebarClicks), [
      'home',
      'toggle',
      'toggle',
      'home',
      'toggle',
    ]);
    assert.equal(await page.evaluate(() => window.togglePointerDowns), 1);
    assert.equal(
      await page
        .locator('[data-app-shell-frame="true"]')
        .getAttribute('data-app-shell-sidebar-open'),
      'true',
    );
  } finally {
    await browser.close();
  }
});

test('native send/stop helpers parse selectors and click only visible enabled composer glyphs', async () => {
  const source = await readFile(new URL('./devscrape-wide-core.mjs', import.meta.url), 'utf8');
  const constants = source.slice(
    source.indexOf('const NATIVE_COMPOSER_FORM_SELECTOR ='),
    source.indexOf('const USER_MESSAGE_SELECTORS ='),
  );
  const helpers = source.slice(
    source.indexOf('async function waitForEnabledButton('),
    source.indexOf('export async function prepareComposerDraftMessageProbeState('),
  );
  const runtime = vm.runInNewContext(
    `${constants}\n${helpers}\n({ SEND_BUTTON_SELECTORS, STOP_BUTTON_SELECTORS, waitForEnabledButton, clickEnabledButton })`,
    { waitBeforeBrowserInteraction: async () => {} },
  );
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    const buttons = (prefix, disabled = '') => `
      <button id="${prefix}-send" type="submit" ${disabled}><svg><path d="M9.33467 16.6663" /></svg></button>
      <button id="${prefix}-stop" ${disabled}><svg><path d="M4.5 5.75C4.5 5.05964" /></svg></button>`;
    await page.setContent(`
      <form style="display:none"><div contenteditable="true" role="textbox"></div>${buttons('hidden')}</form>
      <form><div contenteditable="true" role="textbox"></div>${buttons('disabled', 'disabled')}</form>
      <form>${buttons('unrelated')}</form>
      <form><div contenteditable="true" role="textbox"></div>${buttons('composer')}</form>`);
    await page.evaluate(() => {
      window.clickedButtons = [];
      document.addEventListener('click', (event) => {
        event.preventDefault();
        window.clickedButtons.push(event.target.closest('button')?.id);
      });
    });
    for (const [selectors, expected] of [
      [runtime.SEND_BUTTON_SELECTORS, 'composer-send'],
      [runtime.STOP_BUTTON_SELECTORS, 'composer-stop'],
    ]) {
      // Query every candidate with the native parser, including legacy fallbacks.
      await page.evaluate((candidates) => {
        for (const selector of candidates) document.querySelectorAll(selector);
      }, selectors);
      await runtime.waitForEnabledButton(page, selectors, 1000);
      await runtime.clickEnabledButton(page, selectors);
      assert.equal(await page.evaluate(() => window.clickedButtons.at(-1)), expected);
    }
    assert.deepEqual(await page.evaluate(() => window.clickedButtons), [
      'composer-send',
      'composer-stop',
    ]);
  } finally {
    await browser.close();
  }
});

test('Stop live proof requires the rendered Stop control, not an ancestor containing a hidden one', async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    const target = {
      targetId: 'stop-button',
      matchGroups: [['data-testid="stop-button"']],
    };
    await page.setContent(`
      <form>
        <div contenteditable="true" role="textbox"></div>
        <button type="submit" aria-label="Send prompt"><svg><path d="M9.33467 16.6663" /></svg></button>
        <button type="button" data-testid="stop-button" hidden>Stop</button>
      </form>
    `);

    const hiddenSnapshot = await captureLiveProbeSemanticSnapshot(page, target);
    assert.equal(hiddenSnapshot.visibleTarget, false);
    assert.deepEqual(hiddenSnapshot.targetControls, []);
    await assert.rejects(waitForLiveProbeTargetPresence(page, target, 100));

    await page.locator('button[data-testid="stop-button"]').evaluate((button) => {
      button.hidden = false;
    });
    await waitForLiveProbeTargetPresence(page, target, 250);
    const activeSnapshot = await captureLiveProbeSemanticSnapshot(page, target);
    assert.equal(activeSnapshot.visibleTarget, true);
    assert.equal(activeSnapshot.targetControls.length, 1);
    assert.equal(activeSnapshot.targetControls[0].key, 'stop-button');
    assert.equal(activeSnapshot.targetControls[0].disabled, false);
  } finally {
    await browser.close();
  }
});
