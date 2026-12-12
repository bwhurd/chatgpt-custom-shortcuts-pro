# Work mode speed shortcut

- [x] Detect the current native speed checkbox for shortcut execution and catalog refresh, including when Advanced is open.
- [x] Restore the Work Models shortcut setting and keep its hint from shifting or clipping the native icon.
- [x] Default the Chat/Work toggle to Alt+W and leave Focus Input unassigned on new installs and resets to defaults.
- [x] Verify current and older picker markup with the model refresh fixtures. Verify popup profile and reset behavior with the focused Playwright suite.
- [x] Verify that the installed extension repairs a stale Work catalog, displays the same binding in settings and the overlay, and toggles speed from Simple and Advanced. The test profile had a model bound to Alt+6, so the browser check used Alt+V temporarily and restored the previous binding afterward.

Related spec [Model Picker and Shortcuts](../specs/0004-model-picker-and-shortcuts-spec.md).
