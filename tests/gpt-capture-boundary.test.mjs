import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { loadDevScrapeWideContract } from './playwright/lib/devscrape-wide-core.mjs';

test('retired New GPT shortcut has no live capture state or stored account route', async () => {
  const { exports } = await loadDevScrapeWideContract();
  const [coreSource, registrySource] = await Promise.all([
    readFile(new URL('./playwright/lib/devscrape-wide-core.mjs', import.meta.url), 'utf8'),
    readFile(new URL('../extension/lib/DevScrapeWide.js', import.meta.url), 'utf8'),
  ]);

  assert.equal(
    exports.DUMP_REGISTRY.some((definition) => definition.stateId === 'probe-new-gpt-conversation'),
    false,
  );
  assert.doesNotMatch(
    coreSource,
    /GPT_CONVERSATION_PROBE_URL|openGptMenuForProbeState|gpt-conversation/,
  );
  assert.doesNotMatch(coreSource, /shortcutKeyNewGptConversation|new-gpt-conversation-item/);
  assert.doesNotMatch(registrySource, /probe-new-gpt-conversation|new-gpt-conversation-item/);
});
