/**
 * Locks Windows when the last phone has been gone for `afterMs()` (0 = never).
 * Only phones count: the panel open in the PC's own browser would otherwise keep it from ever locking.
 */
export function createAwayLock(lock: () => Promise<void>, afterMs: () => number) {
  let phones = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  return {
    connected() {
      phones++;
      clearTimeout(timer);
    },
    disconnected() {
      phones = Math.max(0, phones - 1);
      const ms = afterMs();
      if (phones > 0 || ms <= 0) return;
      clearTimeout(timer);
      timer = setTimeout(() => lock().catch((e) => console.error(`[lock] ${e.message}`)), ms);
    },
  };
}
