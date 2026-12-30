/**
 * Where a reel that isn't published yet is put by.
 *
 * In two places. The tab's own is what it comes back to when it is reloaded. The browser's outlives
 * the tab: a phone closes one it has put away, and Safari with it. That one is shared, so with the
 * same trip open twice it holds whichever was changed last, and a tab only ever clears it of its own.
 */
type Shelf = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export interface Drafts {
  read(): string | null;
  /** False when it could be put in neither place. */
  put(text: string): boolean;
  forget(): void;
}

/** Each is asked for as it is needed: a browser set to keep nothing throws at the mention of it. */
export function draftsFor(key: string, tab: () => Shelf, browser: () => Shelf): Drafts {
  /** What this tab last put in the browser's, or found there. */
  let mine: string | null = null;
  const tried = <T>(what: () => T): T | null => { try { return what(); } catch { return null; } };
  return {
    read() {
      const own = tried(() => tab().getItem(key));
      mine = own ?? tried(() => browser().getItem(key));
      return mine;
    },
    put(text) {
      const own = tried(() => { tab().setItem(key, text); return true; });
      const shared = tried(() => { browser().setItem(key, text); return true; });
      if (shared) mine = text;
      return !!(own || shared);
    },
    forget() {
      tried(() => tab().removeItem(key));
      tried(() => { if (mine !== null && browser().getItem(key) === mine) browser().removeItem(key); });
      mine = null;
    },
  };
}
