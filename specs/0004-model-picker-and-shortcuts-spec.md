# Spec: Model Picker And Shortcuts

Use this when changing or repairing:
- popup shortcut inputs
- duplicate shortcut detection
- model picker hotkeys
- the shortcuts overlay
- ChatGPT model switching / Configure Models routing

This is the durable architecture reference for the shared shortcut and model-picker system.

## Owning files

- `shared/model-picker-labels.js`
  - canonical model-action metadata, grouped rows, label helpers, and slot expectations
- `popup.js`
  - shortcut input binding, duplicate handling, popup model-picker rendering, import/export normalization
- `popup.html`
  - visible shortcut inputs and segmented modifier controls
- `content.js`
  - runtime key handlers, shortcuts overlay, and model selector automation
- `background.js`
  - permission-free model receiver discovery and the shared model-message relay
- `settings-schema.js`
  - overlay labels/sections and popup radio-group metadata

## Fast keyboard audit

### Retiring a shortcut

- Remove retired shortcuts from popup inputs, shared settings defaults/schema, runtime action maps, shortcut metadata, analytics defaults, locale strings, and fast/live audit inventories.
- Clear existing assignments during both the install/update lifecycle and content/popup settings bootstrap so saved keys cannot reappear in the overlay or exported settings.
- Remove the shortcut's probe-only state and obsolete target selectors with the action. Preserve a regression proving the action is absent while its saved assignment cleanup remains.

Search, composer focus and Study are passive browser/CommonJS modules under `extension/shortcuts/`. `content.js` composes their dependencies once and retains the existing keyboard, IME, AltGraph and modifier gates. Compatibility globals delegate to the same instances. Other actions and generic composer-tool primitives remain in content.js; this does not require a bundler or an all-action registry migration.

Search resolves and clicks the native magnifying-glass control, including bounded narrow-sidebar preparation. Composer focus prefers the active editor/form, refuses unresolved ambiguity, and puts the caret at the end without replacing the draft. Study alone owns its temporary query and bounded wait; on failure it restores the previous markup only while the inserted draft is unchanged. The shared helper still owns native footer/inline tool removal, with the resolved composer supplied explicitly. An in-flight guard prevents overlapping Study preparation.

Each pilot exposes read-only `inspect` diagnostics through `CSPShortcuts.inspect(actionId)`: scope, prerequisites, candidate/eligible counts, matching rule, selected tag/role and `ready`, `missing`, `ambiguous`, `needs-state` or `unavailable`. Inspection never opens a menu or changes a draft. Production exports own pilot selectors/icons; development metadata derives overlapping recognition evidence and retains scrape/probe policy. A ready target or reported activation is not proof of the native outcome.

For Search Chats specifically, the focused fast check requires a newly visible Search modal with its combobox and linked listbox after trusted Alt+K, rather than a click counter or synthetic effect flag. The same checker is challenged by six broken-source mutations; commands and live-proof boundaries are in [spec 0006](0006-runtime-scrape-selector-validator-spec.md#purpose).

The canonical command is `npm run test:shortcuts:fast`; setup, filters, coverage warnings, reporting and optional live diagnostics are owned by [spec 0006](0006-runtime-scrape-selector-validator-spec.md#canonical-fast-shortcut-check). `npm run shortcuts:catalog` is the optional browser-free listing. Unknown filters and missing coverage warn at the end while available cases continue; observed behavioral or environment failures remain failures.

Controlled fixtures use the real extracted listeners/actions and recorded structural DOM states. They cover overlay hydration/dismissal, response/GPT menus, clipboard payloads (including a deterministic 48-message lazy-loading reference with a hidden previous conversation), media-control routing, upload-menu activation, composer focus/tools, Send/Stop gates, editing, sidebar/mode state, wrap and scrolling. Previous/Next Response shortcuts are temporarily disabled because the current site no longer exposes retained response-version navigation. Their popup controls, runtime bindings and canonical audit requirements are removed; startup and install/update cleanup remove their stored assignments, and import/cloud allowlists exclude those keys. Retained inert navigation helpers do not enable the feature. Shipped GSAP/ScrollTo and shared mode selectors are loaded where relevant. Modifier isolation uses trusted Playwright input and checks Control+Alt as the Windows AltGraph-equivalent chord because the driver does not expose native AltGraph state. Physical IME composition and macOS modifier permutations remain unproven; current live site compatibility is not implied.

Composer tool shortcuts use a shared icon action resolver while preserving mode-specific selected-state structure. Chat represents Create Image and Search as inline pills inside the editor. Authenticated Chat on 2026-10-21 presented selected Study as a noneditable `[data-inline-selection-pill][data-system-hint-type="tatertot"]` mention with the `#book-open-light-20` icon. Current authenticated evidence (2026-12-05) uses the codex-prefixed `#codex-icon-book-open-light-20` symbol on that mention and codex-prefixed 16/20 symbols in the Study menu; retain both current sizes and the legacy book-open symbols. Earlier layouts used a book-icon button in the active form's `[data-composer-footer-responsive]` footer; retain both removal routes. Deep Research appears as a noneditable app-link mention with the verified `app://connector_openai_deep_research` target and its icon. Work can represent a selected persistent tool as a removal button in the active form's composer footer. Remove matching inline markers in Chat, and activate the corresponding footer button for Study or Work so the app owns the state change. Scope matches to the active composer form, use the observed icon structure (Search may use a different selected icon in Work), and leave hidden, unavailable or ambiguous matches untouched. Preserve non-whitespace draft content and unrelated selections; the live Chat composer currently adds one separator space when inserting a tool marker into a nonempty draft, so do not trim adjacent whitespace without a reliable ownership signal. Study keeps ownership of its query text through its dedicated shortcut path. Live Study and Deep Research probes verify Chat mode from the observed composer-mode group's `aria-pressed` state before opening Plus; the Deep Research row is absent from Work mode. Tests retain the earlier Study footer representation and Deep Research mention structures; current installed proof also verifies native Study inline selection/removal.

Copy All Code Blocks includes code owned by an explicit `data-message-author-role="assistant"` ancestor or, when no explicit author-role ancestor exists, by the observed `data-markdown-text-style="assistant-message"` marker. An explicit non-assistant author role always excludes the block.

Add Photos + Files is a one-shot file-selection action, not a persistent tool selection. Its shortcut may open a native file chooser, but it must not treat an attached file as a toggle target. Native chooser completion, uploaded-file state, clipboard, audio and account generation remain external. The fast fixture covers each named tool action in both mode structures; live menu availability can differ by mode and must be recorded separately from controlled fixture coverage. Model fixtures preserve profile-specific positional slots, supply blank bindings only in isolated storage, and record unavailable actions as negative/inert proof. The truly empty legacy slot is a positional diagnostic; the slim-sidebar keydown refresh observer is presentation lifecycle rather than a keyboard action.

Historical measurements and accumulated targeted proof are retained in [Done-0090](../plans/Done-0090-shortcut-deferred-coverage-plan.md) and [Done-0098](../plans/Done-0098-retired-shortcut-cleanup-and-study-restore-plan.md). Historical report assembly does not imply a new combined execution.

## Shortcut normalization invariants

`ShortcutUtils` is the shared normalization layer.

Rules that must stay true:
- stored shortcut values are `KeyboardEvent.code`
- cleared shortcut values persist as NBSP (`\u00A0`)
- digits treat `DigitX` and `NumpadX` as equivalent
- duplicate detection must compare canonical codes, not raw visible text; `Digit5` and `Numpad5` are equivalent

If popup display and runtime behavior disagree, start by checking normalization before changing handlers.

## Model picker data model

The model picker has two separate but related state shapes:

- `window.MODEL_NAMES`
  - actionable visible model labels used by popup/content after hydration
  - must not keep the legacy `→` arrow entry once hydrated
- `modelPickerKeyCodesLatest` / `modelPickerKeyCodesLegacy`
  - independent persisted variable-length shortcut arrays for Work and Chat; 15 is historical default padding, not an upper limit
  - matching defaults may reuse the same keys, but later edits are never mirrored or linked
- `modelPickerKeyCodes`
  - legacy shared-array input retained only for one-time migration and backward-compatible export/import
- `modelPickerKeyCodeProfilesVersion`
  - gates the one-time shared-array split; normal popup hydration and catalog refresh never rerun it
- `modelCatalogLatest` / `modelNamesLatest`
  - Work snapshot; an explicit Work scrape writes here regardless of which ordered scraper succeeds
- `modelCatalogLegacy` / `modelNamesLegacy`
  - Chat snapshot; an explicit Chat scrape writes here regardless of which ordered scraper succeeds
- `modelCatalog` / `modelNames`
  - current-page compatibility keys used by content-script shortcut execution; dual refresh leaves them aligned with the restored initial mode
  - menu-shape inference is compatibility fallback only when no explicit Chat/Work destination is supplied
- `modelCatalogSelectedProfile`
  - sync-backed popup view preference storing internal `legacy` (Chat) or `latest` (Work)
  - defaults to Chat when absent; changing it never mutates either catalog or launches a scrape

When building shortcut groups for an explicit profile catalog, that catalog is authoritative: omit slots it does not present and never recover a missing slot from the global compatibility action table. On popup hydration, clear saved bindings for slots absent from every model/configuration in that profile's catalog, keeping array positions and bindings for actions present in another profile or dynamic model rows. The current defaults leave legacy slot 10 and latest reset slot 14 blank; legacy `o3` and latest effort/speed entries remain when their own profile catalogs expose them.
- `modelCatalog.configureOptions`
  - refreshed Configure Models entries must persist their canonical `slot`
  - dynamic configure entries must never reuse a slot, even when ChatGPT inserts a new model between existing rows
- `modelCatalog.frontendByConfig`
  - dynamic configure entries with no frontend variants, such as a scraped `4.5` row, must preserve their self row as a catalog-backed primary action
  - the self row shares the same slot as its second-row Configure Models entry, so one assigned key activates the same model from either visual position

Shared grouped rendering comes from `shared/model-picker-labels.js`, not hardcoded popup rows.

Important invariant:
- the popup and shortcuts overlay must render from the same grouped model-action source of truth
- the popup opens on its last stored Chat/Work snapshot selection, defaulting to Chat/Legacy for a new install; its segmented selector changes only the rendered snapshot and persisted view preference and never launches or changes a scraper
- the popup and overlay read the requested profile array directly at each action's persisted `slot`
- edits, clears, and resets write only the selected profile; they never modify the other profile
- pristine effort-row positions use `F1` through `F5`; pristine model and visible Model Toggles positions use sequential digits
- both profiles render shared `shortcutKeyToggleChatWork` as the first item in `Model Toggles`. Its default is Alt+W. Focus Input remains configurable and defaults to an empty binding.
- the Work profile additionally renders `Toggle Speed` when its Speed submenu is present; Chat renders only the shared Chat/Work toggle in that group
- the retired `Reset to default` slot remains storage-compatible but is rendered or activated only when a scrape explicitly records `pillResetAvailable: true`; missing or false capability data must not invent the row
- every shipped locale supplies translated `Work Models` and `Chat Models` labels of at most 15 Unicode characters

## Popup behavior

`popup.js` owns:
- binding `input.key-input` controls
- saving canonical codes
- duplicate modal behavior
- segmented Alt vs Control model-hotkey mode
- segmented Chat Models vs Work Models profile view
- model grid rendering from shared metadata

The Chat Models / Work Models selector appears first on the upper header line, followed by the Alt / Control selector. The Effort label and model-grid top edge sit 18 px lower. Alt/Control wiring targets `#mp-model-switcher-modifier-selector`; it must never use the first generic `.p-segmented-controls`. Internal storage identifiers remain `legacy` for Chat and `latest` for Work.

The popup should not invent its own model-row grouping or label rules separate from `shared/model-picker-labels.js`.

### Catalog refresh lifecycle

Chrome sync limits a single item to 8 KiB, including its key. Repeating the same effort and speed lists for each Work model can exceed that limit. For version 5 catalogs with repeated lists, `ModelLabels.compactCatalogForStorage` stores each distinct list once in `rowSets`. Values in `frontendByConfig` and `speedByConfig` then index that table. The generic and profile keys use the same representation, including when restoring the starting mode. Use `ModelLabels.expandStoredCatalog` when reading snapshots or storage changes. It also accepts earlier catalogs with inline arrays. Refresh responses and runtime caches retain full rows.

For `MODEL_CATALOG_STORAGE_FAILED`, check the accompanying Chrome error. A per-item quota error concerns the serialized key and value, even when total sync space remains. The lifecycle fixture in `npm run test:model-refresh` checks a Work catalog larger than the item limit, distinct per-model options, readback and failures during both scanning and restoration.

Current refresh uses the rendered structure catalogued in `specs/model-picker-live-catalog-2026-09-25.md`, including its November recheck: blank-composer mode buttons with reciprocal `aria-pressed`, the structural reasoning trigger, and its `data-model-picker-view` Simple/Advanced panels. One scanner reads the active Advanced rows in native order, then selects each explicit model and walks its finite reasoning-slider range. Primary titles, effort labels/tokens/indexes and Default's recommended model/effort pairs are separate data. Catalog `surfaceMode` explicitly owns Chat/Work routing. Persist only after the complete surface scan and initial-selection restoration; await the storage acknowledgment before reporting success. Grow model slots and key/name arrays without renumbering assignments or truncating to the historical default length.

On 2026-11-03 the live Chat and Work triggers no longer expose `data-codex-intelligence-trigger` or `__composer-pill`. Discover the current button through the observed `data-composer-navigation-target="reasoning"`, `data-selected-reasoning-effort`, `aria-haspopup="menu"` and Radix id attributes; associate its menu by `aria-labelledby`. Work's speed checkbox now exposes `data-max-power-selection` instead of `data-fast-mode-enabled`; that marker describes power compatibility, while `aria-checked` owns the enabled state. Retain earlier attribute formats in the shared discovery helpers. `node tests/model-picker-current-dom-fixture.mjs` verifies current trigger discovery, menu ownership, active model rows, and current/retained speed state against a controlled DOM.

The former pill-submenu, integrated-test-id and Configure-dialog **refresh scrapers** are retired. The historical notes below document previous formats and shortcut behavior; they are not fallback routes for the current refresh. Legacy shortcut-only handlers are not migrated by this refresh repair. Focused fixtures and live refresh/storage acceptance are recorded in [Done-0082](../plans/Done-0082-model-refresh-live-catalog-repair-plan.md), with the current native inventory in the live catalog's November section.

Historical refresh cascade, retained for reference:
- call the same native new-conversation helper used by the configurable New Conversation shortcut
- wait for the blank-chat native Chat/Work radio group, then remember its selected mode
- select Chat by structural radio order and run the existing catalog scraper into the Chat/Legacy snapshot
- select Work and run the existing catalog scraper into the Work/Latest snapshot
- in cleanup, collapse any model menus or Configure dialog opened by either scrape, restore the initially selected Chat/Work mode, and make the generic `modelCatalog` / `modelNames` compatibility keys match that restored mode

Mode selection must use the blank-chat two-radio structure and reciprocal checked state, not localized Chat/Work labels. Before scraping or completing restoration, the reciprocal radio state and the same visible composer model button must remain stable for a bounded dwell period. A failure on one surface must not prevent the coordinator from attempting the other surface, and cleanup must run for success and failure.

Chat is a hybrid selector surface: current GPT models use the compact two-submenu Power/Advanced shell, while selecting o3 changes the same surface to the integrated Intelligence menu. One Chat scrape must retain the GPT model/effort rows already collected from the compact shell, collect o3 effort rows from the integrated shell, and switch or restore model names through whichever shell is currently active.

Model actions and hidden scrape model switches must choose the route from the currently open menu shape. A cached catalog may advertise pill capabilities for both shells, but it must not force an integrated o3 menu through the pill-only action path. Compact scrape switches must re-assert the structural Advanced expansion immediately before opening Model, and an integrated scrape must fail rather than persist a catalog missing any discovered model's effort rows.

Visible model-picker shortcut actions are serialized until the current picker closes. A missing effort row (for example Max on GPT-5.5) is a valid unavailable action: it must not change the model and must leave the picker closed. Hidden scrape actions remain independent of the visible-action queue.

Catalog refresh owns catalogs and names only. It must not read, rewrite, normalize, reseed, or repair either model-picker shortcut array. Profile-change events only switch the active profile cache and never alter stored assignments. Popup startup has a separate repair boundary: after defaults, one-time profile migration, and catalog-based unavailable-slot pruning, it normalizes one stable sync snapshot before exposing shortcut controls, as defined by the duplicate-shortcut safeguard below.

Failed scans retain that surface's last valid snapshot. After restoring the initial mode, cleanup also restores its compatibility catalog from the retained snapshot if that surface's new scan failed. A refused or unstable initial-mode restoration returns `CHAT_WORK_INITIAL_MODE_RESTORE_FAILED`; partial results keep their usable grid and show the actual error in the existing toast. `npm run test:model-refresh` exercises DOM discovery, dual-surface coordination, asynchronous storage acknowledgment, failed-surface retention, refused/unstable restoration, unavailable-slot cleanup and shortcut-write boundaries; the normal shortcut-contract check includes it.

For current integrated model catalogs, native-menu model hints resolve exact catalog labels to persisted slots. An uncatalogued live model receives no positional fallback binding; inserted native rows must not borrow another model's shortcut. Refreshing the catalog establishes its own model identity and slot through the existing catalog lifecycle.

Native Chat/Work selection waits for both structural mode buttons to be visible and actionable before clicking. Disabled loading controls do not satisfy the bounded readiness wait; timeout leaves the action unsuccessful rather than treating a refused click as a completed switch.

`Toggle Chat / Work` uses the same native New Conversation helper as the configurable new-chat shortcut. On a nonblank conversation it starts a blank conversation, waits 500 ms for the native two-radio surface selector, then selects the unchecked radio. On an already blank conversation it toggles directly. Runtime detection uses structural radio order and reciprocal checked state, never localized labels.

## Shortcuts overlay parity

The overlay in `content.js` must stay aligned with the popup:
- same grouped model rows
- same label source
- same assigned-only shortcut visibility rules
- same shared styling contract with `popup.css`
- same ephemeral Chat/Work segmented view, defaulting to Chat/Legacy each time the overlay opens
- the requested profile's own shortcut array read directly at `action.slot`

The overlay profile selector reads `modelCatalogLatest` / `modelNamesLatest` and `modelCatalogLegacy` / `modelNamesLegacy` directly from the settings snapshot. Unlike the popup selector, the overlay remains ephemeral and defaults to Chat/Legacy each time it opens. Switching it only replaces the overlay model grid; it does not persist a selected tab, mutate either catalog, or launch a scrape.

Key wiring:
- overlay open key comes from `shortcutKeyShowOverlay` in storage and ships as `Alt + .` (`Period`) by default
- overlay grouping comes from `settings-schema.js` `shortcuts.overlaySections`
- overlay labels come from `settings-schema.js` `shortcuts.labelI18nByKey`
- fallback is key-name text only when no better label exists
- assigned popup shortcuts should render in the overlay through that same schema path; the overlay opener is not a permanent exception
- Escape stored shortcut values and storage-derived property names for their HTML text or attribute context before inserting generated overlay markup.

If a shortcut shows in the popup but lands in the overlay “Other” bucket unexpectedly, check the schema mapping before changing overlay rendering.

## Runtime shortcut activation

For ChatGPT-native actions that now have first-party customizable shortcuts, prefer direct DOM activation over simulating the old native keystrokes.

Keywords worth `rg` first:
- `shortcutKeySearchConversationHistory`
- `shortcutKeyActivateInput`
- `shortcutKeyNewConversation`
- `shortcutKeyToggleSidebar`
- `create-new-chat-button`
- `search-conversation-button`
- `stage-sidebar-tiny-bar`
- `prompt-textarea`
- `unified-composer`

Current direct-DOM pattern:
- keep the user-configurable shortcut in the normal runtime handler map
- resolve the live ChatGPT control by stable `data-testid`, structural selector, or inspector-confirmed non-localized DOM shape
- use a narrow storage migration when changing a shipped default key such as `KeyK` to `Comma`
- do not leave temporary standalone IIFEs in parallel once the main shortcut path owns the action

The current app shell's sidebar toggle exposes `data-app-shell-sidebar-trigger="true"`; the narrow header uses `aria-controls="browser-sidebar-popover"`. In the collapsed mini rail, the observed open sequence is the Home destination (`data-sidebar-destination="builtin:home"` plus `data-slate-sidebar-peek-area="home"`), followed by the mini header `button[aria-label="Toggle sidebar"][aria-controls="app-shell-sidebar"]`. Keep the pointer over Home while the peek header is exposed; leaving the peek area can hide the mini header before its toggle is clicked. Use the already visible mini header toggle directly to close. The button's `aria-expanded` has disagreed with the rendered rail state, so use visibility of that exact mini header control to choose the direct-close versus Home-then-open path. The current global New Chat control exposes `data-initial-home-action="new-chat"` and the observed icon path prefix `M8.16675 2.50127`. Project-scoped actions can reuse that icon, so scope the runtime selector to the data attribute and never use the icon alone. Keep the observed titlebar path and test-ID selectors as compatibility fallbacks. The bottom bar's static controls use the same native actions as shortcuts.

Search Chats recognizes the October 10 observed SVG sprite fragments `#magnifying-glass-lg-light-16` and `#magnifying-glass-lg-light-20`, plus the December 2026 app-shell rail's observed `#codex-icon-magnifying-glass-lg-light-16`. The current button has neither a test ID nor `data-sidebar-item`. The prior paths `M9.16211 2.37976` and `M7.32849 1.91016`, older `data-testid="search-conversation-button"`, structural sidebar adjacency, legacy sprite fragments and narrow-popover opening remain compatibility fallbacks. Runtime, audit metadata and collector openers must recognize the same observed control. Keep selectors language-agnostic and ground fallback changes in a current DOM capture. On the observed collapsed app-shell rail, the collector reveals Search with the native `Control+Shift+S` shortcut and verifies the resulting expanded sidebar control before capture.

The current native composer Send button can be an enabled `type="submit"` control without either legacy identifier; its observed arrow begins `M9.33467 16.6663`. During generation the same composer form exposes a `type="button"` square Stop control beginning `M4.5 5.75C4.5 5.05964`. Resolve those glyphs within one rendered form containing the visible contenteditable textbox, reject ambiguous or disabled controls, and retain explicit legacy selectors. Ctrl+Enter must reject Stop state. Runtime, collector and target metadata share that observed structure. Collector selectors passed to native DOM APIs must be valid CSS; Playwright's `:visible` belongs only in Playwright locators. The headless native-button regression checks real browser parsing and hidden, disabled and unrelated-form controls.

The ChatGPT app-shell changed several message-action labels, test IDs, and SVG targets after the earlier observations. Use the [live shortcut-target catalog](chatgpt-shortcut-target-catalog-2026-09-27.md) as a dated September 2026 comparison snapshot, not current runtime authority; it distinguishes confirmed mismatches from targets that require a different UI state. Do not copy a prior localized label or icon fragment into a new handler without current DOM evidence. Keep runtime selectors language-agnostic.

For dev-only runtime selector validation, the deterministic shortcut inventory should derive from:
- `extension/shared/shortcut-action-metadata.js` for explicit shortcut validation metadata
- `extension/shared/model-picker-selectors.js` for the model-picker opener selector contract shared with `content.js`
- `shortcutDefaults` for the shipped shortcut universe
- `keyFunctionMappingAlt` for active runtime handler ownership
- `settings-schema.js` for user-facing labels and overlay sections

If a runtime shortcut is intentionally handled outside the main handler map, the validator inventory must mark that explicitly rather than treating it as an accidental missing handler.

New runtime shortcut actions must add an explicit metadata row in `extension/shared/shortcut-action-metadata.js` at the same time as the default or handler change. The row must declare the action id, validation mode, ordered target refs, required scrape state refs, activation probe classification, and any manual-only or not-applicable reason. The Playwright validator uses `content.js` only for completeness guards; it must not infer targets from arbitrary handler bodies.

Activation probe metadata is the source of truth for future live shortcut checks. Use executable modes only for no-token-safe probes whose expected target can be verified deterministically, such as `click-target` for a stable button or `focus-target` for the composer input. Stateful, multi-step, token-spending, native-dialog, manual-only, or not-applicable shortcuts must be explicitly classified instead of left for the runner to guess.

Edit and Send Edit operate on Chat conversations. Work conversations do not expose these controls; validation must prepare an owned Chat conversation before asserting the Edit target rather than reporting the expected Work absence as a selector failure.

### Composer expansion

Quick Clicks contains the unassigned **Toggle Composer Expansion** shortcut. UI Tweaks contains the **Auto-expand Composer** checkbox, which defaults to off. Both use the active editor's form and its unique rendered, enabled `button[type="button"][data-composer-expand-toggle]`. Chat exposes `form[data-chatgpt-composer]`. Work can use the recognized ProseMirror editor inside `form[data-thread-find-composer="true"]`. The button's `aria-pressed` gives the native state. An expandable `[data-composer-body]` corroborates the state with `data-composer-expanded` when present. Targeting uses structural markers across languages and leaves draft markup, selection and native controls under ChatGPT's ownership.

Auto-expand watches the focused composer for late button availability. A manual collapse holds through the current composer focus session, including the native button's own editor refocus. A trusted outside app click runs first. The extension rechecks the same native button before collapsing and restores the outside focus if the native collapse steals it. A focused outside dialog can block background pointer events and apply `aria-hidden` to an ancestor of the still-rendered composer. The deferred collapse may use the exact previously eligible button through that dialog mask. A hidden, disabled or replaced target remains inert. Changing routes, replacing the active editor or disabling the setting cancels stale work.

### Conversation scroll target ownership

ChatGPT retains previous conversations in connected but hidden panels after navigation. Resolve the rendered `.thread-scroll-container` on each scroll action and scope message-unit, role-wrapper, and legacy-turn lookup to that container. A document-wide common ancestor can combine hidden and current messages and incorrectly target the non-scrolling document root. Legacy layouts without the native container may use rendered connected messages and their shared scrollable ancestor; the document fallback must have a real scroll range.

One/two-message stepping, top/bottom actions, and PageUp/PageDown takeover share this active-container lookup. Animation updates and delayed settling must stop when their container is hidden or detached. PageUp/PageDown must respect negative scroll positions for `column-reverse` as well as ordinary positive positions.

Select + Copy All resolves messages, lazy-load fingerprints, and restoration anchors within the rendered conversation scroller. Hidden previous conversations must not contribute messages or override the current layout's message format. Preloading may need more than eight older-message batches; copy only after the active scroller settles within the bounded pass limit. If the saved scroller becomes hidden or detached during loading, abort without copying or restoring into another conversation.

For a reload-works/navigation-fails report, compare the visible and hidden conversation scrollers before and after an in-page switch. `isConnected` alone does not establish current conversation ownership. Validate A → B → A without intervening reloads; an initial-page geometry fixture cannot prove this contract.

### Response thread navigation contract

- Ordinary Alt-domain shortcuts require Alt/Option without Shift or either control-like
  modifier. Primary-Control+Alt (Ctrl+Alt on Windows/Linux, Command+Option on macOS) is
  reserved exclusively for the Previous/Next preview shortcuts below; unmatched compound
  chords must pass through without falling back to an ordinary Alt action. This preserves
  layout text entry such as German `Ctrl+Alt+Q` for `@`, even when Chromium does not report
  `AltGraph`.
- Resolve a response navigator structurally as a `div.tabular-nums` counter with button siblings on both sides; do not identify it from localized text or a bare `<` / `>` glyph.
- Alt+Previous and Alt+Next scroll to and click the lowest visible enabled button for their direction. Disabled direction buttons are not actionable fallbacks.
- Ctrl+Alt+Previous and Ctrl+Alt+Next are scroll-only previews: they never click a response button.
- Repeated Ctrl+Alt+Previous moves upward through navigator groups and wraps from the top group to the bottom group.
- Repeated Ctrl+Alt+Next moves downward through navigator groups and wraps from the bottom group to the top group.
- Preview traversal must tolerate scroll-boundary clamping. Do not infer the current preview solely from exact pixel centering.
- ChatGPT may mount additional navigator groups only after directional scrolling. At a mounted-list edge, scan to that direction's real scroll boundary and rescan before deciding to wrap.

If a report shows a shortcut as static `PARTIAL` but the same action has a passing live probe, treat that as a resolved state-specific target rather than a broken shortcut. The Dashboard and Top Follow-Up sections should be used for routine repair priority; the Details tab preserves static scrape diagnostics for deeper investigation.

Retired shortcut actions are removed from shipped settings and shortcut surfaces, and update cleanup clears their stale stored assignments. The `shortcutKeyRegenerateAskToChangeResponse` option, dispatch path and target are retired because the current interface no longer exposes its contextual retry input; imports must not restore the removed key. `shortcutKeyStudy` is active and configurable with a blank default. It opens the composer `+` menu, appends the `study` query without replacing the draft, and selects the live Study target by its verified icon; the selected inline pill or compatible footer button is the toggle-off state. Deep Research is selected as an app-link mention from the Chat-mode `+` menu; do not assume the row exists in Work mode. The retired standalone Thinking Standard/Extended shortcut keys are removed while the separate model-effort and Pro actions remain.

Dictation controls resolve inside the observed composer form. Current start uses the `microphone-light-16` / `microphone-light-20` SVG symbols, distinct from Voice. Active Cancel and Stop use `xmark-lg-light-20` and `stop-fill-light-20`; Transcribe uses `arrow-up-lg-light-20` only with the active Cancel/Stop context, so an ordinary Send control cannot substitute. Keep the previously verified SVG path alternatives for older layouts. Current symbol controls do not require a `type` attribute. Live setup waits for active controls after microphone acquisition rather than treating its loading spinner as an active dictation state.

## Runtime model switching

For the current Chat and Work picker (`[data-model-picker-view]`), shortcut execution must use the active model catalog and only rows in the active panel. Model shortcuts open Advanced once, resolve the catalog option by its primary row title, activate it once, and verify the checked row before saving the selection. Effort shortcuts use the active Simple panel's `[data-reasoning-slider="true"]` control and the current model's catalog `sliderValue`; when Work's native Default row is selected, use the active model profile's catalog mapping or the semantic slider offset. Never activate a mounted inactive row or fall through to a legacy action after recognizing the current picker. Preserve legacy selector paths only when the current picker marker is absent.

`window.toggleModelSelector` in `content.js` must support:
- current single-level ChatGPT model menus
- older submenu-based layouts if that path returns

Do not assume the submenu path always exists.

Thinking effort shortcuts must support both current account surfaces:
- Configure-dialog route: `#thinking-effort-selection-label` plus controlled `role="listbox"` options
- Model-selector route: `data-model-picker-thinking-effort-action` opens a `role="menu"` with `menuitemradio` Standard/Extended options

For the integrated first-level model menu, map the semantic effort label even when ChatGPT appends a model-version badge inside the same row (for example, `Instant` plus `5.5`). The badge is metadata, not part of the effort label; catalog refresh, popup first-row rendering, and exposed-menu shortcut hints must continue to recognize the effort option.

The three-submenu pill must expose shortcut hints in all three open submenus:
- Model rows use the existing catalog-backed model action mapping.
- Effort rows use the active catalog's shared popup-primary action order and slots.
- Both Speed radio rows display the one `toggle-speed` utility shortcut because that shortcut toggles between the two states.

Both current surfaces now open as compact Power menus. Their direct Advanced control is identified structurally as the non-submenu `role="menuitem"` with `aria-expanded`; never select it by localized text. Before scraping, model selection, effort selection, speed toggle, reset, or fallback hint discovery, click that control only when it is collapsed and wait until the required Model and Effort triggers are ready. Chat exposes those two submenus; Work adds Speed as a third submenu. Older two- or three-submenu menus without this control remain valid and must not be rejected.

The current integrated Work picker uses a two-step model route: open the composer pill, then click the central model/effort `role="menuitem"[data-interactive="true"][aria-expanded]` inside `[data-model-selection-view="true"]`. Its visible model and effort strings are dynamic and localized; they are not selector inputs. That trigger switches the same menu to the in-place Advanced panel, whose rows must be read structurally from `[data-testid="composer-model-picker-slider-advanced-view"][data-active="true"]`. A native `Default` row remains visible for ChatGPT's own `Alt+F5`, but is not persisted as an extension model slot; all observed model rows after it retain distinct catalog action ids and slots.

When hydrating a Work catalog, the popup must preserve those scraped action ids and row order. It must not re-infer the first dynamic row as the static latest action, and stale persisted `configure-latest` aliases from the native `Default` row must be dropped rather than rendered as a duplicate model.

Catalogs persist `pillSpeedMenu` and `pillResetAvailable` from the observed menu. Popup/overlay utilities must follow those capabilities: never invent Speed for Chat or Reset when ChatGPT did not render the corresponding control.

The integrated picker exposes Speed as a single `role="menuitemcheckbox"`. The current Work picker places `data-fast-mode-enabled` on a descendant of that checkbox. Earlier pickers placed `data-fast-mode-enabled` or `data-max-power-selection` on the checkbox itself. Read the checkbox's `aria-checked` for selection and skip inactive panels. Catalog refresh persists `integratedSpeedMenu`, which exposes `Toggle Speed` in Work Models. Opening the Work picker also repairs a cached integrated Work catalog that incorrectly recorded Speed as absent. The repair can restore the unused default binding when that catalog had dropped it. The native control keeps its layout and receives only its configured utility hint, positioned below the icon. Reset uses its own structural row and `integratedResetAvailable` capability.

The integrated simple Power slider is an effort control, not a model-list hint target. Show no shortcut labels on the horizontal effort slider or its ticks; specifically remove ChatGPT's native `Alt+F4` label there. Effort shortcuts must still target this control: when Advanced is active, close the mounted picker and reopen the composer pill so the simple slider is live, then activate the matching structural tick directly. If a future shell omits tick metadata, a bounded `role="slider"` keyboard fallback may move the range. The integrated reset row's native hint is hidden before the extension's configured `Alt+key` utility hint is placed below its icon.

For a known Work `configure-option` shortcut, activation opens the structurally first submenu trigger and verifies that its controlled menu is the Model menu before selecting the catalog action directly. Full submenu discovery and hint scanning are fallback paths only when that verified direct route fails.

Runtime shortcut resolution first selects the current native Chat/Work profile, scans only that profile's presented slots for the assigned code, and dispatches the exact matching action. On a blank conversation, the native two-radio state and captured mode changes own profile selection. After those radios disappear, the live shared composer trigger identifies Work structurally by its `[data-animated-slider-trigger="true"]` wrapper; the same trigger without that wrapper identifies Chat. Catalog/menu inventory scanning remains a fallback for DOM activation, not a way to discover the user's stored assignment.

Pill hint discovery must follow structural menu relationships (`role`, `aria-controls`, open/visible state, direct radio-row order, and shared submenu classification), never localized `Model`, `Effort`, `Speed`, or option text. Keep the older integrated and Configure-dialog hint functions active as the Legacy fallback path.

After a successful runtime model, effort, speed, reset, or legacy model-picker selection, focus the visible composer input so Radix dismisses the picker. Catalog refresh uses the same composer-refocus helper in cleanup, including fallback and failure exits, so no scrape path leaves the menu open.

Duplicate shortcut checks must iterate the exact sparse slot numbers in the relevant catalog-backed presentation groups; action count must never be treated as a contiguous array boundary.

Keep the older assistant icon fallback as a last resort for accounts that still expose that route.

The Configure Models path should stay language-agnostic:
- `data-testid=\"model-configure-modal\"`
- nearby `#model-selection-label`
- `button[role=\"combobox\"][aria-controls]`
- controlled `role=\"listbox\"` / `role=\"option\"`
- `data-testid=\"close-button\"`

## Duplicate detection rule

Duplicate handling depends on model-hotkey mode:
- normal popup shortcuts and model slots do not always share the same conflict set
- the active Alt vs Control model-picker mode changes which assignments should conflict

If duplicate prompts feel inconsistent, inspect the active modifier mode first.

### Duplicate-shortcut safeguard invariant

- If a change touches shortcut editing, shortcut normalization, shortcut save flows, import/restore flows, model picker controls tied to shortcuts, or the shortcuts overlay, keep duplicate-shortcut detection and blocking working.
- Preserve duplicate-shortcut safeguards for add, edit, import, and restore paths unless the task explicitly changes duplicate-handling behavior.
- A model edit checks only the selected profile plus same-modifier global shortcuts. A global shortcut edit checks both profiles because that command is available in either mode.
- The same canonical code may appear once in Chat and once in Work. Matching defaults are allowed; cross-profile reuse must not trigger a duplicate prompt or clear either assignment.
- Within one profile, assigning an already-used canonical code transfers ownership deterministically as one user edit: clear the old owner, then write the exact requested slot. Never renumber, autofill, mirror, or reorder other assignments.
- Popup startup waits for default seeding and one-time profile migration/filtering, then repairs duplicates in a stable full sync snapshot using the effective model modifier and both profile registries. Canonical scalar shortcut owners claim matching-modifier keys before model slots; within each profile, utility actions claim before supported model slots in ascending slot order. Scalar losers are cleared to NBSP and model losers to an empty string; supported profile positions and cross-profile reuse remain intact. When present, the `modelPickerKeyCodes` compatibility snapshot is aligned to normalized Chat so it cannot retain stale duplicate values. Startup verifies the persisted patch before hydrating controls. Pending or failed repair keeps shortcut controls hidden, with existing error feedback on failure.
- Startup filtering prunes model codes only from slots absent from every configuration in their profile. Catalog refresh and profile switching do not otherwise reseed supported assignments.
- Import, local persistence after Drive restore, export and clear/reset boundaries use the same deterministic full-snapshot normalizer as startup, preserving nonduplicate supported customizations and existing confirmations. Profile arrays remain independent; the compatibility field is aligned to Chat after normalized profile writes. Focused popup fixtures prove these boundaries. Runtime storage propagation is covered by a controlled fixture; the available live Chrome/CDP acceptance remains in [active 0099](../plans/0099-popup-shortcut-duplicate-scrub-plan.md).

## Tab-targeting invariant

This extension does not request the `tabs` permission.

That means popup/background routing for ChatGPT actions must not depend on URL-filtered `chrome.tabs.query({ url: ... })`.

Safe targeting patterns are:
- `sourceTabId`
- `active/currentWindow`
- `active/lastFocusedWindow`
- remembered explicit tab ids
- ids from an unfiltered tab query, verified by the extension's own read-only content-script probe

All popup model messages delegate to the background relay. With no explicit source, it orders current/last-focused active ids, the remembered id, and remaining tab ids, then asks `CSP_MODEL_PICKER_PING` to identify a ready top-frame receiver. Discovery never requires `tab.url` and never opens or changes a model menu. An explicit live source stays pinned: a stale receiver reports `CHATGPT_TAB_RELOAD_REQUIRED` rather than running the refresh in another tab. Three bounded readiness attempts cover initial script loading; the state-changing payload runs once after readiness is confirmed. With candidate tabs but no receiver, return `NO_RESPONSIVE_CHATGPT_TAB` and show the localized open/reload guidance. `NO_CHATGPT_TAB` is reserved for absent candidate ids or a closed explicit source.

Extension reload invalidates existing content-script connections; the page must be reloaded to run the new content scripts. The relay reports this state without adding scripting/host/tabs permissions, reinjecting runtime code, or automatically reloading a page with a draft. Chrome's [Tabs API](https://developer.chrome.com/docs/extensions/reference/api/tabs) defines id-based messaging and connection failures; the [Chromium Extensions reload discussion](https://groups.google.com/a/chromium.org/g/chromium-extensions/c/fXtAiOSI__4) explains the stale receiver after extension reload. The default-locale reload message falls back through Chrome's [documented message lookup](https://developer.chrome.com/docs/extensions/reference/api/i18n#search-for-messages).

Do not “fix” a model-picker routing bug by adding `tabs` permission unless the user explicitly approves it.

## Common failure modes

### Popup key looks right but runtime shortcut does nothing

Usually means one of:
- value saved as visible text instead of `KeyboardEvent.code`
- content shortcut defaults/handler map missing the key
- duplicate clearing silently overwrote the assignment

### Overlay label or grouping is wrong

Usually means one of:
- key missing from `settings-schema.js` `labelI18nByKey`
- key missing from `overlaySections`
- popup and overlay are not using the same shared metadata path

### Model labels drift after import/restore

Check `specs/0003-cloud-sync-and-settings-data-flow-spec.md`.

The auto-managed `modelCatalog*` and `modelNames*` scrape snapshots are intentionally excluded from export/import/Drive flows.

## Repair checklist

When this subsystem breaks:
1. verify the stored value shape is still canonical `KeyboardEvent.code`
2. verify popup and overlay still share grouped model metadata
3. verify the key exists in schema label/section maps when user-visible
4. verify the runtime handler map still consumes the stored key
5. verify model-targeting code still uses the no-`tabs` permission routing invariant
