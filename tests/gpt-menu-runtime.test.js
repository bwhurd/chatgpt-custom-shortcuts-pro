const assert = require('node:assert/strict');
const { readFile, readdir } = require('node:fs/promises');
const path = require('node:path');
const test = require('node:test');
const metadata = require('../extension/shared/shortcut-action-metadata.js');

const repoRoot = path.resolve(__dirname, '..');
const readProjectFile = (relativePath) => readFile(path.join(repoRoot, relativePath), 'utf8');

test('retired New GPT shortcut has no visible, runtime, or audit action', async () => {
  const [content, popupHtml, popupJs, options, settingsSchema, background, analytics, collector] =
    await Promise.all(
      [
        'extension/content.js',
        'extension/popup.html',
        'extension/popup.js',
        'extension/options-storage.js',
        'extension/settings-schema.js',
        'extension/background.js',
        'extension/analytics.js',
        'extension/lib/DevScrapeWide.js',
      ].map(readProjectFile),
    );
  const localeFolders = await readdir(path.join(repoRoot, 'extension/_locales'));
  const localeMessages = await Promise.all(
    localeFolders.map((locale) =>
      readProjectFile(`extension/_locales/${locale}/messages.json`).then((source) => [
        locale,
        source,
      ]),
    ),
  );

  assert.equal(
    metadata.SHORTCUT_ACTIONS.some((action) => action.actionId === 'shortcutKeyNewGptConversation'),
    false,
  );
  assert.equal(
    metadata.TARGET_DESCRIPTORS.some((target) => target.targetId === 'new-gpt-conversation-item'),
    false,
  );
  assert.doesNotMatch(popupHtml, /shortcutKeyNewGptConversation|label_NewGptConversation/);
  assert.doesNotMatch(popupJs, /shortcutKeyNewGptConversation/);
  assert.doesNotMatch(
    content,
    /runNewGptConversationShortcut|newGptConversationMenuItem|clickGptHeaderThenSubItemSvg|findGptMenuTrigger/,
  );
  assert.doesNotMatch(content, /shortcutKeyNewGptConversation:\s*/);
  assert.match(content, /retiredShortcutKeys[\s\S]*?'shortcutKeyNewGptConversation'/);
  assert.doesNotMatch(options, /shortcutKeyNewGptConversation:\s*/);
  assert.match(options, /delete stored\.shortcutKeyNewGptConversation/);
  assert.doesNotMatch(settingsSchema, /shortcutKeyNewGptConversation:\s*'label_/);
  assert.match(settingsSchema, /'shortcutKeyNewGptConversation'/);
  assert.match(background, /'shortcutKeyNewGptConversation'/);
  assert.doesNotMatch(analytics, /shortcutKeyNewGptConversation/);
  assert.doesNotMatch(collector, /probe-new-gpt-conversation|new-gpt-conversation-item/);
  for (const [locale, source] of localeMessages) {
    assert.doesNotMatch(source, /label_NewGptConversation|tt_NewGptConversation/, locale);
  }
});
