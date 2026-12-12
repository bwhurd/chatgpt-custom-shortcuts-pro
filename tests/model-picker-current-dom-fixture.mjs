import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const content = await readFile(new URL('../extension/content.js', import.meta.url), 'utf8');
const speedSelector = content.match(/const INTEGRATED_SPEED_TOGGLE_SELECTOR =\s*('[^']+');/)[1];
const speedStart = content.indexOf('const getIntegratedSpeedToggle =');
const speedEnd = content.indexOf('const getIntegratedResetMenuItem =', speedStart);
const collectStart = content.indexOf('const collectIntegratedSpeedRows =');
const collectEnd = content.indexOf('const getTargetMenuItemForAction =', collectStart);
assert.ok(speedStart >= 0 && speedEnd > speedStart && collectStart > speedEnd);

const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage();
  // Attribute structure observed in both native surfaces on 2026-11-03.
  // Labels deliberately differ from English and the old trigger markers are absent.
  await page.setContent(`
    <main>
      <div role="group"><button aria-pressed="false">A</button><button aria-pressed="true">B</button></div>
      <button data-composer-navigation-target="attachments" aria-haspopup="menu" id="radix-files">Files</button>
      <button data-composer-navigation-target="reasoning" data-selected-reasoning-effort="max"
              aria-haspopup="menu" aria-expanded="true" id="radix-model">Modèle</button>
      <button hidden data-composer-navigation-target="reasoning" data-selected-reasoning-effort="high"
              aria-haspopup="menu" id="radix-hidden">Hidden</button>
    </main>
    <div role="menu" data-radix-menu-content data-state="open" aria-labelledby="radix-files">Other menu</div>
    <div role="menu" data-radix-menu-content data-state="open" aria-labelledby="radix-model" id="picker">
      <div data-model-picker-view="advanced">
        <div data-active="false" inert>
          <div role="menuitemradio" aria-checked="true"><div data-menu-row-content="true"><span>Inactive</span></div></div>
        </div>
        <div data-active="true">
          <div role="menuitemradio" aria-checked="true"><div data-menu-row-content="true"><span>GPT-6.1 Sol</span></div></div>
          <div role="menuitemradio" aria-checked="false"><div data-menu-row-content="true"><div><span>GPT-6.1 Terra</span><span>Description</span></div></div></div>
        </div>
      </div>
      <div role="menuitemcheckbox" aria-disabled="true" aria-checked="false">Unrelated checkbox</div>
      <div role="menuitemcheckbox" data-max-power-selection="false" aria-checked="true" id="speed">Rapide</div>
    </div>
  `);
  await page.addScriptTag({
    path: fileURLToPath(new URL('../extension/shared/model-picker-selectors.js', import.meta.url)),
  });
  const observed = await page.evaluate(() => {
    const selectors = window.CSPModelPickerSelectors;
    const trigger = selectors.getModelMenuButton(document, window);
    const menus = selectors.getOpenModelMenuCandidates(document, window, trigger);
    const rows = selectors.getActiveModelPickerRows(
      document.querySelector('[data-model-picker-view]'),
    );
    return {
      trigger: trigger?.id,
      menus: menus.map((menu) => menu.id),
      selectedMode: selectors
        .getNativeChatWorkSurfaceRadios(document, window)
        .map(selectors.isChatWorkSurfaceSelected),
      labels: rows.map((row) => selectors.getModelPickerRowTitleElement(row)?.textContent),
    };
  });
  assert.deepEqual(observed, {
    trigger: 'radix-model',
    menus: ['picker'],
    selectedMode: [false, true],
    labels: ['GPT-6.1 Sol', 'GPT-6.1 Terra'],
  });

  const speedFunctions = `const INTEGRATED_SPEED_TOGGLE_SELECTOR = ${speedSelector};
    ${content.slice(speedStart, speedEnd)}
    ${content.slice(collectStart, collectEnd)}`;
  // Execute the production collector, including both current and retained marker formats.
  const checkSpeed = async (attributes) => {
    await page.locator('#speed').evaluate((element, attrs) => {
      element.removeAttribute('data-max-power-selection');
      element.removeAttribute('data-fast-mode-enabled');
      element.removeAttribute('aria-checked');
      for (const [key, value] of Object.entries(attrs)) element.setAttribute(key, value);
    }, attributes);
    return page.evaluate(`${speedFunctions}
      collectIntegratedSpeedRows(document.getElementById('picker'))`);
  };
  for (const attributes of [
    { 'data-max-power-selection': 'false', 'aria-checked': 'true' },
    { 'data-max-power-selection': 'true', 'aria-checked': 'false' },
    { 'data-fast-mode-enabled': 'true', 'aria-checked': 'true' },
    { 'data-fast-mode-enabled': 'true', 'aria-checked': 'false' },
    { 'data-fast-mode-enabled': 'true' },
  ]) {
    const rows = await checkSpeed(attributes);
    assert.equal(rows.length, 2);
    assert.equal(
      rows.find((row) => row.id === 'speed-fast').selected,
      (attributes['aria-checked'] ?? attributes['data-fast-mode-enabled']) === 'true',
    );
  }
  assert.deepEqual(await checkSpeed({ 'aria-checked': 'true' }), []);
  await page.locator('#speed').evaluate((item) => {
    item.insertAdjacentHTML('afterbegin', '<span data-fast-mode-enabled="false"></span>');
    const inactive = item.cloneNode(true);
    inactive.removeAttribute('id');
    inactive.setAttribute('aria-checked', 'false');
    item.insertAdjacentHTML('beforebegin', '<div data-active="false" inert></div>');
    item.previousElementSibling.append(inactive);
  });
  const nestedRows = await page.evaluate(`${speedFunctions}
    collectIntegratedSpeedRows(document.getElementById('picker'))`);
  assert.equal(nestedRows.find((row) => row.id === 'speed-fast').selected, true);
  console.log('current model-picker DOM discovery, menu ownership and speed state passed');
} finally {
  await browser.close();
}
