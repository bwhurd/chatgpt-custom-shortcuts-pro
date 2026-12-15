/* shared/model-picker-labels.js
   Single source of truth for model-picker labels and defaults.
   Safe in both popup (extension page) and content script isolated world.
*/
(() => {
  // Compatibility padding length only; catalogs and key arrays may grow further.
  const MAX_SLOTS = 15;
  const DEFAULT_ACTIVE_CONFIG_ID = 'configure-latest';
  const MODEL_PICKER_PROFILE_LATEST = 'latest';
  const MODEL_PICKER_PROFILE_LEGACY = 'legacy';
  const PRIMARY_ACTIONS = Object.freeze([
    Object.freeze({
      slot: 0,
      id: 'instant',
      group: 'primary',
      label: 'Instant',
      actionKind: 'main-row',
      mainIndex: 0,
    }),
    Object.freeze({
      slot: 1,
      id: 'thinking',
      group: 'primary',
      label: 'Thinking',
      actionKind: 'main-row',
      mainIndex: 1,
    }),
    Object.freeze({
      slot: 2,
      id: 'configure',
      group: 'primary',
      label: 'Configure...',
      actionKind: 'configure-open',
      testId: 'model-configure-modal',
      mainIndex: 2,
    }),
  ]);
  const EXTRA_ACTIONS = Object.freeze([
    Object.freeze({
      slot: 7,
      id: 'pro',
      group: 'primary-extra',
      label: 'Pro',
      actionKind: 'configure-frontend-row',
      requiredConfigId: 'configure-latest',
      rowLabel: 'Pro',
    }),
  ]);
  const PILL_EFFORT_ACTIONS = Object.freeze([
    Object.freeze({
      slot: 11,
      id: 'effort-extra-high',
      group: 'primary-extra',
      label: 'Extra High',
      actionKind: 'pill-effort',
      optionValue: 'Extra High',
    }),
    Object.freeze({
      slot: 12,
      id: 'effort-max',
      group: 'primary-extra',
      label: 'Max',
      actionKind: 'pill-effort',
      optionValue: 'Max',
    }),
  ]);
  const PILL_UTILITY_ACTIONS = Object.freeze([
    Object.freeze({
      slot: 13,
      id: 'toggle-speed',
      group: 'pill-utility',
      label: 'Toggle Speed',
      actionKind: 'pill-speed-toggle',
    }),
    Object.freeze({
      slot: 14,
      id: 'reset-default',
      group: 'pill-utility',
      label: 'Reset to default',
      actionKind: 'pill-reset',
    }),
  ]);
  const CHAT_WORK_TOGGLE_ACTION = Object.freeze({
    id: 'toggle-chat-work',
    group: 'shortcut-setting',
    label: 'Toggle Chat / Work',
    labelI18nKey: 'label_toggleChatWork',
    actionKind: 'shortcut-setting',
    storageKey: 'shortcutKeyToggleChatWork',
    defaultCode: 'Digit5',
  });
  const MODEL_NAME_ACTIONS = Object.freeze([
    Object.freeze({
      slot: 3,
      id: 'configure-latest',
      group: 'configure',
      label: 'Latest',
      actionKind: 'configure-option',
      optionKind: 'first',
    }),
    Object.freeze({
      slot: 4,
      id: 'configure-5-2',
      group: 'configure',
      label: '5.2',
      actionKind: 'configure-option',
      optionKind: 'value',
      optionValue: '5.2',
    }),
    Object.freeze({
      slot: 5,
      id: 'configure-5-0-thinking-mini',
      group: 'configure',
      label: '5.0 Thinking Mini',
      actionKind: 'configure-option',
      optionKind: 'value',
      optionValue: '5.0',
    }),
    Object.freeze({
      slot: 6,
      id: 'configure-o3',
      group: 'configure',
      label: 'o3',
      actionKind: 'configure-option',
      optionKind: 'value',
      optionValue: 'o3',
    }),
  ]);
  const ACTION_GROUPS = Object.freeze([
    Object.freeze({
      id: 'primary',
      label: '',
      labelI18nKey: '',
      compactLabel: false,
      actions: PRIMARY_ACTIONS,
    }),
    Object.freeze({
      id: 'configure',
      label: 'Pick Model',
      labelI18nKey: 'label_configureModelsCompact',
      compactLabel: true,
      actions: MODEL_NAME_ACTIONS,
    }),
  ]);
  const ACTION_SLOTS = Object.freeze(
    [
      ...PRIMARY_ACTIONS,
      ...MODEL_NAME_ACTIONS,
      ...EXTRA_ACTIONS,
      ...PILL_EFFORT_ACTIONS,
      ...PILL_UTILITY_ACTIONS,
    ].map((action) => Object.freeze({ ...action })),
  );
  const ACTION_SLOT_COUNT = MAX_SLOTS;
  const ACTION_BY_ID = Object.freeze(
    ACTION_SLOTS.reduce((acc, action) => {
      acc[action.id] = action;
      return acc;
    }, {}),
  );
  const ACTION_BY_SLOT = Object.freeze(
    ACTION_SLOTS.reduce((acc, action) => {
      acc[action.slot] = action;
      return acc;
    }, {}),
  );
  const MODEL_NAME_ACTION_IDS = Object.freeze(MODEL_NAME_ACTIONS.map((action) => action.id));
  const MODEL_NAME_DYNAMIC_SLOT_START =
    Math.max(
      ...MODEL_NAME_ACTIONS.map((action) => action.slot),
      ...EXTRA_ACTIONS.map((action) => action.slot),
    ) + 1;
  const MODEL_NAME_DYNAMIC_SLOTS = Object.freeze(
    Array.from(
      { length: MAX_SLOTS - MODEL_NAME_DYNAMIC_SLOT_START },
      (_, index) => index + MODEL_NAME_DYNAMIC_SLOT_START,
    ).filter((slot) => !ACTION_BY_SLOT[slot]),
  );
  const MODEL_NAME_DYNAMIC_SLOT_END =
    MODEL_NAME_DYNAMIC_SLOTS[MODEL_NAME_DYNAMIC_SLOTS.length - 1] ||
    MODEL_NAME_DYNAMIC_SLOT_START - 1;
  const PRIMARY_ACTION_IDS_BY_ACTIVE_CONFIG = Object.freeze({
    'configure-latest': Object.freeze(['instant', 'thinking', 'configure']),
    'configure-5-2': Object.freeze(['instant', 'thinking', 'configure-latest', 'configure']),
    'configure-5-0-thinking-mini': Object.freeze([
      'configure-5-0-thinking-mini',
      'configure-latest',
      'configure',
    ]),
    'configure-o3': Object.freeze(['configure-o3', 'configure-latest', 'configure']),
  });
  const PRIMARY_ALIAS_BY_ID = Object.freeze({
    'configure-latest': Object.freeze({
      label: 'Use latest model',
      labelI18nKey: 'label_modelPickerUseLatestModel',
    }),
    'configure-5-0-thinking-mini': Object.freeze({
      label: 'Thinking mini',
      labelI18nKey: 'label_modelPickerThinkingMini',
    }),
  });
  const POPUP_PRIMARY_FALLBACK_IDS_BY_ACTIVE_CONFIG = Object.freeze({
    'configure-latest': Object.freeze(['instant', 'thinking', 'configure']),
    'configure-5-2': Object.freeze(['instant', 'thinking', 'configure']),
    'configure-5-0-thinking-mini': Object.freeze(['configure-5-0-thinking-mini', 'configure']),
    'configure-o3': Object.freeze(['configure-o3', 'configure']),
  });
  const DEFAULT_INTEGRATED_MODEL_CATALOG = Object.freeze({
    version: 4,
    selectorShape: 'pill-three-submenu',
    pillMenu: true,
    pillSpeedMenu: true,
    pillResetAvailable: false,
    integratedEffort: true,
    scrapedAt: 0,
    thinkingEffortIds: Object.freeze([]),
    configureOptions: Object.freeze([
      Object.freeze({ id: 'configure-latest', label: 'GPT-5.6 Sol', slot: 3 }),
      Object.freeze({ id: 'configure-dynamic-gpt-5-6-terra', label: 'GPT-5.6 Terra', slot: 8 }),
      Object.freeze({ id: 'configure-dynamic-gpt-5-6-luna', label: 'GPT-5.6 Luna', slot: 9 }),
      Object.freeze({ id: 'configure-dynamic-gpt-5-5', label: 'GPT-5.5', slot: 10 }),
    ]),
    frontendByConfig: Object.freeze({
      'configure-latest': Object.freeze([
        Object.freeze({ available: true, id: 'instant', label: 'Light', slot: 0 }),
        Object.freeze({ available: true, id: 'thinking', label: 'Medium', slot: 1 }),
        Object.freeze({ available: true, id: 'pro', label: 'High', slot: 7 }),
        Object.freeze({ available: true, id: 'effort-extra-high', label: 'Extra High', slot: 11 }),
        Object.freeze({ available: true, id: 'effort-max', label: 'Max', slot: 12 }),
      ]),
      'configure-dynamic-gpt-5-6-terra': Object.freeze([
        Object.freeze({ available: true, id: 'instant', label: 'Light', slot: 0 }),
        Object.freeze({ available: true, id: 'thinking', label: 'Medium', slot: 1 }),
        Object.freeze({ available: true, id: 'pro', label: 'High', slot: 7 }),
        Object.freeze({ available: true, id: 'effort-extra-high', label: 'Extra High', slot: 11 }),
        Object.freeze({ available: true, id: 'effort-max', label: 'Max', slot: 12 }),
      ]),
      'configure-dynamic-gpt-5-6-luna': Object.freeze([
        Object.freeze({ available: true, id: 'instant', label: 'Light', slot: 0 }),
        Object.freeze({ available: true, id: 'thinking', label: 'Medium', slot: 1 }),
        Object.freeze({ available: true, id: 'pro', label: 'High', slot: 7 }),
        Object.freeze({ available: true, id: 'effort-extra-high', label: 'Extra High', slot: 11 }),
        Object.freeze({ available: true, id: 'effort-max', label: 'Max', slot: 12 }),
      ]),
      'configure-dynamic-gpt-5-5': Object.freeze([
        Object.freeze({ available: true, id: 'instant', label: 'Light', slot: 0 }),
        Object.freeze({ available: true, id: 'thinking', label: 'Medium', slot: 1 }),
        Object.freeze({ available: true, id: 'pro', label: 'High', slot: 7 }),
        Object.freeze({ available: true, id: 'effort-extra-high', label: 'Extra High', slot: 11 }),
      ]),
    }),
    speedByConfig: Object.freeze({
      'configure-latest': Object.freeze([
        Object.freeze({ available: true, id: 'speed-standard', label: 'Standard' }),
        Object.freeze({ available: true, id: 'speed-fast', label: 'Fast' }),
      ]),
      'configure-dynamic-gpt-5-6-terra': Object.freeze([
        Object.freeze({ available: true, id: 'speed-standard', label: 'Standard' }),
        Object.freeze({ available: true, id: 'speed-fast', label: 'Fast' }),
      ]),
      'configure-dynamic-gpt-5-6-luna': Object.freeze([
        Object.freeze({ available: true, id: 'speed-standard', label: 'Standard' }),
        Object.freeze({ available: true, id: 'speed-fast', label: 'Fast' }),
      ]),
      'configure-dynamic-gpt-5-5': Object.freeze([
        Object.freeze({ available: true, id: 'speed-standard', label: 'Standard' }),
        Object.freeze({ available: true, id: 'speed-fast', label: 'Fast' }),
      ]),
    }),
  });
  const DEFAULT_INTEGRATED_MODEL_NAMES = Object.freeze([
    'Light',
    'Medium',
    '',
    'GPT-5.6 Sol',
    '',
    '',
    '',
    'High',
    'GPT-5.6 Terra',
    'GPT-5.6 Luna',
    'GPT-5.5',
    'Extra High',
    'Max',
    'Toggle Speed',
    '',
  ]);
  const DEFAULT_LEGACY_MODEL_CATALOG = Object.freeze({
    version: 3,
    selectorShape: 'integrated-two-level',
    integratedEffort: true,
    scrapedAt: 0,
    thinkingEffortIds: Object.freeze([]),
    configureOptions: Object.freeze([
      Object.freeze({ id: 'configure-latest', label: '5.5', slot: 3 }),
      Object.freeze({ id: 'configure-dynamic-5-4', label: '5.4', slot: 8 }),
      Object.freeze({ id: 'configure-dynamic-5-3', label: '5.3', slot: 9 }),
      Object.freeze({ id: 'configure-o3', label: 'o3', slot: 6 }),
    ]),
    frontendByConfig: Object.freeze({
      'configure-latest': Object.freeze([
        Object.freeze({ available: true, id: 'instant', label: 'Instant', slot: 0 }),
        Object.freeze({ available: true, id: 'thinking', label: 'Medium', slot: 1 }),
        Object.freeze({ available: true, id: 'pro', label: 'High', slot: 7 }),
      ]),
      'configure-dynamic-5-4': Object.freeze([
        Object.freeze({ available: true, id: 'instant', label: 'Instant', slot: 0 }),
        Object.freeze({ available: true, id: 'thinking', label: 'Medium', slot: 1 }),
        Object.freeze({ available: true, id: 'pro', label: 'High', slot: 7 }),
      ]),
      'configure-dynamic-5-3': Object.freeze([
        Object.freeze({ available: true, id: 'instant', label: 'Instant', slot: 0 }),
      ]),
      'configure-o3': Object.freeze([
        Object.freeze({ available: true, id: 'thinking', label: 'Medium', slot: 1 }),
      ]),
    }),
  });
  const DEFAULT_LEGACY_MODEL_NAMES = Object.freeze([
    'Instant',
    'Medium',
    '',
    '5.5',
    '',
    '',
    'o3',
    'High',
    '5.4',
    '5.3',
    '',
    '',
    '',
    '',
    '',
  ]);
  const THINKING_EFFORT_OPTIONS = Object.freeze([
    Object.freeze({
      id: 'thinking-standard',
      label: 'Thinking Standard',
      optionLabel: 'Standard',
      iconToken: '#fec800',
      optional: false,
      order: 0,
    }),
    Object.freeze({
      id: 'thinking-extended',
      label: 'Thinking Extended',
      optionLabel: 'Extended',
      iconToken: '#143e56',
      optional: false,
      order: 1,
    }),
    Object.freeze({
      id: 'thinking-light',
      storageKey: 'shortcutKeyThinkingLight',
      label: 'Thinking Light',
      optionLabel: 'Light',
      iconToken: '#407870',
      optional: true,
      order: 2,
    }),
    Object.freeze({
      id: 'thinking-heavy',
      storageKey: 'shortcutKeyThinkingHeavy',
      label: 'Thinking Heavy',
      optionLabel: 'Heavy',
      iconToken: '#3c5754',
      optional: true,
      order: 3,
    }),
  ]);
  const THINKING_EFFORT_BY_ID = Object.freeze(
    THINKING_EFFORT_OPTIONS.reduce((acc, option) => {
      acc[option.id] = option;
      return acc;
    }, {}),
  );
  const THINKING_EFFORT_BY_STORAGE_KEY = Object.freeze(
    THINKING_EFFORT_OPTIONS.filter(
      (option) => typeof option.storageKey === 'string' && option.storageKey,
    ).reduce((acc, option) => {
      acc[option.storageKey] = option;
      return acc;
    }, {}),
  );
  const PRO_THINKING_EFFORT_SHORTCUTS = Object.freeze([
    Object.freeze({
      id: 'pro-standard',
      storageKey: 'shortcutKeyProStandard',
      optionId: 'thinking-standard',
      label: 'Pro Standard',
      optional: true,
      order: 0,
    }),
    Object.freeze({
      id: 'pro-extended',
      storageKey: 'shortcutKeyProExtended',
      optionId: 'thinking-extended',
      label: 'Pro Extended',
      optional: true,
      order: 1,
    }),
  ]);
  const PRO_THINKING_EFFORT_BY_STORAGE_KEY = Object.freeze(
    PRO_THINKING_EFFORT_SHORTCUTS.reduce((acc, option) => {
      acc[option.storageKey] = option;
      return acc;
    }, {}),
  );

  // Canonical mapping based on current HTML (use sparingly; prefer parsing testids)
  const TESTID_CANON = Object.freeze({
    // Stable non-GPT-5 ids
    'model-switcher-gpt-4o': '4o',
    'model-switcher-gpt-4-1': '4.1',
    'model-switcher-o3': 'o3',
    'model-switcher-o4-mini': 'o4-mini',
  });

  // Keep index fallback intentionally empty. Main-menu rows now change labels more often
  // than their test ids, so guessing by position causes stale labels like "Auto".
  const MAIN_CANON_BY_INDEX = [];

  const normTid = (tid) => (tid || '').toLowerCase().trim();

  const capitalizeWord = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : '');

  // Canonical labels from data-testid (language/format resilient).
  // This is intentionally conservative: return '' when unsure so callers can fall back to DOM text.
  const canonFromTid = (tid) => {
    const t = normTid(tid);
    if (!t) return '';

    // 1) Known stable ids first
    if (TESTID_CANON[t]) return TESTID_CANON[t];

    // 2) Bare GPT-5.x ids are no longer safe to label from the tid alone.
    // Current menus may show "Instant" or other copy while reusing the same id.
    // Return empty so callers can prefer the visible primary label.
    if (/^model-switcher-gpt-5-\d+$/.test(t)) return '';

    // 3) GPT-x.y Instant/Thinking (e.g., model-switcher-gpt-5-3-instant)
    let m = t.match(/^model-switcher-gpt-(\d+)-(\d+)-(instant|thinking)$/);
    if (m) return `GPT-${m[1]}.${m[2]} ${capitalizeWord(m[3])}`;

    // 4) GPT-x Instant/Thinking (e.g., model-switcher-gpt-5-thinking)
    m = t.match(/^model-switcher-gpt-(\d+)-(instant|thinking)$/);
    if (m) return `GPT-${m[1]} ${capitalizeWord(m[2])}`;

    // 5) GPT-x mini variants (legacy tid)
    m = t.match(/^model-switcher-gpt-(\d+)-t-mini$/);
    if (m) return `GPT-${m[1]} mini`;

    return '';
  };

  const isSubmenuTrigger = (el) =>
    !!el &&
    (el.hasAttribute('data-has-submenu') ||
      el.getAttribute('aria-haspopup') === 'menu' ||
      el.hasAttribute('aria-controls'));

  // Strip hints and tertiary text
  const textNoHint = (el) => {
    if (!el) return '';
    const primary =
      el.querySelector('.flex.items-center.gap-1') ||
      el.querySelector('.flex.items-center') ||
      el.querySelector('.flex.min-w-0.grow.items-center .truncate') ||
      el.querySelector('.truncate') ||
      el;

    const node = primary.cloneNode(true);
    node
      .querySelectorAll(
        '.alt-hint, .text-xs, .text-token-text-tertiary, .not-group-data-disabled\\:text-token-text-tertiary',
      )
      .forEach((n) => {
        n.remove();
      });

    const txt = (node.textContent || '').replace(/\s+/g, ' ').trim();
    return txt
      .replace(/\s*(?:Alt|Ctrl|Control|⌘|Cmd|Meta|Win|Option|Opt|Shift)\s*\+\s*\S+$/, '')
      .trim();
  };

  // Normalize submenu labels (language/format resilient)
  const mapSubmenuLabel = (s) => {
    const t = (s || '').normalize('NFKD');

    // “GPT-5 Thinking mini”, “GPT 5 mini”, etc. → “GPT-5 mini”
    if (/\bgpt[\s.-]*5(?:\.\d+)?\s+(?:thinking\s+)?mini\b/i.test(t)) return 'GPT-5 mini';

    // Other knowns
    if (/\bo4\s*-\s*mini\b/i.test(t) || /\bo4\s*mini\b/i.test(t) || /\bo4-?mini\b/i.test(t))
      return 'o4-mini';
    if (/\bo3\b/i.test(t)) return 'o3';
    if (/\b4\.?1\b/i.test(t)) return '4.1';
    if (/\b4o\b/i.test(t) || /\bgpt[-\s]?4o\b/i.test(t)) return '4o';
    return '';
  };

  const DEFAULT_SEQUENTIAL_MODEL_CODES = Object.freeze([
    'Digit1',
    'Digit2',
    'Digit3',
    'Digit4',
    'Digit5',
    'Digit6',
    'Digit7',
    'Digit8',
    'Digit9',
  ]);
  const DEFAULT_RESET_MODEL_CODE = 'Digit7';
  const DEFAULT_GROUP_MODEL_CODES = Object.freeze({
    primary: Object.freeze(['F1', 'F2', 'F3', 'F4', 'F5']),
  });

  const DEFAULT_MODEL_UTILITY_CODES = Object.freeze({
    'toggle-speed': 'Digit6',
    'reset-default': DEFAULT_RESET_MODEL_CODE,
  });
  const buildDefaultKeyCodesFromPresentationGroups = (groups, { reservedCodes = [] } = {}) => {
    const groupList = Array.isArray(groups) ? groups : [];
    const lastActionSlot = groupList
      .flatMap((group) => (Array.isArray(group?.actions) ? group.actions : []))
      .reduce((maximum, action) => {
        const slot = Number(action?.slot);
        return Number.isInteger(slot) && slot >= 0 ? Math.max(maximum, slot) : maximum;
      }, -1);
    const out = new Array(Math.max(MAX_SLOTS, lastActionSlot + 1)).fill('');
    const seenSlots = new Set();
    const externallyReservedCodes = new Set(
      (Array.isArray(reservedCodes) ? reservedCodes : [])
        .map(normalizeShortcutCollisionCode)
        .filter(Boolean),
    );
    const claimedCodes = new Set(externallyReservedCodes);
    const utilityCodeBySlot = new Map();
    let nextSequentialIndex = 0;

    groupList.forEach((group) => {
      (Array.isArray(group?.actions) ? group.actions : []).forEach((action) => {
        const shortcutDefault = normalizeShortcutCollisionCode(action?.defaultCode);
        if (action?.actionKind === 'shortcut-setting' && shortcutDefault) {
          claimedCodes.add(shortcutDefault);
        }
        const utilityCode = normalizeShortcutCollisionCode(DEFAULT_MODEL_UTILITY_CODES[action?.id]);
        const slot = Number(action?.slot);
        if (utilityCode && Number.isInteger(slot) && slot >= 0) {
          utilityCodeBySlot.set(slot, utilityCode);
          claimedCodes.add(utilityCode);
        }
      });
    });

    const nextSequentialModelCode = () => {
      while (nextSequentialIndex < DEFAULT_SEQUENTIAL_MODEL_CODES.length) {
        const code = DEFAULT_SEQUENTIAL_MODEL_CODES[nextSequentialIndex];
        nextSequentialIndex += 1;
        const normalizedCode = normalizeShortcutCollisionCode(code);
        if (!claimedCodes.has(normalizedCode)) return code;
      }
      return '';
    };

    groupList.forEach((group) => {
      const groupCodes = DEFAULT_GROUP_MODEL_CODES[group?.id] || [];
      (Array.isArray(group?.actions) ? group.actions : []).forEach((action, actionIndex) => {
        if (action?.actionKind === 'shortcut-setting' && action?.storageKey) {
          return;
        }

        const base =
          getActionById(action?.id) ||
          (Number.isInteger(Number(action?.slot)) ? getActionBySlot(Number(action.slot)) : null) ||
          action;
        const slot = Number(base?.slot);
        if (!Number.isInteger(slot) || slot < 0 || seenSlots.has(slot)) return;

        seenSlots.add(slot);

        if (utilityCodeBySlot.has(slot)) {
          const utilityCode = utilityCodeBySlot.get(slot);
          if (!externallyReservedCodes.has(utilityCode)) out[slot] = utilityCode;
          return;
        }

        if (group?.id === 'configure') {
          const code = nextSequentialModelCode();
          if (code) {
            out[slot] = code;
            claimedCodes.add(normalizeShortcutCollisionCode(code));
          }
          return;
        }

        const code = groupCodes[actionIndex] || '';
        const normalizedCode = normalizeShortcutCollisionCode(code);
        if (code && !claimedCodes.has(normalizedCode)) {
          out[slot] = code;
          claimedCodes.add(normalizedCode);
        }
      });
    });

    return out;
  };

  const normalizeModelPickerProfile = (profile) =>
    profile === MODEL_PICKER_PROFILE_LEGACY
      ? MODEL_PICKER_PROFILE_LEGACY
      : MODEL_PICKER_PROFILE_LATEST;

  const defaultKeyCodesForProfile = (
    profile = MODEL_PICKER_PROFILE_LATEST,
    { catalog, names, reservedCodes = [] } = {},
  ) => {
    const normalizedProfile = normalizeModelPickerProfile(profile);
    const isLegacy = normalizedProfile === MODEL_PICKER_PROFILE_LEGACY;
    const effectiveCatalog =
      catalog === undefined ? (isLegacy ? DEFAULT_LEGACY_MODEL_CATALOG : null) : catalog;
    const effectiveNames = Array.isArray(names)
      ? names
      : isLegacy
        ? defaultLegacyNames()
        : defaultNames();
    return buildDefaultKeyCodesFromPresentationGroups(
      getPopupPresentationGroups(DEFAULT_ACTIVE_CONFIG_ID, effectiveNames, effectiveCatalog),
      { reservedCodes },
    );
  };

  // Backward-compatible default for callers that have not yet selected a profile.
  const defaultKeyCodes = () => defaultKeyCodesForProfile(MODEL_PICKER_PROFILE_LATEST);

  const normalizeShortcutCollisionCode = (value) => window.CSPShortcutBindings.collisionCode(value);
  const normalizeShortcutModifier = (value) =>
    /^(?:ctrl|control|cmd|meta)/i.test(String(value || 'alt')) ? 'ctrl' : 'alt';

  const normalizeProfileKeyCodes = (codes, groups) => {
    const source = Array.isArray(codes) ? codes.slice() : [];
    const groupList = Array.isArray(groups) ? groups : [];
    const lastActionSlot = groupList
      .flatMap((group) => (Array.isArray(group?.actions) ? group.actions : []))
      .reduce((maximum, action) => {
        const slot = Number(action?.slot);
        return Number.isInteger(slot) && slot >= 0 ? Math.max(maximum, slot) : maximum;
      }, -1);
    const requiredLength = Math.max(MAX_SLOTS, source.length, lastActionSlot + 1);
    while (source.length < requiredLength) source.push('');
    const normalized = new Array(requiredLength).fill('');
    const claimedCodes = new Set();
    const orderedSlots = [];
    const seenSlots = new Set();

    groupList.forEach((group) => {
      (Array.isArray(group?.actions) ? group.actions : []).forEach((action) => {
        if (action?.actionKind === 'shortcut-setting' && action?.storageKey) return;
        const slot = Number(action?.slot);
        if (!Number.isInteger(slot) || slot < 0) return;
        if (seenSlots.has(slot)) return;
        seenSlots.add(slot);
        orderedSlots.push(slot);
      });
    });
    for (let slot = 0; slot < source.length; slot++) {
      if (!seenSlots.has(slot)) orderedSlots.push(slot);
    }

    orderedSlots.forEach((slot) => {
      const code = window.CSPShortcutBindings.normalize(source[slot]);
      const collisionCode = normalizeShortcutCollisionCode(code);
      if (!collisionCode || claimedCodes.has(collisionCode)) return;

      claimedCodes.add(collisionCode);
      normalized[slot] = code;
    });

    return normalized;
  };

  const migrateSharedKeyCodesToProfiles = ({ codes, latestGroups, legacyGroups } = {}) => ({
    [MODEL_PICKER_PROFILE_LATEST]: normalizeProfileKeyCodes(codes, latestGroups),
    [MODEL_PICKER_PROFILE_LEGACY]: normalizeProfileKeyCodes(codes, legacyGroups),
  });

  /** Normalize scalar and per-profile assignments using stable owner precedence. */
  const normalizeShortcutAssignments = ({
    shortcuts = [],
    modelModifier = 'alt',
    profiles = {},
    snapshot = {},
  } = {}) => {
    const normalizedModifier = normalizeShortcutModifier(modelModifier);
    const clearedOwners = [];
    const claimedShortcutCodes = new Map();
    const sourceSnapshot =
      snapshot && typeof snapshot === 'object' && !Array.isArray(snapshot) ? snapshot : {};
    const normalizedSnapshot = { ...sourceSnapshot };
    const patch = {};
    const changedKeys = [];
    const snapshotHasKey = (key) => Object.hasOwn(sourceSnapshot, key);
    const recordSnapshotValue = (key, value, isArray = false) => {
      if (!key || !snapshotHasKey(key)) return;
      const currentValue = sourceSnapshot[key];
      const isUnchanged = isArray
        ? Array.isArray(currentValue) &&
          currentValue.length === value.length &&
          currentValue.every((item, index) => Object.is(item, value[index]))
        : Object.is(currentValue, value);
      if (isUnchanged) return;
      normalizedSnapshot[key] = value;
      patch[key] = value;
      changedKeys.push(key);
    };
    const normalizedShortcuts = (Array.isArray(shortcuts) ? shortcuts : []).map((shortcut) => {
      const value = typeof shortcut?.value === 'string' ? shortcut.value : '';
      const code = normalizeShortcutCollisionCode(value);
      const modifier = normalizeShortcutModifier(shortcut?.modifier);
      if (!code) return { ...shortcut, value, modifier, code: '' };

      const claimKey = `${modifier}:${code}`;
      if (claimedShortcutCodes.has(claimKey)) {
        clearedOwners.push({
          type: 'shortcut',
          storageKey: shortcut?.storageKey || '',
          code,
          keptStorageKey: claimedShortcutCodes.get(claimKey),
        });
        return { ...shortcut, value: '\u00A0', modifier, code: '' };
      }

      claimedShortcutCodes.set(claimKey, shortcut?.storageKey || '');
      return { ...shortcut, value: code, modifier, code };
    });
    normalizedShortcuts.forEach((shortcut) => {
      recordSnapshotValue(shortcut?.storageKey, shortcut?.value);
    });

    const normalizedProfiles = {};
    Object.entries(profiles || {}).forEach(([profile, entry]) => {
      const source = Array.isArray(entry?.codes) ? entry.codes : [];
      const groups = Array.isArray(entry?.groups) ? entry.groups : [];
      const maximumGroupSlot = groups
        .flatMap((group) => (Array.isArray(group?.actions) ? group.actions : []))
        .reduce((maximum, action) => {
          const slot = Number(action?.slot);
          return Number.isInteger(slot) && slot >= 0 ? Math.max(maximum, slot) : maximum;
        }, -1);
      const output = source.slice();
      while (output.length < Math.max(MAX_SLOTS, maximumGroupSlot + 1)) output.push('');

      const seenSlots = new Set();
      const utilityActions = [];
      const modelActionsBySlot = new Map();
      groups.forEach((group) => {
        (Array.isArray(group?.actions) ? group.actions : []).forEach((action) => {
          if (action?.actionKind === 'shortcut-setting' && action?.storageKey) return;
          const slot = Number(action?.slot);
          if (!Number.isInteger(slot) || slot < 0 || seenSlots.has(slot)) return;
          seenSlots.add(slot);
          if (group?.id === 'model-toggles') utilityActions.push({ slot, action });
          else modelActionsBySlot.set(slot, { slot, action });
        });
      });

      const orderedActions = [
        ...utilityActions,
        ...Array.from(modelActionsBySlot.values()).sort((left, right) => left.slot - right.slot),
      ];
      for (let slot = 0; slot < output.length; slot += 1) {
        if (!seenSlots.has(slot)) orderedActions.push({ slot, action: null });
      }

      const claimedCodes = new Set();
      normalizedShortcuts.forEach((shortcut) => {
        if (shortcut.code && shortcut.modifier === normalizedModifier) {
          claimedCodes.add(shortcut.code);
        }
      });
      const profileCleared = [];
      orderedActions.forEach(({ slot, action }) => {
        const value = typeof output[slot] === 'string' ? output[slot] : '';
        const code = normalizeShortcutCollisionCode(value);
        if (!code) return;
        if (claimedCodes.has(code)) {
          output[slot] = '';
          const cleared = { type: 'model', profile, slot, code, actionId: action?.id || '' };
          profileCleared.push(cleared);
          clearedOwners.push(cleared);
          return;
        }
        claimedCodes.add(code);
        output[slot] = code;
      });

      normalizedProfiles[profile] = output;
      recordSnapshotValue(entry?.storageKey, output, true);
    });

    return {
      shortcuts: normalizedShortcuts,
      profiles: normalizedProfiles,
      clearedOwners,
      changedKeys,
      patch,
      snapshot: normalizedSnapshot,
    };
  };

  const isDynamicModelNameActionId = (value) =>
    /^configure-dynamic-[a-z0-9]+(?:-[a-z0-9]+)*$/.test(String(value || '').trim());
  const normalizeModelNameLabel = (value) =>
    String(value || '')
      .replace(/\s+/g, ' ')
      .trim();
  const isLatestModelNameLabel = (value) => {
    const text = normalizeModelNameLabel(value).toLowerCase();
    return text === 'latest' || /^latest\b/.test(text);
  };
  const parseModelNameVersion = (value) => {
    const text = normalizeModelNameLabel(value);
    const match = text.match(/(?:^|\b)(\d+(?:\.\d+)+)(?:\b|$)/);
    return match ? match[1].split('.').map((part) => Number(part)) : null;
  };
  const compareModelNameVersions = (left, right) => {
    const a = Array.isArray(left) ? left : [];
    const b = Array.isArray(right) ? right : [];
    const length = Math.max(a.length, b.length);
    for (let i = 0; i < length; i++) {
      const delta = (Number(a[i]) || 0) - (Number(b[i]) || 0);
      if (delta !== 0) return delta;
    }
    return 0;
  };
  const getLatestModelNameIndex = (labels) => {
    const normalizedLabels = Array.isArray(labels) ? labels : [];
    const explicitLatestIndex = normalizedLabels.findIndex(isLatestModelNameLabel);
    if (explicitLatestIndex >= 0) return explicitLatestIndex;

    let latestIndex = -1;
    let latestVersion = null;
    normalizedLabels.forEach((label, index) => {
      const version = parseModelNameVersion(label);
      if (!version) return;
      if (latestIndex < 0 || compareModelNameVersions(version, latestVersion) > 0) {
        latestIndex = index;
        latestVersion = version;
      }
    });
    return latestIndex;
  };
  const slugifyModelNameLabel = (value) => {
    const slug = normalizeModelNameLabel(value)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
    return slug || 'option';
  };
  const normalizeModelNameActionId = (value) => {
    const id = String(value || '').trim();
    if (MODEL_NAME_ACTION_IDS.includes(id) || isDynamicModelNameActionId(id)) return id;
    return '';
  };
  const normalizeActiveConfigId = (value) =>
    normalizeModelNameActionId(value) || DEFAULT_ACTIVE_CONFIG_ID;
  const normalizeAvailableConfigId = (value) => {
    return normalizeModelNameActionId(value);
  };
  const toValidSlot = (value) => {
    const slot = Number(value);
    return Number.isInteger(slot) && slot >= 0 ? slot : -1;
  };
  const toValidDynamicModelNameSlot = (value) => {
    const slot = toValidSlot(value);
    // Slots 4-6 are reserved by legacy configure actions, but are available
    // to catalog-backed Work model rows because Chat and Work assignments are
    // independent. Keep the historical 8+ range first for stable mappings.
    return slot >= MODEL_NAME_DYNAMIC_SLOT_START || [3, 4, 5, 6].includes(slot) ? slot : -1;
  };
  const MODEL_NAME_FALLBACK_SLOTS = Object.freeze([8, 9, 10, 4, 5, 6]);
  const getDynamicModelNameFallbackSlot = (optionIndex) => {
    const index = Number.isInteger(Number(optionIndex)) ? Number(optionIndex) : 0;
    return MODEL_NAME_FALLBACK_SLOTS[Math.max(0, index - 1)] ?? -1;
  };

  const getActionById = (id) => ACTION_BY_ID[String(id || '').trim()] || null;
  const getStaticModelNameActionForLabel = (label, optionIndex, latestIndex = -1) => {
    const text = normalizeModelNameLabel(label);
    const normalizedIndex = Number.isInteger(Number(optionIndex)) ? Number(optionIndex) : -1;
    const normalizedLatestIndex = Number.isInteger(Number(latestIndex)) ? Number(latestIndex) : -1;
    const isLatestIndex =
      normalizedLatestIndex >= 0
        ? normalizedIndex === normalizedLatestIndex
        : normalizedIndex === 0;
    if (isLatestIndex || isLatestModelNameLabel(text)) return getActionById('configure-latest');
    if (text === '5.2') return getActionById('configure-5-2');
    if (text === '5.0') return getActionById('configure-5-0-thinking-mini');
    if (text === 'o3') return getActionById('configure-o3');
    return null;
  };
  const getModelNameActionForLabel = (label, optionIndex = -1, slotHint = -1) => {
    const text = normalizeModelNameLabel(label);
    const staticAction = getStaticModelNameActionForLabel(text, optionIndex);
    if (staticAction) return { ...staticAction };
    if (!text) return null;
    const hintedSlot = toValidDynamicModelNameSlot(slotHint);
    const slot = hintedSlot >= 0 ? hintedSlot : getDynamicModelNameFallbackSlot(optionIndex);
    return {
      slot,
      id: `configure-dynamic-${slugifyModelNameLabel(text)}`,
      group: 'configure',
      label: text,
      actionKind: 'configure-option',
      optionKind: 'value',
      optionValue: text,
      optionIndex: Number(optionIndex),
    };
  };
  const getModelNameActionForLabelInList = (
    label,
    optionIndex = -1,
    labels = [],
    slotHint = -1,
  ) => {
    const text = normalizeModelNameLabel(label);
    const normalizedLabels = Array.isArray(labels) ? labels : [];
    const hasDefaultRow = normalizedLabels.some((candidate) =>
      /^default\b/i.test(normalizeModelNameLabel(candidate)),
    );
    const latestIndex = hasDefaultRow ? -1 : getLatestModelNameIndex(normalizedLabels);
    const staticAction = hasDefaultRow
      ? /^default\b/i.test(text)
        ? getActionById('configure-latest')
        : null
      : getStaticModelNameActionForLabel(text, optionIndex, latestIndex);
    if (staticAction) return { ...staticAction };
    if (!text) return null;
    const hintedSlot = toValidDynamicModelNameSlot(slotHint);
    const slot = hintedSlot >= 0 ? hintedSlot : getDynamicModelNameFallbackSlot(optionIndex);
    return {
      slot,
      id: `configure-dynamic-${slugifyModelNameLabel(text)}`,
      group: 'configure',
      label: text,
      actionKind: 'configure-option',
      optionKind: 'value',
      optionValue: text,
      optionIndex: Number(optionIndex),
    };
  };
  const getCatalogModelNameActions = (catalog, incomingNames) => {
    const options = Array.isArray(catalog?.configureOptions) ? catalog.configureOptions : [];
    const seenActionIds = new Set();
    const usedSlots = new Set();
    const reservedDynamicSlots = new Set(
      options
        .map((option) => toValidDynamicModelNameSlot(option?.slot))
        .filter((slot) => slot >= 0),
    );
    const reservedStaticSlots = new Set(
      ACTION_SLOTS.filter((action) => action.group !== 'configure').map((action) => action.slot),
    );
    let nextDynamicSlot = MODEL_NAME_DYNAMIC_SLOT_START;
    const takeNextDynamicSlot = () => {
      while (
        usedSlots.has(nextDynamicSlot) ||
        reservedDynamicSlots.has(nextDynamicSlot) ||
        reservedStaticSlots.has(nextDynamicSlot)
      ) {
        nextDynamicSlot += 1;
      }
      const slot = nextDynamicSlot;
      nextDynamicSlot += 1;
      return slot;
    };
    return options
      .map((option, index) => {
        const optionId = normalizeAvailableConfigId(option?.id);
        const base =
          getActionById(optionId) ||
          getModelNameActionForLabel(option?.label || '', index, option?.slot);
        const actionId = optionId || base?.id || '';
        if (!base || seenActionIds.has(actionId)) return null;
        const isDynamic = isDynamicModelNameActionId(actionId);
        let slot = toValidSlot(base.slot);
        if (isDynamic) {
          const optionSlot = toValidDynamicModelNameSlot(option?.slot);
          slot = optionSlot >= 0 ? optionSlot : -1;
          if (slot < 0 || usedSlots.has(slot)) {
            slot = takeNextDynamicSlot();
          }
          if (slot < 0) return null;
        } else if (slot < 0 || usedSlots.has(slot)) {
          return null;
        }
        seenActionIds.add(actionId);
        usedSlots.add(slot);
        // A dynamic catalog id must win over the positional fallback used to
        // infer `base`. The first Work row can otherwise look like the static
        // latest action simply because it is option index 0 after the native
        // Default row has been omitted from the persisted options.
        const effectiveBase =
          isDynamic && base.id !== actionId
            ? {
                ...base,
                id: actionId,
                optionKind: 'value',
                optionValue: option?.label || base.optionValue || '',
              }
            : base;
        const label =
          getCanonicalActionLabel(actionId, option?.label || '') ||
          resolveModelNameDisplayLabel(effectiveBase, incomingNames);
        return {
          ...effectiveBase,
          slot,
          label,
        };
      })
      .filter(Boolean);
  };
  const getCatalogActionById = (id, catalog, incomingNames = []) => {
    const actionId = String(id || '').trim();
    if (!actionId) return null;
    const staticAction = getActionById(actionId);
    if (staticAction) return { ...staticAction };
    return (
      getCatalogModelNameActions(catalog, incomingNames).find((action) => action.id === actionId) ||
      null
    );
  };
  const getCatalogModelNameActionForLabel = (label, optionIndex = -1, catalog = null) => {
    const text = normalizeModelNameLabel(label);
    const fallback = getModelNameActionForLabel(text, optionIndex);
    const catalogActions = getCatalogModelNameActions(catalog, []);
    if (catalogActions.length) {
      const byId = fallback?.id ? catalogActions.find((action) => action.id === fallback.id) : null;
      if (byId) return { ...byId, fromCatalog: true };

      const byLabel = text
        ? catalogActions.find((action) => normalizeModelNameLabel(action.label) === text)
        : null;
      if (byLabel) return { ...byLabel, fromCatalog: true };
    }
    return fallback ? { ...fallback, fromCatalog: false } : null;
  };
  const getConfigureActionForOption = getModelNameActionForLabel;
  const getConfigureActionForOptionInList = getModelNameActionForLabelInList;
  const getLatestConfigureOptionIndex = getLatestModelNameIndex;
  const getCatalogConfigureActionForOption = getCatalogModelNameActionForLabel;
  const resolveCatalogActiveConfigId = (activeConfigId, catalog) => {
    const normalizedActiveConfigId = normalizeActiveConfigId(activeConfigId);
    const availableIds = getCatalogModelNameActions(catalog, []).map((action) => action.id);
    if (!availableIds.length || availableIds.includes(normalizedActiveConfigId)) {
      return normalizedActiveConfigId;
    }
    return availableIds.includes(DEFAULT_ACTIVE_CONFIG_ID)
      ? DEFAULT_ACTIVE_CONFIG_ID
      : availableIds[0];
  };
  const getModelNamePresentationActions = (activeConfigId, incomingNames, catalog) => {
    const normalizedActiveConfigId = normalizeActiveConfigId(activeConfigId);
    const sourceActions = getCatalogModelNameActions(catalog, incomingNames);
    const actions = sourceActions.length ? sourceActions : MODEL_NAME_ACTIONS;
    return actions.map((action) => ({
      ...action,
      label: sourceActions.length
        ? action.label
        : resolveModelNameDisplayLabel(action, incomingNames),
      viewGroup: 'configure',
      viewKey: `configure:${action.id}`,
      active: action.id === normalizedActiveConfigId,
      labelI18nKey: '',
    }));
  };
  const getPrimaryActionIdsForActiveConfig = (activeConfigId) =>
    PRIMARY_ACTION_IDS_BY_ACTIVE_CONFIG[normalizeActiveConfigId(activeConfigId)] ||
    PRIMARY_ACTION_IDS_BY_ACTIVE_CONFIG[DEFAULT_ACTIVE_CONFIG_ID];
  const getPopupPrimaryFallbackIdsForActiveConfig = (activeConfigId) =>
    POPUP_PRIMARY_FALLBACK_IDS_BY_ACTIVE_CONFIG[normalizeActiveConfigId(activeConfigId)] ||
    POPUP_PRIMARY_FALLBACK_IDS_BY_ACTIVE_CONFIG[DEFAULT_ACTIVE_CONFIG_ID];

  const normalizeMenuText = (value) =>
    (value || '').toString().normalize('NFKD').replace(/\s+/g, ' ').trim().toLowerCase();
  const normalizeThinkingEffortId = (value) => {
    const text = normalizeMenuText(value).replace(/[_-]+/g, ' ');
    if (!text) return '';
    if (THINKING_EFFORT_BY_ID[text]) return text;
    if (text === 'light' || text === 'thinking light') return 'thinking-light';
    if (text === 'standard' || text === 'thinking standard') return 'thinking-standard';
    if (text === 'extended' || text === 'thinking extended') return 'thinking-extended';
    if (text === 'heavy' || text === 'thinking heavy') return 'thinking-heavy';
    return '';
  };
  const normalizeSpeedId = (value) => {
    const text = normalizeMenuText(value).replace(/[_-]+/g, ' ');
    if (!text) return '';
    if (text === 'speed standard' || text === 'standard' || text === 'normal') {
      return 'speed-standard';
    }
    if (text === 'speed fast' || text === 'fast') return 'speed-fast';
    return '';
  };
  const mapSpeedLabelToId = (label) => normalizeSpeedId(label);
  const normalizeThinkingEffortIconToken = (value) => {
    const raw = String(value || '')
      .trim()
      .toLowerCase();
    const match = raw.match(/#([a-z0-9]+)/i);
    return match ? `#${match[1].toLowerCase()}` : '';
  };
  const mapThinkingEffortLabelToId = (label) => normalizeThinkingEffortId(label);
  const getThinkingEffortOptionById = (id) =>
    THINKING_EFFORT_BY_ID[normalizeThinkingEffortId(id)] || null;
  const getThinkingEffortOptionByIconToken = (iconToken) =>
    THINKING_EFFORT_OPTIONS.find(
      (option) => option.iconToken === normalizeThinkingEffortIconToken(iconToken),
    ) || null;
  const getThinkingShortcutByStorageKey = (storageKey) =>
    THINKING_EFFORT_BY_STORAGE_KEY[String(storageKey || '').trim()] || null;
  const getProThinkingShortcutByStorageKey = (storageKey) =>
    PRO_THINKING_EFFORT_BY_STORAGE_KEY[String(storageKey || '').trim()] || null;
  const sortThinkingEffortIds = (ids) => {
    const uniqueIds = new Set(
      (Array.isArray(ids) ? ids : []).map((id) => normalizeThinkingEffortId(id)).filter(Boolean),
    );
    return THINKING_EFFORT_OPTIONS.map((option) => option.id).filter((id) => uniqueIds.has(id));
  };
  const getAvailableThinkingEffortIds = (catalog) =>
    sortThinkingEffortIds(
      Array.isArray(catalog?.thinkingEffortIds) ? catalog.thinkingEffortIds : [],
    );
  const hasThinkingEffortOption = (catalog, id) =>
    getAvailableThinkingEffortIds(catalog).includes(normalizeThinkingEffortId(id));
  // Sync limits each item to 8 KiB. A Work scan often repeats the same five
  // efforts and two speeds for every model. Keep each distinct list once.
  const compactCatalogForStorage = (catalog) => {
    if (
      catalog?.version !== 5 ||
      catalog.rowSets ||
      !catalog.frontendByConfig ||
      !catalog.speedByConfig
    ) {
      return catalog;
    }
    const rowSets = [];
    const indexes = new Map();
    let repeated = false;
    const compact = (byConfig) =>
      Object.fromEntries(
        Object.entries(byConfig).map(([id, rows]) => {
          const key = JSON.stringify(rows);
          if (indexes.has(key)) {
            repeated = true;
            return [id, indexes.get(key)];
          }
          const index = rowSets.length;
          indexes.set(key, index);
          rowSets.push(rows);
          return [id, index];
        }),
      );
    const frontendByConfig = compact(catalog.frontendByConfig);
    const speedByConfig = compact(catalog.speedByConfig);
    return repeated ? { ...catalog, frontendByConfig, speedByConfig, rowSets } : catalog;
  };
  const expandStoredCatalog = (catalog) => {
    if (!catalog || typeof catalog !== 'object') return null;
    if (!Array.isArray(catalog.rowSets)) return catalog;
    const { rowSets, ...expanded } = catalog;
    const expand = (byConfig) =>
      Object.fromEntries(
        Object.entries(byConfig || {}).map(([id, index]) => {
          const rows = Number.isInteger(index) && rowSets[index];
          return [id, Array.isArray(rows) ? rows.map((row) => ({ ...row })) : []];
        }),
      );
    expanded.frontendByConfig = expand(catalog.frontendByConfig);
    expanded.speedByConfig = expand(catalog.speedByConfig);
    return expanded;
  };
  const hasFrontendAction = (catalog, actionId) => {
    const targetId = String(actionId || '').trim();
    if (!targetId || !catalog || typeof catalog !== 'object') return false;
    const frontendByConfig = expandStoredCatalog(catalog).frontendByConfig || {};
    return Object.values(frontendByConfig).some((rows) =>
      (Array.isArray(rows) ? rows : []).some(
        (row) => String(row?.id || '').trim() === targetId && row?.available === true,
      ),
    );
  };
  const hasProFrontendOption = (catalog) => hasFrontendAction(catalog, 'pro');

  const inferActiveConfigFromMenuState = ({ header = '', items = [] } = {}) => {
    const headerText = normalizeMenuText(header);
    const rows = (Array.isArray(items) ? items : []).map((item) => ({
      testId: normTid(item?.testId || item?.dataTestId || item?.tid || ''),
      text: normalizeMenuText(item?.text || item?.label || item?.name || ''),
    }));

    if (
      headerText.includes('5.2') ||
      rows.some(
        (row) =>
          row.testId === 'model-switcher-gpt-5-2-instant' ||
          row.testId === 'model-switcher-gpt-5-2-thinking',
      )
    ) {
      return 'configure-5-2';
    }

    if (
      headerText.includes('5.0') ||
      rows.some(
        (row) =>
          row.testId === 'model-switcher-gpt-5-t-mini' ||
          row.text === 'thinking mini' ||
          row.text === 'gpt-5 mini',
      )
    ) {
      return 'configure-5-0-thinking-mini';
    }

    if (
      rows.some(
        (row) =>
          row.testId === 'model-switcher-o3' ||
          row.testId === 'model-switcher-gpt-5-o3' ||
          row.text === 'o3',
      )
    ) {
      return 'configure-o3';
    }

    return DEFAULT_ACTIVE_CONFIG_ID;
  };

  const resolvePrimaryDisplayLabel = (action, incomingNames) => {
    const names = Array.isArray(incomingNames) ? incomingNames : [];
    const alias = PRIMARY_ALIAS_BY_ID[action?.id] || null;
    const slot = Number(action?.slot);
    const fromStorage =
      Number.isInteger(slot) && slot >= 0 && slot < names.length
        ? normalizeStoredActionName(slot, names[slot])
        : '';

    if (alias?.label) return alias.label;
    if (fromStorage && !isLegacyArrow(fromStorage)) return fromStorage;
    return action?.label || '';
  };

  const resolveModelNameDisplayLabel = (action, incomingNames) => {
    const names = Array.isArray(incomingNames) ? incomingNames : [];
    const slot = Number(action?.slot);
    const fromStorage =
      Number.isInteger(slot) && slot >= 0 && slot < names.length
        ? normalizeStoredActionName(slot, names[slot])
        : '';
    if (fromStorage && !isLegacyArrow(fromStorage)) return fromStorage;
    return action?.label || '';
  };
  const normalizeFrontendCatalogEntry = (entry, activeConfigId, incomingNames, catalog) => {
    const names = Array.isArray(incomingNames) ? incomingNames : [];
    const base = getCatalogActionById(entry?.id, catalog, incomingNames);
    if (!base) return null;
    const entrySlot = toValidSlot(entry?.slot);
    const slot = entrySlot >= 0 ? entrySlot : Number(base.slot);
    const fallbackName =
      Number.isInteger(slot) && slot >= 0 && slot < names.length
        ? normalizeStoredActionName(slot, names[slot])
        : '';
    const label = (entry?.label || fallbackName || base.label || '').toString().trim();
    if (!label) return null;
    return {
      ...base,
      label,
      ...(catalog?.pillMenu === true ? { actionKind: 'pill-effort', optionValue: label } : {}),
      viewGroup: 'primary',
      viewKey: `popup-primary:${normalizeActiveConfigId(activeConfigId)}:${base.id}`,
      labelI18nKey: '',
    };
  };

  const getPrimaryPresentationActions = (activeConfigId, incomingNames) =>
    getPrimaryActionIdsForActiveConfig(activeConfigId)
      .map((actionId, index) => {
        const base = getActionById(actionId);
        if (!base) return null;
        const alias = PRIMARY_ALIAS_BY_ID[base.id] || null;
        return {
          ...base,
          mainIndex: index,
          label: resolvePrimaryDisplayLabel(base, incomingNames),
          labelI18nKey: alias?.labelI18nKey || '',
          viewGroup: 'primary',
          viewKey: `primary:${base.id}`,
        };
      })
      .filter(Boolean);

  const getPresentationGroups = (activeConfigId, incomingNames) => {
    const normalizedActiveConfigId = normalizeActiveConfigId(activeConfigId);
    const primaryActions = getPrimaryPresentationActions(normalizedActiveConfigId, incomingNames);
    const modelNameActions = MODEL_NAME_ACTIONS.map((action) => ({
      ...action,
      label: resolveModelNameDisplayLabel(action, incomingNames),
      viewGroup: 'configure',
      viewKey: `configure:${action.id}`,
      active: action.id === normalizedActiveConfigId,
      labelI18nKey: '',
    }));

    return [
      {
        id: 'primary',
        label: '',
        labelI18nKey: '',
        compactLabel: false,
        actions: primaryActions,
      },
      {
        id: 'configure',
        label: 'Pick Model',
        labelI18nKey: 'label_configureModelsCompact',
        compactLabel: true,
        actions: modelNameActions,
      },
    ];
  };
  const getPopupPrimaryActions = (activeConfigId, incomingNames, catalog) => {
    const normalizedActiveConfigId = normalizeActiveConfigId(activeConfigId);
    const frontendByConfig = expandStoredCatalog(catalog)?.frontendByConfig;
    const catalogEntries = Array.isArray(frontendByConfig?.[normalizedActiveConfigId])
      ? frontendByConfig[normalizedActiveConfigId]
      : [];

    const fromCatalog = catalogEntries
      .map((entry) =>
        normalizeFrontendCatalogEntry(entry, normalizedActiveConfigId, incomingNames, catalog),
      )
      .filter(Boolean);
    if (fromCatalog.length) {
      const shouldAppendConfigure = catalog?.integratedEffort !== true;
      const configureAction = shouldAppendConfigure ? getActionById('configure') : null;
      if (configureAction && !fromCatalog.some((action) => action.id === configureAction.id)) {
        fromCatalog.push({
          ...configureAction,
          label: configureAction.label,
          viewGroup: 'primary',
          viewKey: `popup-primary:${normalizedActiveConfigId}:configure`,
          labelI18nKey: '',
        });
      }
      return fromCatalog;
    }

    if (catalog?.integratedEffort === true) {
      const fallbackIds =
        normalizedActiveConfigId === DEFAULT_ACTIVE_CONFIG_ID
          ? ['instant', 'thinking', 'pro']
          : getPopupPrimaryFallbackIdsForActiveConfig(normalizedActiveConfigId).filter(
              (actionId) => actionId !== 'configure',
            );
      return fallbackIds
        .map((actionId) => {
          const base = getActionById(actionId);
          if (!base) return null;
          return {
            ...base,
            label: base.id === 'thinking' ? 'Medium' : base.id === 'pro' ? 'High' : base.label,
            labelI18nKey: '',
            viewGroup: 'primary',
            viewKey: `popup-primary:${normalizedActiveConfigId}:${base.id}`,
          };
        })
        .filter(Boolean);
    }

    return getPopupPrimaryFallbackIdsForActiveConfig(normalizedActiveConfigId)
      .map((actionId) => {
        const base = getActionById(actionId);
        if (!base) return null;
        const alias = PRIMARY_ALIAS_BY_ID[base.id] || null;
        return {
          ...base,
          label:
            base.id === 'configure' ? base.label : resolvePrimaryDisplayLabel(base, incomingNames),
          labelI18nKey: alias?.labelI18nKey || '',
          viewGroup: 'primary',
          viewKey: `popup-primary:${normalizedActiveConfigId}:${base.id}`,
        };
      })
      .filter(Boolean);
  };
  const getPopupPresentationGroups = (activeConfigId, incomingNames, catalog) => {
    const effectiveCatalog =
      catalog && typeof catalog === 'object' ? catalog : DEFAULT_INTEGRATED_MODEL_CATALOG;
    const normalizedActiveConfigId = resolveCatalogActiveConfigId(activeConfigId, effectiveCatalog);
    const primaryActions = getPopupPrimaryActions(
      normalizedActiveConfigId,
      incomingNames,
      effectiveCatalog,
    );
    const modelNameActions = getModelNamePresentationActions(
      normalizedActiveConfigId,
      incomingNames,
      effectiveCatalog,
    );
    const utilityActions = [
      {
        ...CHAT_WORK_TOGGLE_ACTION,
        viewGroup: 'model-toggles',
        viewKey: `model-toggles:${CHAT_WORK_TOGGLE_ACTION.id}`,
        active: false,
      },
      ...(effectiveCatalog.pillMenu === true ||
      effectiveCatalog.integratedSpeedMenu === true ||
      effectiveCatalog.integratedResetAvailable === true
        ? PILL_UTILITY_ACTIONS.filter((action) => {
            if (action.id === 'toggle-speed') {
              return effectiveCatalog.pillMenu === true
                ? effectiveCatalog.pillSpeedMenu !== false
                : effectiveCatalog.integratedSpeedMenu === true;
            }
            if (action.id === 'reset-default') {
              return effectiveCatalog.pillMenu === true
                ? effectiveCatalog.pillResetAvailable === true
                : effectiveCatalog.integratedResetAvailable === true;
            }
            return true;
          }).map((action) => ({
            ...action,
            viewGroup: 'model-toggles',
            viewKey: `model-toggles:${action.id}`,
            active: false,
            labelI18nKey: '',
          }))
        : []),
    ];

    return [
      {
        id: 'primary',
        label: '',
        labelI18nKey: '',
        compactLabel: false,
        actions: primaryActions,
      },
      {
        id: 'configure',
        label: 'Pick Model',
        labelI18nKey: 'label_configureModelsCompact',
        compactLabel: true,
        actions: modelNameActions,
      },
      {
        id: 'model-toggles',
        label: 'Model Toggles',
        labelI18nKey: 'label_modelTogglesCompact',
        compactLabel: true,
        actions: utilityActions,
      },
    ];
  };
  const filterProfileKeyCodesToCatalog = (codes, profile, catalog, names) => {
    const normalizedProfile = normalizeModelPickerProfile(profile);
    const effectiveCatalog =
      catalog && typeof catalog === 'object'
        ? catalog
        : normalizedProfile === MODEL_PICKER_PROFILE_LEGACY
          ? DEFAULT_LEGACY_MODEL_CATALOG
          : DEFAULT_INTEGRATED_MODEL_CATALOG;
    const effectiveNames = Array.isArray(names)
      ? names
      : normalizedProfile === MODEL_PICKER_PROFILE_LEGACY
        ? defaultLegacyNames()
        : defaultNames();
    const configIds = new Set([
      DEFAULT_ACTIVE_CONFIG_ID,
      ...(Array.isArray(effectiveCatalog.configureOptions)
        ? effectiveCatalog.configureOptions.map((option) => option?.id)
        : []),
      ...Object.keys(effectiveCatalog.frontendByConfig || {}),
    ]);
    const availableSlots = new Set();
    for (const configId of configIds) {
      for (const group of getPopupPresentationGroups(configId, effectiveNames, effectiveCatalog)) {
        for (const action of group.actions || []) {
          const slot = Number(action?.slot);
          if (Number.isInteger(slot) && slot >= 0) availableSlots.add(slot);
        }
      }
    }
    const output = Array.isArray(codes) ? codes.slice() : [];
    while (output.length < MAX_SLOTS) output.push('');
    for (let slot = 0; slot < output.length; slot++) {
      if (!availableSlots.has(slot)) output[slot] = '';
    }
    return output;
  };
  const getPopupShortcutSlotForPosition = (
    groupId,
    groupIndex,
    incomingNames = [],
    catalog = null,
  ) => {
    const index = Number(groupIndex);
    if (!Number.isInteger(index) || index < 0) return -1;
    const group = getPopupPresentationGroups(DEFAULT_ACTIVE_CONFIG_ID, incomingNames, catalog).find(
      (candidate) => candidate?.id === groupId,
    );
    return toValidSlot(group?.actions?.[index]?.slot);
  };
  const mapFrontendLabelToActionId = (label, activeConfigId = DEFAULT_ACTIVE_CONFIG_ID) => {
    const rawText = normalizeMenuText(label);
    const text = rawText.replace(
      /^(instant|thinking|light|medium|high|extra high|max|pro)\s*(?:(?:gpt)[-\s]*)?\d+(?:\.\d+)?$/,
      '$1',
    );
    if (!text) return '';
    if (text === 'instant' || text === 'light') return 'instant';
    if (text === 'thinking' || text === 'medium') return 'thinking';
    if (text === 'high') return 'pro';
    if (text === 'extra high') return 'effort-extra-high';
    if (text === 'max') return 'effort-max';
    if (text === 'pro')
      return normalizeActiveConfigId(activeConfigId) === 'configure-latest' ? 'pro' : '';
    if (text === 'thinking mini' || text === 'gpt-5 mini') return 'configure-5-0-thinking-mini';
    if (text === 'o3') return 'configure-o3';
    return '';
  };

  const getCanonicalActionLabel = (actionId, observedLabel = '') => {
    const action = getActionById(actionId);
    const fallback = (observedLabel ?? '').toString().trim();
    if (!action) return fallback;
    if (action.id === 'thinking')
      return fallback && !/^thinking$/i.test(fallback) ? fallback : 'Medium';
    if (action.id === 'pro') return fallback && !/^pro$/i.test(fallback) ? fallback : 'High';
    if (action.id === 'configure' && /^configure\b/i.test(fallback)) return '';
    if (action.id === 'configure-latest')
      return fallback && !/^latest$/i.test(fallback)
        ? fallback
        : DEFAULT_INTEGRATED_MODEL_CATALOG.configureOptions[0].label;
    if (action.id === 'configure-5-0-thinking-mini') return '5.0 Thinking Mini';
    return String(action.label || fallback || '').trim();
  };

  const normalizeStoredActionName = (slot, value) => {
    const text = (value ?? '').toString().trim();
    if (!text) return '';
    const action = getActionBySlot(slot);
    if (
      (action?.id === 'configure-5-2' && /^5\.2$/i.test(text)) ||
      (action?.id === 'configure-5-0-thinking-mini' && /^5\.0\b/i.test(text))
    ) {
      return '';
    }
    if (action?.id) return getCanonicalActionLabel(action.id, text);
    return text;
  };

  const isLegacyArrow = (s) => {
    const t = (s ?? '').toString().trim();
    if (!t) return false;
    if (t === '→') return true;
    if (/^legacy\s*models?/i.test(t)) return true;
    return /legacy/i.test(t) && t.includes('→');
  };

  const resolveActionableNames = (incoming) => {
    const out = defaultNames();
    const inArr = Array.isArray(incoming) ? incoming.slice() : [];
    for (let i = 0; i < Math.max(MAX_SLOTS, inArr.length); i++) {
      const value = normalizeStoredActionName(i, inArr[i]);
      if (value && !isLegacyArrow(value)) out[i] = value;
    }
    return out.slice();
  };

  // Current scraped defaults for initial UI before a live refresh completes.
  const defaultNames = () => {
    const arr = DEFAULT_INTEGRATED_MODEL_NAMES.slice();
    while (arr.length < MAX_SLOTS) arr.push('');
    return arr;
  };
  const defaultLegacyNames = () => DEFAULT_LEGACY_MODEL_NAMES.slice();
  const getDefaultLegacyCatalog = () => DEFAULT_LEGACY_MODEL_CATALOG;

  // Only for popup display aesthetics: replace bare “→” with “Legacy Models →”
  const prettifyForPopup = (names) => {
    const cap = Array.isArray(names) ? names.length : 0;
    const out = (Array.isArray(names) ? names.slice(0, cap) : []).concat();
    const idx = out.indexOf('→');
    if (idx !== -1) out[idx] = 'Legacy Models →';
    while (out.length < MAX_SLOTS) out.push('');
    return out;
  };

  const getActionGroups = () =>
    ACTION_GROUPS.map((group) => ({ ...group, actions: group.actions.slice() }));
  const getActionSlots = () => ACTION_SLOTS.slice();
  const getActionBySlot = (slot) =>
    Number.isInteger(slot) && slot >= 0 ? ACTION_BY_SLOT[slot] || null : null;

  window.ModelLabels = Object.freeze({
    MAX_SLOTS,
    ACTION_SLOT_COUNT,
    MODEL_NAME_DYNAMIC_SLOT_START,
    MODEL_NAME_DYNAMIC_SLOT_END,
    DEFAULT_ACTIVE_CONFIG_ID,
    MODEL_PICKER_PROFILE_LATEST,
    MODEL_PICKER_PROFILE_LEGACY,
    TESTID_CANON,
    MAIN_CANON_BY_INDEX,
    normTid,
    canonFromTid,
    isSubmenuTrigger,
    textNoHint,
    mapSubmenuLabel,
    normalizeActiveConfigId,
    inferActiveConfigFromMenuState,
    getActionGroups,
    getActionSlots,
    getActionBySlot,
    getActionById,
    compactCatalogForStorage,
    expandStoredCatalog,
    getCatalogActionById,
    getModelNameActionForLabel,
    getModelNameActionForLabelInList,
    getLatestModelNameIndex,
    getCatalogModelNameActionForLabel,
    getCatalogModelNameActions,
    getModelNamePresentationActions,
    getConfigureActionForOption,
    getConfigureActionForOptionInList,
    getLatestConfigureOptionIndex,
    getCatalogConfigureActionForOption,
    getPrimaryActionIdsForActiveConfig,
    getPrimaryPresentationActions,
    getPresentationGroups,
    getPopupPrimaryActions,
    getPopupPresentationGroups,
    filterProfileKeyCodesToCatalog,
    getPopupShortcutSlotForPosition,
    buildDefaultKeyCodesFromPresentationGroups,
    defaultKeyCodesForProfile,
    normalizeProfileKeyCodes,
    migrateSharedKeyCodesToProfiles,
    normalizeShortcutAssignments,
    mapFrontendLabelToActionId,
    normalizeThinkingEffortId,
    normalizeThinkingEffortIconToken,
    mapThinkingEffortLabelToId,
    normalizeSpeedId,
    mapSpeedLabelToId,
    getThinkingEffortOptionById,
    getThinkingEffortOptionByIconToken,
    getThinkingShortcutByStorageKey,
    getProThinkingShortcutByStorageKey,
    sortThinkingEffortIds,
    getAvailableThinkingEffortIds,
    hasThinkingEffortOption,
    hasFrontendAction,
    hasProFrontendOption,
    getCanonicalActionLabel,
    defaultKeyCodes,
    normalizeStoredActionName,
    resolveActionableNames,
    defaultNames,
    defaultLegacyNames,
    getDefaultLegacyCatalog,
    prettifyForPopup,
  });
})();
