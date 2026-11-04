# Plan 0113: Scroll and copy-all shortcut repair

## Goal

- [ ] Diagnose the reported scroll and copy-all behavior against current ChatGPT runtime state, repair confirmed defects, and publish the verified revision.

## Current posture

- [ ] Conversation scrolling is owned by the active `.thread-scroll-container` and geometry helpers in `extension/content.js`.
- [ ] Copy All preloads lazy history by nudging the active scroller, waiting for message-count/height stability, building the clipboard payload, and restoring the visible anchor.
- [ ] Controlled fixtures cover scroll actions and 24-message lazy loading; they do not establish current live ChatGPT behavior or OS clipboard access.

## Scope

- [ ] Repair only the implicated scroll and `selectThenCopyAllMessages` runtime paths, their focused fixtures, and necessary contract documentation.
- [ ] Preserve existing shortcuts, options, permissions, and unrelated work.
- [ ] Use the authenticated shortcut workflow and publish only reviewed source plus its sanitized evidence through the GitHub connector.

## Validation

- [ ] Collect fresh authenticated target and activation evidence for probeable shortcuts; keep live account data local.
- [ ] Run focused controlled scroll/copy-all regressions and changed-file checks.
- [ ] Export current safe evidence, publish the reviewed revision, and monitor its exact GitHub Actions run.

## Done when

- [ ] Confirmed behavior matches expected scroll movement, full conversation copy, and scroll restoration; any residual live limitations are recorded.
- [ ] All required focused checks pass and the exact published revision's validation completes.

## Related specs

- [ ] `specs/0004-model-picker-and-shortcuts-spec.md`
- [ ] `specs/0006-runtime-scrape-selector-validator-spec.md`
