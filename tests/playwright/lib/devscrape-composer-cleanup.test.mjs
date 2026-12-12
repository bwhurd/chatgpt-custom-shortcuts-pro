import assert from 'node:assert/strict';
import test from 'node:test';

import { chromium } from 'playwright';
import {
  clearComposerDraftForBlankHomeAudit,
  waitForVerifiedBlankConversationAfterShortcut,
} from './devscrape-wide-core.mjs';

test('blank-home cleanup preserves unknown drafts and clears only an allowlisted audit prompt', async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.route('https://chatgpt.com/**', (route) =>
      route.fulfill({
        contentType: 'text/html',
        body: '<main><form data-thread-find-composer="true"><div id="prompt-textarea" contenteditable="true" role="textbox"></div></form></main>',
      }),
    );
    await page.goto('https://chatgpt.com/');
    const composer = page.locator('#prompt-textarea');

    await composer.fill('preserve this unrecognized draft');
    const preserved = await clearComposerDraftForBlankHomeAudit(page);
    assert.equal(preserved.status, 'preserved', JSON.stringify(preserved));
    assert.equal(await composer.textContent(), 'preserve this unrecognized draft');

    await composer.fill(' ');
    const structuralWhitespace = await clearComposerDraftForBlankHomeAudit(page);
    assert.equal(structuralWhitespace.status, 'cleared', JSON.stringify(structuralWhitespace));
    assert.equal(await composer.textContent(), '');

    await composer.evaluate((element) => {
      element.innerHTML =
        '<span data-inline-selection-pill data-system-hint-type="picture_v2" data-system-hint-label="Create image" contenteditable="false">Create image</span><span>\u200b</span>';
    });
    const selectedToolOnly = await clearComposerDraftForBlankHomeAudit(page);
    assert.equal(selectedToolOnly.status, 'clean', JSON.stringify(selectedToolOnly));
    assert.equal(await composer.locator('[data-system-hint-type="picture_v2"]').count(), 1);

    await composer.evaluate((element) => {
      element.append(document.createTextNode(' preserve this unrecognized draft'));
    });
    const selectedToolWithDraft = await clearComposerDraftForBlankHomeAudit(page);
    assert.equal(selectedToolWithDraft.status, 'preserved', JSON.stringify(selectedToolWithDraft));
    assert.match(await composer.textContent(), /preserve this unrecognized draft/);

    await composer.fill('this is a message I sent');
    const cleared = await clearComposerDraftForBlankHomeAudit(page);
    assert.equal(cleared.status, 'cleared');
    assert.equal(await composer.textContent(), '');

    await composer.fill(
      'For the keyboard audit fixture, reply only with two fenced JavaScript code blocks. In the first, include a single 240-character string on one physical line so horizontal wrapping can be observed. In the second, include only: const auditCodeBlock = 2;. Do not add prose.',
    );
    await waitForVerifiedBlankConversationAfterShortcut(
      page,
      'https://chatgpt.com/c/audit-owned-source',
      500,
      { clearAuditOwnedDraft: true, scope: 'test:new-conversation-postcondition' },
    );
    assert.equal(await composer.textContent(), '');

    await composer.fill('preserve this unrecognized draft');
    await assert.rejects(
      waitForVerifiedBlankConversationAfterShortcut(
        page,
        'https://chatgpt.com/c/audit-owned-source',
        500,
        { clearAuditOwnedDraft: true, scope: 'test:unknown-draft-postcondition' },
      ),
      /unrecognized composer draft was preserved/,
    );
    assert.equal(await composer.textContent(), 'preserve this unrecognized draft');
  } finally {
    await browser.close();
  }
});
