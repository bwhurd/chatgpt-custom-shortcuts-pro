# Plan 0082: Repair model refresh from the live catalog

## Goal and approval gate

- [x] Inspect Chat first, then Work, including every explicit model's available effort range; record structural targets and native order in [the live catalog](../specs/model-picker-live-catalog-2026-09-25.md).
- [x] Implementation approved. User authorized growing slot arrays and retiring historical refresh formats; keep shortcut dispatch and the historical audit in `Done-0076-full-keyboard-shortcut-audit-plan.md` out of scope unless a shared target change is required.
- [x] Replace popup refresh with one current-picker scan. Live acceptance remains a separate closeout gate.

## Evidence and owning files

- [x] Confirm removed pill/view/slider markers and the switch from header radios to blank-composer `aria-pressed` buttons. The catalog records both live attributes and conflicting source predicates.
- [x] Observe Chat: two explicit models, each Instant/Medium/High. Observe Work: seven explicit models in native order plus separate Default; five efforts except GPT-5.5's four. Default's five positions select recommended model/effort pairs.
- [x] Implement in `extension/shared/model-picker-selectors.js`, `extension/content.js`, `extension/popup.js`, `extension/shared/model-picker-labels.js`, and `extension/options-storage.js`. Preserve existing assignment slots; grow arrays rather than cap the inventory. Fifteen remains default compatibility padding, not a catalog/key-array ceiling.

## Implementation and acceptance

- [x] Add current pill and pressed-button mode targets, current view-toggle detection, and explicit `surfaceMode` catalog identity so Chat is not inferred as Work from a shared menu shape.
- [x] Implement one `scrapeCurrentModelPickerCatalogOnce` path: active Advanced inventory in DOM order, primary titles, sequential per-model slider scan, separate recommendation pairs, observed utilities, initial selection restoration, and storage acknowledgment before a successful response.
- [x] Remove `scrapePillModelCatalogOnce`, `scrapeIntegratedModelCatalogOnce`, and Configure-dialog refresh fallback from `scrapeModelCatalogOnce`. Historical shape notes remain in spec 0004; shortcut-only legacy handlers are outside this refresh pass.
- [x] Allow fresh dynamic model slots beyond historical defaults; preserve full key/name arrays through bootstrap, hydration, popup save and overlay copies. Preserve matched slots when catalog ids transition from an old positional alias to explicit dynamic identity.
- [x] Show surface/stage failure codes for refresh errors; reserve the open-tab message for `NO_CHATGPT_TAB`.
- [x] Review the focused change surface and retire only unreferenced legacy refresh helpers; retain shortcut-only legacy handlers.
- [x] Run the three focused fixtures, `node --check` on changed JavaScript/tests, and Biome on changed source/tests: all pass.

## One-pass repair

- [x] Add the observed structural targets to the shared selector helpers and current scanner. Refresh supports the current shell only; unsupported shapes fail explicitly rather than running historical cascades.
- [x] Make the existing coordinator scan Chat then Work with one small surface-scanner routine (validated below):
  1. Select mode and verify reciprocal `aria-pressed` state and ready pill.
  2. Open pill; expose Advanced once only if Simple is active.
  3. Read all primary model titles in DOM order, including off-viewport rows; keep Default as recommendation metadata, not an explicit model slot. Strip secondary descriptions/hints structurally.
  4. For each explicit model, reopen Advanced as needed, select its captured row, verify checked identity and Simple state, then walk the finite slider range once. Read effort label/token and index after each confirmed movement; do not scrape combined model/effort text or inactive panels.
  5. Record Default's recommended pairs separately and record only actually rendered utility capabilities. Use bounded state-based waits inside this requested operation, no permanent observer/poll loop or stacked synthetic activation sequences.
- [x] Build one in-memory complete result per surface with ordered models, per-model effort availability/index mapping, recommendation metadata and capabilities. Adapt that result to the existing catalog contract once; preserve matched slots and assigned keys. Do not use the currently selected model as an inventory fallback or merge stale cached models into a fresh successful scan.
- [x] Add complete-scan guards and await persistence before returning a surface result. Retain failed-surface snapshots and still attempt the other surface; cleanup restores initial mode and refocuses composer. Failure-injection and live proof are recorded below.
- [x] Distinguish missing tab from picker/scan failures with surface/stage codes in the existing toast UI.

## Validation and closeout

- [x] Repair the observed November trigger and Work speed-marker drift. The DOM regression reproduced the former discovery failure; the replacement selector finds exactly one visible native trigger while the old selectors find none.
- [x] Independently select every native Chat/Work model and walk its finite effort range, plus Default's recommendation pairs. The saved inventories match all observed model labels/order, effort labels/tokens/indexes and recommendation pairs; record the observations in the live catalog's November section.
- [x] Verify real popup refresh starting in Work, then in Chat with Advanced already open. User confirms both lists update, the initial mode returns, the picker closes, and both lists survive popup close/reopen. Direct storage reads corroborate advancing timestamps and the compatibility catalog matching the restored mode. No messages were sent or draft text edited.
- [x] Cover failed-surface retention, delayed storage acknowledgment, transient storage failure, both initial modes, refused/unstable restoration, and slots beyond 15 in executable fixtures. Repair the demonstrated compatibility-restoration mismatch and false-success restoration outcome; partial results keep usable grids and show their actual error.
- [x] Repair permission-free tab discovery after the user reports an initial recognition failure. The routing fixture fails without URL metadata before the repair and passes afterward. The relay now probes tab ids, pins explicit sources, retries readiness three times, and sends each scan payload once. User confirms stale pages show reload guidance and the first update after page reload works. A live read-only relay round trip returns `ok`, `modelPickerReady`, and `fromChatGptTab` true. No manifest permission changes; installed identity is verified through the loaded selector/protocol rather than inspecting the installation path.
- [x] Check assignment boundaries without resetting user preferences. Both arrays match the original capture after the first refresh; popup reopen later prunes only Chat's unavailable speed slot. Later Work bindings differ; the user says they may have changed some and asks not to pursue that investigation. Keep the current bindings. Lifecycle fixtures prove scanner/coordinator persistence does not write either assignment array; this is not a claim that every later live binding stayed identical.
- [x] Pass `npm run test:model-refresh` (six focused fixtures), `npm test` (three popup checks), `npm run validate:keys` (65 controls/eight supplemental keys), targeted Biome, syntax, text-format and diff-whitespace checks. Include the focused refresh suite in the normal shortcut-contract check.
- [x] Update the owning specs and November changelog, record the user-confirmed final installed runs, and close this plan as `Done-0082-model-refresh-live-catalog-repair-plan.md`.

## Related specs

- [x] `specs/0004-model-picker-and-shortcuts-spec.md`: catalog/profile/assignment contracts, tab routing and cleanup.
- [x] `specs/0001-adding-new-settings-spec.md`: popup/shared-label ownership; no new setting or manifest permission.
