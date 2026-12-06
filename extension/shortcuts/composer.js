// Passive composer actions; the existing content-script dispatcher owns bindings.
(function initComposerShortcuts(root, factory) {
  const api = Object.freeze({ ...factory(), sourceSignature: factory.toString() });
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.CSPShortcuts ||= {};
  root.CSPShortcuts.composer = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, () => {
  const OWNER = 'extension/shortcuts/composer.js';
  const INPUT_SELECTORS = Object.freeze([
    'form[data-thread-find-composer="true"] div.ProseMirror[contenteditable="true"][role="textbox"]',
    'form[data-chatgpt-composer] [data-composer-markdown][contenteditable="true"][role="textbox"]',
  ]);
  const OPENER_SELECTORS = Object.freeze([
    'form[data-thread-find-composer="true"] button[data-composer-navigation-target="add-context"]',
    'form[data-chatgpt-composer] button[data-composer-navigation-target="add-context"]',
  ]);
  const STUDY_ICON_TOKENS = Object.freeze([
    '#codex-icon-book-open-light-16',
    '#codex-icon-book-open-light-20',
    '#book-open-light-20',
    '#book-open-light-16',
  ]);
  const targets = Object.freeze({
    'prompt-textarea': {
      owner: OWNER,
      selectors: INPUT_SELECTORS,
      rules: ['active-editor', 'active-form', 'one-visible-composer'],
      matchGroups: [
        [
          'data-thread-find-composer="true"',
          'ProseMirror',
          'contenteditable="true"',
          'role="textbox"',
        ],
        [
          'data-chatgpt-composer',
          'data-composer-markdown',
          'contenteditable="true"',
          'role="textbox"',
        ],
      ],
    },
    'composer-plus-button': {
      owner: OWNER,
      selectors: OPENER_SELECTORS,
      rules: ['active-form-plus-button'],
      matchGroups: [
        ['data-thread-find-composer="true"', 'data-composer-navigation-target="add-context"'],
        ['data-chatgpt-composer', 'data-composer-navigation-target="add-context"'],
      ],
    },
    'composer-study-action': {
      owner: OWNER,
      iconTokens: STUDY_ICON_TOKENS,
      rules: ['selected-tool', 'visible-study-menu-item'],
      matchGroups: STUDY_ICON_TOKENS.map((token) => [token]),
    },
  });

  function create({
    document,
    isVisible,
    click,
    findToolItems,
    findSelectedTool,
    removeTool,
    isToolMenuOpen,
    waitFor,
    sleep,
    delays,
  }) {
    const view = document.defaultView;
    let studyInFlight = false;
    const eligible = (element) =>
      !!element?.isConnected &&
      !element.disabled &&
      element.getAttribute('aria-disabled') !== 'true' &&
      isVisible(element);
    const diagnostic = (actionId, targetId) => ({
      actionId,
      targetId,
      owner: OWNER,
      implementation: 'shared-resolver',
      surface: 'composer',
      scope: 'active composer form and its tool menu',
      prerequisites:
        targetId === 'prompt-textarea'
          ? ['rendered composer']
          : ['rendered composer; Plus menu and Study query may be required'],
      status: 'missing',
      reason: 'no-eligible-composer',
      candidateCount: 0,
      eligibleCount: 0,
      matchingRule: null,
      selected: null,
      rules: [],
    });

    function resolveComposer() {
      const candidates = [
        ...new Set(INPUT_SELECTORS.flatMap((selector) => [...document.querySelectorAll(selector)])),
      ];
      const usable = candidates.filter(eligible);
      const active = document.activeElement;
      const activeCandidates = candidates.filter(
        (input) => input === active || input.contains(active),
      );
      const activeEditor = usable.find((input) => input === active || input.contains(active));
      const activeForm = active?.closest?.('form');
      const activeFormCandidates = activeForm
        ? candidates.filter((input) => input.closest('form') === activeForm)
        : [];
      const scoped = activeEditor
        ? [activeEditor]
        : usable.filter((input) => activeForm && input.closest('form') === activeForm);
      const choices = scoped.length ? scoped : usable;
      const rule = activeEditor
        ? 'active-editor'
        : scoped.length
          ? 'active-form'
          : 'one-visible-composer';
      const record = diagnostic('shortcutKeyActivateInput', 'prompt-textarea');
      record.rules = [
        {
          id: 'active-editor',
          candidateCount: activeCandidates.length,
          eligibleCount: activeEditor ? 1 : 0,
        },
        {
          id: 'active-form',
          candidateCount: activeFormCandidates.length,
          eligibleCount: scoped.length,
        },
        {
          id: 'one-visible-composer',
          candidateCount: candidates.length,
          eligibleCount: usable.length,
        },
      ];
      Object.assign(record, {
        candidateCount: candidates.length,
        eligibleCount: choices.length,
        matchingRule: rule,
        status: choices.length === 1 ? 'ready' : choices.length > 1 ? 'ambiguous' : 'missing',
        reason:
          choices.length === 1
            ? 'one-eligible-composer'
            : choices.length > 1
              ? 'multiple-composers-without-active-owner'
              : 'no-eligible-composer',
      });
      const element = choices.length === 1 ? choices[0] : null;
      if (element) record.selected = { tag: element.tagName.toLowerCase(), role: 'textbox', rule };
      return { element, diagnostic: record };
    }

    function inspectWithComposer(targetId, composer) {
      if (targetId === 'prompt-textarea') return composer;
      const record = {
        ...diagnostic('shortcutKeyStudy', targetId),
        candidateCount: composer.diagnostic.candidateCount,
        eligibleCount: composer.diagnostic.eligibleCount,
        rules: [
          { id: 'selected-tool', candidateCount: 0, eligibleCount: 0 },
          { id: 'visible-study-menu-item', candidateCount: 0, eligibleCount: 0 },
        ],
      };
      if (targetId !== 'composer-study-action')
        return {
          element: null,
          diagnostic: { ...record, status: 'unavailable', reason: 'unknown-target' },
        };
      if (!composer.element)
        return {
          element: null,
          diagnostic: {
            ...record,
            status: composer.diagnostic.status,
            reason: composer.diagnostic.reason,
          },
        };
      const input = composer.element;
      let selected = findSelectedTool(input, STUDY_ICON_TOKENS);
      if (selected?.element && !eligible(selected.element)) selected = null;
      if (selected) {
        const ambiguous = selected.kind === 'ambiguous';
        return {
          element: selected.element,
          composer: input,
          selected,
          diagnostic: {
            ...record,
            candidateCount: ambiguous ? 2 : 1,
            eligibleCount: ambiguous ? 2 : 1,
            status: ambiguous ? 'ambiguous' : 'ready',
            reason: ambiguous ? 'multiple-selected-study-controls' : 'study-selected',
            matchingRule: 'selected-tool',
            rules: [
              {
                id: 'selected-tool',
                candidateCount: ambiguous ? 2 : 1,
                eligibleCount: ambiguous ? 2 : 1,
              },
              { id: 'visible-study-menu-item', candidateCount: 0, eligibleCount: 0 },
            ],
            selected: ambiguous
              ? null
              : {
                  tag: selected.element.tagName.toLowerCase(),
                  kind: selected.kind,
                  rule: 'selected-tool',
                },
          },
        };
      }
      const form = input.closest('form');
      const openers = [
        ...new Set(
          OPENER_SELECTORS.flatMap((selector) => [...document.querySelectorAll(selector)]),
        ),
      ].filter((element) => eligible(element) && element.closest('form') === form);
      const controlled =
        openers.length === 1
          ? document.getElementById(openers[0].getAttribute('aria-controls'))
          : null;
      const candidates = findToolItems(STUDY_ICON_TOKENS).filter(
        (element) => !controlled || controlled.contains(element),
      );
      const usable = candidates.filter(eligible);
      const status =
        usable.length > 1 || openers.length > 1
          ? 'ambiguous'
          : usable.length === 1
            ? 'ready'
            : openers.length === 1
              ? 'needs-state'
              : 'missing';
      const element = status === 'ready' ? usable[0] : null;
      return {
        element,
        composer: input,
        opener: openers.length === 1 ? openers[0] : null,
        diagnostic: {
          ...record,
          candidateCount: candidates.length,
          eligibleCount: usable.length,
          status,
          reason:
            status === 'ready'
              ? 'one-eligible-study-item'
              : status === 'needs-state'
                ? 'study-menu-or-query-not-ready'
                : status === 'ambiguous'
                  ? 'multiple-study-controls'
                  : 'study-opener-unavailable',
          matchingRule: 'visible-study-menu-item',
          rules: [
            { id: 'selected-tool', candidateCount: 0, eligibleCount: 0 },
            {
              id: 'visible-study-menu-item',
              candidateCount: candidates.length,
              eligibleCount: usable.length,
            },
          ],
          selected: element
            ? {
                tag: element.tagName.toLowerCase(),
                role: 'menuitem',
                rule: 'visible-study-menu-item',
              }
            : null,
        },
      };
    }

    function inspect(targetId = 'prompt-textarea') {
      return inspectWithComposer(targetId, resolveComposer());
    }

    function inspectBatch(actionIds = ['shortcutKeyActivateInput', 'shortcutKeyStudy']) {
      const composer = resolveComposer();
      const diagnostics = {};
      if (actionIds.includes('shortcutKeyActivateInput'))
        diagnostics.shortcutKeyActivateInput = composer.diagnostic;
      if (actionIds.includes('shortcutKeyStudy'))
        diagnostics.shortcutKeyStudy = inspectWithComposer(
          'composer-study-action',
          composer,
        ).diagnostic;
      return diagnostics;
    }

    function recordTrace(traceToken, phase, data) {
      if (!traceToken) return;
      try {
        globalThis.__cgcspShortcutSeamTrace?.record?.(traceToken, phase, data);
      } catch {}
    }

    function watchTraceOutcome(traceToken, kind, root, check, expected) {
      if (!traceToken) return false;
      try {
        return (
          globalThis.__cgcspShortcutSeamTrace?.watchOutcome?.(
            traceToken,
            kind,
            root,
            check,
            expected,
          ) === true
        );
      } catch {
        return false;
      }
    }

    function recordResolver(traceToken, result) {
      const diagnostic = result?.diagnostic;
      if (!diagnostic) return;
      recordTrace(traceToken, 'resolver', {
        status: diagnostic.status,
        reason: diagnostic.reason,
        matchingRule: diagnostic.matchingRule,
        candidateCount: diagnostic.candidateCount,
        eligibleCount: diagnostic.eligibleCount,
        selected: !!result.selected,
        menuOpen: result.opener?.getAttribute('aria-expanded') === 'true',
      });
    }

    function focus({ traceToken } = {}) {
      const result = resolveComposer();
      const { element: input } = result;
      recordTrace(traceToken, 'resolver', {
        status: result.diagnostic.status,
        reason: result.diagnostic.reason,
        matchingRule: result.diagnostic.matchingRule,
        candidateCount: result.diagnostic.candidateCount,
        eligibleCount: result.diagnostic.eligibleCount,
      });
      if (!input) {
        recordTrace(traceToken, 'outcome', { status: 'failure', reason: 'resolver-unavailable' });
        return false;
      }
      recordTrace(traceToken, 'method', { method: 'focus', stage: 'composer-focus' });
      try {
        input.focus({ preventScroll: true });
      } catch {
        input.focus();
      }
      if (input.isContentEditable) {
        try {
          const selection = view.getSelection?.();
          const range = document.createRange();
          range.selectNodeContents(input);
          range.collapse(false);
          selection?.removeAllRanges();
          selection?.addRange(range);
        } catch {}
      }
      const focused = document.activeElement === input || input.contains(document.activeElement);
      recordTrace(traceToken, 'postcondition', { kind: 'focus-active-editor', passed: focused });
      return focused;
    }

    async function study({ traceToken } = {}) {
      if (studyInFlight) {
        recordTrace(traceToken, 'outcome', { status: 'failure', reason: 'action-busy' });
        return { ok: false, status: 'busy' };
      }
      studyInFlight = true;
      let owned = null;
      let activated = false;
      try {
        let result = inspect('composer-study-action');
        recordResolver(traceToken, result);
        if (!['ready', 'needs-state'].includes(result.diagnostic.status)) {
          recordTrace(traceToken, 'outcome', { status: 'failure', reason: 'resolver-unavailable' });
          return { ok: false, status: result.diagnostic.status };
        }
        const input = result.composer;
        if (result.selected) {
          const form = input?.closest?.('form');
          const isSelected = () => {
            const selected = findSelectedTool(input, STUDY_ICON_TOKENS);
            return !!selected?.element && selected.kind !== 'ambiguous';
          };
          const watchStarted = watchTraceOutcome(
            traceToken,
            'study-cleared',
            form,
            isSelected,
            false,
          );
          recordTrace(traceToken, 'method', { method: 'remove-tool', stage: 'study-clear' });
          await removeTool(
            STUDY_ICON_TOKENS,
            delays,
            { rejectAmbiguous: true },
            { composer: input },
          );
          if (!watchStarted && traceToken)
            recordTrace(traceToken, 'outcome', {
              status: 'unobserved',
              reason: 'observer-unavailable',
            });
          return { ok: true, status: 'activated' };
        }
        if (!result.element) {
          if (!isToolMenuOpen()) {
            recordTrace(traceToken, 'method', { method: 'click', stage: 'study-opener' });
            const opened = click(result.opener) === true;
            recordTrace(traceToken, 'method-result', { method: 'click', returned: opened });
            if (!opened) {
              recordTrace(traceToken, 'outcome', {
                status: 'failure',
                reason: 'activation-failed',
              });
              return { ok: false, status: 'activation-failed' };
            }
          }
          focus();
          const previousHtml = input.innerHTML;
          const previousText = input.innerText;
          const needsSpace = previousText.trim().length > 0 && !/\s$/.test(previousText);
          const queryText = previousText.trimEnd().endsWith('@')
            ? 'study'
            : `${needsSpace ? ' ' : ''}@study`;
          document.execCommand('insertText', false, queryText);
          if (input.innerText === previousText) return { ok: false, status: 'query-not-inserted' };
          owned = { input, previousHtml, insertedHtml: input.innerHTML };
          result = await waitFor(
            () => {
              const current = inspect('composer-study-action');
              return current.diagnostic.status === 'ready' ||
                current.diagnostic.status === 'ambiguous'
                ? current
                : null;
            },
            { timeout: Math.min(delays.waitActionItem, 300) },
          );
          if (!result) {
            recordTrace(traceToken, 'outcome', {
              status: 'failure',
              reason: 'resolver-unavailable',
            });
            return { ok: false, status: 'timeout' };
          }
        }
        await sleep(delays.beforeFinalClick);
        result = inspect('composer-study-action');
        recordResolver(traceToken, result);
        if (result.diagnostic.status !== 'ready' || result.composer !== input || result.selected) {
          recordTrace(traceToken, 'outcome', { status: 'failure', reason: 'resolver-unavailable' });
          return { ok: false, status: result.diagnostic.status };
        }
        const form = input?.closest?.('form');
        const isSelected = () => {
          const selected = findSelectedTool(input, STUDY_ICON_TOKENS);
          return !!selected?.element && selected.kind !== 'ambiguous';
        };
        const watchStarted = watchTraceOutcome(
          traceToken,
          'study-selected',
          form,
          isSelected,
          true,
        );
        recordTrace(traceToken, 'method', { method: 'click', stage: 'study-target' });
        activated = click(result.element) === true;
        recordTrace(traceToken, 'method-result', { method: 'click', returned: activated });
        if (!watchStarted && traceToken)
          recordTrace(traceToken, 'outcome', {
            status: 'unobserved',
            reason: 'observer-unavailable',
          });
        return { ok: activated, status: activated ? 'activated' : 'activation-failed' };
      } catch {
        recordTrace(traceToken, 'outcome', { status: 'failure', reason: 'activation-failed' });
        return { ok: false, status: 'activation-failed' };
      } finally {
        if (
          !activated &&
          owned?.input.isConnected &&
          owned.input.innerHTML === owned.insertedHtml
        ) {
          owned.input.innerHTML = owned.previousHtml;
          owned.input.dispatchEvent(
            new view.InputEvent('input', { bubbles: true, inputType: 'deleteContent' }),
          );
        }
        studyInFlight = false;
      }
    }
    return Object.freeze({ inspect, inspectBatch, focus, study });
  }
  return { OWNER, INPUT_SELECTORS, OPENER_SELECTORS, STUDY_ICON_TOKENS, targets, create };
});
