import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

import { chromium } from 'playwright';

const contentSource = await readFile(new URL('../extension/content.js', import.meta.url), 'utf8');
const helperStart = contentSource.indexOf('function findNativeComposerUtilityRow');
const helperEnd = contentSource.indexOf('function createBottomBarController', helperStart);

assert.ok(helperStart >= 0 && helperEnd > helperStart, 'native utility-row helper should exist');

class FakeElement {
  constructor({ id = '', hidden = false, row = null, buttons = 0, menuButtons = 0 } = {}) {
    this.id = id;
    this.hidden = hidden;
    this.firstElementChild = row;
    this.nextElementSibling = null;
    this.buttons = buttons;
    this.menuButtons = menuButtons;
  }

  querySelectorAll(selector) {
    if (selector === 'button') return Array.from({ length: this.buttons }, () => ({}));
    if (selector === 'button[aria-haspopup="menu"]') {
      return Array.from({ length: this.menuButtons }, () => ({}));
    }
    return [];
  }
}

const status = new FakeElement();
const oldBottomBar = new FakeElement({ id: 'bottomBarContainer' });
const suggestions = new FakeElement({
  row: new FakeElement({ buttons: 4, menuButtons: 0 }),
});
const uploadInput = new FakeElement();
const nativeRow = new FakeElement({ buttons: 2, menuButtons: 2 });
const nativeUtilityContainer = new FakeElement({ row: nativeRow });
const composerForm = new FakeElement();

composerForm.nextElementSibling = status;
status.nextElementSibling = oldBottomBar;
oldBottomBar.nextElementSibling = suggestions;
suggestions.nextElementSibling = uploadInput;
uploadInput.nextElementSibling = nativeUtilityContainer;

const context = vm.createContext({
  Element: FakeElement,
  HTMLElement: FakeElement,
  snapshot: { mountAfterEl: composerForm },
});

vm.runInContext(
  `${contentSource.slice(helperStart, helperEnd)}
globalThis.result = findNativeComposerUtilityRow(snapshot);`,
  context,
  { filename: 'topbar-native-row-helper.js' },
);

assert.equal(
  context.result,
  nativeRow,
  'the resolver should skip intervening status, extension, suggestion, and upload siblings',
);

const hydratingRow = new FakeElement({ buttons: 1, menuButtons: 1 });
const hydratingContainer = new FakeElement({ row: hydratingRow });
const hydratingComposerForm = new FakeElement();
hydratingComposerForm.nextElementSibling = hydratingContainer;

const hydratingContext = vm.createContext({
  Element: FakeElement,
  HTMLElement: FakeElement,
  snapshot: { mountAfterEl: hydratingComposerForm },
});
vm.runInContext(
  `${contentSource.slice(helperStart, helperEnd)}
globalThis.result = findNativeComposerUtilityRow(snapshot);`,
  hydratingContext,
  { filename: 'topbar-hydrating-native-row-helper.js' },
);
assert.equal(
  hydratingContext.result,
  hydratingRow,
  'a one-button native menu row should be usable while the blank Work utility row hydrates',
);

const provisionalRow = new FakeElement({ buttons: 1, menuButtons: 1 });
const provisionalContainer = new FakeElement({ row: provisionalRow });
const completeRow = new FakeElement({ buttons: 2, menuButtons: 1 });
const completeContainer = new FakeElement({ row: completeRow });
const competingComposerForm = new FakeElement();
competingComposerForm.nextElementSibling = provisionalContainer;
provisionalContainer.nextElementSibling = completeContainer;

const competingContext = vm.createContext({
  Element: FakeElement,
  HTMLElement: FakeElement,
  snapshot: { mountAfterEl: competingComposerForm },
});
vm.runInContext(
  `${contentSource.slice(helperStart, helperEnd)}
globalThis.result = findNativeComposerUtilityRow(snapshot);`,
  competingContext,
  { filename: 'topbar-competing-native-row-helper.js' },
);
assert.equal(
  competingContext.result,
  completeRow,
  'a complete native utility row should win over an earlier hydrating candidate',
);

const standaloneGateStart = contentSource.indexOf('function shouldHoldStandaloneWorkBottomBar');
const standaloneGateEnd = contentSource.indexOf(
  'function createBottomBarController',
  standaloneGateStart,
);
assert.ok(
  standaloneGateStart >= 0 && standaloneGateEnd > standaloneGateStart,
  'blank-Work standalone visibility gate should exist',
);
const standaloneGateContext = vm.createContext({
  location: { pathname: '/' },
  mode: '',
  getNativeChatWorkSurfaceMode: () => standaloneGateContext.mode,
});
vm.runInContext(
  `${contentSource.slice(standaloneGateStart, standaloneGateEnd)}
globalThis.holdUnknownWithoutNativeRow = shouldHoldStandaloneWorkBottomBar(false);
globalThis.mode = 'chat';
globalThis.holdChatWithoutNativeRow = shouldHoldStandaloneWorkBottomBar(false);
globalThis.mode = 'work';
globalThis.holdWorkWithoutNativeRow = shouldHoldStandaloneWorkBottomBar(false);
globalThis.holdWorkWithNativeRow = shouldHoldStandaloneWorkBottomBar(true);
globalThis.holdAppShellWork = shouldHoldStandaloneWorkBottomBar(false, true);
location.pathname = '/c/fixture';
globalThis.holdExistingConversation = shouldHoldStandaloneWorkBottomBar(false);`,
  standaloneGateContext,
  { filename: 'topbar-blank-work-standalone-gate.js' },
);
assert.equal(
  standaloneGateContext.holdUnknownWithoutNativeRow,
  true,
  'an unresolved blank-chat mode should stay pending during cold hydration',
);
assert.equal(
  standaloneGateContext.holdChatWithoutNativeRow,
  false,
  'blank Chat may use the standalone fallback when no native utility row exists',
);
assert.equal(
  standaloneGateContext.holdWorkWithoutNativeRow,
  true,
  'blank Work should keep a standalone fallback pending until the native utility row appears',
);
assert.equal(
  standaloneGateContext.holdWorkWithNativeRow,
  false,
  'blank Work should reveal normally once the native utility row is available',
);
assert.equal(
  standaloneGateContext.holdAppShellWork,
  false,
  'the app-shell composer does not need the old post-form utility row',
);
assert.equal(
  standaloneGateContext.holdExistingConversation,
  false,
  'existing conversations should not wait on blank Work hydration',
);

assert.doesNotMatch(
  contentSource.slice(helperStart, helperEnd),
  /Choose project|Plugins/i,
  'native utility-row detection should not depend on localized button text',
);

const featureStart = contentSource.indexOf('// @note TopBarToBottom Feature');
const featureEnd = contentSource.indexOf(
  '// @note styles when there is no bottombar',
  featureStart,
);
assert.ok(featureStart >= 0 && featureEnd > featureStart);
const feature = contentSource.slice(featureStart, featureEnd);
assert.doesNotMatch(feature, /setInterval\(/, 'the header should not require polling');

const layout = await readFile(new URL('../extension/composer-layout.css', import.meta.url), 'utf8');
const bootstrap = await readFile(
  new URL('../extension/composer-layout-bootstrap.js', import.meta.url),
  'utf8',
);

// Mirror the independent center layer and inline sidebar spacers in the live shell.
// No data-app-shell-header-obstacle or Share test ID exists in this layout.
const home = `
  <style>
    * { box-sizing: border-box }
    body { margin: 0; --color-background-secondary-ghost-hover: rgba(24, 34, 44, 0.13) }
    header { position: fixed; inset: 0 0 auto; display: flex; height: 52px; pointer-events: none }
    header button { pointer-events: auto; height: 36px; min-width: 0 }
    [data-app-shell-main-titlebar] { display: flex; flex: 1; align-items: center; padding: 0 8px }
    [data-app-shell-page-header] { flex: 1 }
    [data-app-shell-header-toolbar] { height: 52px; display: flex; align-items: center }
    [data-app-shell-header-slot] { min-width: max-content }
    [aria-controls] { display: none; width: 36px; margin-left: 8px }
    @media (width < 768px) { [aria-controls] { display: block } }
    #center { position: fixed; inset: 0 0 auto; height: var(--app-shell-header-height, 52px);
      display: flex; align-items: center }
    #center > section { min-width: 0; flex: 1; display: flex; justify-content: center }
    #center > section > div { display: flex; width: 224px }
    #center button { flex: 1 }
    #actions button { width: 36px }
    [data-thread-scroll-footer] { margin: 220px auto 0; width: min(640px, 90%); }
    [data-pip-obstacle] { display: flex; flex-direction: column }
    form { height: 110px; margin: 0; }
    [data-composer-body] { height: 70px }
    [data-app-shell-active-page=false] { display: none }
    @media (width >= 640px) {
      form { position: relative }
      [data-responsive-home-utility-bar] { position: absolute; bottom: -8px; height: 48px }
    }
  </style>
  <main data-app-shell-main-surface>
    <header data-app-shell-titlebar="true">
      <div data-app-shell-header-slot="start" style="width: 340px">
        <button aria-controls="browser-sidebar-popover">S</button>
      </div>
      <div data-app-shell-main-titlebar="true">
        <div data-app-shell-page-header><div data-app-shell-header-toolbar></div></div>
        <div id="actions"><button id="temporary">T</button></div>
      </div>
      <div id="center">
        <div aria-hidden="true" style="width: 340px"></div>
        <section><div><button id="chat">Chat</button><button id="work">Work</button></div></section>
        <div aria-hidden="true" style="width: 0px"></div>
      </div>
      <div data-app-shell-header-slot="end"></div>
    </header>
    <div data-thread-scroll-footer>
      <div data-pip-obstacle="thread-footer">
        <form data-thread-find-composer="true" data-composer-placement="home">
          <div data-composer-body><button type="button" id="model">Model</button></div>
          <div data-responsive-home-utility-bar aria-hidden="false">
            <button id="tools" type="button">Tools</button>
          </div>
        </form>
      </div>
    </div>
  </main>`;

const browser = await chromium.launch();
const errors = [];
try {
  const page = await browser.newPage({ viewport: { width: 1000, height: 760 } });
  page.on('pageerror', (error) => errors.push(error.message));
  page.setDefaultTimeout(3500);
  await page.route('https://chatgpt.com/**', (route) =>
    route.fulfill({ contentType: 'text/html', body: home }),
  );

  async function load(enabled, path = '/') {
    await page.goto(`https://chatgpt.com${path}`);
    await page.addStyleTag({ content: layout });
    await page.evaluate((value) => {
      window.chrome ??= {};
      window.chrome.storage = {
        sync: {
          get: (defaults, callback) =>
            callback({
              ...defaults,
              moveTopBarToBottomCheckbox: value,
              popupBottomBarOpacityValue: 0.35,
            }),
        },
      };
      window.chrome.runtime = { lastError: null };
      window.originalHeader = document.querySelector('header');
      window.originalHeader.addEventListener('click', (event) => {
        window.clicked = event.target.id;
      });
    }, enabled);
    await page.addScriptTag({ content: bootstrap });
    await page.addScriptTag({ content: feature });
  }

  async function expectDocked(ids) {
    await page.waitForFunction(() => {
      const row = document.querySelector('#bottomBarRow');
      const header = document.querySelector('[data-csp-bottom-header]');
      if (!row || !header) return false;
      const a = header.getBoundingClientRect();
      const b = row.getBoundingClientRect();
      return a.y > 0 && ['x', 'y', 'width', 'height'].every((key) => Math.abs(a[key] - b[key]) < 1);
    });
    const result = await page.evaluate(() => {
      const header = document.querySelector('[data-csp-bottom-header]');
      const buttons = [
        ...document.querySelectorAll('[data-csp-bottom-header] button, #bottomBarRow button'),
      ].filter((el) => el.getBoundingClientRect().height);
      const bounds = header.getBoundingClientRect();
      return {
        bars: document.querySelectorAll('#bottomBarContainer').length,
        ids: buttons.map((el) => el.id || el.dataset.id || 'sidebar').sort(),
        blocked: buttons
          .filter((el) => {
            const r = el.getBoundingClientRect();
            return (
              r.left < bounds.left - 1 ||
              r.right > bounds.right + 1 ||
              r.top < bounds.top - 1 ||
              r.bottom > bounds.bottom + 1 ||
              !el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
            );
          })
          .map((el) => el.id),
      };
    });
    assert.deepEqual(result, { bars: 1, ids: ids.slice().sort(), blocked: [] });
  }

  const shortcuts = ['static-sidebar-btn', 'static-newchat-btn'];
  const blank = ['temporary', 'chat', 'work'];
  await load(false);
  assert.equal(await page.locator('#bottomBarContainer, [data-csp-bottom-header]').count(), 0);
  await load(true, '/gpts');
  assert.equal(await page.locator('#bottomBarContainer, [data-csp-bottom-header]').count(), 0);

  await load(true);
  await expectDocked([...shortcuts, ...blank]);
  const tray = await page.locator('[data-responsive-home-utility-bar]').boundingBox();
  assert.ok((await page.locator('header').boundingBox()).y >= tray.y + tray.height);
  assert.equal(await page.locator('form #model').count(), 1);
  assert.equal(await page.locator('header').evaluate((el) => el === window.originalHeader), true);
  assert.equal(
    await page.locator('header').evaluate((el) => el.style.getPropertyValue('--csp-bar-opacity')),
    '0.35',
  );
  await page.locator('#chat').click();
  assert.equal(await page.evaluate(() => window.clicked), 'chat');
  await page.waitForFunction(
    () => getComputedStyle(document.querySelector('header')).opacity === '1',
  );
  for (const id of shortcuts) {
    const button = page.locator(`#bottomBarRow button[data-id="${id}"]`);
    const before = await button.boundingBox();
    await button.hover();
    assert.equal(
      await button.evaluate((el) => getComputedStyle(el).backgroundColor),
      'rgba(24, 34, 44, 0.13)',
    );
    assert.deepEqual(await button.boundingBox(), before, 'hover must not move the icon');
    await page.mouse.move(0, 0);
    assert.equal(
      await button.evaluate((el) => getComputedStyle(el).backgroundColor),
      'rgba(0, 0, 0, 0)',
    );
  }

  // A first send may replace both the form and controls during mount suppression.
  await page.evaluate(() => {
    const form = document.querySelector('form');
    const replacement = form.cloneNode(true);
    replacement.setAttribute('data-chatgpt-composer', '');
    replacement.setAttribute('data-composer-placement', 'thread');
    replacement.querySelector('[data-responsive-home-utility-bar]').remove();
    replacement.style.height = '150px';
    form.replaceWith(replacement);
    document.querySelector('#center').remove();
    document.querySelector('[data-app-shell-header-toolbar]').innerHTML =
      '<button data-chat-title-menu="true" id="title">Title</button>';
    document.querySelector('#actions').innerHTML =
      '<button data-chat-share-button="true" id="share">S</button>';
    history.pushState({}, '', '/c/fixture');
  });
  await expectDocked([...shortcuts, 'title', 'share']);
  await page.locator('#title').click();
  assert.equal(await page.evaluate(() => window.clicked), 'title');
  assert.equal(await page.locator('header #share').count(), 1);

  // ChatGPT can switch between cached pages using only the active-page attribute.
  await page.evaluate((html) => {
    const thread = document.querySelector('main');
    thread.setAttribute('data-app-shell-active-page', 'true');
    const next = new DOMParser().parseFromString(html, 'text/html').querySelector('main');
    next.setAttribute('data-app-shell-active-page', 'false');
    next.querySelector('[data-thread-scroll-footer]').removeAttribute('data-thread-scroll-footer');
    document.body.append(next);
  }, home);
  const activatePage = (index) =>
    page.evaluate((active) => {
      document.querySelectorAll('main').forEach((main, i) => {
        main.setAttribute('data-app-shell-active-page', String(i === active));
      });
    }, index);
  await activatePage(1);
  await expectDocked([...shortcuts, ...blank]);
  assert.equal(
    await page.locator('[data-app-shell-active-page=false] [data-csp-bottom-header]').count(),
    0,
  );
  await activatePage(0);
  await expectDocked([...shortcuts, 'title', 'share']);
  await page.evaluate(() => document.querySelector('form').remove());
  await page.waitForSelector('#bottomBarContainer', { state: 'detached' });
  assert.equal(await page.locator('[data-csp-bottom-header]').count(), 0);
  assert.equal((await page.locator('header').first().boundingBox()).y, 0);

  await page.setViewportSize({ width: 300, height: 700 });
  await load(true);
  await expectDocked(['sidebar', ...blank]);
  await page.locator('#work').click();
  assert.equal(await page.evaluate(() => window.clicked), 'work');
  await page.evaluate(() => {
    const header = document.querySelector('header');
    header.replaceWith(header.cloneNode(true));
    document.querySelector('form').style.height = '190px';
  });
  await page.waitForFunction(() => !window.originalHeader.hasAttribute('data-csp-bottom-header'));
  await expectDocked(['sidebar', ...blank]);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}

console.log('topbar-to-bottom native row and header preservation are wired');
