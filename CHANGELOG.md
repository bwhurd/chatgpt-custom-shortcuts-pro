# Changelog

Changes typically post to the official [ChatGPT Custom Shortcuts Pro chrome web store listing](https://chromewebstore.google.com/detail/chatgpt-custom-shortcuts/figoaoelbmlhipinligdgmopdakcdkcf) a couple days after the date below.

If you don’t want to wait, go to the [CGCSP Git repo](https://github.com/bwhurd/chatgpt-custom-shortcuts-pro) to download and load the latest zip from the [dist folder](https://github.com/bwhurd/chatgpt-custom-shortcuts-pro/tree/main/dist) in Chrome dev mode for early access (no automatic updates).

---

#### 12.15.2026
- Send Top Bar to Bottom now moves the entire toolbar below the message box. The Sidebar and New Chat buttons match ChatGPT's hover effects.
- The Temporary Chat shortcut now turns Temporary Chat both on and off.

#### 12.08.2026
- Added: a configurable Toggle Composer Expansion shortcut and optional Auto-expand Composer with click-away collapse.

#### 12.06.2026
- Fixed: Ctrl+Backspace recognizes ChatGPT's Stop control when it is rendered as a submit button.
- Fixed: Temporary Chat recognizes ChatGPT's current Incognito control.
- Fixed: Dictation shortcuts recognize ChatGPT's current recording, cancel, stop, and transcribe controls.
- Removed: New Custom GPT Conversation shortcut, because ChatGPT no longer exposes its GPT-specific menu target.

#### 12.05.2026
- Added: optional mini sidebar usage readout with left-aligned 5-hour and weekly percentages (`5h` / `wk`) above the Usage button.
- Removed: Ask to Change Response shortcut, which targets a contextual retry input no longer exposed by ChatGPT.

#### 11.03.2026
- Fixed: Model list refresh recognizes ChatGPT's current model button and Work speed control.
- Fixed: Partial model refreshes retain the starting mode's last valid catalog and report scan or restoration errors.
- Fixed: Model refresh finds ChatGPT tabs when Chrome hides their URLs and gives reload guidance for stale extension connections.

#### 10.21.2026
- Fixed: Select + Copy All Messages excludes hidden previous conversations and continues loading longer histories before copying.

#### 10.15.2026
- Fixed: Move Top Bar To Bottom no longer darkens the conversation background in light mode.
- Fixed: Share shortcut opens ChatGPT's current sharing control.
- Fixed: Copy Code includes code blocks in ChatGPT's current response layout.
- Fixed: Study shortcut works when assigned to the backquote (`) key.
- Fixed: Composer tool shortcuts recognize selected tools in ChatGPT's current layout and toggle them off.

#### 10.11.2026
- Fixed: Hide Pasted Files now works in Library list and grid views, with its toggle restored.
- Fixed: Composer shortcuts can now toggle selected tools off in Work mode and toggle Deep Research off in Chat.
- Fixed: Cloud Backup now reports an error when Drive rejects a save instead of reporting success.
- Fixed: Highlight Bold Text stays off when its setting is saved as “false”, and invalid colors no longer break its styling.

#### 10.10.2026
- Fixed: Search Chats shortcut (Alt+K) opens ChatGPT's search popup.

#### 10.01.2026
- Added: configurable shortcut to open a new ChatGPT conversation in a new browser tab ([#81](https://github.com/bwhurd/chatgpt-custom-shortcuts-pro/pull/81), [@Akilaydin](https://github.com/Akilaydin)).

#### 09.30.2026
- Fixed: Alt+C now cycles through visible message and code-block Copy buttons, starting with the lowest ([#79](https://github.com/bwhurd/chatgpt-custom-shortcuts-pro/pull/79), [@BenjaminKobjolke](https://github.com/BenjaminKobjolke)).
- Fixed: Select + Copy One Message and Join + Copy All Messages follow ChatGPT's current message structure.

#### 09.29.2026
- Fixed: Fade Slim Sidebar tracks ChatGPT's current sidebar state and fades only while collapsed.
- Fixed: Control+Enter sends through ChatGPT's current composer control.
- Fixed: Control+Backspace targets ChatGPT's Stop button by its icon, independent of interface language.
- Added: Stop and Transcribe Dictation shortcut, which transcribes into the draft without sending.
- Fixed: Dictation toggle, Cancel Dictation, and Stop and Transcribe now target their matching controls.
- Fixed: Edit Message defaults to Alt+E.
- Fixed: Send Edit defaults to Alt+D.
- Fixed: Branch in New Chat targets the selected response's own actions menu and no longer opens the sidebar's Chat actions menu.
- Fixed: Highlight Bold Text applies the matching light or dark color based on ChatGPT's active theme.

#### 09.28.2026
- Fixed: Bottom bar persists when switching conversations without reloading.
- Fixed: Search Web shortcut opens from ChatGPT's current composer.
- Fixed: Create Image shortcut opens from ChatGPT's current composer.
- Fixed: Deep Research shortcut opens from ChatGPT's current composer.
- Fixed: Add Photos/Files shortcut opens from ChatGPT's current composer.
- Fixed: Share shortcut opens ChatGPT's native sharing controls.
- Fixed: Edit Message opens the selected user message for editing.
- Fixed: Send Edit submits the edited message.
- Fixed: Read Aloud repeats on the same response.
- Fixed: Branch in New Chat opens from the selected response.
- Fixed: New Conversation starts a blank chat using ChatGPT's current controls.
- Fixed: Toggle Chat / Work switches modes using ChatGPT's current controls.
- Fixed: Activate Input focuses the current ChatGPT composer.
- Fixed: Search Conversations opens ChatGPT's current search control.
- Fixed: Regenerate uses ChatGPT's current response controls.
- Fixed: Try Again targets the selected response.
- Fixed: Share and conversation controls stay aligned with the bottom bar.

#### 09.19.2026
- Fixed: Response Copy keeps ChatGPT's native Markdown, while Alt+C reliably copies stripped text with normalized dashes, headings, and copy confirmation feedback.

#### 09.09.2026
- Fixed: Join + Copy All Messages loads lazy conversation history before copying and returns to your original position.

#### 09.05.2026
- Fixed: Update Model List finds the authenticated ChatGPT tab while the popup is focused and adapts to ChatGPT's current integrated model picker.
- Fixed: Model refresh exposes ChatGPT's current 1.5x speed and Reset to default controls, with shortcut hints centered beneath each control.
- Fixed: Work model refresh follows the dynamic central Advanced trigger, keeps all five current model rows addressable, and removes stray effort/reset hints.
- Fixed: Work model refresh reads the active Advanced panel directly, preserving native order and avoiding central-trigger duplicates or partial lists.
- Fixed: Effort shortcuts now reopen the simple Power control after Advanced closes, while stale model-row hints are cleared during surface changes.
- Fixed: Effort shortcuts activate one Power position, dismiss the picker promptly, and no longer trigger a duplicate legacy action.
- Fixed: Speed and Reset to default shortcuts now activate ChatGPT's live picker controls from either picker view.
- Fixed: Work Medium shortcuts and picker close delay.

#### 08.20.2026
- Fixed: Model shortcuts switch reliably between ChatGPT's Advanced and o3 model menus, including rapid changes.
- Fixed: Model refresh follows the active ChatGPT menu shell while collecting Chat and Work model options.
- Fixed: Shortcut targets follow ChatGPT's current composer, dictation, temporary-chat, and message-menu controls.

#### 08.08.2026
- Fixed: Model refresh and model shortcuts work with ChatGPT's new Advanced model menus in Chat and Work.
- Fixed: Reset to Default no longer appears when ChatGPT does not offer it.
- Fixed: Control+Alt typing combinations like `@` on German and other language keyboard layouts no longer trigger unrelated Alt shortcuts.

#### 07.28.2026
- Fixed: Toggle Chat / Work and Chat model refresh work with ChatGPT's latest interface.
- Fixed: Fade Slim Sidebar reveals reliably without flashing over ChatGPT's latest sidebar icons.

#### 07.25.2026
- Added: Separate Chat Models and Work Models shortcut tabs, including Toggle Chat / Work.
- Fixed: Model refresh updates both Chat and Work, restores the previous mode, and preserves independent shortcut assignments.
- Fixed: Send Top Bar To Bottom keeps blank Work controls in one native row from initial load.
- Fixed: Temporary Chat returns after switching from Work back to Chat with Send Top Bar To Bottom enabled.
- Fixed: Search Chats follows ChatGPT's current sidebar controls.

#### 07.21.2026
- Removed: Thinking Standard and Extended shortcuts because those options are no longer available.

#### 07.20.2026
- Added: Toggle Speed and Reset to Default model shortcuts.
- Fixed: Model refresh works with ChatGPT's latest `work` mode, `chat mode`, as well as the legacy model picker.
- Fixed: Model, effort, and speed hints match configured shortcuts without duplicates.
- Fixed: Send Top Bar To Bottom fits ChatGPT Work controls beside the sidebar and new chat buttons.
- Fixed: Composer positioning stays correct when Send Top Bar To Bottom is disabled.

#### 07.13.2026
- Fixed: Upload, Create Image, and Web Search shortcuts work again.
- Added: Deep Research shortcut.
- Removed: Canvas shortcut because the tool is no longer available.
- Fixed: Previous and Next Thread shortcuts target response navigation buttons reliably.
- Fixed: Control+Alt thread previews scroll in the correct direction and loop through all responses.

#### 07.10.2026
- Fixed: Model refresh recognizes Instant options that include a model-version badge.
- Fixed: Duplicate shortcut detection includes refreshed models in sparse grid slots.

#### 07.05.2026
- Fixed: Join + Copy All Messages preserves line breaks inside copied code blocks.
- Fixed: Model chooser refresh works better for users on free accounts.

#### 06.14.2026
- Changed: Legacy message arrows shift left when ChatGPT's prompt rail gets crowded.

#### 06.09.2026
- Fixed: Edit Message shortcut opens reliably after bottom-of-thread reloads without jumpy follow-up scrolling.
- Fixed: Scroll to Top and Scroll to Bottom now reach the actual conversation boundaries reliably.

#### 05.19.2026
- Fixed: Code box word wrap no longer breaks syntax-highlighted lines too aggressively.
- Fixed: Join + Copy All Code Boxes now preserves clean code output, dedupes wrapper copies, and supports a clean newline separator.

#### 05.14.2026
- Changed: Popup and shortcut overlay model grids now fit six items per row with a separate Effort row.
- Fixed: Effort shortcuts now update the current model when available, then fall back to the latest model.

#### 05.13.2026
- Added: Optional shortcut to wrap long lines in ChatGPT code boxes.

#### 05.11.2026
- Removed: Fade Message Buttons setting.
- Fixed: Hide Pasted Files works in Library list view again.
- Fixed: Model refresh handles Pro shortcuts and GPT-4.5 rows.
- Fixed: Overlay Control labels and Configure Models headings display correctly.

#### 05.10.2026
- Fixed: Message scrolling shortcuts land reliably again.
- Fixed: Send Top Bar To Bottom hides the narrow sticky header.

#### 05.08.2026
- Fixed: Model refresh keeps new model shortcuts separate, including GPT-5.3 and GPT-5.4.
- Fixed: Thinking Standard and Extended shortcuts work with ChatGPT's updated model selector.

#### 05.01.2026
- Fixed: Model picker shortcuts, refresh, and Thinking effort shortcuts work with ChatGPT's updated picker menus.

#### 04.22.2026
- Fixed: Sidebar, search, new chat, and input shortcuts now work even if you've customized ChatGPT keyboard shortcuts.
- Changed: Shortcut overlay now opens with `Alt/Option + .` by default instead of Control/Command.

#### 04.13.2026
- Fixed: Model switcher shortcuts and labels update to match ChatGPT's new menus.

#### 04.09.2026
- Fixed: ChatGPT footer disclaimer stays hidden, even when switching conversations.
- Changed: Composer bar position adjusted.

#### 04.07.2026
- Fixed: "Refresh Models" works even if the extension popup can't connect directly to the ChatGPT tab.

#### 03.28.2026
- Added: Option to hide pasted files in the Library (works in multiple languages).
- Added: More "Thinking" shortcut options for Pro users after model refresh.
- Improved: "Refresh Models" and shortcut assignment are easier to find in the popup.

#### 03.27.2026
- Fixed: `Send Top Bar To Bottom` hides the bottom disclaimer again and keeps it hidden after switching conversations.
- Adjusted: `Send Top Bar To Bottom` moves the composer and bottom bar lower together.
- Changed: `Remember Sidebar Scroll Position` option is removed for now.
- Changed: Regenerate shortcut grid now has "Don't Search the Web" instead of "More Concise" and "Add Details".

#### 03.25.2026
- Fixed: Dictation shortcut now uses the dedicated Dictate button and doesn't trigger "Send prompt" by mistake.
- Fixed: `Select and Copy` only cycles through turns visible above the composer.
- Fixed: `Select and Copy` and `Select and Copy All` now copy all message blocks in a turn, not just the first.
- Improved: Disclaimer hiding now targets only the actual disclaimer container in the thread/composer area.

#### 03.24.2026
- Improved: Send Top Bar To Bottom now loads faster and more consistently, with no redraws or movement.

#### 03.22.2026
- Fixed: Model picker hotkeys and labels now work.
- Added: Unified model picker labels and shortcuts match across popup and overlay.
- Added: Button for manual model sync. Shortcuts now open 'Configure Models', pick the model, then close.
- Changed: Manual model sync reminder now shows once per week (was daily).

#### 03.21.2026
- Fixed: Select and Copy, Dictation, and Add Files/Photos shortcuts work again.
- Improved: 'Move top bar to bottom' is faster and doesn't affect page load time.
- Added: Manual model refresh button in the popup.
- Added: Popup model picker shows a loading indicator during update.

#### 03.19.2026
- Fixed: Model-picker labels now update correctly when GPT-5 IDs are reused, so names like 'Instant' and 'Auto' stay accurate.

#### 03.13.2026
- Removed later: Fade Message Buttons toggle had been added here, but was retired on 05.11.2026.
- Historical note: Disclaimer hiding was decoupled from the later-retired message-button fade setting.
- Changed: Popup and overlay now use local and system fonts (no Google fonts).

#### 03.04.2026
- Improved: Model picker labels now include GPT version numbers (e.g., "GPT-5.3 Instant") to avoid duplicates.

#### 02.13.2026
- Fixed: Model picker now removes outdated labels so the popup stays accurate.

#### 01.19.2026
- Improved: Ctrl+/ overlay only shows assigned shortcuts, matches popup labels, and adds actions like Share, Branch In New Chat, Cancel Dictation, and Read Aloud.
- Added: Highlight Bold Text toggle with color pickers and reset button.
- Changed: "Select + Copy All" now copies both user and ChatGPT messages by default.

#### 01.02.2026
- Fixed: Send Edit shortcut works again.
- Fixed: New GPT Conversation shortcut works again.
- Fixed: No more duplicate sidebar and new conversation buttons when "Move Top Bar To Bottom" is active.

#### 12.31.2025
- Fixed: Shortcuts broken by ChatGPT’s icon changes now work again.
- Fixed: Thinking Standard and Extended shortcuts work again.
- Fixed: Dictation shortcuts work and no longer trigger Voice Mode.
- Fixed: Temporary Chat toggle shortcut only shows when available.
- Fixed: Think Longer shortcut works from the More menu again.

#### 12.28.2025
- Fixed: Shortcuts now ignore buttons hidden by the composer.
- Fixed: Copy-lowest always strips markdown but keeps list formatting.
- Fixed: Rapid Alt+C presses no longer cause copying issues.

#### 12.25.2025
- Changed: Model names are now per-profile; exports/imports and Drive sync don’t overwrite your local labels.
- Fixed: Settings now refresh after cloud restore, file import, or clearing shortcuts, without reopening the popup.

#### 12.20.2025
- Fixed: Send Edit shortcut finds the correct Send button after ChatGPT’s markup update.

#### 12.19.2025
- Added: Toggle to copy inline code snippets by clicking (off by default), in settings and popup.

#### 12.14.2025
- Improved: Model picker grid inputs auto-select text on focus for quick editing.

#### 10.15.2025
- Added: Backup and restore user settings with your Google account (data stays private).
- Added: Support for all current models (GPT 5.1, 5, 4o, 4.1, 3o).
- Added: Control+/ shows all assigned shortcuts (model picker keys in overlay may still need updating).

#### [10.06.2025]
+ Added: New Custom GPT Conversation shortcut. Start a new conversation that stays with your current custom GPT, instead of switching back to the main ChatGPT model.

+ Features that were added earlier but never made it into the changelog:
  - Scroll Up Two Messages / Scroll Down Two Messages: Scrolls up or down two messages at a time.
  - Clear + Reset: Clear all shortcut keys (keeps toggles) or reset all options and shortcuts to defaults.
  - Select + Copy One Behavior: Choose whether to select any message, only ChatGPT’s responses, or only your messages.
  - Join + Copy All Messages: Simulates selecting the text of all messages and pressing Ctrl+C. Choose whether to include both user and ChatGPT, only ChatGPT (default), or only your messages; optionally remove “ChatGPT said:” and “You said:” labels.
  - Join + Copy All Responses: Join and copy every ChatGPT response in the conversation (user messages excluded), with support for a custom separator between responses.
  - Show Message Navigation Arrows: Enable arrow buttons to quickly move to the previous or next message with a click.
  - Read Aloud: Press to hear the response read aloud; press again to stop.
  - Ask to Change Response: Type how you want the previous response changed or improved.
  - More Concise / Add Details: Make the previous response shorter, or make it longer with more details.
  - Regenerate with Different Model: Create a new response using a different AI model.
  - Branch In New Chat: Copies the chat so far and starts a new conversation from this point—so you can explore a new path without losing either thread.
  - Switch model to Thinking Extended / Standard: Switch directly to GPT-5 Extended Thinking for harder problems, or GPT-5 Standard Thinking for faster answers.
  - Cancel Dictation: Cancel dictation in progress without transcribing.

#### [8.20.2025]
+ Big update with lots of new functionality:
  - Search filter in icon popup to quickly locate settings
  - Import and export settings with a JSON file for backup and restore
  - Support to use any key as shortcut (Insert, Mute, Arrow keys, most keys, etc.)
  - Assign any key to model picker including system, media, and navigation keys (e.g., Insert, Mute, Arrow keys)
  - Shortcuts to toggle most tools: Study and Learn, Create Image, Canvas, Add Photos & Files, Think Longer
  - Shortcuts for: dictate, share
  - Under the hood stuff: Changed tooltips to info icons, big updates to duplicate key logic and user dup modal popups
  - Complete update to translations
+ Fixed "Remember Sidebar Scroll Position" so it works properly on reload


#### [8.03.2025]
+ Added new shortcut to toggle temporary conversation
- Fixed model selection for alt+6, alt+7, and alt+8
- Fixed lowest edit button not being clicked with shortcut.
- Fixed Bug: When highlighting text to "reply to ChatGPT", the pop-up button that you click to quote ChatGPT in your response is unintentionally faded. Working on fix with next update.

#### [7.18.2025]
Known Bug: When highlighting text to "reply to ChatGPT", the pop-up button that you click to quote ChatGPT in your response is unintentionally faded. Working on fix with next update.

+ NEW: The "edit message" shortcut has been improved. Pressing it multiple times now scrolls up through the conversation.
+ Improved user visual feedback for changing models and triggering buttons.
- Fixed bug where login-menu button is tiny and hard to see when user has not yet logged in and the "Move Top Bar to Bottom" feature is enabled
- Updated "Move Top Bar to Bottom" so user menu button is not hidden in the sidebar when this feature is enabled
- Fixed "fade slim sidebar" bug where ghost image is seen after expanding the sidebar from the smaller version.|

##### Control+Alt Modifier for Thread Navigation Added
- By pressing the default alt+j to "Go to Previous Thread", you can activate the lowest visible previous thread button. If none are visible, it will scroll up to the next button and select it.
- By using the default control+alt+j you can instead preview the next "Go to Previous Thread" selection. Adding control to this shortcut will scroll between available buttons and highlight them, but won't select them.
- The same behavior applies to the "Go to Next Thread" shortcut.


#### [6.11.2025]
- Adjusted shortcut card margins for improved spacing.
- Switched tabs and copy-behavior controls to Puppertino scripts.
- Switched settings cards to Puppertino `.p-card` markup and styling.
- Adopted Puppertino form classes for switches and segmented controls.
- Simplified popup CSS to use built-in Puppertino fonts and spacing.
- Align popup font sizes with Puppertino layout tokens.
- Restore default card spacing.
- Wrap popup contents in Puppertino layout container.
- Simplified card CSS to inherit Puppertino defaults.
- Removed custom switch width to restore Puppertino default size.
- Fixed top bar option label targeting correct checkbox.
- Converted shortcut rows to Puppertino form markup.
- Removed custom gap spacing to use default layout.
- Restore message selection radio inputs.
- Readd leading space in separator values.
- Tweak card spacing for iOS look.
- Cleaned popup.css rules duplicated from Puppertino defaults.
- Align settings rows using Puppertino baseline layout and spacing tokens.
- Removed custom margin-left from `.p-form-switch` for consistent toggle alignment.
- Reduce shortcut row min-height to 2.75rem.
- Refined settings card headers with Puppertino subhead styling.
- Set popup background to `var(--p-silver-100)` for gray page tone.
- Overrode Puppertino text classes with smaller font sizes for iOS.



#### [6.5.2025]
- Permanently removed "Copy All" buttons; features remain accessible via keyboard shortcuts.
- Automatically disable TopBarToBottom on Codex pages.
- Handle missing arrow buttons when appending elements.

##### Removed
- Unused message caching logic.

#### [6.4.2025]
##### Fixed
- Ensure GSAP plugins register only after libraries load.
- Collapse sidebar GPT's and Folders is down for repairs
- Copy and join all code boxes is including text outside of code boxes. This feature may be retired soon.

#### [6.4.2025]
##### Fixed
- Normalized TopBarToBottom flag as a boolean and updated scroll logic.

#### [6.3.2025]
##### Changed
- Refactored visibility settings logic for content script.

#### [5.29.2025]
- Disabled collapse sidebar for time being.
- Rehid teams junk in sidebar, again.
- Added regenerate response with alt+r
- Fixed select and copy alt+x function so it works with new conversations again.
- Fixed sidebar header to slightly reduce height without shrinking the icons
- Removed alterations to tables
- Fixed "my gpt's" not having a vertical scroll bar.
- improved the bottom bar adjusting width and scaling with window size changes

#### [5.13.2025]
- Fixed collapse sidebar after changes, again.
- Rehid teams junk in sidebar, again.

#### [5.13.2025]
- Fixed collapse sidebar after changes, again.
- Rehid teams junk in sidebar, again.

#### [5.9.2025]
- Fixed collapse sidebar after changes to underlying page. New method should be more resilient.
- Rehid teams junk in sidebar. Rehid "Explore GPTs" item when collapsed.
- Fixed sidebar sticky header transparency bug.

#### [5.5.2025]
- Applied CSS to constrain table width within chat, preventing horizontal scroll bars. Issue was unrelated to this extension but visually disruptive.
- Improved sync reliability for custom opacity setting on bottom bar.

#### [5.1.2025]
- Added keybord shortcuts to show the model picker
- Added keyboard shortcuts using alt or control plus numbers 1-5 to switch between models.
- Fonally got the bottom bar opacity to consistently fade to the user set opacity.
- 6 languages officially supported including Englisg, Spanish, Hindi, Japanese, Ukrainian and Russian.
- Scrolling functions faster and more aggressive.
- Fixed bug in settings where the opacity slider for bottom bar was showing even when the feature was disabled.

#### [4.25.2025]
- Scrolling offset adjusted based on whether TopBarToBottom is active.
- Scrolling speed tweaked
- GSAP implemented in more of the css tweaks

#### [4.14.2025]
##### Added
- Option to set opacity when "Send Top Bar to Bottom" is enabled (default: 60%)
- Manual scroll interruption
- Improved error handling for sidebar collapse (fallbacks to expanded state)

##### Fixed
- Bottom bar gap after starting a new conversation and sending first message
- Known issue: "Content failed to load" when switching from project to non-project conversations with "Send Top Bar to Bottom" enabled (reload to fix or disable feature)

##### Upcoming
- Multilingual support (Spanish, Hindi, Japanese, Ukrainian, Russian) expected by end of April

---

#### [4.6.2025]
##### Added
- New "Send Top Bar to Bottom" option in Settings (clean layout, off by default)

##### Removed
- "Copy All" buttons (replaced by keyboard shortcut; subject to feedback)

---

#### [4.3.2025]
##### Fixed
- Sidebar collapse button (broken by ChatGPT UI update)
- Chrome dark mode rendering bug
- Scroll-to-message alignment accuracy

---

#### [3.31.2025]
##### Fixed
- Previous/Next thread shortcuts
- Hover behavior for edit buttons and thread nav

---

#### [3.18.2025]
##### Added
- Sidebar toggle shortcut for narrow layouts
- Persistent faint edit buttons for Alt+E
- README.md with library source clarification (for Chrome Store)

##### Fixed
- Stop-generating shortcut
- Sidebar collapse stability (optimized MutationObserver)
- Control+Backspace and Control+Enter shortcuts (enabled by default)
- Settings layout (resolved jump issue)
- Removed `clipboardRead` permission
- Silent error handling

---

#### [3.8.2025]
##### Fixed
- Header bugs from ChatGPT interface update
- Footer text re-hidden
- Scroll down one message function consistency

---

#### [2.13.2025]
##### Improved
- Scroll smoothness and reliability (powered by GSAP)
- Sidebar collapse logic

---

#### [2.11.2025]
##### Fixed
- Scroll bugs after ChatGPT removed down button
- Incorrect canvas shift when scrolling down one message

---

#### [2.6.2025]
##### Fixed
- Citation visibility issue (Teams ad interference)

---

#### [2.5.2025]
##### Fixed
- Alt key compatibility with unassigned Chrome shortcuts

---

#### [2.3.2025]
##### Updated
- Full support for Mac Option key

---

#### [1.26.2025]
##### Added
- Shortcut to collapse folders & GPTs in sidebar

---

#### [1.15.2025]
##### Added
- Select & Copy feature (beta)

---

#### [1.12.2025]
##### Added
- Previous/Next thread shortcuts

##### Fixed
- Overscroll bug on last message
- Scroll responsiveness

---

#### [1.4.2025]
##### Fixed
- Customization issue with copy shortcut

---

#### [1.3.2025]
##### Added
- Copy shortcut now strips markdown (optional)
- Toggle for "Search the Web" button
- Option to disable PageUp/PageDown behavior

##### Fixed
- Responsiveness for multi-key presses
- Performance optimizations

---

#### [12.11.2024]
##### Fixed
- Wrapped menu text bug

---

#### [12.10.2024]
##### Added
- Shortcut for native chat search

##### Fixed
- Faded native buttons below search box
- Compact sidebar header
- Date separator fix
- Sidebar Teams ad hidden again

---

#### [12.2.2024]
##### Fixed
- Alt+D shortcut update bug after settings change

---

#### [12.1.2024]
##### Fixed
- Shortcut deletion now restores default Chrome behavior

---

#### [11.25.2024]
##### Added
- Scroll one message at a time (scrolls to bottom at last message)

---

#### [11.17.2024]
##### Added
- Shortcuts for editing and resending messages

---

#### [9.22.2024]
##### Added
- Shortcut to focus chat input

##### Fixed
- Options toast notification bug
- Extension description updated (funny one)

---

#### [9.20.2024]
##### Fixed
- Sidebar toggle shortcut

---

#### [9.6.2024]
##### Fixed
- Sidebar, new conversation, and copy shortcuts

---

#### [7.21.2024]
##### Fixed
- CSS bugs

##### Added
- Options to hide menus and native "?" button

---

#### [5.21.2024]
##### Fixed
- UI bugs, restored user menu
- Header improvements pending

---

#### [5.15.2024]
##### Fixed
- Shortcuts affected by website design changes

---

#### [5.10.2024]
##### Fixed
- Alt+C now activates lowest visible copy button

---

#### [5.3.2024]
##### Fixed
- Domain redirect issue
- Restored "Join & Copy All Code" feature

---

#### [4.23.2024]
##### Fixed
- Scroll-up shortcut

---

#### [4.5.2024]
##### Added
- "Scroll to Top" shortcut

---

#### [3.19.2024]
##### Fixed
- Custom GPT icon alignment

---

#### [3.18.2024]
##### Added
- Sidebar toggle shortcut

---

#### [3.17.2024]
##### Fixed
- Scroll to Bottom, formatting bugs, and various UI issues

---

#### [1.11.2024]
##### Fixed
- Copy & new conversation shortcuts
- Corrected separator usage to `\n`

---

#### [12.10.2023]
##### Fixed
- Sticky header CSS
- Sidebar arrow display

---

#### [11.28.2023]
##### Fixed
- Restored Alt+C shortcut
- Removed broken Alt+D
- Added Alt+N for new GPT conversations

---

#### [11.4.2023]
##### Fixed
- Restored Alt+C
- HTML-related bugs
- Scroll-down function

---

#### [9.15.2023]
##### Added
- Material Design icons
- Alt+D shortcut for scroll
