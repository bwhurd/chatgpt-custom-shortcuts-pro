import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { chromium } from 'playwright';
import composerModule from '../extension/shortcuts/composer.js';
import { readShortcutSeamTrace } from '../scripts/lib/shortcut-seam-trace.mjs';
import { extractFastRuntime } from './playwright/lib/shortcut-fast-cases.mjs';
import {
  readInstalledTargetBatch,
  readInstalledTargets,
} from './playwright/lib/shortcut-target-inspection.mjs';

const moduleSource = await readFile(
  new URL('../extension/shortcuts/composer.js', import.meta.url),
  'utf8',
);
const passive = vm.createContext({});
vm.runInContext(moduleSource, passive);
assert.equal(
  typeof passive.CSPShortcuts.composer.create,
  'function',
  'module loads without DOM, storage, timers or listeners',
);
passive.CSPShortcuts.inspect = (actionId) => ({ actionId, status: 'ready' });
passive.CSPShortcuts.inspectMany = (actionIds) =>
  actionIds.map((actionId) => ({ actionId, status: 'ready', reason: 'one-eligible-composer' }));
const installedRows = vm.runInContext(
  `(${readInstalledTargets.toString()})(['shortcutKeyActivateInput','shortcutKeyStudy'], ${JSON.stringify({ composer: passive.CSPShortcuts.composer.sourceSignature })})`,
  passive,
);
assert.equal(installedRows.length, 2);
assert.equal(
  installedRows.every((row) => row.status === 'ready'),
  true,
  'existing inspection collector routes both composer actions',
);
const installedBatchRows = vm.runInContext(
  `(${readInstalledTargetBatch.toString()})(['shortcutKeyActivateInput','shortcutKeyStudy'], ${JSON.stringify({ composer: passive.CSPShortcuts.composer.sourceSignature })})`,
  passive,
);
assert.equal(installedBatchRows.length, 2);
assert.equal(installedBatchRows[1].reason, 'one-eligible-composer');
const content = await readFile(new URL('../extension/content.js', import.meta.url), 'utf8');
const runtime = await extractFastRuntime(content, 'shortcutKeyStudy');
const studyTraceExpression = `window.studyTracePromise = (${readShortcutSeamTrace.toString()})(['shortcutKeyStudy'], 10000, { search: 'unused', composer: ${JSON.stringify(composerModule.sourceSignature)} }, () => [], () => false);`;
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage();
  await page.setContent(`
    <div contenteditable="true" role="textbox" id="wrong">Wrong editor</div>
    <form data-thread-find-composer="true" inert>
      <div id="inert-composer" class="ProseMirror" contenteditable="true" role="textbox">Inert editor</div>
    </form>
    <form data-thread-find-composer="true">
      <div hidden class="ProseMirror" contenteditable="true" role="textbox">Hidden</div>
      <div aria-disabled="true" class="ProseMirror" contenteditable="true" role="textbox">Disabled</div>
      <div id="composer" class="ProseMirror" contenteditable="true" role="textbox"><p>Keep <b>my draft</b></p></div>
      <button type="button" id="plus" data-composer-navigation-target="add-context">Plus</button>
      <div id="footer" data-composer-footer-responsive></div>
    </form>
  `);
  await page.addScriptTag({
    content: `${runtime.source}\nwindow.pilot = composerShortcutActions;`,
  });
  const batchInspection = await page.evaluate(() => {
    const descriptor = Object.getOwnPropertyDescriptor(Document.prototype, 'querySelectorAll');
    const composerInputSelectors = new Set([
      'form[data-thread-find-composer="true"] div.ProseMirror[contenteditable="true"][role="textbox"]',
      'form[data-chatgpt-composer] [data-composer-markdown][contenteditable="true"][role="textbox"]',
    ]);
    let composerQueries = 0;
    Document.prototype.querySelectorAll = function (selector) {
      if (composerInputSelectors.has(selector)) composerQueries += 1;
      return descriptor.value.call(this, selector);
    };
    try {
      const rows = window.pilot.inspectBatch();
      return { composerQueries, rows };
    } finally {
      Object.defineProperty(Document.prototype, 'querySelectorAll', descriptor);
    }
  });
  assert.equal(batchInspection.composerQueries, 2, 'the batch resolves the shared composer once');
  assert.equal(batchInspection.rows.shortcutKeyActivateInput.status, 'ready');
  assert.equal(batchInspection.rows.shortcutKeyStudy.status, 'needs-state');
  await page.evaluate(() => {
    window.clicks = [];
    window.allowStudy = true;
    const input = document.getElementById('composer');
    window.originalDraftHtml = input.innerHTML;
    document.getElementById('plus').onclick = () => {
      window.clicks.push('plus');
      document.querySelector('[role="menu"]')?.remove();
      document.body.insertAdjacentHTML(
        'beforeend',
        '<div role="menu"><button type="button" role="menuitem" data-list-navigation-item="true" hidden id="study"><svg><use href="#codex-icon-book-open-light-20"></use></svg>Study</button></div>',
      );
      document.getElementById('study').onclick = () => {
        window.clicks.push('study');
        input.innerHTML = window.originalDraftHtml;
        document.querySelector('[role="menu"]').remove();
        document.getElementById('footer').innerHTML =
          '<button type="button" id="selected"><svg><use href="#codex-icon-book-open-light-20"></use></svg>Study</button>';
        document.getElementById('selected').onclick = (event) => {
          window.clicks.push('remove');
          event.currentTarget.remove();
        };
      };
    };
    input.addEventListener('input', () => {
      const item = document.getElementById('study');
      if (item) item.hidden = !window.allowStudy || !input.innerText.endsWith('study');
    });
  });
  assert.equal(await page.evaluate(() => window.pilot.focus()), true);
  assert.equal(await page.locator('#composer').innerHTML(), '<p>Keep <b>my draft</b></p>');
  assert.equal(
    await page.evaluate(() => {
      const selection = getSelection();
      const range = document.createRange();
      range.selectNodeContents(document.getElementById('composer'));
      range.setEnd(selection.focusNode, selection.focusOffset);
      return range.toString().length === document.getElementById('composer').textContent.length;
    }),
    true,
    'focus places caret at end without changing the draft',
  );
  await page.evaluate(() =>
    document.body.insertAdjacentHTML(
      'beforeend',
      '<form data-chatgpt-composer><div id="second" data-composer-markdown contenteditable="true" role="textbox">Second draft</div></form>',
    ),
  );
  await page.locator('#composer').evaluate((element) => element.blur());
  assert.equal(await page.evaluate(() => window.pilot.inspect().diagnostic.status), 'ambiguous');
  assert.equal(await page.evaluate(() => window.pilot.focus()), false);
  await page.locator('#second').focus();
  assert.equal(
    await page.evaluate(() => window.pilot.focus() && document.activeElement.id === 'second'),
    true,
  );
  await page.locator('#second').evaluate((element) => element.closest('form').remove());
  await page.locator('#plus').focus();
  const before = await page.locator('body').innerHTML();
  assert.equal(
    await page.evaluate(() => window.pilot.inspect('composer-study-action').diagnostic.status),
    'needs-state',
  );
  assert.equal(
    await page.locator('body').innerHTML(),
    before,
    'inspection does not open a menu or insert query text',
  );
  assert.deepEqual(await page.evaluate(() => window.clicks), []);
  await page.addScriptTag({ content: studyTraceExpression });
  await page.evaluate(() => {
    window.CSP_SHORTCUTS_EFFECTIVE = {
      ...(window.CSP_SHORTCUTS_EFFECTIVE || {}),
      shortcutKeyStudy: 'Backquote',
    };
  });
  await page.keyboard.press('Alt+Backquote');
  const busyOutcome = await page.evaluate(() => window.pilot.study());
  assert.equal(busyOutcome.status, 'busy');
  await page.locator('#selected').waitFor({ state: 'attached' });
  await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 0)));
  assert.deepEqual(await page.evaluate(() => window.clicks), ['plus', 'study']);
  await page.evaluate(() => window.__cgcspShortcutSeamTrace.stop('explicit-stop'));
  const selectedTrace = await page.evaluate(() => window.studyTracePromise);
  assert.equal(selectedTrace.attempts[0].outcome, 'success');
  assert.equal(selectedTrace.attempts[0].reason, 'study-selected');
  assert.equal(selectedTrace.observerCountAfterStop, 0);
  assert.equal(await page.locator('#composer').innerHTML(), '<p>Keep <b>my draft</b></p>');
  assert.equal(
    await page.evaluate(() => window.pilot.inspect('composer-study-action').diagnostic.reason),
    'study-selected',
  );
  await page.addScriptTag({ content: studyTraceExpression });
  await page.keyboard.press('Alt+Backquote');
  await page.locator('#selected').waitFor({ state: 'detached' });
  await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 0)));
  await page.evaluate(() => window.__cgcspShortcutSeamTrace.stop('explicit-stop'));
  const clearedTrace = await page.evaluate(() => window.studyTracePromise);
  assert.equal(clearedTrace.attempts[0].outcome, 'success');
  assert.equal(clearedTrace.attempts[0].reason, 'study-cleared');
  assert.equal(clearedTrace.observerCountAfterStop, 0);
  assert.equal(await page.locator('#selected').count(), 0);
  assert.deepEqual(await page.evaluate(() => window.clicks), ['plus', 'study', 'remove']);

  await page.evaluate(() => {
    window.allowStudy = false;
  });
  assert.equal((await page.evaluate(() => window.pilot.study())).status, 'timeout');
  assert.equal(
    await page.locator('#composer').innerHTML(),
    '<p>Keep <b>my draft</b></p>',
    'timeout restores exactly the owned draft markup',
  );
  const changed = await page.evaluate(async () => {
    const pending = window.pilot.study();
    setTimeout(() => document.getElementById('composer').append(' new typing'), 20);
    return pending;
  });
  assert.equal(changed.status, 'timeout');
  assert.match(
    await page.locator('#composer').innerText(),
    /new typing$/,
    'timeout never overwrites concurrent typing',
  );

  await page.evaluate(() => {
    document.getElementById('composer').innerHTML = window.originalDraftHtml;
    document.querySelector('[role="menu"]')?.remove();
    window.allowStudy = true;
    document.body.insertAdjacentHTML(
      'beforeend',
      '<div role="menu"><button role="menuitem" data-list-navigation-item="true" id="candidate-a"><svg><use href="#book-open-light-16"></use></svg>A</button><button role="menuitem" data-list-navigation-item="true" id="candidate-b"><svg><use href="#book-open-light-20"></use></svg>B</button></div>',
    );
    window.clicks = [];
  });
  assert.equal(
    await page.evaluate(() => window.pilot.inspect('composer-study-action').diagnostic.status),
    'ambiguous',
  );
  assert.equal((await page.evaluate(() => window.pilot.study())).ok, false);
  assert.deepEqual(await page.evaluate(() => window.clicks), []);
  await page.locator('#candidate-b').evaluate((element) => {
    element.disabled = true;
  });
  assert.equal(
    await page.evaluate(() => window.pilot.inspect('composer-study-action').element.id),
    'candidate-a',
  );
  await page.locator('#candidate-a').evaluate((element) => {
    element.hidden = true;
  });
  assert.equal(
    await page.evaluate(() => window.pilot.inspect('composer-study-action').diagnostic.status),
    'needs-state',
  );

  await page.setContent(`
    <button type="button" data-composer-expand-toggle aria-pressed="false">Outside decoy</button>
    <form data-chatgpt-composer>
      <div data-composer-body data-composer-expandable>
        <div data-composer-markdown contenteditable="true" role="textbox">Draft</div>
        <fieldset disabled>
          <button type="button" data-composer-expand-toggle aria-pressed="false">Unavailable</button>
        </fieldset>
        <button type="button" hidden data-composer-expand-toggle aria-pressed="false">Hidden</button>
      </div>
    </form>
  `);
  const expansionChecks = await page.evaluate(() => {
    const { resolveExpansion, toggleExpansion } = window.pilot;
    const form = document.querySelector('form[data-chatgpt-composer]');
    const body = form.querySelector('[data-composer-body]');
    const checks = { unavailable: toggleExpansion() };
    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('data-composer-expand-toggle', '');
    button.setAttribute('aria-pressed', 'false');
    body.append(button);
    checks.unique = resolveExpansion()?.button === button;
    const duplicate = body.appendChild(button.cloneNode());
    checks.ambiguous = toggleExpansion();
    duplicate.remove();
    body.setAttribute('data-composer-expanded', '');
    checks.inconsistentState = toggleExpansion();
    body.removeAttribute('data-composer-expanded');
    button.removeAttribute('aria-pressed');
    checks.missingState = toggleExpansion();
    button.setAttribute('aria-pressed', 'false');
    const secondForm = document.body.appendChild(form.cloneNode(true));
    checks.multipleComposers = toggleExpansion();
    form.querySelector('[contenteditable]').focus();
    checks.activeOwner = resolveExpansion()?.button === button;
    secondForm.remove();
    return checks;
  });
  assert.deepEqual(expansionChecks, {
    unavailable: false,
    unique: true,
    ambiguous: false,
    inconsistentState: false,
    missingState: false,
    multipleComposers: false,
    activeOwner: true,
  });
  console.log(
    'Composer module passed: passive import, active-form focus/caret, expansion ownership and state guards, read-only inspection, Study add/remove, timeout restoration and concurrent draft preservation.',
  );
} finally {
  await browser.close();
}
