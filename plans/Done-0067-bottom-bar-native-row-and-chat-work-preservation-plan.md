# Bottom Bar Native Row and Chat/Work Live Validation Plan

## Complete native header (2026-12-15)

- [x] Inspect the installed extension in Chat and Work. The current title and Share controls no longer use the obstacle slot. The fixed Chat/Work picker is a sibling of the main titlebar inside the outer header. Both forms expose `data-thread-find-composer`.
- [x] Replace selective relocation and the earlier blank-header exception with a single anchored native header. Keep the original React parents, preserve the sidebar and composer controls, and use the native sidebar trigger at narrow widths.
- [x] Follow the shell's active page across cached threads. Restore the native header on anchor loss, remove the old top allowance, and clear the wide Work tray by 4px.
- [x] Verify the unpacked build in Chrome on blank Chat, cold Work, an existing conversation, and New Chat with a retained hidden thread. Check the title menu, Share hit target, sidebar toggle, mode switch, and 300px layout.
- [x] Exercise first-send replacement in controlled Chromium without sending an account message. Cover disabled and excluded pages, idle and focus behavior, cached-page switches in both directions, and missing and replaced anchors.
- [x] Update the layout contract in `PROJECT_SPEC.md`. The original 2026-09 and 2026-10 notes below describe intermediate fixes.

## Investigation findings

- [x] Reproduced blank Chat → first message in the installed extension: `#bottomBarRight` stays connected but has zero buttons until reload.
- [x] Confirmed reload masks the transition bug: the same conversation reloads with `share-chat-button` and `conversation-options-button` inside `#bottomBarRight > #conversation-header-actions`.
- [x] Traced the missed transition to the main observer: a ChatGPT child mutation inside the moved native actions container is both relevant and inside `#bottomBarContainer`, but the all-internal guard discards it before reconciliation.
- [x] Confirmed blank Chat already hydrates `#conversation-header-actions` with a temporary-chat control; moving that pre-conversation React container causes it to disappear during the first-send route transition.

## Current app-shell repair (2026-09-27)

- [x] Inspect the live DOM: the app-shell titlebar, `form[data-chatgpt-composer]`, and `[data-thread-scroll-footer]` replace the previous IDs; the hidden disclaimer still reserves 32px and native bottom padding is 24px.
- [x] Apply spacing in a manifest stylesheet before first paint: remove the disclaimer's reserved row and leave 20px below the composer when disabled or below the bar when enabled, following the user's clarified spacing request.
- [x] Adapt the existing relocation controller to the observed semantic attributes and keep native composer controls in their own form. Preserve legacy selectors and reuse the existing observer.
- [x] Update native sidebar/New Chat forwarding and reserve the enabled bar's flow footprint with one early settings read; add no polling or layout observer.
- [x] Update the owning layout contract. The user explicitly requested no validation or testing, so no checks or extension reload were performed for this repair. Earlier plan work remains separately outstanding.

## Work composer clearance fallback (2026-10-15)

- [x] Inspect the referenced Work conversation: its composer exposes `[data-composer-body]`, has no `form[data-chatgpt-composer]` or `#bottomBarContainer`, and the enabled-bar class clears footer padding, leaving no lower gap.
- [x] Restore 20px at `[data-thread-scroll-footer]` while the composer body is present and `#bottomBarContainer` has not mounted; let the mounted bar replace that fallback.
- [x] Update the root layout contract and run the focused stylesheet check plus whitespace validation.

## Light-mode background repair (2026-10-15)

- [x] Inspect the attached conversation: the bottom-bar style makes the main surface transparent, exposing the `rgb(227, 227, 227)` page canvas instead of its native light surface.
- [x] Remove the main-background override and document native surface ownership.
- [x] Keep both themes on the native surface. The December installed check covered conversation controls in the current dark theme.
- [x] Run `node --check extension/content.js`, `npx biome check extension/content.js`, and scoped `git diff --check`; all pass. Installed verification awaits user reload because browser attachment cannot claim `chrome://extensions`.

## App-shell crash repair (2026-09-27)

- [x] Replace app-shell header-slot reparenting with CSS anchor positioning at the bottom row; native controls retain their React parent and event handlers.
- [x] Exempt these native-parent actions from the moved-slot repair check and clear positioning when conversation controls disappear. Reuse the existing controller; no extra observer or polling.
- [x] Lower the enabled bar by another 20px through native footer padding; keep the disabled composer's 20px gap.
- [x] Update the current layout contract. No tests, validation, or extension reload performed, following the user's instruction.
