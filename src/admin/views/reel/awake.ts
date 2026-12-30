/**
 * Keeps the screen on while a reel is made and sent: a phone that goes to sleep stops both. The
 * browser lets go of the screen whenever the page is hidden, so it is asked again when the page is
 * back. Gives back what lets the phone sleep. (As ../editor/adding.ts does for a video.)
 */
export function stayAwake(): () => void {
  let lock: WakeLockSentinel | null = null;
  let over = false;
  const letGo = (held: WakeLockSentinel | null) => { held?.release().catch(() => {}); };
  const ask = async () => {
    if (over || document.visibilityState !== 'visible') return;
    try {
      const got = await navigator.wakeLock.request('screen');
      if (over) letGo(got); else { letGo(lock); lock = got; }
    } catch { /* not in this browser, or not allowed just now: the making goes on without it */ }
  };
  document.addEventListener('visibilitychange', ask);
  void ask();
  return () => { over = true; document.removeEventListener('visibilitychange', ask); letGo(lock); };
}
