/**
 * The checks the picture editor runs as someone types: the story and each update are put to
 * this site's server a moment after the typing stops, and a save waits until every one of them
 * has answered.
 *
 * This is the old page script's `schedule` and `runCheck`, moved here as they were. The page is
 * reached only through `deps`, so the whole of it runs under `node --test` (checks.test.ts).
 */
import type { Problem } from '../picture-form.ts';

/** What the server makes of a text: what is wrong with it, and how it will look (null when it can't be drawn). */
export interface Checked { problems: Problem[]; html: string | null }

/** How long after the last keystroke a box is checked. */
export const CHECK_DELAY = 450;

/** The story's key, and an update's. */
export const STORY = 'story';
export const updateKey = (id: number) => `u${id}`;
/** The update a key is for, or null for the story's. */
export const updateOf = (key: string): number | null => (/^u\d+$/.test(key) ? Number(key.slice(1)) : null);

export interface ChecksDeps {
  /** What a box holds at this moment, and the grammar check's underlines for it. Null when the box is gone. */
  read(key: string): { text: string; marks?: readonly unknown[] } | null;
  /** Asks the server. Throws when there is no answer. */
  check(text: string, marks?: readonly unknown[]): Promise<Checked>;
  /** The answer to the newest check of a box. */
  done(key: string, out: Checked): void;
  /** The newest check of a box got no answer. */
  failed(key: string): void;
  /** Something a save waits on has changed: the old script's `refresh()`. */
  changed(): void;
  setTimeout?(run: () => void, ms: number): unknown;
  clearTimeout?(id: unknown): void;
}

export interface Checks {
  /** Check a box a moment after the typing stops. */
  schedule(key: string): void;
  /** Check a box at once, in place of the check that was waiting: the grammar check asking for a fresh preview. */
  now(key: string): void;
  /** The box is gone: the check that was waiting for it is not made. */
  drop(key: string): void;
  /** A check is waiting to start, or out. Saving waits for it. */
  busy(): boolean;
  /** The page is going: the checks still waiting are not made. */
  stop(): void;
}

export function createChecks(deps: ChecksDeps): Checks {
  const later = deps.setTimeout ?? ((run: () => void, ms: number) => setTimeout(run, ms));
  const never = deps.clearTimeout ?? ((id: unknown) => clearTimeout(id as ReturnType<typeof setTimeout>));
  const timers = new Map<string, unknown>();
  const seqs = new Map<string, number>();
  /** Checks scheduled but not started. */
  const waiting = new Set<string>();
  let checking = 0;

  /** Runs a check; its answer is dropped if a newer one for the same box has started. */
  async function run(key: string) {
    const box = deps.read(key);
    if (!box) return;
    const mine = (seqs.get(key) ?? 0) + 1;
    seqs.set(key, mine);
    checking++;
    deps.changed();
    try {
      const out = await deps.check(box.text, box.marks);
      if (seqs.get(key) === mine) deps.done(key, out);
    } catch {
      if (seqs.get(key) === mine) deps.failed(key);
    } finally {
      checking--;
      deps.changed();
    }
  }

  const unwait = (key: string) => {
    if (timers.has(key)) never(timers.get(key));
    timers.delete(key);
    waiting.delete(key);
  };

  return {
    schedule(key) {
      unwait(key);
      waiting.add(key);
      timers.set(key, later(() => { timers.delete(key); waiting.delete(key); void run(key); }, CHECK_DELAY));
      deps.changed();
    },
    now(key) {
      unwait(key);
      void run(key);
    },
    drop: unwait,
    busy: () => checking > 0 || waiting.size > 0,
    stop() {
      for (const key of [...timers.keys()]) unwait(key);
    },
  };
}
