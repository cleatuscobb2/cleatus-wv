/**
 * Plays the home page's "Every trip" row: each card on the screen goes through its own trip's
 * photographs (src/lib/sequence.ts), drifting slowly, with the joins the trip reels use between them.
 *
 * The cards take turns, so that one changes at a time and a wave runs along the row. Only cards on the
 * screen move, and each fetches one photograph ahead, so a visitor who scrolls past has fetched next to
 * nothing. Nothing moves in a hidden tab, and with "reduce motion" or a browser that is saving data
 * nothing is fetched or moves until Play is pressed.
 */

/** About how long a card shows one photograph, however many cards there are. */
const HOLD = 4200;
/** Two cards never change closer together than this. */
const APART = 700;
/** Twice as long as a photograph is shown, so that the drift doesn't come to a stop while it is looked at. */
const DRIFT = 9000;
/** How far in it goes: about 8% while a photograph is up. */
const CLOSE = '1.16';

/** The time from one card's turn to the next card's. */
export const beat = (showing: number): number => Math.max(APART, HOLD / Math.max(1, showing));

const JOINS = ['melt', 'whip', 'zoom'] as const;
export type Join = (typeof JOINS)[number];
/** Neighbours don't join the same way, and nor does a card twice running. */
export const joinFor = (card: number, turn: number): Join => JOINS[(card + turn) % JOINS.length];

/** Whose turn it is: whoever has shown the same photograph longest, of those whose next has arrived. */
export function nextUp<T extends { at: number; seen: boolean; ready: boolean }>(cards: T[]): T | null {
  return cards.reduce<T | null>((best, c) => (c.seen && c.ready && (!best || c.at < best.at) ? c : best), null);
}

interface Card {
  n: number;
  box: HTMLElement;
  /** What it plays, the one on show first. */
  queue: string[];
  img: HTMLImageElement;
  next: HTMLImageElement | null;
  ready: boolean;
  drift: Animation | null;
  turns: number;
  at: number;
  seen: boolean;
}

const drift = (img: HTMLImageElement, turn: number): Animation => {
  img.style.transformOrigin = ['50% 40%', '25% 55%', '75% 45%'][turn % 3];
  // In, then out. Its own property, so that a join can move the same photograph at the same time.
  return img.animate({ scale: turn % 2 ? [CLOSE, '1'] : ['1', CLOSE] }, { duration: DRIFT, easing: 'linear', fill: 'forwards' });
};

function turnOver(c: Card) {
  const old = c.img;
  const img = c.next!;
  const gone = c.drift;
  const join = joinFor(c.n, c.turns);
  // Zooming through, the old one is nearest and opens onto the new one behind it.
  if (join === 'zoom') old.before(img); else old.after(img);
  c.turns += 1;
  c.queue.push(c.queue.shift()!);
  Object.assign(c, { img, next: null, ready: false, at: performance.now(), drift: drift(img, c.turns) });
  const last = join === 'melt'
    ? img.animate({ opacity: [0, 1] }, { duration: 800, easing: 'ease-in-out' })
    : join === 'whip'
      ? (old.animate({ translate: ['0', '-100%'] }, { duration: 460, easing: 'cubic-bezier(0.7, 0, 0.2, 1)', fill: 'forwards' }),
        img.animate({ translate: ['100%', '0'] }, { duration: 460, easing: 'cubic-bezier(0.7, 0, 0.2, 1)' }))
      : old.animate({ transform: ['scale(1)', 'scale(1.7)'], opacity: [1, 0] }, { duration: 620, easing: 'ease-in', fill: 'forwards' });
  last.onfinish = () => { gone?.cancel(); old.remove(); };
}

/** One photograph ahead. One that won't load is left out, and the next is tried on the card's next turn. */
function fetchNext(c: Card) {
  if (c.next || c.queue.length < 2) return;
  const img = c.img.cloneNode() as HTMLImageElement;
  img.src = c.queue[1];
  img.loading = 'eager';
  c.next = img;
  img.decode().then(
    () => { c.ready = true; },
    () => { c.queue.splice(1, 1); c.next = null; },
  );
}

/** Starts the row, and shows its button. Says whether there is anything to play. */
export function playFilm(row: HTMLElement, button: HTMLButtonElement, calm: MediaQueryList): boolean {
  const cards: Card[] = [...row.querySelectorAll<HTMLElement>('[data-photos]')].flatMap((box, n) => {
    const img = box.querySelector('img');
    const queue: string[] = JSON.parse(box.dataset.photos!);
    return img && queue.length > 1 ? [{ n, box, queue, img, next: null, ready: false, drift: null, turns: 0, at: 0, seen: false }] : [];
  });
  if (!cards.length) return false;

  const saving = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData === true;
  let on = !calm.matches && !saving;
  let timer = 0;

  const run = () => {
    clearTimeout(timer);
    button.firstElementChild!.textContent = on ? '❚❚' : '▶';
    button.setAttribute('aria-label', on ? 'Pause the moving photographs' : 'Play the moving photographs');
    const showing = on && !document.hidden ? cards.filter((c) => c.seen) : [];
    for (const c of cards) {
      if (showing.includes(c)) {
        c.drift ??= drift(c.img, c.turns);
        // One that has come to its end stays there: playing it again would jump back to the start.
        if (c.drift.playState === 'paused') c.drift.play();
        fetchNext(c);
      } else if (c.drift?.playState === 'running') {
        c.drift.pause();
      }
    }
    if (showing.length) timer = window.setTimeout(step, beat(showing.length));
  };
  const step = () => {
    const c = nextUp(cards);
    if (c) turnOver(c);
    run();
  };

  button.hidden = false;
  button.addEventListener('click', () => { on = !on; run(); });
  calm.addEventListener('change', () => { if (calm.matches) { on = false; run(); } });
  document.addEventListener('visibilitychange', run);
  addEventListener('pageshow', run);
  const watch = new IntersectionObserver((list) => {
    for (const e of list) {
      const c = cards.find((k) => k.box === e.target)!;
      const seen = e.intersectionRatio > 0.35;
      // One just come into view waits its turn behind those already there.
      if (seen && !c.seen) c.at = performance.now();
      c.seen = seen;
    }
    run();
  }, { threshold: 0.4 });
  for (const c of cards) watch.observe(c.box);
  run();
  return true;
}
