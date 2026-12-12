(() => {
  const SETTING_KEY = 'showMiniSidebarUsagePercentagesEnabled';
  const READOUT_ID = 'csp-mini-sidebar-usage-percentages';
  const SIDEBAR_SELECTOR = '#app-shell-sidebar';
  const RAIL_SELECTOR = 'nav[data-app-navigation-rail]';
  const MENU_BUTTON_SELECTOR = 'button[aria-haspopup="menu"]';
  const READOUT_WINDOWS = ['5h', 'wk'];
  const TRACK_STROKE = 'var(--color-usage-meter-track)';
  const FILL_STROKE = 'currentColor';
  const LAYOUT_ATTRIBUTE_FILTER = ['class', 'style', 'hidden', 'data-state', 'aria-expanded'];
  const ATTRIBUTE_FILTER = [
    'class',
    'style',
    'd',
    'pathLength',
    'stroke',
    'stroke-dasharray',
    'stroke-dashoffset',
  ];
  const DISCOVERY_DELAYS_MS = [100, 250, 500, 1000, 1500, 2000];

  let enabled = false;
  let readout = null;
  let lastText = '';
  let observer = null;
  let observerState = null;
  let animationFrame = null;
  let discoveryTimer = null;
  let discoveryAttempts = 0;
  let pageListenersAttached = false;
  let observedSettingChange = false;
  let observedNavigation = null;

  function pathHasPotentialMeter(path) {
    return path.hasAttribute('stroke-dashoffset') || path.getAttribute('stroke') === TRACK_STROKE;
  }

  function parseNormalizedPath(fill) {
    if (
      fill.getAttribute('stroke') !== FILL_STROKE ||
      Number(fill.getAttribute('pathLength')) !== 100 ||
      Number(fill.getAttribute('stroke-dasharray')) !== 100
    ) {
      return null;
    }

    const rawOffset = fill.getAttribute('stroke-dashoffset');
    if (rawOffset === null || rawOffset.trim() === '') return null;

    const offset = Number(rawOffset);
    let length;
    try {
      length = fill.getTotalLength();
    } catch {
      return null;
    }
    if (!Number.isFinite(offset) || offset < 0 || offset > 100) return null;
    if (!Number.isFinite(length) || length <= 0) return null;
    return { path: fill, offset, length };
  }

  function parseMeter(svg) {
    const tracks = Array.from(svg.querySelectorAll('path[stroke]')).filter(
      (path) => path.getAttribute('stroke') === TRACK_STROKE,
    );
    const fillPaths = Array.from(svg.querySelectorAll('path[stroke-dashoffset]'));
    if (fillPaths.length !== 2) return null;
    const fills = fillPaths.map(parseNormalizedPath);

    if (tracks.length !== 2 || fills.some((fill) => !fill)) return null;
    if (new Set(tracks.map((track) => track.getAttribute('d'))).size !== 2) return null;

    const pairs = fills.map((fill) => {
      const matchingTracks = tracks.filter(
        (track) => track.getAttribute('d') === fill.path.getAttribute('d'),
      );
      return matchingTracks.length === 1 ? fill : null;
    });
    if (pairs.some((pair) => !pair)) return null;

    const [shortArc, longArc] = pairs.sort((left, right) => left.length - right.length);
    if (shortArc.length / longArc.length > 0.65) return null;
    return { shortArc, longArc };
  }

  function findPositioningAncestor(button, sidebar) {
    for (let element = button.parentElement; element; element = element.parentElement) {
      if (window.getComputedStyle(element).position !== 'static') return element;
      if (element === sidebar) break;
    }
    return null;
  }

  function findLayoutElements(button, sidebar) {
    const elements = [];
    for (let element = button?.parentElement; element; element = element.parentElement) {
      elements.push(element);
      if (element === sidebar) break;
    }
    return elements;
  }

  function findSidebarContext() {
    const sidebar = document.querySelector(SIDEBAR_SELECTOR);
    const rail = sidebar?.querySelector(RAIL_SELECTOR) ?? null;
    const menuButtons = sidebar ? Array.from(sidebar.querySelectorAll(MENU_BUTTON_SELECTOR)) : [];
    const meterButtons = menuButtons.filter((button) =>
      Array.from(button.querySelectorAll('path')).some(pathHasPotentialMeter),
    );
    const potentialButtons = meterButtons.filter(buttonIsVisible);
    const layoutElements = [
      ...new Set(meterButtons.flatMap((button) => findLayoutElements(button, sidebar))),
    ];

    if (potentialButtons.length !== 1) {
      return {
        sidebar,
        rail,
        menuButtons,
        button: null,
        svg: null,
        positioningAncestor: null,
        layoutElements,
      };
    }

    const button = potentialButtons[0];
    const meterSvgs = Array.from(button.querySelectorAll('svg')).filter((svg) =>
      Array.from(svg.querySelectorAll('path')).some(pathHasPotentialMeter),
    );
    if (meterSvgs.length !== 1) {
      return {
        sidebar,
        rail,
        menuButtons,
        button,
        svg: null,
        positioningAncestor: null,
        layoutElements,
      };
    }

    return {
      sidebar,
      rail,
      menuButtons,
      button,
      svg: meterSvgs[0],
      meter: parseMeter(meterSvgs[0]),
      positioningAncestor: findPositioningAncestor(button, sidebar),
      layoutElements,
    };
  }

  function buttonIsVisible(button) {
    if (!button?.isConnected) return false;
    if (button.checkVisibility?.({ visibilityProperty: true }) === false) return false;
    const style = window.getComputedStyle(button);
    const bounds = button.getBoundingClientRect();
    return (
      style.display !== 'none' &&
      style.visibility !== 'hidden' &&
      style.visibility !== 'collapse' &&
      bounds.width > 0 &&
      bounds.height > 0
    );
  }

  function setReadoutText(text) {
    if (!readout) return;
    const lines = text.split('\n');
    if (
      text === lastText &&
      readout.isConnected &&
      lines.every(
        (line, index) =>
          readout.children[index]?.querySelector('[data-usage-percentage]')?.textContent === line &&
          readout.children[index]?.querySelector('[data-usage-window]')?.textContent ===
            READOUT_WINDOWS[index],
      ) &&
      readout.childElementCount === lines.length
    ) {
      return;
    }
    readout.replaceChildren(
      ...lines.map((line, index) => {
        const row = document.createElement('span');
        row.style.display = 'block';
        row.style.lineHeight = '13px';
        row.style.whiteSpace = 'nowrap';
        const percentage = document.createElement('span');
        percentage.dataset.usagePercentage = '';
        percentage.textContent = line;
        const windowLabel = document.createElement('span');
        windowLabel.dataset.usageWindow = '';
        windowLabel.style.fontSize = '75%';
        windowLabel.textContent = READOUT_WINDOWS[index] ?? '';
        row.append(percentage, document.createTextNode(' '), windowLabel);
        return row;
      }),
    );
    lastText = text;
  }

  function ensureReadout(positioningAncestor) {
    const existingReadouts = Array.from(document.querySelectorAll(`#${READOUT_ID}`));
    if (!readout?.isConnected) readout = existingReadouts[0] ?? null;

    if (!readout) {
      readout = document.createElement('span');
      readout.id = READOUT_ID;
      readout.setAttribute('aria-hidden', 'true');
      readout.setAttribute('role', 'presentation');
      Object.assign(readout.style, {
        position: 'absolute',
        zIndex: '1',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'flex-start',
        rowGap: '6px',
        width: 'max-content',
        boxSizing: 'border-box',
        overflow: 'hidden',
        margin: '0',
        padding: '0',
        textAlign: 'left',
        whiteSpace: 'normal',
        direction: 'ltr',
        unicodeBidi: 'isolate',
        fontSize: '10.8px',
        fontWeight: '400',
        lineHeight: '13px',
        fontVariantNumeric: 'tabular-nums',
        color: 'var(--color-text-tertiary)',
        pointerEvents: 'none',
        userSelect: 'none',
        transform: 'none',
      });
    }

    for (const duplicate of existingReadouts) {
      if (duplicate !== readout) duplicate.remove();
    }
    if (readout.parentElement !== positioningAncestor) {
      positioningAncestor.appendChild(readout);
    }
    return readout;
  }

  function positionReadout(currentContext) {
    const { button, rail, sidebar, svg, positioningAncestor } = currentContext;
    if (!readout || !buttonIsVisible(button) || !positioningAncestor?.isConnected) return;

    const ancestorBounds = positioningAncestor.getBoundingClientRect();
    const buttonBounds = button.getBoundingClientRect();
    const scaleX =
      positioningAncestor.offsetWidth > 0
        ? ancestorBounds.width / positioningAncestor.offsetWidth
        : 1;
    const scaleY =
      positioningAncestor.offsetHeight > 0
        ? ancestorBounds.height / positioningAncestor.offsetHeight
        : 1;
    const scopeWidth = rail?.contains(button) ? rail.offsetWidth : sidebar.offsetWidth;
    if (scopeWidth <= 0) return;
    readout.style.maxWidth = `${scopeWidth}px`;

    const iconBounds = svg.getBoundingClientRect();
    const labelBounds = readout.getBoundingClientRect();
    const besideLeft = iconBounds.left - 20 * scaleX - labelBounds.width;
    const sidebarLeft = Math.max(0, sidebar.getBoundingClientRect().left);
    const fitsBeside = iconBounds.width > 0 && besideLeft >= sidebarLeft;
    readout.style.alignItems = fitsBeside ? 'flex-end' : 'flex-start';
    readout.style.opacity = window.getComputedStyle(button).opacity;
    if (fitsBeside) {
      readout.style.left = `${(besideLeft - ancestorBounds.left) / scaleX}px`;
      readout.style.top = `${
        (iconBounds.top + (iconBounds.height - labelBounds.height) / 2 - ancestorBounds.top) /
        scaleY
      }px`;
      return;
    }

    const firstRowWidth = readout.firstElementChild?.getBoundingClientRect().width ?? 0;
    readout.style.left = `${
      (buttonBounds.left - ancestorBounds.left + buttonBounds.width / 2 - firstRowWidth / 2) /
      scaleX
    }px`;
    readout.style.top = `${
      (buttonBounds.top - ancestorBounds.top) / scaleY - labelBounds.height / scaleY - 14
    }px`;
  }

  function removeReadout() {
    if (readout) readout.remove();
    readout = null;
    lastText = '';
    for (const duplicate of document.querySelectorAll(`#${READOUT_ID}`)) duplicate.remove();
  }

  function mutationIsRelevant(mutation) {
    if (mutation.type === 'attributes') {
      if (
        mutation.target === observerState?.sidebar ||
        mutation.target === observerState?.rail ||
        mutation.target === observerState?.positioningAncestor ||
        observerState?.layoutElements.includes(mutation.target)
      ) {
        return true;
      }
      const button = mutation.target.closest?.(MENU_BUTTON_SELECTOR);
      return Boolean(button && observerState?.menuButtons.includes(button));
    }

    if (readout?.contains(mutation.target)) return false;
    if (mutation.target === observerState?.positioningAncestor) {
      if (Array.from(mutation.removedNodes).includes(readout)) return true;
      if (
        mutation.addedNodes.length > 0 &&
        Array.from(mutation.addedNodes).every((node) => node === readout)
      ) {
        return false;
      }
    }

    if (
      observerState?.rail &&
      (mutation.target === observerState.rail || observerState.rail.contains(mutation.target))
    ) {
      return true;
    }
    const sidebarChildList = observerState?.sidebar?.contains(mutation.target);
    if (sidebarChildList && mutation.target.closest?.(MENU_BUTTON_SELECTOR)) return true;

    for (const node of [...mutation.addedNodes, ...mutation.removedNodes]) {
      if (!(node instanceof Element)) continue;
      if (node === readout || node.contains(readout)) continue;
      if (node.matches(RAIL_SELECTOR) || node.querySelector(RAIL_SELECTOR)) return true;
      if (
        observerState?.rail &&
        (node === observerState.rail || node.contains(observerState.rail))
      ) {
        return true;
      }
      if (
        observerState?.button &&
        (node === observerState.button || node.contains(observerState.button))
      ) {
        return true;
      }
      if (
        sidebarChildList &&
        (node.matches(MENU_BUTTON_SELECTOR) || node.querySelector(MENU_BUTTON_SELECTOR))
      ) {
        return true;
      }
    }

    return false;
  }

  function queueReconcile() {
    if (!enabled || animationFrame !== null) return;
    animationFrame = window.requestAnimationFrame(() => {
      animationFrame = null;
      reconcile();
    });
  }

  function observeContext(nextContext) {
    const previous = observerState;
    const sameButtons =
      previous?.menuButtons.length === nextContext.menuButtons.length &&
      previous.menuButtons.every((button, index) => button === nextContext.menuButtons[index]);
    const sameLayoutElements =
      previous?.layoutElements.length === nextContext.layoutElements.length &&
      previous.layoutElements.every(
        (element, index) => element === nextContext.layoutElements[index],
      );
    if (
      previous?.sidebar === nextContext.sidebar &&
      previous?.sidebarParent === nextContext.sidebar?.parentElement &&
      previous?.rail === nextContext.rail &&
      previous?.railParent === nextContext.rail?.parentElement &&
      previous?.positioningAncestor === nextContext.positioningAncestor &&
      sameButtons &&
      sameLayoutElements
    ) {
      return;
    }

    if (!observer) {
      observer = new MutationObserver((mutations) => {
        if (mutations.some(mutationIsRelevant)) queueReconcile();
      });
    } else {
      observer.disconnect();
    }

    observerState = {
      sidebar: nextContext.sidebar,
      sidebarParent: nextContext.sidebar?.parentElement ?? null,
      rail: nextContext.rail,
      railParent: nextContext.rail?.parentElement ?? null,
      button: nextContext.button,
      positioningAncestor: nextContext.positioningAncestor,
      menuButtons: nextContext.menuButtons,
      layoutElements: nextContext.layoutElements,
    };

    const observationTargets = new Map();
    const addObservation = (target, options) => {
      if (!target) return;
      const current = observationTargets.get(target) ?? {
        childList: false,
        subtree: false,
        attributes: false,
        attributeFilter: new Set(),
      };
      current.childList ||= options.childList === true;
      current.subtree ||= options.subtree === true;
      current.attributes ||= options.attributes === true;
      for (const attribute of options.attributeFilter ?? []) {
        current.attributeFilter.add(attribute);
      }
      observationTargets.set(target, current);
    };
    addObservation(nextContext.sidebar, { childList: true, subtree: true });
    addObservation(nextContext.sidebar?.parentElement, { childList: true });
    for (const target of [
      nextContext.sidebar,
      nextContext.rail,
      nextContext.positioningAncestor,
      ...nextContext.layoutElements,
    ]) {
      addObservation(target, {
        attributes: true,
        attributeFilter: LAYOUT_ATTRIBUTE_FILTER,
      });
    }
    for (const button of nextContext.menuButtons) {
      addObservation(button, {
        attributes: true,
        subtree: true,
        attributeFilter: ATTRIBUTE_FILTER,
      });
    }
    for (const [target, options] of observationTargets) {
      const observeOptions = {};
      if (options.childList) observeOptions.childList = true;
      if (options.subtree) observeOptions.subtree = true;
      if (options.attributes) {
        observeOptions.attributes = true;
        observeOptions.attributeFilter = [...options.attributeFilter];
      }
      observer.observe(target, observeOptions);
    }
  }

  function clearDiscoveryTimer() {
    if (discoveryTimer === null) return;
    window.clearTimeout(discoveryTimer);
    discoveryTimer = null;
  }

  function queueDiscoveryAttempt() {
    if (!enabled || discoveryTimer !== null || discoveryAttempts >= DISCOVERY_DELAYS_MS.length)
      return;
    const delay = DISCOVERY_DELAYS_MS[discoveryAttempts];
    discoveryAttempts += 1;
    discoveryTimer = window.setTimeout(() => {
      discoveryTimer = null;
      reconcile();
    }, delay);
  }

  function reconcile() {
    if (!enabled) return;

    const nextContext = findSidebarContext();
    observeContext(nextContext);

    if (!nextContext.sidebar) {
      removeReadout();
      queueDiscoveryAttempt();
      return;
    }

    if (!nextContext.button) {
      removeReadout();
      return;
    }

    clearDiscoveryTimer();
    discoveryAttempts = 0;

    if (
      !nextContext.meter ||
      !nextContext.positioningAncestor ||
      !buttonIsVisible(nextContext.button)
    ) {
      removeReadout();
      return;
    }

    const shortRemaining = Math.round(100 - nextContext.meter.shortArc.offset);
    const longRemaining = Math.round(100 - nextContext.meter.longArc.offset);
    ensureReadout(nextContext.positioningAncestor);
    setReadoutText(`${shortRemaining}%\n${longRemaining}%`);
    positionReadout(nextContext);
  }

  function stopDomMonitoring() {
    clearDiscoveryTimer();
    discoveryAttempts = 0;
    if (animationFrame !== null) {
      window.cancelAnimationFrame(animationFrame);
      animationFrame = null;
    }
    observer?.disconnect();
    observerState = null;
    removeReadout();
  }

  function onVisibilityChange() {
    if (enabled && !document.hidden) {
      discoveryAttempts = 0;
      reconcile();
    }
  }

  function onPageShow() {
    if (enabled) {
      discoveryAttempts = 0;
      reconcile();
    }
  }

  function onPageHide() {
    stopDomMonitoring();
  }

  function onNavigation() {
    if (enabled) {
      discoveryAttempts = 0;
      reconcile();
    }
  }

  function attachPageListeners() {
    if (pageListenersAttached) return;
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pageshow', onPageShow);
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('popstate', onNavigation);
    window.addEventListener('hashchange', onNavigation);
    window.addEventListener('resize', onNavigation);
    observedNavigation = window.navigation ?? null;
    observedNavigation?.addEventListener('currententrychange', onNavigation);
    pageListenersAttached = true;
  }

  function detachPageListeners() {
    if (!pageListenersAttached) return;
    document.removeEventListener('visibilitychange', onVisibilityChange);
    window.removeEventListener('pageshow', onPageShow);
    window.removeEventListener('pagehide', onPageHide);
    window.removeEventListener('popstate', onNavigation);
    window.removeEventListener('hashchange', onNavigation);
    window.removeEventListener('resize', onNavigation);
    observedNavigation?.removeEventListener('currententrychange', onNavigation);
    observedNavigation = null;
    pageListenersAttached = false;
  }

  function setEnabled(value) {
    const nextEnabled = value === true;
    if (nextEnabled === enabled) {
      if (nextEnabled) queueReconcile();
      return;
    }

    enabled = nextEnabled;
    if (!enabled) {
      stopDomMonitoring();
      detachPageListeners();
      return;
    }

    attachPageListeners();
    reconcile();
  }

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'sync' || !Object.hasOwn(changes, SETTING_KEY)) return;
    observedSettingChange = true;
    setEnabled(changes[SETTING_KEY].newValue);
  });

  chrome.storage.sync.get({ [SETTING_KEY]: false }, (settings) => {
    if (observedSettingChange) return;
    setEnabled(settings?.[SETTING_KEY]);
  });
})();
