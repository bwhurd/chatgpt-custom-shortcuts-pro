# 0115 Audit Fixture Chat Mode Plan

## Goal

- Complete the authenticated shortcut audit with a fresh, source-bound activation run, safe evidence export, GitHub publication, and monitoring of the exact Actions run.

## Current posture

- The authenticated `CodexCleanProfile` is available on CDP 9333; after a later shutdown, the documented setup reopened it and the unpacked extension was reloaded from the verified checkout path in `chrome://extensions`.
- The fresh follow-up run reported 28 shortcut passes, 4 live failures, 1 environment failure, and 5 failed or missing target captures. The manual checks recorded below supersede user-visible outcome failures where the user confirmed the shortcut; the missing captures still require source-bound evidence.
- Current DOM inspection confirmed Temporary Chat uses `codex-icon-incognito-light-16/20`; Dictation uses current Codex Cancel symbols plus the `M4.5 5.75C4.5 5.05964` Stop path and `M9.33467 16.6663` Transcribe path. Runtime selectors, capture metadata, and regressions now cover these controls while retaining previous selectors.
- Current-page navigation to the stored New GPT conversation fixture redirected away from its conversation route, and the current GPT landing page did not expose the old three-path header trigger. New GPT activation remains deferred and its target capture is still unresolved; do not treat the stale fixture as current proof.
- The current-page wrapper now accepts repeated `--shortcut-action-id` filters during `--probe-shortcuts`, alongside the explicit New GPT activation deferral. On 2026-12-06, all 42 focused regressions and `npm run check` passed after formatting cleanup. Reloading the unpacked extension is still required before the next authenticated live run; Chrome's controller policy blocked the `chrome://extensions` page, so the user was notified to reload it manually.
- The latest source-bound probe run (invocation `372f36b8-a2c4-4806-ad10-678b3ff6e355`, 2026-12-05) collected 42 shortcuts and 48 targets. Its report had 29 shortcut passes, 7 shortcut failures, 1 fixed-contract presence miss, 8 partial target rows, and 8 out-of-scope target rows. It is stale after the current source edits and is not exportable.
- The observed false-negative on Codebox Wrap and New Conversation came from the noneditable Web search composer pill and its separator being counted as draft text. A narrowly scoped semantic reader now removes only that verified pill from a cloned composer before blank-state checks.
- The user previously deferred `page-up-down-takeover`, `page-up-down-enable-gate`, and the `shortcutKeyNewGptConversation` activation probe. Page Up/Down was later manually confirmed working, so its two checks are no longer deferred and remain in scope for the fresh audit. New GPT activation remains deferred; target capture may still run without activating it. The user also directed removal of `shortcutKeyRegenerateAskToChangeResponse`, which is no longer present in the current interface; its option, dispatch, metadata, target, locale strings, and related test code have been removed.
- The user's latest manual status supersedes earlier failures in the checklist: treat the previously discussed shortcuts as working. This does not replace the stale/partial automated evidence with a fresh source-bound audit receipt.
- The initial signed-in page was in Work mode, so the fixture selects Chat through the observed Composer mode controls. The fixture's second prompt explicitly invokes Search the web.
- Preserve all other existing checkout changes and user composer content. Do not reuse prior reports, fixtures, or candidates.
- An earlier 2026-12-05 16:19 invocation completed but was marked unverified because `extension/manifest.json` changed during collection to add `mini-sidebar-usage.js`. Do not export it.
- Do not modify the separate mini-sidebar usage work or unrelated seam-scanner files.
- The resumed Playwright CDP attach stalled after websocket connection. Reloading the blank ChatGPT home tab in CodexCleanProfile restored attachment; the live page reports microphone permission as granted. The observed symptom matches the upstream Playwright failure mode where an unresponsive tab blocks `connectOverCDP` initialization.
- A diagnostic CDP smoke check called `browser.close()` on the attached profile, which terminates the Chrome process. The DevScrape entrypoint now closes only Playwright's connection transport for an attached profile and closes Chrome only when the validation run owns its launched child; a regression test protects this lifecycle.
- The source-bound current-page wrapper had rejected the per-action deferral arguments before attachment; it now forwards only that allowlisted option with `--probe-shortcuts`. The first authenticated preflight after fixing argument forwarding found the CDP profile stopped, so the existing saved profile was relaunched and reverified.
- A selected `validate-wide --prepare-capture-only` attempt still ran the broad selector scrape first and produced only one of six requested captures. Do not treat that partial run as focused evidence.
- The user requested an expedited manual release check and now reports the discussed shortcut checks working. Do not rerun the broad browser scrape solely to restate those manual results; the stale/partial automated evidence still cannot be exported.
- Manual verification reported by the user on 2026-12-05: latest instruction is to mark all previously discussed checks as working, superseding the earlier Alt+P and Dictation-start failures and the Cancel Dictation unverified status. Record passes for `shortcutKeyTemporaryChat` (Alt+P), `shortcutKeyClickStopButton` (Ctrl+Backspace), `shortcutKeyToggleDictate` (Dictation start), `shortcutKeyCancelDictation`, `shortcutKeyNewConversation` (Alt+N), `shortcutKeyStudy`, Codebox Wrap (Alt+H), Ctrl+Enter, the Alt+. overlay, Page Up/Down, and `shortcutKeySendEdit` (Alt+D). These remain user-reported results, not a fresh source-bound audit receipt.

## Scope

- Repair the Playwright fixture-preparation path and any shortcut target selector that fresh authenticated inspection proves stale; cover the repairs with focused regression tests and update the owning specs.
- Do not change manifest permissions or account settings.
- Use only the current invocation's receipt and exact capture folder; when no folder is recorded, diagnose from current source and live state before another collection.
- Use the reported broken shortcut and fixed-contract IDs for intermediate live checks. Do not rerun the complete audit until every nondeferred failure passes its focused check.

## Implementation

- Select and verify Chat mode on the verified blank audit page before sending the two fixture prompts; recheck the blank composer after the mode switch and record the mode in the setup checkpoint.
- Keep ordinary assistant waits at 60 seconds; use bounded 90-second and 120-second waits for the fixture's codebox and web-search responses, respectively, and record the active setup turn/timeout locally.
- On fixture response timeout, persist and print content-free wait diagnostics, including visible composer/assistant control metadata, so the next investigation can separate a stalled response from completion-selector drift without exposing prompt or assistant text.
- Accept a changed, non-busy assistant turn with visible enabled in-turn action controls as complete when no stop control is active; the prior live evidence showed this state while the blank composer lacked Send and the old regenerate selector did not match.
- Add a focused regression that proves fixture setup selects Chat before it sends a prompt.
- Document the Chat-mode fixture contract and its failure interpretation in `specs/0006-runtime-scrape-selector-validator-spec.md`.
- Repair the confirmed Search Chats target mismatch by adding the captured `#codex-icon-magnifying-glass-lg-light-16` symbol to the shared Search resolver and collector opener list, with a fixture proving it activates while the older sprite family remains supported.
- When the collapsed app-shell rail exposes no sidebar control or Search button, use the observed `Control+Shift+S` key and require the expanded shell toggle and visible Search opener as setup postconditions.
- Repair the freshly observed UI drift: include Share's expanded-sidebar capture, read sidebar state without waiting on a toggle that becomes hidden, recognize the current Help Center link as the fixture's web-backed turn, and support the current More Actions / Retry menu selectors while retaining legacy fallbacks.
- Treat `@study` as an owned audit draft, allow the verified audit-owned conversation to contain later probe turns before New Conversation, reuse its existing first code block for codebox preparation, and use trusted user-like click events for Stop.
- Repair sidebar opening from the collapsed app-shell rail with the user-confirmed Home destination followed by the mini header `Toggle sidebar` control; keep the pointer over Home while its peek header is exposed, keep the visible mini header toggle as the one-click close path, and use the rendered state marker instead of its unreliable `aria-expanded` value. Cover both transitions with a focused regression.
- Remove the retired `shortcutKeyRegenerateAskToChangeResponse` option, handler, settings mapping, target descriptor, localization strings, and active audit fixtures. Clear persisted assignments on update and exclude the removed key from settings imports.
- Ignore only the current noneditable Web search inline selection pill when deciding whether the composer is blank. Keep ordinary text and all other pills as draft content.
- Change Ctrl+Enter and Ctrl+Backspace gate checks through extension sync storage, then restore values through the mutation ledger. Compare modifier-test focus against its pre-key state, use Ctrl+Alt as the Windows AltGraph-equivalent chord, and wait for Stop to become inactive before judging the result.
- Add per-action activation deferral to the probe runner so the user's deferred New GPT activation still receives a target capture in the same fresh audit receipt without dispatch; keep all other requested activations and Page Up/Down contracts in scope.
- Update Temporary Chat and Dictation runtime selectors to the current Codex sprite/path families, and keep the current UI observation, metadata, supplemental captures, and legacy fallbacks aligned.
- Let the Home-peek sidebar opening sequence run on conversation routes as well as the root page; lower the one-message scroll proof threshold to the observed 12-pixel minimum.
- Accept the unique Study glyph from its current portal location while the Plus control remains open, even when ChatGPT renders the row outside the older overlay wrapper.
- Forward `--defer-shortcut-action-id` through the source-bound current-page wrapper only with `--probe-shortcuts`; keep the wrapper's fixed CDP/no-auto-launch policy and reject unrelated arguments.
- Route DevScrape `connectOverCDP` cleanup through the transport-only disconnect helper so attached CodexCleanProfile Chrome remains open; close only a child process launched by the validation workflow.
- Flush CLI output and exit the one-shot DevScrape process after cleanup so leftover Playwright handles cannot keep the current-page wrapper waiting.

## Validation and completion

- Run the focused fixture-preparation regression and `npm run check` after source changes.
- Run the focused selector, draft-cleanup and codebox-preparation regressions plus Biome on changed JavaScript files.
- If a fresh audit reveals a failure, rerun only that shortcut or fixed-contract ID while repairing it; preserve each focused invocation's own receipt and report.
- Regression-test per-action activation deferral, then run the fresh activation-enabled current-page collection with only New GPT activation deferred.
- Cover the current-page wrapper's deferral argument forwarding and rejection when activation mode is absent.
- Cover selected-action argument forwarding and rejection without probe mode; rerun only focused failures between source changes.
- Keep New GPT activation deferred unless the user changes that decision. When the paused workflow resumes, collect a fresh source-bound audit; the manual passes do not validate the stale/partial report or make it exportable.
- Once focused failures pass, collect a complete fresh audit from the settled source, omitting only New GPT activation from the requested scope. Keep Page Up/Down checks in scope and assess the exact receipt and report before exporting.
- Export only a passing current receipt, then publish reviewed source and the sanitized snapshot with the GitHub connector and monitor the exact commit's Actions run.

## Done when

- Required live targets and requested activation probes have a passing fresh receipt, the exporter accepts the sanitized candidate, and the exact published revision's GitHub run completes with its result reported.

## Related specs

- `specs/0006-runtime-scrape-selector-validator-spec.md`
