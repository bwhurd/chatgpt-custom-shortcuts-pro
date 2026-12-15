# Hide Pasted Files in Space

- [x] Support Space navigation, file links, grid slots and toolbar icons in the existing Library filter. Keep the shared setting and update the six localized tooltips.
- [x] Cover list, grid, filtering, navigation and cleanup in the Chromium fixtures. Update [spec 0001](../specs/0001-adding-new-settings-spec.md).
- [x] Pass all 15 filter tests, settings validation, Biome and whitespace checks. The popup suite passed three tests and retained its existing 34-pixel screenshot mismatch.
- [x] Reload the workspace extension in Chrome. Verify Suggested, All, search, both layouts and persistence. Suggested hid all 33 matching files and kept 17 other files visible. Restore the original Space URL, Suggested list, empty search and enabled setting.
