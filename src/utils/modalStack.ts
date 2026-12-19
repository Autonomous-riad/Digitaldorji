/**
 * Centralized Modal / Overlay Stack, Safe Scroll Lock & Router-Aware Back-Button Coordinator.
 *
 * Solves:
 * 1. Duplicate body scroll-lock races (uses a Set of lock IDs and never saves 'hidden' as baseline).
 * 2. Nested Escape key collisions (only the topmost overlay on the LIFO stack handles Escape).
 * 3. Mobile / browser Back-button dismissal (pushes a same-URL history marker per dismissible overlay
 *    and coordinates idempotently with RouterContext & catalog popstate listeners).
 */

export interface OverlayRegistrationOptions {
  id: string;
  onClose: () => void;
  onEscape?: () => void;
  closeOnEscape?: boolean;
  closeOnBack?: boolean;
}

interface OverlayEntry {
  id: string;
  onClose: () => void;
  onEscape?: () => void;
  closeOnEscape: boolean;
  closeOnBack: boolean;
  hasHistoryEntry: boolean;
  closedViaPopstate: boolean;
}

const activeScrollLocks = new Set<string>();
let savedBodyOverflow = '';
let savedBodyPaddingRight = '';

const overlayStack: OverlayEntry[] = [];
const activeHistoryStack: string[] = [];
let pendingSyntheticBackCount = 0;
let pendingPopFlushScheduled = false;
let lastConsumedPopstateEvent: PopStateEvent | null = null;
let listenersAttached = false;
let nextOverlaySeq = 1;

export function generateOverlayId(prefix = 'dd-overlay'): string {
  nextOverlaySeq += 1;
  return `${prefix}-${nextOverlaySeq}`;
}

export function acquireScrollLock(lockId: string): void {
  if (typeof document === 'undefined' || !lockId) return;
  if (activeScrollLocks.has(lockId)) return;

  if (activeScrollLocks.size === 0) {
    const currentOverflow = document.body.style.overflow;
    // Defensive guard: never capture 'hidden' as the baseline overflow to restore
    savedBodyOverflow = currentOverflow === 'hidden' ? '' : currentOverflow;
    savedBodyPaddingRight = document.body.style.paddingRight || '';

    const scrollbarWidth =
      typeof window !== 'undefined'
        ? Math.max(0, window.innerWidth - document.documentElement.clientWidth)
        : 0;
    document.body.style.overflow = 'hidden';
    if (scrollbarWidth > 0) {
      document.body.style.paddingRight = `${scrollbarWidth}px`;
    }
  }

  activeScrollLocks.add(lockId);
}

export function releaseScrollLock(lockId: string): void {
  if (typeof document === 'undefined' || !lockId) return;
  if (!activeScrollLocks.has(lockId)) return;

  activeScrollLocks.delete(lockId);

  if (activeScrollLocks.size === 0) {
    document.body.style.overflow = savedBodyOverflow === 'hidden' ? '' : savedBodyOverflow;
    document.body.style.paddingRight = savedBodyPaddingRight;
    savedBodyOverflow = '';
    savedBodyPaddingRight = '';
  }
}

export function getActiveScrollLockCount(): number {
  return activeScrollLocks.size;
}

/**
 * Safety net called on route transitions: if no blocking overlays are mounted
 * yet body overflow is somehow still 'hidden', unlock it immediately.
 */
export function ensureBodyScrollUnlockedIfIdle(): void {
  if (typeof document === 'undefined') return;
  if (activeScrollLocks.size === 0 && document.body.style.overflow === 'hidden') {
    document.body.style.overflow = '';
    document.body.style.paddingRight = '';
    savedBodyOverflow = '';
    savedBodyPaddingRight = '';
  }
}

function getCurrentUrlWithHash(): string {
  if (typeof window === 'undefined') return '/';
  return `${window.location.pathname || '/'}${window.location.search || ''}${window.location.hash || ''}`;
}

function flushPendingHistoryPops(): void {
  pendingPopFlushScheduled = false;
  if (typeof window === 'undefined' || activeHistoryStack.length === 0) return;

  const activeIds = new Set(overlayStack.map((e) => e.id));
  const topHistoryId = activeHistoryStack[activeHistoryStack.length - 1];
  const liveModalId =
    window.history.state && typeof window.history.state === 'object'
      ? (window.history.state as Record<string, unknown>).__ddModalId
      : undefined;

  // If the app navigated away to another route while the modal was open, the current
  // history entry no longer belongs to our modal stack — clear tracking without calling history.go().
  if (liveModalId !== topHistoryId) {
    for (let i = activeHistoryStack.length - 1; i >= 0; i--) {
      if (!activeIds.has(activeHistoryStack[i])) {
        activeHistoryStack.splice(i, 1);
      }
    }
    return;
  }

  // Count how many consecutive entries at the top of the history stack were dismissed via UI
  let stepsToPop = 0;
  while (
    activeHistoryStack.length > 0 &&
    !activeIds.has(activeHistoryStack[activeHistoryStack.length - 1])
  ) {
    activeHistoryStack.pop();
    stepsToPop += 1;
  }

  if (stepsToPop > 0) {
    pendingSyntheticBackCount += 1;
    try {
      window.history.go(-stepsToPop);
    } catch {
      pendingSyntheticBackCount = Math.max(0, pendingSyntheticBackCount - 1);
    }
  }
}

function scheduleHistoryPopFlush(): void {
  if (pendingPopFlushScheduled) return;
  pendingPopFlushScheduled = true;
  queueMicrotask(flushPendingHistoryPops);
}

/**
 * Idempotent popstate consumer called by modalStack, RouterContext, and catalog listeners.
 * Returns `true` when this popstate event belongs to an overlay dismissal (either hardware Back
 * closing the topmost modal, or our synthetic history cleanup after a UI close button) so
 * page routers and filter listeners skip treating it as a route navigation.
 */
export function consumeModalPopstate(event: PopStateEvent): boolean {
  if (event === lastConsumedPopstateEvent) {
    return true;
  }

  if (pendingSyntheticBackCount > 0) {
    pendingSyntheticBackCount -= 1;
    lastConsumedPopstateEvent = event;
    return true;
  }

  if (activeHistoryStack.length === 0) {
    return false;
  }

  const nextModalId =
    event.state && typeof event.state === 'object'
      ? (event.state as Record<string, unknown>).__ddModalId
      : undefined;

  const expectedTopId = activeHistoryStack[activeHistoryStack.length - 1];
  if (nextModalId === expectedTopId) {
    return false;
  }

  // Browser/phone Back popped one or more modal history entries.
  // Pop the topmost active modal entry and invoke its onClose handler.
  const poppedId = activeHistoryStack.pop();
  lastConsumedPopstateEvent = event;

  if (poppedId) {
    const idx = overlayStack.findIndex((entry) => entry.id === poppedId);
    if (idx >= 0) {
      const [entry] = overlayStack.splice(idx, 1);
      entry.closedViaPopstate = true;
      if (entry.closeOnBack) {
        try {
          entry.onClose();
        } catch (err) {
          console.error('[modalStack] Error closing overlay on Back:', err);
        }
      }
      return true;
    }
  }

  // Fallback: close topmost dismissible overlay if history marker drifted
  for (let i = overlayStack.length - 1; i >= 0; i--) {
    const candidate = overlayStack[i];
    if (candidate.closeOnBack) {
      overlayStack.splice(i, 1);
      candidate.closedViaPopstate = true;
      try {
        candidate.onClose();
      } catch (err) {
        console.error('[modalStack] Error closing fallback overlay on Back:', err);
      }
      return true;
    }
  }

  return true;
}

function handleGlobalPopState(event: PopStateEvent): void {
  consumeModalPopstate(event);
}

function handleGlobalKeyDown(event: KeyboardEvent): void {
  if (event.key !== 'Escape') return;
  if (overlayStack.length === 0) return;

  const top = overlayStack[overlayStack.length - 1];
  if (!top || !top.closeOnEscape) return;

  event.preventDefault();
  event.stopPropagation();

  try {
    if (top.onEscape) {
      top.onEscape();
    } else {
      top.onClose();
    }
  } catch (err) {
    console.error('[modalStack] Error closing overlay on Escape:', err);
  }
}

function ensureGlobalListeners(): void {
  if (listenersAttached || typeof window === 'undefined') return;
  listenersAttached = true;
  window.addEventListener('popstate', handleGlobalPopState);
  window.addEventListener('keydown', handleGlobalKeyDown, true);
}

export function registerOverlay(options: OverlayRegistrationOptions): () => void {
  ensureGlobalListeners();

  const closeOnEscape = options.closeOnEscape !== false;
  const closeOnBack = options.closeOnBack !== false;

  let hasHistoryEntry = false;
  if (closeOnBack && typeof window !== 'undefined' && window.history?.pushState) {
    try {
      const currentState =
        window.history.state && typeof window.history.state === 'object'
          ? (window.history.state as Record<string, unknown>)
          : {};
      window.history.pushState(
        {
          ...currentState,
          __ddModalId: options.id,
        },
        '',
        getCurrentUrlWithHash()
      );
      activeHistoryStack.push(options.id);
      hasHistoryEntry = true;
    } catch {
      hasHistoryEntry = false;
    }
  }

  const entry: OverlayEntry = {
    id: options.id,
    onClose: options.onClose,
    onEscape: options.onEscape,
    closeOnEscape,
    closeOnBack,
    hasHistoryEntry,
    closedViaPopstate: false,
  };

  overlayStack.push(entry);

  return () => {
    const idx = overlayStack.findIndex((item) => item.id === options.id);
    const removed = idx >= 0 ? overlayStack.splice(idx, 1)[0] : entry;

    if (removed.hasHistoryEntry && !removed.closedViaPopstate) {
      scheduleHistoryPopFlush();
    } else {
      // Ensure stale ID is cleared from history tracker if it was closed via popstate
      const histIdx = activeHistoryStack.lastIndexOf(options.id);
      if (histIdx >= 0) {
        activeHistoryStack.splice(histIdx, 1);
      }
    }
  };
}

/**
 * Called by RouterContext.navigate() when performing a deliberate route navigation
 * while a modal history entry might still be sitting at the top of window.history.
 * Strips stale modal history markers so closing the unmounting modal never triggers history.go().
 */
export function notifyRouteNavigationStarted(): void {
  activeHistoryStack.length = 0;
  pendingSyntheticBackCount = 0;
  ensureBodyScrollUnlockedIfIdle();
}

export function getActiveOverlayCount(): number {
  return overlayStack.length;
}

/**
 * Test helper to reset internal module state cleanly between unit test cases.
 */
export function __resetModalStackForTests(): void {
  activeScrollLocks.clear();
  overlayStack.length = 0;
  activeHistoryStack.length = 0;
  pendingSyntheticBackCount = 0;
  pendingPopFlushScheduled = false;
  lastConsumedPopstateEvent = null;
  savedBodyOverflow = '';
  savedBodyPaddingRight = '';
  if (typeof document !== 'undefined') {
    document.body.style.overflow = '';
    document.body.style.paddingRight = '';
  }
}
