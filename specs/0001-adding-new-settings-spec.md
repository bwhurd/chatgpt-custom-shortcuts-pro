# Spec: Adding New Settings

This file is the durable reference for adding new settings to ChatGPT Custom Shortcuts Pro.

Use it when you need to add:
- a new popup toggle
- a new slider, color value, or other non-boolean option
- a new content-consumed setting
- a new early bootstrap gate
- a new setting that must survive import/export, cloud sync, and legacy installs

This is not a backlog file. It is a repair and implementation reference.

## Why this exists

`AGENTS.md` already has a short wiring map, but the full setting path in this repo is easy to miss because defaults, popup seeding, export/import, content hydration, and early bootstrap code do not all live in one file.

This reference explains the full path and the common failure modes.

## Core rule

`chrome.storage.sync` is the single source of truth for settings.

Everything else should either:
- seed from it
- render from it
- or gate behavior from it

If a new setting does not flow back to `chrome.storage.sync`, it is not really wired.

## File responsibilities

### `options-storage.js`

This is the storage source of truth.

Why it matters:
- defines `OPTIONS_DEFAULTS`
- controls first-run stored defaults
- controls which keys are considered real option keys
- drives cloud sync allowlisting through `OPTIONS_DEFAULTS`
- is the safest place to keep back-compat/migration logic

If a setting is missing here:
- popup guardrails may warn
- first-run storage may not seed it
- cloud save/restore may ignore it
- legacy installs may behave inconsistently

### `popup.js`

This is the popup default and import/export source of truth.

Why it matters:
- `DEFAULT_PRESET_DATA` is used for popup seeding
- export/import allowlisting depends on the popup defaults set
- popup warnings check `data-sync` keys against defaults

Important detail:
- `DEFAULT_PRESET_DATA` is built from `OPTIONS_DEFAULTS`, then overridden by `EXPLICIT_PRESET_OVERRIDES`
- for user-facing settings, especially toggles and non-boolean popup values, check whether the key should also exist in `EXPLICIT_PRESET_OVERRIDES`

### `popup.html`

This is the user-visible control.

Why it matters:
- generic popup sync wiring depends on `data-sync`
- label order and section placement live here
- tooltip wiring lives here

### `settings-schema.js`

This is the shared content-side settings contract.

Why it matters:
- `content.visibilityDefaults` seeds `window.<settingKey>` in `content.js`
- `visibilityExtraKeys` handles non-boolean content values fetched alongside those defaults
- popup radio-group definitions live here

### `content.js`

This is where most content-consumed settings become behavior.

Important split:
- normal content settings can rely on schema-driven `window.<settingKey>`
- very early behavior cannot

### Early bootstrap files

These run before normal content hydration.

Important rule:
- if a feature must be gated at `document_start` or before `content.js` initializes, it must read `chrome.storage.sync` itself
- schema-driven `window.<settingKey>` hydration happens too late for this case

## Setting categories

## 1. Standard popup toggle

Use this for a normal checkbox that controls runtime behavior after the content script is loaded.

### Required checklist

- `options-storage.js`
  - add `settingKey: defaultValue` to `OPTIONS_DEFAULTS`
- `popup.html`
  - add `<input data-sync="settingKey" ... type="checkbox">`
- `_locales/*/messages.json`
  - add label key
  - add tooltip key if user-visible
- `popup.js`
  - if the setting is part of normal popup defaults, make sure it exists in `DEFAULT_PRESET_DATA`
  - in practice, that usually means:
    - it exists in `OPTIONS_DEFAULTS`
    - and it is added to `EXPLICIT_PRESET_OVERRIDES` if the popup currently keeps that section explicit
- `settings-schema.js`
  - add it to `content.visibilityDefaults` if `content.js` should read `window.settingKey`
- `content.js`
  - implement behavior from `window.settingKey`
- `CHANGELOG.md`
  - one short line if user-visible

## 2. Content-consumed non-boolean setting

Examples:
- sliders
- color values
- mode strings

### Required checklist

- `options-storage.js`
  - add real stored default
- `popup.html`
  - add `data-sync`
- `popup.js`
  - make sure popup coercion/default handling covers the value type
- `settings-schema.js`
  - if content consumes it and it is not a simple boolean, add it to `visibilityExtraKeys`
- `content.js`
  - consume the hydrated value

## 3. Early bootstrap gate

Use this when the feature must be stopped before page-world injection or other early work.

### Required checklist

- do all normal toggle steps above
- also update the early bootstrap file to read `chrome.storage.sync` directly
- keep the default off unless there is a strong reason not to
- verify:
  - off state means no bootstrap side effects
  - on state enables the early path only after reload

### Important invariant

If a feature is supposed to be fully inert when disabled, it is not enough to hide its later UI.

You must gate the earliest entry point that injects or installs the feature.

## 4. Radio-group settings

Use this when several storage keys are mutually exclusive.

### Required checklist

- `options-storage.js`
  - add all keys with defaults
- `popup.html`
  - add `data-sync` on each input
- `settings-schema.js`
  - update `popup.radioGroups`

## 5. Shortcut settings

Shortcut keys are not normal toggles.

For new shortcuts, also update:
- `content.js` shortcut defaults and handler maps
- `settings-schema.js`
  - `shortcuts.labelI18nByKey`
  - `shortcuts.overlaySections`
- `extension/shared/shortcut-action-metadata.js`
  - add an explicit shortcut action metadata row
  - declare validation mode, ordered target refs, required scrape states, activation probe mode/setup, and notes for manual-only or not-applicable shortcuts
  - add or reuse target descriptors for any ChatGPT DOM target the shortcut touches

When changing a shipped shortcut default, also update:
- `options-storage.js` `OPTIONS_DEFAULTS`
- `popup.js` popup default preset data
- any matching `content.js` runtime default map
- a narrow `options-storage.js` migration only if the old default should move automatically for untouched installs and the new target key is still free

Do not treat shortcut additions like ordinary checkbox settings.

The runtime selector validator is intentionally deterministic. Do not rely on it to infer shortcut targets from handler bodies. A new runtime shortcut should fail validation until its explicit metadata exists.

After adding or changing shortcut metadata:
- run `node tests/playwright/devscrape-wide.mjs --action check-wide` against the latest saved scrape to catch metadata, target-ref, and scrape-state drift without opening the browser
- run `node tests/playwright/devscrape-wide.mjs --action probe-shortcuts --shortcut-action-id <actionId>` only when the shortcut has a safe live activation probe and the saved report indicates a live behavior needs rechecking
- reserve full `validate-wide --probe-shortcuts` for a complete audit, not every metadata edit

## The minimum safe wiring path

If you want the shortest reliable rule set, use this:

### For a new popup toggle that affects content behavior

1. Add the key to `OPTIONS_DEFAULTS`
2. Add the popup control with `data-sync`
3. Add locale strings
4. Add popup default coverage in `popup.js`
5. Add schema coverage in `settings-schema.js`
6. Add the actual runtime behavior in `content.js`
7. For shortcuts, add `extension/shared/shortcut-action-metadata.js` coverage before running validation
8. Validate stored value, popup state, and page behavior

If any of those are skipped, the setting is likely only partially wired.

## Import/export and cloud sync behavior

### Export/import

Popup file export/import is driven from `popup.js` using `DEFAULT_PRESET_DATA` plus shortcut keys.

That means a new setting should be visible to import/export if:
- it exists in `DEFAULT_PRESET_DATA`
- and it is not explicitly excluded

The model picker is a deliberate special case: `modelPickerKeyCodesLatest` and
`modelPickerKeyCodesLegacy` are independent profile arrays, while
`modelPickerKeyCodes` is a Chat-aligned compatibility snapshot, not a third
live owner. Old migrations/imports may read it; normalized profile writes keep
it aligned to Chat.
`modelPickerKeyCodeProfilesVersion` gates the one-time split. The dedicated
profile initializer exclusively owns first-run/migration writes for the Work
array, Chat array, and version marker. The legacy shared array remains a
compatibility/pristine-seed input. The generic popup default seeder must skip
profile state so it cannot race and overwrite a completed migration.

During profile-array hydration, retain only slots present in that profile's stored/default catalog across its model options. Preserve array positions and supported dynamic slots; clear bindings for unavailable actions before using them for duplicate-conflict checks or shortcut display.

After defaults, one-time migration, and catalog filtering complete, popup
startup normalizes the full sync snapshot before exposing shortcut controls.
It compares canonical `KeyboardEvent.code` values using the current model
modifier: same-modifier scalar shortcuts claim keys before model slots, and
model utility actions claim keys before supported model slots in ascending
slot order. Chat and Work are normalized independently, so one key may remain
assigned once in each profile. Scalar conflicts are stored as NBSP
(`\u00A0`); cleared model slots are stored as `''`. If the compatibility
snapshot exists, it is aligned to the normalized Chat array. The popup verifies
the repaired snapshot before hydration; while repair is pending or if its
storage write fails, shortcut controls stay hidden and the existing error
feedback is shown.

### Cloud sync

Cloud sync uses `OPTIONS_DEFAULTS` as the allowlist through `storage.js`.

That means a new setting will participate in cloud save/restore if:
- it exists in `OPTIONS_DEFAULTS`

### Legacy installs

For legacy installs, the safest pattern is:
- set the new default in `OPTIONS_DEFAULTS`
- keep popup defaults aligned
- add a migration only if you need to normalize or backfill old data

For experimental or risky features:
- default should usually be `false`
- popup input should not hardcode `checked`

## Common failure modes

### Popup toggle appears, but does not persist

Usually caused by:
- missing `data-sync`
- missing key in `OPTIONS_DEFAULTS`
- missing popup default coverage

### Setting persists, but content never changes

Usually caused by:
- missing `settings-schema.js` coverage
- content logic not reading the setting
- using schema-driven hydration for a feature that actually needs early bootstrap gating

### Setting works on first run, but import/export misses it

Usually caused by:
- missing popup default coverage in `popup.js`

### Setting works locally, but cloud sync misses it

Usually caused by:
- missing key in `OPTIONS_DEFAULTS`

### Setting is “off” but feature still partially runs

Usually caused by:
- only gating later UI
- forgetting an earlier bootstrap or page-world entry point

## Validation checklist

When adding a new setting, validate at the level that matches the setting type.

### Popup validation

- control exists in the intended section/order
- label and tooltip render
- actual visible switch path writes storage

### Storage validation

- stored value changes in `chrome.storage.sync`
- default value is correct on a clean path
- For bold-text color settings, omit malformed toggle values and non-`#RRGGBB` colors from file-import and cloud-restore patches while retaining valid sibling fields; runtime consumers require exact boolean `true` and use default colors for malformed stored colors.

### Feature-off validation

If the setting is meant to disable a feature:
- confirm the feature is actually inert
- confirm no early script or hidden side effect still runs

### Feature-on validation

- confirm the intended behavior still works when enabled

### Legacy/default validation

- confirm default value is safe for existing users

### Slim sidebar fade runtime contract

- `fadeSlimSidebarEnabled` fades only the collapsed rail's buttons and links. Native sidebar container opacity, background and layout remain untouched; the expanded sidebar uses native styles.
- `popupSlimSidebarOpacityValue` accepts finite numeric values and older numeric strings in [0,1]. Zero is valid; hover restores native control opacity and leaving returns to the selected idle level after the existing delay.
- Only rendered overlays with visible ancestors suppress the controls. Attribute-only overlay closure restores them through the existing observer, without polling. Disabling or replacing the rail restores each control's original inline opacity, transition and pointer events.
- Regression owners: `tests/fade-slim-sidebar-host-fixture.mjs`, `tests/fade-slim-sidebar-visibility-fixture.mjs`, and the numeric-string preference case in the existing popup shortcut spec.

### Mini-sidebar usage percentages runtime contract

- `showMiniSidebarUsagePercentagesEnabled` is a `chrome.storage.sync` boolean with a `false` default. The popup switch is under UI Tweaks. The content script activates only for exact boolean `true`; missing or malformed values leave it off.
- Resolve the unique rendered Usage menu button inside `#app-shell-sidebar`, including its bottom-right footer outside the navigation rail. The rail and footer copies can remain mounted together. Ignore hidden copies when choosing the anchor and watch both copies' ancestor visibility so the readout follows sidebar changes. Pair the native track/fill arcs by their path data, sort by native path length, and compute remaining percentage as rounded `100 - stroke-dashoffset`. The short arc is the five-hour window and the longer arc is weekly.
- If the rail, button, arc pair, normalization, or path lengths are missing, ambiguous, or unsupported, hide the add-on and leave ChatGPT's native button and menu untouched. The native Usage menu remains the accessible source for window names; do not infer meter identity from localized text.
- When enabled, add one owned, `aria-hidden`, pointer-transparent, non-tabbable label for the native button. Use 10.8 px tabular numerals with a one-space separator before the 8.1 px `5h` or `wk` suffix. Stack five-hour then weekly on 13 px lines with a 6 px row gap. Center the stack vertically beside the native meter SVG and align the two row ends 20 CSS px to the left of the SVG. When the stack cannot fit at the sidebar's left edge, place it 14 CSS px above the native button with both row starts aligned and the first row centered over the button. Cap the width at the sidebar width or at the rail width for a button inside the rail. Use `var(--color-text-tertiary)` for theme colors.
- Observe sidebar child changes for button moves and replacements, menu-button/SVG contract attributes, and the small ancestor chain needed for positioning and visibility. Coalesce changes into one animation-frame reconciliation. Do not poll on an interval or scan the conversation/composer tree. Use only short bounded discovery retries while the sidebar shell is absent; stop them when the shell appears or the feature is disabled.
- Disabling removes the label, observer, page listeners, and pending DOM work. Percentages are ephemeral page text and are never stored or exported.
- `npm run test:mini-sidebar-usage` covers default/type gates, arc parsing and ordering, unsupported shapes, rounding, `5h`/`wk` labels and suffix sizing, worst-case line fit within the mini rail, theme and scaled layout, mutation coalescing, replacements, and teardown. It runs as part of `npm run checks`.

### Library Hide Pasted Files runtime contract

- `hidePastedLibraryFilesEnabled` is a `chrome.storage.sync` boolean shared by the popup, Library and Space. It defaults to `false`.
- Support `/library` and its existing subroutes plus the `/space` index with optional trailing slash, query or hash. Leave Space detail routes alone. Candidates must be file roots marked with `data-library-item` and a `data-library-selection-id` beginning `libfile_`. Preserve NFKC/case-folded filename token matching. If a name cannot be identified unambiguously, leave that item visible.
- In Space, use the accessible name of the single `a[data-library-item-action]` pointing to the same-origin `/space/file/<selection-id>`. Recheck link and identity changes when results are reused. Ignore previews, other actions, pages and folders.
- Hide the file row in list view. For Space grids, hide the direct child of `[data-space-preview-grid]` only when the file is its sole element. Native grid flow closes the gap. For Library masonry, hide the outer `data-masonry-item="file:…"` slot and temporarily switch the grid to automatic placement. Disabling the filter or leaving the supported routes restores native layout and visibility.
- Resolve one semantic main root, preferring the app-shell marker and otherwise accepting only one `main`/`[role="main"]`. Resolve Filters from its structural menu button and paired grid/list controls, accepting the Space `codex-icon-` prefix on the SVG symbols. Avoid generated IDs, localized text and hashed classes. Insert one focusable, localized eye toggle immediately before Filters, with `aria-pressed` reflecting the stored value. Ambiguous structure fails open.
- Keep result observation disconnected while the setting is off. Reconcile route, toolbar, and result changes with bounded observers/debounced work; do not scan or alter file contents.
- `npm run test:library-hide-pasted` covers synthetic list/grid, toolbar, route, mutation, storage-sync, and recovery behavior. Include it in `npm run checks`; live verification should cover both views, toggle state/placement, search/filter refresh, persistence, and restoration of the starting view and setting.

## When to update this file

Update this reference if:
- popup default behavior changes
- import/export allowlisting changes
- cloud sync stops using `OPTIONS_DEFAULTS`
- schema-driven content hydration changes
- early bootstrap gating patterns change

### Settings source of truth and popup settings UI invariants

- `chrome.storage.sync` is the source of truth for user settings.
- When adding or changing a setting, update `extension/options-storage.js`, the popup wiring that reads or writes that setting, and any content/bootstrap path that reads, enforces, imports, exports, saves, or restores it.
- When retiring a shortcut, remove its default, popup input, schema label, runtime action, and analytics entry; clear its saved assignment in both the OptionsSync migration and early settings-schema cleanup, plus the install/update handler.
- When editing popup settings controls, keep existing i18n keys unless the task requires new keys.
- When adding or changing a tooltip in popup settings UI, match the tooltip presence and structure used by nearby controls unless the task requires a different pattern.
- Keep shared-label behavior working for popup settings rows that use it.
