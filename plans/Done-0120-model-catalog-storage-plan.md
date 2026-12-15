# Model refresh storage

## Repair

- [x] Reproduce the failed sync write. Chromium rejected a synthetic ten-model Work catalog with `kQuotaBytesPerItem`.
- [x] Store repeated row lists once for both the profile and compatibility keys. Keep the complete rows in memory, preserve existing snapshots and leave assignments alone on write failure.
- [x] Document the storage behavior in [spec 0004](../specs/0004-model-picker-and-shortcuts-spec.md).

## Validation

- [x] Cover large catalogs, readback, asynchronous errors and restoration in the refresh fixtures.
- [x] Verify a 14-model item used 3,432 bytes in Chromium and retained 70 effort rows, 28 speed rows and five recommendations after popup reopen. Check startup and storage changes in the content fixture.
- [x] Run model, settings, Biome and whitespace checks. Three popup checks passed. The screenshot test differed at Focus Chat Input by 34 pixels. The pre-change and patched screenshots were byte-identical. No authenticated scan was run.
