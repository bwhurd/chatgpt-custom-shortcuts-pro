import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const source = await readFile(
  new URL('../extension/mini-sidebar-usage.js', import.meta.url),
  'utf8',
);
assert.doesNotMatch(source, /setInterval\s*\(/, 'runtime must not use a polling interval');

const shortArc = 'M6.4244 7.9652 A12.5 12.5 0 0 1 25.5756 7.9652';
const weeklyArc = 'M3.6899 13.8294 A12.5 12.5 0 1 0 28.3101 13.8294';
const railMarkup = `
  <nav id="fixture-rail" data-app-navigation-rail>
    <button class="profile" aria-label="Fixture profile"></button>
    <div id="spacer"></div>
    <div id="usage-positioner">
      <button id="usage" aria-haspopup="menu" aria-label="Usage">
        <span class="meter-wrap">
          <svg width="28" height="28" viewBox="2.5 2.5 27 27" fill="none" stroke-width="2" aria-hidden="true">
            <g data-window="short">
              <path class="track" d="${shortArc}" stroke="var(--color-usage-meter-track)" stroke-linecap="round"></path>
              <g><path class="fill" d="${shortArc}" stroke="currentColor" stroke-linecap="round" pathLength="100" stroke-dasharray="100" stroke-dashoffset="17"></path></g>
            </g>
            <g data-window="weekly">
              <path class="track" d="${weeklyArc}" stroke="var(--color-usage-meter-track)" stroke-linecap="round"></path>
              <g><path class="fill" d="${weeklyArc}" stroke="currentColor" stroke-linecap="round" pathLength="100" stroke-dasharray="100" stroke-dashoffset="3"></path></g>
            </g>
          </svg>
        </span>
      </button>
    </div>
    <button class="profile" aria-label="Fixture account"></button>
  </nav>`;

function fixtureHtml(includeRail = true) {
  return `<!doctype html>
  <html><head><style>
    :root { --color-text-tertiary: rgb(160, 160, 160); --color-usage-meter-track: rgb(65, 65, 65); }
    body { margin: 0; font: 14px system-ui, sans-serif; }
    #app-shell-sidebar { position: fixed; left: 0; top: 0; width: 52px; height: 320px; }
    nav[data-app-navigation-rail] { box-sizing: border-box; display: flex; flex-direction: column; gap: 8px; width: 52px; height: 320px; padding: 8px; }
    #spacer { flex: 1; min-height: 120px; }
    .profile { flex: 0 0 36px; width: 36px; height: 36px; border: 0; padding: 0; }
    #usage-positioner { position: relative; flex: 0 0 36px; width: 36px; height: 36px; }
    #usage { position: relative; width: 36px; height: 36px; border: 0; padding: 0; opacity: 1; }
    .meter-wrap { position: absolute; inset: 4px; display: inline-flex; width: 28px; height: 28px; }
    svg { overflow: visible; }
    #outside { position: absolute; left: 100px; top: 0; }
  </style></head><body>
    <div id="app-shell-sidebar">${includeRail ? railMarkup : ''}</div>
    <div id="outside"></div>
  </body></html>`;
}

async function installRuntime(page) {
  await page.evaluate(() => {
    const NativeMutationObserver = window.MutationObserver;
    window.__trackedObserverCount = 0;
    window.MutationObserver = class extends NativeMutationObserver {
      constructor(callback) {
        super(callback);
        this.__featureOwned = window.__insideFeatureRuntime === true;
        this.__active = false;
      }

      observe(...args) {
        if (this.__featureOwned && !this.__active) {
          this.__active = true;
          window.__trackedObserverCount += 1;
        }
        return super.observe(...args);
      }

      disconnect() {
        if (this.__featureOwned && this.__active) {
          this.__active = false;
          window.__trackedObserverCount -= 1;
        }
        return super.disconnect();
      }
    };

    window.__storedSettings = Object.create(null);
    window.__storageListeners = [];
    window.chrome = {
      storage: {
        sync: {
          get(defaults, callback) {
            callback({ ...defaults, ...window.__storedSettings });
          },
        },
        onChanged: {
          addListener(listener) {
            window.__storageListeners.push(listener);
          },
        },
      },
    };
    window.__setUsageSetting = (value, area = 'sync') => {
      const key = 'showMiniSidebarUsagePercentagesEnabled';
      const oldValue = window.__storedSettings[key];
      if (value === '__delete__') delete window.__storedSettings[key];
      else window.__storedSettings[key] = value;
      const newValue = window.__storedSettings[key];
      window.__insideFeatureRuntime = true;
      try {
        for (const listener of window.__storageListeners) {
          listener({ [key]: { oldValue, newValue } }, area);
        }
      } finally {
        window.__insideFeatureRuntime = false;
      }
    };

    window.__controllerQueryCount = 0;
    window.__countControllerQueries = false;
    for (const [prototype, names] of [
      [Document.prototype, ['querySelector', 'querySelectorAll']],
      [Element.prototype, ['querySelector', 'querySelectorAll']],
    ]) {
      for (const name of names) {
        const original = prototype[name];
        prototype[name] = function (...args) {
          if (window.__countControllerQueries) window.__controllerQueryCount += 1;
          return original.apply(this, args);
        };
      }
    }

    window.__refreshUsageRefs = () => {
      const rail = document.querySelector('#fixture-rail');
      const button = rail?.querySelector('#usage') ?? null;
      const svg = button?.querySelector('svg') ?? null;
      window.__usageRefs = {
        rail,
        button,
        svg,
        shortFill: svg?.querySelector('[data-window="short"] .fill') ?? null,
        weeklyFill: svg?.querySelector('[data-window="weekly"] .fill') ?? null,
      };
    };
    window.__refreshUsageRefs();
    window.__setOffsets = (shortOffset, weeklyOffset) => {
      window.__usageRefs.shortFill?.setAttribute('stroke-dashoffset', String(shortOffset));
      window.__usageRefs.weeklyFill?.setAttribute('stroke-dashoffset', String(weeklyOffset));
    };
  });
  await page.addScriptTag({ content: source });
}

async function waitForLabel(page, expectedLines) {
  await page.waitForFunction(
    ({ selector, expected }) => {
      const label = document.querySelector(selector);
      return (
        label &&
        label.children.length === expected.length &&
        [...label.children].every(
          (row, index) =>
            row.querySelector('[data-usage-percentage]')?.textContent === expected[index],
        )
      );
    },
    { selector: '#csp-mini-sidebar-usage-percentages', expected: expectedLines },
    { timeout: 3000 },
  );
}

async function waitForNoLabel(page) {
  try {
    await page.waitForFunction(
      () => !document.querySelector('#csp-mini-sidebar-usage-percentages'),
      null,
      { timeout: 3000 },
    );
  } catch (error) {
    const state = await page.evaluate(() => ({
      labelPresent: Boolean(document.querySelector('#csp-mini-sidebar-usage-percentages')),
      activeFeatureObservers: window.__trackedObserverCount,
      trackCount: document.querySelectorAll(
        '#usage svg path[stroke="var(--color-usage-meter-track)"]',
      ).length,
      fillCount: document.querySelectorAll('#usage svg path[stroke-dashoffset]').length,
    }));
    throw new Error(`${error.message}; state=${JSON.stringify(state)}`);
  }
}

async function settleDomWork(page) {
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  );
}

const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 420, height: 360 } });
  await page.setContent(fixtureHtml());
  await installRuntime(page);

  assert.equal(await page.locator('#csp-mini-sidebar-usage-percentages').count(), 0);
  assert.equal(await page.evaluate(() => window.__trackedObserverCount), 0);
  await page.evaluate(() => window.__setUsageSetting('true'));
  await page.waitForTimeout(20);
  assert.equal(await page.locator('#csp-mini-sidebar-usage-percentages').count(), 0);
  await page.evaluate(() => window.__setUsageSetting(true, 'local'));
  await page.waitForTimeout(20);
  assert.equal(await page.locator('#csp-mini-sidebar-usage-percentages').count(), 0);

  await page.evaluate(() => window.__setUsageSetting(true));
  await waitForLabel(page, ['83%', '97%']);
  const initialMetrics = await page.evaluate(() => {
    const label = document.querySelector('#csp-mini-sidebar-usage-percentages');
    const button = document.querySelector('#usage');
    const rail = document.querySelector('#fixture-rail');
    const bounds = (element) => {
      const rect = element.getBoundingClientRect();
      return {
        x: rect.x,
        y: rect.y,
        right: rect.right,
        bottom: rect.bottom,
        width: rect.width,
        height: rect.height,
      };
    };
    const rows = [...label.children];
    return {
      lines: rows.map((row) => row.textContent),
      percentageFontSizes: rows.map(
        (row) => getComputedStyle(row.querySelector('[data-usage-percentage]')).fontSize,
      ),
      windowFontSizes: rows.map(
        (row) => getComputedStyle(row.querySelector('[data-usage-window]')).fontSize,
      ),
      label: bounds(label),
      button: bounds(button),
      rail: bounds(rail),
      rowGap: getComputedStyle(label).rowGap,
      fontSize: getComputedStyle(label).fontSize,
      color: getComputedStyle(label).color,
      pointerEvents: getComputedStyle(label).pointerEvents,
      ariaHidden: label.getAttribute('aria-hidden'),
      rowPositions: [...label.children].map(bounds),
    };
  });
  assert.deepEqual(initialMetrics.lines, ['83% 5h', '97% wk']);
  assert.deepEqual(initialMetrics.percentageFontSizes, ['10.8px', '10.8px']);
  assert.deepEqual(initialMetrics.windowFontSizes, ['8.1px', '8.1px']);
  assert.equal(initialMetrics.fontSize, '10.8px');
  assert.equal(initialMetrics.rowGap, '6px');
  assert.equal(initialMetrics.color, 'rgb(160, 160, 160)');
  assert.equal(initialMetrics.pointerEvents, 'none');
  assert.equal(initialMetrics.ariaHidden, 'true');
  assert.ok(initialMetrics.label.width <= initialMetrics.rail.width + 0.5);
  assert.ok(initialMetrics.label.x >= initialMetrics.rail.x - 0.5);
  assert.ok(initialMetrics.label.right <= initialMetrics.rail.right + 0.5);
  assert.ok(
    Math.abs(
      initialMetrics.rowPositions[0].x +
        initialMetrics.rowPositions[0].width / 2 -
        initialMetrics.button.x -
        initialMetrics.button.width / 2,
    ) < 0.5,
  );
  assert.ok(Math.abs(initialMetrics.rowPositions[0].x - initialMetrics.rowPositions[1].x) < 0.5);
  assert.ok(initialMetrics.rowPositions[0].bottom < initialMetrics.rowPositions[1].y);
  assert.ok(Math.abs(initialMetrics.button.y - initialMetrics.label.bottom - 14) <= 0.5);
  assert.equal(await page.evaluate(() => window.__trackedObserverCount), 1);

  const scaledMetrics = await page.evaluate(async () => {
    const originalZoom = document.documentElement.style.zoom;
    const settle = () =>
      new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const measure = () => {
      const label = document.querySelector('#csp-mini-sidebar-usage-percentages');
      const button = document.querySelector('#usage');
      const rail = document.querySelector('#fixture-rail');
      const labelBounds = label.getBoundingClientRect();
      const buttonBounds = button.getBoundingClientRect();
      const railBounds = rail.getBoundingClientRect();
      const rowBounds = [...label.children].map((row) => row.getBoundingClientRect());
      return {
        width: labelBounds.width,
        railWidth: railBounds.width,
        firstRowCenterOffset: Math.abs(
          rowBounds[0].left + rowBounds[0].width / 2 - buttonBounds.left - buttonBounds.width / 2,
        ),
        rowLeftOffset: Math.abs(rowBounds[0].left - rowBounds[1].left),
        withinRail:
          labelBounds.left >= railBounds.left - 0.5 && labelBounds.right <= railBounds.right + 0.5,
        buttonGap: buttonBounds.top - labelBounds.bottom,
      };
    };
    document.documentElement.style.zoom = '125%';
    window.dispatchEvent(new Event('resize'));
    await settle();
    const zoomed = measure();
    document.documentElement.style.zoom = originalZoom;
    window.dispatchEvent(new Event('resize'));
    await settle();
    return {
      zoomed,
      restored: measure(),
      rootZoomRestored: document.documentElement.style.zoom === originalZoom,
    };
  });
  assert.ok(scaledMetrics.zoomed.width <= scaledMetrics.zoomed.railWidth + 0.5);
  assert.ok(scaledMetrics.zoomed.firstRowCenterOffset < 0.75);
  assert.ok(scaledMetrics.zoomed.rowLeftOffset < 0.5);
  assert.equal(scaledMetrics.zoomed.withinRail, true);
  assert.ok(Math.abs(scaledMetrics.zoomed.buttonGap - 17.5) < 0.75);
  assert.ok(scaledMetrics.restored.width <= 52);
  assert.ok(Math.abs(scaledMetrics.restored.buttonGap - 14) < 0.5);
  assert.equal(scaledMetrics.rootZoomRestored, true);

  await page.locator('#app-shell-sidebar').evaluate((sidebar) => {
    sidebar.style.width = '280px';
    const hiddenRailMeter = sidebar.querySelector('#usage-positioner').cloneNode(true);
    hiddenRailMeter.id = 'hidden-rail-meter';
    hiddenRailMeter.querySelector('button').id = 'hidden-usage';
    hiddenRailMeter.hidden = true;
    const footer = document.createElement('div');
    footer.id = 'sidebar-footer';
    footer.style.cssText = 'position: absolute; right: 8px; bottom: 8px';
    sidebar.appendChild(footer);
    footer.appendChild(sidebar.querySelector('#usage-positioner'));
    sidebar.querySelector('#fixture-rail').appendChild(hiddenRailMeter);
  });
  for (const [zoom, expectedGap] of [
    ['100%', 20],
    ['125%', 25],
  ]) {
    const beside = await page.evaluate(async (scale) => {
      document.documentElement.style.zoom = scale;
      window.dispatchEvent(new Event('resize'));
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const label = document.querySelector('#csp-mini-sidebar-usage-percentages');
      const icon = document.querySelector('#usage svg').getBoundingClientRect();
      const box = label.getBoundingClientRect();
      const [top, bottom] = [...label.children].map((row) => row.getBoundingClientRect());
      return {
        rowGaps: [icon.left - top.right, icon.left - bottom.right],
        verticalGap: bottom.top - top.bottom,
        centerOffset: (box.top + box.bottom - icon.top - icon.bottom) / 2,
      };
    }, zoom);
    for (const gap of beside.rowGaps) assert.ok(Math.abs(gap - expectedGap) < 0.75);
    assert.ok(Math.abs(beside.verticalGap - 6 * (expectedGap / 20)) < 0.5);
    assert.ok(Math.abs(beside.centerOffset) < 0.75);
  }
  await page.evaluate(() => {
    document.documentElement.style.zoom = '';
    document.querySelector('#app-shell-sidebar').style.width = '';
    document.querySelector('#hidden-rail-meter').remove();
    const footer = document.querySelector('#sidebar-footer');
    document.querySelector('#fixture-rail').appendChild(footer.querySelector('#usage-positioner'));
    footer.remove();
    window.dispatchEvent(new Event('resize'));
  });
  await settleDomWork(page);
  assert.equal(
    await page
      .locator('#csp-mini-sidebar-usage-percentages')
      .evaluate((label) => label.style.alignItems),
    'flex-start',
  );

  await page.evaluate(() => {
    document.documentElement.style.setProperty('--color-text-tertiary', 'rgb(90, 90, 90)');
    document.querySelector('#usage').style.opacity = '0.35';
    document.querySelector('#app-shell-sidebar').setAttribute('data-state', 'expanded');
  });
  await page.waitForFunction(
    () =>
      getComputedStyle(document.querySelector('#csp-mini-sidebar-usage-percentages')).opacity ===
      '0.35',
  );
  assert.equal(
    await page
      .locator('#csp-mini-sidebar-usage-percentages')
      .evaluate((label) => getComputedStyle(label).color),
    'rgb(90, 90, 90)',
  );
  await page.evaluate(() => {
    document.documentElement.style.setProperty('--color-text-tertiary', 'rgb(160, 160, 160)');
    document.querySelector('#usage').style.opacity = '1';
  });

  await page.evaluate(() => window.__setOffsets(17.51, 3.51));
  await waitForLabel(page, ['82%', '96%']);
  await page.evaluate(() => window.__setOffsets(17.49, 3.49));
  await waitForLabel(page, ['83%', '97%']);
  await page.evaluate(() => window.__setOffsets(0, 0));
  await waitForLabel(page, ['100%', '100%']);
  const maxValueWidth = await page
    .locator('#csp-mini-sidebar-usage-percentages')
    .evaluate((label) => ({
      width: label.getBoundingClientRect().width,
      rowsFit: [...label.children].every((row) => row.scrollWidth <= label.clientWidth),
      lines: [...label.children].map((row) => row.textContent),
      rows: [...label.children].map((row) => ({
        text: row.textContent,
        width: row.getBoundingClientRect().width,
        clientWidth: row.clientWidth,
        scrollWidth: row.scrollWidth,
      })),
    }));
  assert.ok(maxValueWidth.width <= 52);
  assert.deepEqual(maxValueWidth.lines, ['100% 5h', '100% wk']);
  assert.equal(maxValueWidth.rowsFit, true, JSON.stringify(maxValueWidth));
  await page.evaluate(() => window.__setOffsets(0, 100));
  await waitForLabel(page, ['100%', '0%']);

  await page.evaluate(() => {
    const svg = document.querySelector('#usage svg');
    const groups = [...svg.querySelectorAll(':scope > g[data-window]')];
    svg.append(groups[1], groups[0]);
  });
  await waitForLabel(page, ['100%', '0%']);

  await page.evaluate(() => document.querySelector('#usage svg [data-window="weekly"]').remove());
  await waitForNoLabel(page);
  await page.evaluate(
    (markup) => {
      document.querySelector('#usage svg').insertAdjacentHTML('beforeend', markup);
      window.__refreshUsageRefs();
    },
    `
    <g data-window="weekly"><path class="track" d="${weeklyArc}" stroke="var(--color-usage-meter-track)"></path><path class="fill" d="${weeklyArc}" stroke="currentColor" pathLength="100" stroke-dasharray="100" stroke-dashoffset="100"></path></g>`,
  );
  await waitForLabel(page, ['100%', '0%']);

  await page.evaluate(() => window.__usageRefs.weeklyFill.setAttribute('stroke-dashoffset', '101'));
  await waitForNoLabel(page);
  await page.evaluate(() => window.__usageRefs.weeklyFill.setAttribute('stroke-dashoffset', '100'));
  await waitForLabel(page, ['100%', '0%']);
  await page.evaluate(() => {
    const invalidPath = 'not-a-valid-svg-path';
    document
      .querySelector('#usage svg [data-window="weekly"] .track')
      .setAttribute('d', invalidPath);
    window.__usageRefs.weeklyFill.setAttribute('d', invalidPath);
  });
  await waitForNoLabel(page);
  await page.evaluate(() => {
    document
      .querySelector('#usage svg [data-window="weekly"] .track')
      .setAttribute('d', 'M3.6899 13.8294 A12.5 12.5 0 1 0 28.3101 13.8294');
    window.__usageRefs.weeklyFill.setAttribute(
      'd',
      'M3.6899 13.8294 A12.5 12.5 0 1 0 28.3101 13.8294',
    );
  });
  await waitForLabel(page, ['100%', '0%']);
  await page.evaluate(() => window.__usageRefs.weeklyFill.removeAttribute('stroke-dasharray'));
  await waitForNoLabel(page);
  await page.evaluate(() => window.__usageRefs.weeklyFill.setAttribute('stroke-dasharray', '100'));
  await waitForLabel(page, ['100%', '0%']);

  await page.evaluate(() => {
    const extra = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    extra.setAttribute('stroke', 'currentColor');
    extra.setAttribute('pathLength', '100');
    extra.setAttribute('stroke-dasharray', '100');
    extra.setAttribute('stroke-dashoffset', '50');
    extra.setAttribute('d', 'M6.4244 7.9652 A12.5 12.5 0 0 1 25.5756 7.9652');
    document.querySelector('#usage svg').append(extra);
  });
  await waitForNoLabel(page);
  await page.evaluate(() =>
    document.querySelector('#usage svg > path[stroke-dashoffset]').remove(),
  );
  await waitForLabel(page, ['100%', '0%']);

  await page.evaluate(() => {
    const shortTrack = document.querySelector('#usage svg [data-window="short"] .track');
    const weeklyTrack = document.querySelector('#usage svg [data-window="weekly"] .track');
    weeklyTrack.setAttribute('d', shortTrack.getAttribute('d'));
  });
  await waitForNoLabel(page);
  await page.evaluate(() => {
    const weeklyTrack = document.querySelector('#usage svg [data-window="weekly"] .track');
    weeklyTrack.setAttribute('d', 'M3.6899 13.8294 A12.5 12.5 0 1 0 28.3101 13.8294');
  });
  await waitForLabel(page, ['100%', '0%']);

  const nativeClickCount = await page.evaluate(() => {
    const button = document.querySelector('#usage');
    let clicks = 0;
    button.addEventListener(
      'click',
      () => {
        clicks += 1;
      },
      { once: true },
    );
    button.click();
    return clicks;
  });
  assert.equal(nativeClickCount, 1, 'native Usage button remains clickable');

  await page.evaluate(() => {
    const rail = document.querySelector('#fixture-rail');
    const outsideLookalike = rail.querySelector('#usage').cloneNode(true);
    outsideLookalike.id = 'outside-usage';
    document.querySelector('#outside').append(outsideLookalike);
    rail.remove();
  });
  await waitForNoLabel(page);
  await page.evaluate((markup) => {
    document.querySelector('#app-shell-sidebar').insertAdjacentHTML('beforeend', markup);
    window.__refreshUsageRefs();
  }, railMarkup);
  await waitForLabel(page, ['83%', '97%']);
  await page.locator('#outside-usage').evaluate((button) => button.remove());

  await page.evaluate(() => {
    const button = document.querySelector('#usage');
    const replacement = button.cloneNode(true);
    button.replaceWith(replacement);
    window.__refreshUsageRefs();
  });
  await waitForLabel(page, ['83%', '97%']);
  await settleDomWork(page);
  await page.evaluate(() => {
    const svg = document.querySelector('#usage svg');
    const replacement = svg.cloneNode(true);
    svg.replaceWith(replacement);
    window.__refreshUsageRefs();
  });
  await waitForLabel(page, ['83%', '97%']);
  await settleDomWork(page);
  await page.evaluate(() => {
    const oldRail = document.querySelector('#fixture-rail');
    const replacement = oldRail.cloneNode(true);
    oldRail.replaceWith(replacement);
    window.__refreshUsageRefs();
  });
  await waitForLabel(page, ['83%', '97%']);
  await settleDomWork(page);

  await page.evaluate(() => {
    const anchor = document.querySelector('#usage-positioner');
    window.__labelMutationCount = 0;
    window.__labelMutationObserver = new MutationObserver((mutations) => {
      const selector = '#csp-mini-sidebar-usage-percentages';
      const relevant = mutations.some((mutation) => {
        if (mutation.target.matches?.(selector) || mutation.target.closest?.(selector)) return true;
        return [...mutation.addedNodes, ...mutation.removedNodes].some(
          (node) => node.id === selector.slice(1) || node.querySelector?.(selector),
        );
      });
      if (relevant) window.__labelMutationCount += 1;
    });
    window.__labelMutationObserver.observe(anchor, {
      attributes: true,
      characterData: true,
      childList: true,
      subtree: true,
    });
  });

  await page.evaluate(() => {
    window.__controllerQueryCount = 0;
    window.__countControllerQueries = true;
  });
  await page.waitForTimeout(150);
  const idleQueries = await page.evaluate(() => {
    window.__countControllerQueries = false;
    return window.__controllerQueryCount;
  });
  assert.equal(idleQueries, 0, 'attached runtime does not poll while idle');
  assert.equal(
    await page.evaluate(() => window.__labelMutationCount),
    0,
    'attached runtime does not rewrite the label while idle',
  );

  const burstQueries = await page.evaluate(async () => {
    window.__controllerQueryCount = 0;
    window.__countControllerQueries = true;
    for (let index = 0; index < 12; index += 1) {
      window.__usageRefs.shortFill.setAttribute('stroke-dashoffset', String(10 + index / 10));
      window.__usageRefs.weeklyFill.setAttribute('stroke-dashoffset', String(19 + index / 10));
    }
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    window.__countControllerQueries = false;
    return window.__controllerQueryCount;
  });
  assert.ok(
    burstQueries > 0 && burstQueries < 20,
    `mutation burst should coalesce to one reconcile (count ${burstQueries})`,
  );
  await waitForLabel(page, ['89%', '80%']);
  await settleDomWork(page);
  assert.ok(
    (await page.evaluate(() => window.__labelMutationCount)) > 0,
    'meter changes update the label',
  );

  await page.evaluate(() => {
    window.__labelMutationCount = 0;
  });
  await page.evaluate(() => window.__setUsageSetting(false));
  await waitForNoLabel(page);
  await settleDomWork(page);
  assert.equal(await page.evaluate(() => window.__trackedObserverCount), 0);
  const disabledLabelMutations = await page.evaluate(() => window.__labelMutationCount);
  assert.equal(disabledLabelMutations, 1, 'disable removes only the owned label');
  const disabledQueries = await page.evaluate(async () => {
    window.__controllerQueryCount = 0;
    window.__countControllerQueries = true;
    window.__usageRefs.shortFill.setAttribute('stroke-dashoffset', '17');
    window.__usageRefs.weeklyFill.setAttribute('stroke-dashoffset', '3');
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    window.__countControllerQueries = false;
    return window.__controllerQueryCount;
  });
  assert.equal(disabledQueries, 0, 'disabled runtime does not scan after meter changes');
  await settleDomWork(page);
  assert.equal(
    await page.evaluate(() => window.__labelMutationCount),
    disabledLabelMutations,
    'disabled runtime does not write to the rail after cleanup',
  );
  await page.evaluate(() => window.__labelMutationObserver.disconnect());

  await page.evaluate(() => window.__setUsageSetting('__delete__'));
  assert.equal(await page.locator('#csp-mini-sidebar-usage-percentages').count(), 0);
  await page.evaluate(() => window.__setUsageSetting(true));
  await waitForLabel(page, ['83%', '97%']);
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide')));
  await waitForNoLabel(page);
  assert.equal(await page.evaluate(() => window.__trackedObserverCount), 0);
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow')));
  await waitForLabel(page, ['83%', '97%']);

  const latePage = await browser.newPage({ viewport: { width: 420, height: 360 } });
  await latePage.setContent(fixtureHtml(false));
  await installRuntime(latePage);
  await latePage.evaluate(() => window.__setUsageSetting(true));
  await latePage.waitForTimeout(20);
  await latePage.evaluate((markup) => {
    document.querySelector('#app-shell-sidebar').insertAdjacentHTML('beforeend', markup);
    window.__refreshUsageRefs();
  }, railMarkup);
  await waitForLabel(latePage, ['83%', '97%']);
  await latePage.evaluate(() => window.__setUsageSetting(false));
  await waitForNoLabel(latePage);
  assert.equal(await latePage.evaluate(() => window.__trackedObserverCount), 0);

  console.log(
    'Mini-sidebar usage percentage runtime fixture passed: storage gating, normalized arc parsing, stacked layout, bounded mutation work, late hydration, replacement recovery, and teardown.',
  );
} finally {
  await browser.close();
}
