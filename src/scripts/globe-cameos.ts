/**
 * Teasers on the globe: as a place with photographs turns past the middle of it, a small
 * card opens beside it with a picture and the place's name, so a visitor sees there is
 * something there before they stop and look. A video plays its light clip on the card,
 * silent. A card opens what it is showing.
 *
 * Places are opened as they come within a band either side of the centre line and
 * closed as they leave it. When several are in the band together, the band widens,
 * so each card stays up long enough to read.
 *
 * Turned by hand there is no telling which way it goes next, so the places nearest the middle
 * open instead, on every side of it, and ride along with the globe. Where it is let go, the
 * places in view go on taking turns.
 *
 * Everything on the map gets its share, wherever it came from:
 *   - a place's card goes through all its pictures before any comes round again, one
 *     from each post at a time, and goes on from where it left off when it next opens;
 *   - the place that has shown the least of what it has goes next. While others wait, a
 *     card gives up its spot once it has been up for HOLD, between one picture and the next;
 *   - who starts is drawn afresh on every visit, since most don't last a whole turn.
 *
 * The one exception is a picture chosen by hand ("Always pop up on the globe" in the admin, or
 * `onGlobe` on an Instagram post): its card opens every time round and starts with it, and the
 * rest of its place follows. It gets in ahead of the others, but once it has been up for HOLD it
 * makes way like any other, so the places around it are seen too.
 */
import type { Map as MLMap, Marker } from 'maplibre-gl';
import { esc } from './map-kit.ts';

export interface CameoMedia { src: string; thumb?: string; poster?: string; clip?: string; video?: boolean }
export interface CameoPhoto {
  lat: number; lng: number; caption: string; when: string; place: string; icon?: string;
  /** Chosen by hand to open its place's card. */
  pin?: boolean;
  media: CameoMedia[];
}

/** One picture's turn on a card. */
export interface Shot<P> { post: P; media: P extends { media: (infer M)[] } ? M : never; still: string; clip?: string }
export interface Place<P> {
  lat: number; lng: number; posts: P[];
  /** In the order they take their turns; the chosen ones first. */
  shots: Shot<P>[];
  pinned: boolean;
  /** Turns given so far this visit. */
  given: number;
  /** Settles ties between places, drawn once a visit. */
  luck: number;
}

const BASE_SPAN = 9; // degrees either side of the centre line, for a place on its own
const WIDEN = 4; // added per neighbour in the band, up to MAX_SPAN
const MAX_SPAN = 24;
const LINGER = 3; // a card already open stays a little past the edge, so it doesn't flicker
const HAND_NEAR = 40; // degrees from the middle within which a place may open, turned by hand
const HAND_FAR = 62; // and how far out its card rides before it goes. Past HAND_NEAR it gives way to any nearer
const RUSH = 90; // degrees a second: flung round faster than this, nothing new opens until it slows
const HOLD = 8000; // ms a card is sure of when other places are waiting: a clip, or three pictures
const TURN = 2800; // ms each overlapping card spends in front before the next comes forward
const FLIP = 2400; // ms each picture shows on a card before the next fades in
const CLIP_WAIT = 4000; // ms a clip has to start playing before its still has had its turn
const CLIP_MAX = 8000; // ms a clip plays before the next picture: the light ones run about six seconds
const LOOK = 1500; // ms a picture has to be up to have had its turn; cut shorter, it goes first next time
const FADE = 1000; // ms, a little over the fades in map.astro

const km = (a: [number, number], b: [number, number]) => {
  const r = Math.PI / 180;
  const h = Math.sin(((b[1] - a[1]) * r) / 2) ** 2 + Math.cos(a[1] * r) * Math.cos(b[1] * r) * Math.sin(((b[0] - a[0]) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
};

function shuffled<T>(list: T[], rand: () => number): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Posts within 60 km of each other count as one place, with its pictures in the order they take their turns. */
export function placesOf<P extends CameoPhoto>(photos: P[], rand: () => number = Math.random): Place<P>[] {
  const near: { at: [number, number]; posts: P[] }[] = [];
  for (const p of photos) {
    const g = near.find((x) => km(x.at, [p.lng, p.lat]) < 60);
    if (g) g.posts.push(p); else near.push({ at: [p.lng, p.lat], posts: [p] });
  }
  return near.flatMap(({ at, posts }) => {
    // One from each post, then the next of each that has one, and so on. An album starts from any
    // of its pictures, or its last ones would only be for people who stay; a chosen one, from its cover.
    const dealt = (from: P[]): Shot<P>[] => {
      const decks = shuffled(from, rand).map((post) => {
        const deck = post.media.flatMap((m) => {
          const still = m.thumb ?? (m.video ? m.poster : m.src);
          return still ? [{ post, media: m, still, ...(m.video && m.clip ? { clip: m.clip } : {}) } as Shot<P>] : [];
        });
        const cut = post.pin ? 0 : Math.floor(rand() * deck.length);
        return [...deck.slice(cut), ...deck.slice(0, cut)];
      });
      return Array.from({ length: Math.max(0, ...decks.map((d) => d.length)) }, (_, i) => decks.flatMap((d) => d[i] ?? [])).flat();
    };
    const chosen = dealt(posts.filter((p) => p.pin));
    const shots = [...chosen, ...dealt(posts.filter((p) => !p.pin))];
    return shots.length ? [{ lng: at[0], lat: at[1], posts, shots, pinned: chosen.length > 0, given: 0, luck: rand() }] : [];
  });
}

/** The next picture of a place to have its turn. */
export function nextShot<P>(place: Place<P>): Shot<P> {
  return place.shots[place.given++ % place.shots.length];
}

/** The picture a card opens with: a chosen one if there is one, else whoever is next. */
export function openingShot<P extends CameoPhoto>(place: Place<P>): Shot<P> {
  const next = place.shots[place.given % place.shots.length];
  // Out of turn, so it isn't counted as one.
  return place.pinned && !next.post.pin ? place.shots[0] : nextShot(place);
}

/** -180..180, the way round the globe from the centre line to here. */
const offsetFrom = (centre: number, lng: number) => ((((lng - centre) % 360) + 540) % 360) - 180;
/** Degrees across the globe between two points. */
export const arc = (a: { lng: number; lat: number }, b: { lng: number; lat: number }) => km([a.lng, a.lat], [b.lng, b.lat]) / 111.195;
/** How much of what it has a place has shown: 1 is everything, once. */
const share = (p: { given: number; shots: unknown[] }) => p.given / p.shots.length;

/** What only the page can say about a globe being turned by hand. */
export interface Hand<P> {
  /** Whether a place is on the screen; `inside` it by enough to open a card there. */
  seen: (p: Place<P>, inside: boolean) => boolean;
  pointedAt: (p: Place<P>) => boolean;
  /** Going round too fast for a new card to be looked at. */
  rush: boolean;
}

/** Which places have a card, moment by moment. No page in it: `startCameos` draws what it says. */
export function rota<P>(places: Place<P>[]) {
  // Each card keeps the band it opened with, so a neighbour leaving doesn't cut it short.
  const up = new Map<Place<P>, { span: number; since: number }>();
  // Chosen ones that have made way this time round: like any other place until they have gone by.
  const had = new Set<Place<P>>();
  const owed = (p: Place<P>) => p.pinned && !had.has(p);
  const step = (
    now: number, centre: { lng: number; lat: number }, max: number, held: (p: Place<P>) => boolean = () => false, hand?: Hand<P>,
  ): { open: Place<P>[]; close: Place<P>[] } => {
    const open: Place<P>[] = [];
    const close: Place<P>[] = [];
    const away = new Map(hand ? places.map((p) => [p, arc(centre, p)]) : []);
    // Neighbours widen the band, so a crowd of places each stays up longer.
    const near = places.filter((p) => (hand
      ? away.get(p)! < HAND_NEAR && hand.seen(p, true)
      : Math.abs(offsetFrom(centre.lng, p.lng)) < MAX_SPAN && Math.abs(p.lat - centre.lat) < 62));
    const span = Math.min(MAX_SPAN, BASE_SPAN + WIDEN * Math.max(0, near.length - 1));
    const drop = (p: Place<P>) => { up.delete(p); close.push(p); };
    const add = (p: Place<P>) => { up.set(p, { span, since: now }); open.push(p); };
    for (const [p, u] of [...up]) {
      if (hand ? away.get(p)! > HAND_FAR || !hand.seen(p, false) : Math.abs(offsetFrom(centre.lng, p.lng)) > Math.max(span, u.span) + LINGER) drop(p);
    }
    for (const p of [...had]) if (hand ? away.get(p)! > HAND_FAR : Math.abs(offsetFrom(centre.lng, p.lng)) > MAX_SPAN + LINGER) had.delete(p);
    if (hand?.rush) return { open, close };
    // Places come in from the east as the globe turns. One already past the middle would
    // only flash up before it leaves, so it waits for the next time round.
    const waiting = near
      .filter((p) => {
        const d = offsetFrom(centre.lng, p.lng);
        return !up.has(p) && !close.includes(p) && (hand || (d < span && d > -LINGER));
      })
      .sort((a, b) => Number(owed(b)) - Number(owed(a)) || share(a) - share(b)
        || (hand ? away.get(a)! - away.get(b)! : a.luck - b.luck));
    /** Ridden so far from the middle, by hand, that it gives way to a nearer place at once. */
    const leaving = (q: Place<P>) => !!hand && away.get(q)! > HAND_NEAR;
    for (const p of waiting) {
      if (up.size < max) { add(p); continue; }
      // Full: the card that has had the largest share makes way, once it has had its time. A chosen one
      // still owed its card doesn't wait for that, unless it is another chosen one it would put out.
      const [out] = [...up].filter(([q, u]) => (leaving(q) ? !hand!.pointedAt(q) : !held(q)
        && ((owed(p) && !owed(q)) || (now - u.since >= HOLD && (owed(p) || share(q) > share(p))))))
        .sort(([a], [b]) => Number(leaving(b)) - Number(leaving(a)) || Number(owed(a)) - Number(owed(b)) || share(b) - share(a));
      if (!out) break;
      if (owed(out[0])) had.add(out[0]);
      drop(out[0]);
      add(p);
    }
    return { open, close };
  };
  return { up, step };
}

type Touch = Pick<PointerEvent, 'clientX' | 'clientY' | 'timeStamp' | 'isPrimary'>;
/**
 * A finger that came and went in much the same spot, by itself and without lingering. `pinched` is when a
 * second finger last came down: resting one on a card while the other zooms is no tap.
 */
export const isTap = (down: Touch, up: Touch, pinched: number) => down.isPrimary
  && Math.hypot(up.clientX - down.clientX, up.clientY - down.clientY) < 10
  && up.timeStamp - down.timeStamp < 500 && pinched < down.timeStamp;

export function startCameos<P extends CameoPhoto>(
  map: MLMap,
  ml: { Marker: typeof Marker },
  photos: P[],
  opts: {
    /** What is turning it: itself, someone's hand (or where they left it), or null for no cards just now. */
    by: () => 'itself' | 'hand' | null;
    open: (posts: P[], at: [number, number], first: Shot<P>['media']) => void;
  },
) {
  const places = placesOf(photos);
  const turns = rota(places);
  interface Card {
    marker: Marker; el: HTMLElement; shot: Shot<P>;
    /** The one being fetched to follow it. */
    next?: Shot<P>;
    /** When the picture on the card has had its time. */
    until: number;
    /** When it came up, while its turn could still be cut short; 0 before it can be seen. */
    due?: number;
  }
  const shown = new Map<Place<P>, Card>();
  /** When a second finger last came down on the map. */
  let pinched = -1;
  map.getContainer().addEventListener('touchstart', (e) => { if (e.touches.length > 1) pinched = e.timeStamp; }, { capture: true, passive: true });
  // A reader who has asked their browser to go easy on data gets the stills.
  const light = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData === true;
  let last = 0;
  /** Where the middle was, last time it was looked at. */
  let was: { lng: number; lat: number } | null = null;

  /** Takes a picture off its card. A clip is emptied too: phones only have so many players to go round. */
  const discard = (x: Element) => {
    if (x instanceof HTMLVideoElement) { x.pause(); x.removeAttribute('src'); x.load(); }
    x.remove();
  };
  const close = (p: Place<P>) => {
    const s = shown.get(p);
    if (!s) return;
    shown.delete(p);
    if (s.due !== undefined && (!s.due || performance.now() - s.due < LOOK)) p.given--;
    s.el.classList.remove('is-in');
    s.el.classList.add('is-out');
    // Gone once the fade out (map.astro, .cameo.is-out) has run.
    setTimeout(() => { s.el.querySelectorAll('video').forEach(discard); s.marker.remove(); }, FADE);
  };
  const clear = () => { turns.up.clear(); for (const p of [...shown.keys()]) close(p); };

  /** Above the place, or failing that below, left or right of it, clear of the cards already up. */
  const beside = (g: Place<P>, w: number, h: number, whole: boolean) => {
    const p = map.project([g.lng, g.lat]);
    const taken = [...shown.values()].map(({ el }) => el.getBoundingClientRect());
    const box = map.getCanvas().getBoundingClientRect();
    const gap = 16;
    const options: { side: string; off: [number, number] }[] = [
      { side: 'above', off: [0, -(h / 2 + gap)] }, { side: 'below', off: [0, h / 2 + gap] },
      { side: 'right', off: [w / 2 + gap, 0] }, { side: 'left', off: [-(w / 2 + gap), 0] },
    ];
    const clearOf = (o: { off: [number, number] }) => {
      const x = box.left + p.x + o.off[0] - w / 2;
      const y = box.top + p.y + o.off[1] - h / 2;
      return taken.every((r) => x + w < r.left || x > r.right || y + h < r.top || y > r.bottom);
    };
    // Turned by hand it can be close in, with places near the edge of the screen: then a card is kept whole.
    const inside = (o: { off: [number, number] }) => Math.abs(p.x + o.off[0] - box.width / 2) + w / 2 <= box.width / 2
      && Math.abs(p.y + o.off[1] - box.height / 2) + h / 2 <= box.height / 2;
    return (whole && options.find((o) => clearOf(o) && inside(o))) || (options.find(clearOf) ?? options[0]);
  };

  /** The picture on the card, what it is called and what pressing it opens change together. */
  const name = (s: Card) => {
    s.el.setAttribute('aria-label', `${s.shot.clip ? 'Video' : 'Photo'} from ${s.shot.post.place}`);
    s.el.querySelector('b')!.textContent = s.shot.post.place;
  };

  /** Starts the time of the picture now on the card. A video has the length of its clip. */
  const begin = (s: Card) => {
    const now = performance.now();
    if (s.due !== undefined) s.due = now;
    const { clip } = s.shot;
    s.until = now + (clip && !light ? CLIP_WAIT : FLIP);
    if (!clip || light) return;
    const video = document.createElement('video');
    video.muted = true; // iOS goes by the property
    video.loop = true; // for a card with nothing else to show, or one waiting behind another
    video.playsInline = true;
    video.disablePictureInPicture = true;
    video.tabIndex = -1;
    video.setAttribute('aria-hidden', 'true');
    video.src = clip;
    // The still is under it until it moves, and stays if it never does (a phone saving power may refuse).
    video.addEventListener('playing', () => {
      if (!video.isConnected) return;
      video.classList.add('is-shown');
      s.until = performance.now() + Math.min(CLIP_MAX, (video.duration || 6) * 1000);
    }, { once: true });
    s.el.querySelector('.cameo__pic')!.append(video);
    video.play().catch(() => {});
  };

  /** Fades the place's next picture in over the current one, once it can be drawn. */
  const turn = (p: Place<P>, s: Card) => {
    const shot = nextShot(p);
    s.next = shot;
    s.due = 0;
    s.until = performance.now() + CLIP_WAIT; // long enough to fetch it, or on to the one after
    const current = () => shown.get(p) === s && s.next === shot;
    const img = new Image();
    img.alt = '';
    img.decoding = 'async';
    img.src = shot.still;
    img.decode().then(() => {
      if (!current()) return;
      const frame = s.el.querySelector('.cameo__pic')!;
      const old = [...frame.children];
      frame.append(img);
      requestAnimationFrame(() => requestAnimationFrame(() => img.classList.add('is-shown')));
      setTimeout(() => old.forEach(discard), FADE);
      s.shot = shot;
      name(s);
      begin(s);
    }, () => { if (current()) { s.due = undefined; s.until = performance.now() + FLIP; } });
  };

  const openCard = (p: Place<P>, byHand: boolean) => {
    const narrow = map.getContainer().clientWidth < 700;
    const w = narrow ? 73 : 92;
    // A 16:10 picture over the place's name.
    const h = Math.round(w * 0.625) + (narrow ? 22 : 26); // up to two lines of name
    const before = p.given;
    const shot = openingShot(p);
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'cameo';
    el.style.width = `${w}px`;
    el.innerHTML = `<span class="cameo__pic"><img class="is-shown" src="${esc(shot.still)}" alt="" decoding="async" /></span><span class="cameo__text"><b></b></span>`;
    const pos = beside(p, w, h, byHand);
    el.classList.add(`cameo--${pos.side}`);
    // MapLibre sets the marker element's own position and opacity, so the fade runs on the card inside it.
    const pin = document.createElement('div');
    pin.className = 'cameo-pin';
    pin.append(el);
    const marker = new ml.Marker({ element: pin, offset: pos.off }).setLngLat([p.lng, p.lat]).addTo(map);
    // A chosen picture opens out of turn, so there is none to give back.
    const s: Card = { marker, el, shot, until: Infinity, due: p.given > before ? 0 : undefined };
    shown.set(p, s);
    name(s);
    let pressed = false;
    const press = () => {
      // Once only, and good for a card on its way out too: it is still there to be pressed.
      if (pressed) return;
      pressed = true;
      // What the card is showing comes up first, then the rest of its post, then the rest of the place.
      const { post, media } = s.shot;
      clear();
      opts.open([post, ...p.posts.filter((x) => x !== post)], [post.lng, post.lat], media);
    };
    // Taken hold of by a card, the globe turns all the same, and the map sees to it that no click follows.
    el.addEventListener('click', (e) => { e.stopPropagation(); press(); });
    // It calls the least wobble of a finger a drag, though, and a tap that wobbled is still a tap. Its click may
    // come yet, after the card has gone: it would land on the map behind and shut what the tap has just opened.
    let down: PointerEvent | null = null;
    el.addEventListener('pointerdown', (e) => { down = e; });
    el.addEventListener('pointerup', (e) => {
      if (e.pointerType === 'touch' && down && isTap(down, e, pinched)) {
        const box = map.getContainer();
        const late = (c: Event) => { c.stopPropagation(); c.preventDefault(); };
        box.addEventListener('click', late, { capture: true, once: true });
        setTimeout(() => box.removeEventListener('click', late, true), 600);
        setTimeout(press, 60);
      }
      down = null;
    });
    // Fade in once the picture is ready to draw, so it never pops in after the card.
    const img = el.querySelector('img')!;
    let shownYet = false;
    const show = () => {
      if (shownYet || shown.get(p) !== s) return;
      shownYet = true;
      requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('is-in')));
      begin(s);
    };
    img.decode().then(show, show);
    setTimeout(show, 1500);
  };

  const tick = () => {
    const now = performance.now();
    const since = now - last;
    if (since < 150) return;
    last = now;
    const by = opts.by();
    if (!by) { clear(); was = null; return; }
    const byHand = by === 'hand';
    const el = map.getContainer();
    // Under a hand it goes by sooner, so a card is quicker to come up (map.astro).
    el.classList.toggle('is-hand', byHand);
    const max = el.clientWidth < 700 ? 2 : 4;
    const centre = map.getCenter();
    const speed = was ? (arc(was, centre) * 1000) / since : 0;
    was = { lng: centre.lng, lat: centre.lat };
    const pointedAt = (p: Place<P>) => !!shown.get(p)?.el.matches(':hover, :focus-visible');
    // A card makes way only between pictures, and never while it is being pointed at.
    const held = (p: Place<P>) => now < (shown.get(p)?.until ?? 0) || pointedAt(p);
    const { open, close: gone } = turns.step(now, centre, max, held, byHand ? {
      seen: (p, inside) => {
        const at = map.project([p.lng, p.lat]);
        const m = inside ? 30 : 0;
        return at.x >= m && at.y >= m && at.x <= el.clientWidth - m && at.y <= el.clientHeight - m;
      },
      pointedAt,
      rush: speed > RUSH,
    } : undefined);
    gone.forEach(close);
    open.forEach((p) => openCard(p, byHand));
    takeTurns(now);
    // Behind another card is no way to be seen: a card there waits to come forward.
    for (const [p, s] of shown) if (now >= s.until && p.shots.length > 1 && !s.el.classList.contains('is-back')) turn(p, s);
  };

  /**
   * Cards drift into each other as the globe turns and leans. Where they overlap, each
   * comes to the front in turn, the others stepping back and dimming, so all get seen.
   */
  const takeTurns = (now: number) => {
    const live = [...shown.entries()].filter(([, s]) => !s.el.classList.contains('is-out'));
    const rects = live.map(([, s]) => s.el.getBoundingClientRect());
    const touch = (a: DOMRect, b: DOMRect) =>
      a.left < b.right - 4 && b.left < a.right - 4 && a.top < b.bottom - 4 && b.top < a.bottom - 4;
    // Bunch cards that overlap, directly or through a neighbour.
    const bunch = live.map((_, i) => i);
    const root = (i: number): number => (bunch[i] === i ? i : (bunch[i] = root(bunch[i])));
    for (let i = 0; i < live.length; i++) {
      for (let j = i + 1; j < live.length; j++) if (touch(rects[i], rects[j])) bunch[root(i)] = root(j);
    }
    const members = new Map<number, number[]>();
    live.forEach((_, i) => members.set(root(i), [...(members.get(root(i)) ?? []), i]));
    for (const idx of members.values()) {
      // A steady order, so the turns go round rather than jumping about.
      idx.sort((a, b) => places.indexOf(live[a][0]) - places.indexOf(live[b][0]));
      const front = idx.length > 1 ? idx[Math.floor(now / TURN) % idx.length] : idx[0];
      for (const i of idx) {
        const { el } = live[i][1];
        const back = i !== front;
        el.classList.toggle('is-back', back);
        el.parentElement!.style.zIndex = back ? '1' : '2';
      }
    }
  };

  map.on('move', tick);
  // Let go of, it moves no more, but the places in view still take their turns. And if cards stop being
  // wanted while it is still, as when the photos are switched off, nothing else would put them away.
  setInterval(() => {
    if (map.isMoving()) return;
    const by = opts.by();
    if (by === 'hand' || (!by && shown.size)) tick();
  }, 200);
  return { clear };
}
