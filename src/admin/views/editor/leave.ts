// The browser's "leave this page?" question, asked while there is writing that would be lost.
import { useEffect, useRef } from 'react';

/** `unsaved` is asked at the moment of leaving, so it can read the boxes as they are then. */
export function useLeaveWarning(unsaved: () => boolean) {
  const latest = useRef(unsaved);
  latest.current = unsaved;
  useEffect(() => {
    const ask = (e: BeforeUnloadEvent) => {
      if (latest.current()) { e.preventDefault(); e.returnValue = ''; }
    };
    addEventListener('beforeunload', ask);
    return () => removeEventListener('beforeunload', ask);
  }, []);
}
