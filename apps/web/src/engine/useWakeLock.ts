import { useEffect } from "react";

export function useWakeLock(racing: boolean) {
  useEffect(() => {
    if (!racing || !navigator.wakeLock) return;
    let lock: WakeLockSentinel | undefined;
    let disposed = false;
    let pending = false;
    const request = async () => {
      if (document.hidden || pending || (lock && !lock.released)) return;
      pending = true;
      try {
        lock = await navigator.wakeLock.request("screen");
        if (disposed || document.hidden) await lock.release();
      } catch {
        // Unsupported contexts, power saving and permission denial are all optional.
      } finally {
        pending = false;
      }
    };
    void request();
    document.addEventListener("visibilitychange", request);
    return () => {
      disposed = true;
      document.removeEventListener("visibilitychange", request);
      void lock?.release().catch(() => {});
    };
  }, [racing]);
}
