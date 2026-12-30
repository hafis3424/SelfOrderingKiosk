import { useEffect, useRef } from 'react';

interface UseKioskLockOptions {
  enabled: boolean;
  onBackAttempt: () => void;
  idleTimeoutMs?: number;
  idleEnabled?: boolean;
  onIdleTimeout?: () => void;
}

/**
 * Locks a browser-based kiosk against:
 * 1. Back-button / swipe-back navigation escaping the kiosk route
 * 2. Context menu (long-press right click) on touchscreens
 * 3. Abandoned customer sessions (auto-resets to attract screen after idle timeout)
 */
export function useKioskLock({
  enabled,
  onBackAttempt,
  idleTimeoutMs = 90_000,
  idleEnabled = false,
  onIdleTimeout,
}: UseKioskLockOptions): void {
  const onBackRef = useRef(onBackAttempt);
  onBackRef.current = onBackAttempt;

  const onIdleRef = useRef(onIdleTimeout);
  onIdleRef.current = onIdleTimeout;

  // Trap browser Back button / Android back gesture so customers stay in kiosk
  useEffect(() => {
    if (!enabled) return;

    const pushGuard = () => {
      window.history.pushState({ ssokGuard: true }, '', window.location.href);
    };

    pushGuard();

    const handlePopState = () => {
      pushGuard();
      onBackRef.current();
    };

    const handleContextMenu = (e: MouseEvent) => {
      e.preventDefault();
    };

    window.addEventListener('popstate', handlePopState);
    document.addEventListener('contextmenu', handleContextMenu);

    return () => {
      window.removeEventListener('popstate', handlePopState);
      document.removeEventListener('contextmenu', handleContextMenu);
    };
  }, [enabled]);

  // Idle inactivity timer (clears abandoned cart & returns to attract screen)
  useEffect(() => {
    if (!idleEnabled || idleTimeoutMs <= 0) return;

    let timer: number | null = null;

    const resetTimer = () => {
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        onIdleRef.current?.();
      }, idleTimeoutMs);
    };

    const events: (keyof WindowEventMap)[] = [
      'pointerdown',
      'touchstart',
      'keydown',
      'scroll',
    ];

    for (const evt of events) {
      window.addEventListener(evt, resetTimer, { passive: true });
    }
    resetTimer();

    return () => {
      if (timer) window.clearTimeout(timer);
      for (const evt of events) {
        window.removeEventListener(evt, resetTimer);
      }
    };
  }, [idleEnabled, idleTimeoutMs]);
}
