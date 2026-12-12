import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { expect } from '@playwright/test';
import { chromium } from 'playwright';
import { extractFastRuntime } from './playwright/lib/shortcut-fast-cases.mjs';

const content = await readFile(new URL('../extension/content.js', import.meta.url), 'utf8');
const runtime = await extractFastRuntime(content, 'shortcutKeyToggleComposerExpansion');
const browser = await chromium.launch({ headless: true });

try {
  const page = await browser.newPage();
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await page.route('https://composer-fixture.invalid/**', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><html><body>
        <main>
          <button id="outside">Outside action</button>
          <div role="dialog"><input id="outside-destination" aria-label="Outside destination"></div>
          <div id="outside-blank" style="height: 40px">Outside blank surface</div>
          <div id="composer-slot"></div>
        </main>
        <template id="composer-template">
          <form data-chatgpt-composer data-composer-placement="thread">
            <div data-composer-body data-composer-expandable>
              <div data-composer-markdown contenteditable="true" role="textbox"><p>Draft</p><span contenteditable="false" data-inline-selection-pill>Tool</span></div>
              <div data-composer-expansion-control></div>
              <div data-inside-surface style="height: 40px">Inside surface</div>
            </div>
          </form>
        </template>
      </body></html>`,
    }),
  );
  await page.goto('https://composer-fixture.invalid/');
  await page.addScriptTag({
    content: `${runtime.source}\nwindow.pilot = composerShortcutActions;`,
  });
  await page.evaluate(() => {
    window.transitions = [];
    window.focusEvents = [];
    window.outsideClicks = 0;
    window.insideClicks = 0;
    const outside = document.querySelector('#outside');
    outside.addEventListener('click', (event) => {
      if (!event.isTrusted) return;
      window.outsideClicks += 1;
      if (outside.dataset.redirectFocus === 'true') {
        // The live Search dialog masks the composer under a shared ancestor.
        document.body.style.pointerEvents = 'none';
        document.querySelector('#composer-slot').setAttribute('aria-hidden', 'true');
        document.querySelector('#outside-destination').focus();
      }
    });
    document.addEventListener('focusin', ({ target }) => {
      window.focusEvents.push(
        target.id || (target.matches('[data-composer-markdown]') ? 'editor' : 'other'),
      );
    });
    window.mountToggle = (id, { hidden = false, disabled = false, ignore = false } = {}) => {
      const form = document.getElementById(id);
      const editor = form.querySelector('[data-composer-markdown]');
      const body = form.querySelector('[data-composer-body]');
      const toggle = document.createElement('button');
      toggle.type = 'button';
      toggle.hidden = hidden;
      toggle.disabled = disabled;
      toggle.setAttribute('data-composer-expand-toggle', '');
      toggle.setAttribute('aria-pressed', 'false');
      toggle.setAttribute('aria-label', '展開');
      toggle.addEventListener('click', () => {
        const expanded = toggle.getAttribute('aria-pressed') === 'false';
        window.transitions.push([form.id, expanded, document.activeElement.id]);
        if (ignore) return;
        toggle.setAttribute('aria-pressed', String(expanded));
        toggle.setAttribute('aria-label', expanded ? '折りたたむ' : '展開');
        body.toggleAttribute('data-composer-expanded', expanded);
        // The live native collapse synchronously focuses the editor again.
        if (!expanded) editor.focus();
      });
      form.querySelector('[data-composer-expansion-control]').append(toggle);
    };
    window.mountComposer = (id) => {
      const form = document
        .querySelector('#composer-template')
        .content.firstElementChild.cloneNode(true);
      form.id = id;
      form.querySelector('[data-inside-surface]').addEventListener('click', () => {
        window.insideClicks += 1;
      });
      document.querySelector('#composer-slot').append(form);
    };
    window.mountComposer('first');
  });

  const editor = (id) => page.locator(`#${id} [data-composer-markdown]`);
  const toggle = (id) => page.locator(`#${id} [data-composer-expand-toggle]`);
  const outside = page.locator('#outside');
  const readTransitions = () => page.evaluate(() => window.transitions);
  const setEnabled = (value) =>
    page.evaluate((enabled) => window.pilot.setAutoExpandEnabled(enabled), value);
  const settle = () =>
    page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    );

  await outside.focus();
  await setEnabled(true);
  await page.evaluate(() => window.mountToggle('first'));
  await settle();
  assert.deepEqual(await readTransitions(), [], 'No expansion while the editor is unfocused');
  await toggle('first').evaluate((button) => button.remove());

  await editor('first').focus();
  await settle();
  assert.deepEqual(await readTransitions(), [], 'A focused short draft has no native action');
  await page.evaluate(() => {
    const editor = document.querySelector('#first [data-composer-markdown]');
    editor.addEventListener(
      'paste',
      (event) => {
        event.preventDefault();
        const lines = event.clipboardData.getData('text/plain').split('\n');
        editor.prepend(
          ...lines.map((line) => {
            const paragraph = document.createElement('p');
            paragraph.textContent = line;
            return paragraph;
          }),
        );
        if (lines.length >= 10) window.mountToggle('first', { hidden: true, disabled: true });
      },
      { once: true },
    );
    const clipboardData = new DataTransfer();
    clipboardData.setData(
      'text/plain',
      Array.from({ length: 12 }, (_, index) => `Line ${index + 1}`).join('\n'),
    );
    editor.dispatchEvent(
      new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData }),
    );
    const range = document.createRange();
    range.setStart(editor.firstElementChild.firstChild, 1);
    range.setEnd(editor.firstElementChild.firstChild, 3);
    getSelection().removeAllRanges();
    getSelection().addRange(range);
    window.draft = editor.innerHTML;
  });
  await settle();
  assert.deepEqual(await readTransitions(), [], 'Hidden and disabled native controls stay inert');
  await toggle('first').evaluate((button) => {
    button.hidden = false;
  });
  await settle();
  assert.deepEqual(await readTransitions(), [], 'A visible disabled control stays inert');
  await toggle('first').evaluate((button) => {
    button.disabled = false;
  });
  await expect(toggle('first')).toHaveAttribute('aria-pressed', 'true');
  assert.equal(await page.locator('#first [data-composer-expanded]').count(), 1);
  assert.equal(await page.evaluate(() => getSelection().toString()), 'in');
  assert.equal(await editor('first').innerHTML(), await page.evaluate(() => window.draft));

  await page.locator('#first [data-inside-surface]').click();
  await settle();
  assert.equal(await page.evaluate(() => window.insideClicks), 1);
  await expect(toggle('first')).toHaveAttribute('aria-pressed', 'true');

  await outside.click();
  await expect(toggle('first')).toHaveAttribute('aria-pressed', 'false');
  await settle();
  await expect(outside).toBeFocused();
  assert.deepEqual(await readTransitions(), [
    ['first', true, ''],
    ['first', false, 'outside'],
  ]);
  assert.equal(await page.evaluate(() => window.outsideClicks), 1);
  assert.deepEqual(await page.evaluate(() => window.focusEvents.slice(-3)), [
    'outside',
    'editor',
    'outside',
  ]);

  await editor('first').focus();
  await expect(toggle('first')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('#outside-blank').click();
  await expect(toggle('first')).toHaveAttribute('aria-pressed', 'false');
  await settle();
  await expect(editor('first')).not.toBeFocused();
  assert.equal(await editor('first').innerHTML(), await page.evaluate(() => window.draft));

  await editor('first').focus();
  await expect(toggle('first')).toHaveAttribute('aria-pressed', 'true');
  await toggle('first').click();
  await expect(toggle('first')).toHaveAttribute('aria-pressed', 'false');
  await expect(editor('first')).toBeFocused();
  await settle();
  await expect(toggle('first')).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('Alt+KeyG');
  await expect(toggle('first')).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Alt+KeyG');
  await expect(toggle('first')).toHaveAttribute('aria-pressed', 'false');
  await settle();
  await expect(toggle('first')).toHaveAttribute('aria-pressed', 'false');

  await outside.focus();
  await editor('first').focus();
  await expect(toggle('first')).toHaveAttribute('aria-pressed', 'true');
  await outside.evaluate((button) => {
    button.dataset.redirectFocus = 'true';
  });
  await outside.click();
  await expect(toggle('first')).toHaveAttribute('aria-pressed', 'false');
  await settle();
  await expect(page.locator('#outside-destination')).toBeFocused();
  await page.evaluate(() => {
    document.body.style.pointerEvents = '';
    document.querySelector('#composer-slot').removeAttribute('aria-hidden');
    delete document.querySelector('#outside').dataset.redirectFocus;
  });

  await setEnabled(false);
  await editor('first').focus();
  await settle();
  await expect(toggle('first')).toHaveAttribute('aria-pressed', 'false');
  await setEnabled(true);
  await expect(toggle('first')).toHaveAttribute('aria-pressed', 'true');
  await setEnabled(false);
  await outside.click();
  await settle();
  await expect(toggle('first')).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Alt+KeyG');
  await expect(toggle('first')).toHaveAttribute('aria-pressed', 'false');

  const transitionsBeforeReset = (await readTransitions()).length;
  await page.evaluate(() => {
    document.querySelector('#first [data-composer-markdown]').focus();
    window.pilot.setAutoExpandEnabled(true);
    window.pilot.setAutoExpandEnabled(false);
  });
  await settle();
  assert.equal(
    (await readTransitions()).length,
    transitionsBeforeReset,
    'Disable cancels a queued expansion',
  );
  await page.evaluate(() => {
    document.querySelector('#first [data-composer-markdown]').focus();
    window.pilot.setAutoExpandEnabled(true);
    history.pushState(null, '', '/replacement');
  });
  await settle();
  assert.equal(
    (await readTransitions()).length,
    transitionsBeforeReset,
    'Route cancels the queued old action',
  );
  await page.evaluate(() => {
    document.querySelector('#outside').focus();
    document.querySelector('#first [data-composer-markdown]').focus();
    document.querySelector('#first').remove();
    window.mountComposer('second');
    window.mountToggle('second', { ignore: true });
    document.querySelector('#second [data-composer-markdown]').focus();
  });
  await expect.poll(async () => (await readTransitions()).length).toBe(transitionsBeforeReset + 1);
  await toggle('second').evaluate((button) => button.setAttribute('data-composer-expandable', ''));
  await settle();
  assert.deepEqual((await readTransitions()).slice(transitionsBeforeReset), [['second', true, '']]);
  await page.evaluate(() => {
    document.querySelector('#second [data-composer-expand-toggle]').remove();
    window.mountToggle('second');
  });
  await expect(toggle('second')).toHaveAttribute('aria-pressed', 'true');
  assert.deepEqual((await readTransitions()).slice(transitionsBeforeReset), [
    ['second', true, ''],
    ['second', true, ''],
  ]);
  await page.evaluate(() => {
    window.mountComposer('third');
    const work = document.getElementById('third');
    work.removeAttribute('data-chatgpt-composer');
    work.setAttribute('data-thread-find-composer', 'true');
    work.querySelector('[data-composer-markdown]').classList.add('ProseMirror');
    window.mountToggle('third');
  });
  await editor('third').click();
  await expect(toggle('second')).toHaveAttribute('aria-pressed', 'false');
  await expect(toggle('third')).toHaveAttribute('aria-pressed', 'true');
  await settle();
  await expect(editor('third')).toBeFocused();
  assert.deepEqual(pageErrors, []);
  console.log(
    'Composer expansion passed: active late availability, native and shortcut overrides, click-away focus, route and remount guards, and opt-in state.',
  );
} finally {
  await browser.close();
}
