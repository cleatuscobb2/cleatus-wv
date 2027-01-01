/**
 * A photo (and video) viewer that floats over the page instead of leaving it. A native
 * <dialog>, so it sits above everything (a fullscreen map included), keeps
 * keyboard focus inside, closes on Esc, and hands focus back afterwards.
 *
 * Whatever opens it stays a real link to the photo, so a photo still opens with
 * no JavaScript, and ctrl-click still means a new tab.
 *
 * A slide with `video` plays that file, with its own controls and sound. The file is
 * only fetched while its slide is the one showing, and let go of afterwards.
 *
 * Slides with a `name` (the Flora & Fauna cards) open as a window over the page instead
 * of filling the screen: the picture, and beside it the card's words in full.
 */
import '../styles/lightbox.css';

export interface Slide {
  /** The photo; for a video, its still. */
  src: string;
  alt?: string; caption?: string; meta?: string;
  /** The full video, and the picture shown until it starts. */
  video?: string; poster?: string;
  /** What it is a picture of, its Latin name, and the page it is from. */
  name?: string; latin?: string; from?: { href: string; text: string };
}

let dialog: HTMLDialogElement | null = null;
let slides: Slide[] = [];
let n = 0;

const part = <T extends HTMLElement>(s: string) => dialog!.querySelector<T>(s)!;

/** Stop the video and drop its file: a player with no source stops downloading. */
function letGo() {
  const v = part<HTMLVideoElement>('.lb__video');
  if (!v.hasAttribute('src')) return;
  // Hiding the player would drop the keyboard out of the viewer, arrows and all.
  if (document.activeElement === v) part('.lb__close').focus();
  v.pause();
  v.removeAttribute('src');
  v.removeAttribute('poster');
  v.load();
}

function show() {
  const s = slides[n];
  const img = part<HTMLImageElement>('.lb__img');
  const vid = part<HTMLVideoElement>('.lb__video');
  letGo();
  // Blank first, so a slow photo doesn't sit under the last one's caption.
  img.removeAttribute('src');
  img.alt = s.alt ?? '';
  part('.lb__err').hidden = true;
  img.hidden = Boolean(s.video);
  vid.hidden = !s.video;
  if (s.video) {
    vid.setAttribute('aria-label', s.alt || 'Video');
    vid.poster = s.poster ?? s.src;
    vid.src = s.video;
    // It was asked for, so it starts. A browser that won't start it by itself shows its controls.
    vid.play().catch(() => {});
  } else {
    img.src = s.src;
  }
  for (const [where, words] of [['name', s.name], ['latin', s.latin], ['cap', s.caption], ['meta', s.meta], ['from', s.from?.text]] as const) {
    const el = part(`.lb__${where}`);
    el.textContent = words ?? '';
    el.hidden = !words;
  }
  if (s.from) part<HTMLAnchorElement>('.lb__from').href = s.from.href;
  part('.lb__cap').scrollTop = 0;
  part('.lb__text').scrollTop = 0;
  const many = slides.length > 1;
  part('.lb__count').textContent = many ? `${n + 1} / ${slides.length}` : '';
  const anyVideo = slides.some((x) => x.video);
  // Keeps the round buttons off a player's own controls (lightbox.css).
  dialog!.classList.toggle('lb--video', anyVideo);
  dialog!.classList.toggle('lb--card', Boolean(s.name));
  const what = anyVideo ? '' : ' photo';
  for (const [side, word] of [['prev', 'Previous'], ['next', 'Next']]) {
    const b = part(`.lb__nav--${side}`);
    b.hidden = !many;
    b.setAttribute('aria-label', `${word}${what}`);
  }
  dialog!.setAttribute('aria-label', s.name ?? (s.video ? 'Video viewer' : 'Photo viewer'));
  // Have the next one ready before it's asked for. Of a video, only the still.
  if (many) {
    const next = slides[(n + 1) % slides.length];
    const ahead = next.video ? next.poster ?? next.src : next.src;
    if (ahead) new Image().src = ahead;
  }
}

function step(d: number) {
  if (slides.length < 2) return;
  n = (n + d + slides.length) % slides.length;
  show();
}

function build() {
  const d = document.createElement('dialog');
  d.className = 'lb';
  d.setAttribute('aria-label', 'Photo viewer');
  d.innerHTML = `
    <button type="button" class="lb__close" aria-label="Close" autofocus>×</button>
    <button type="button" class="lb__nav lb__nav--prev" aria-label="Previous photo">‹</button>
    <button type="button" class="lb__nav lb__nav--next" aria-label="Next photo">›</button>
    <figure class="lb__fig">
      <div class="lb__stage">
        <img class="lb__img" alt="" />
        <video class="lb__video" controls playsinline hidden></video>
        <p class="lb__err" hidden>This photo didn't open in this browser.</p>
      </div>
      <figcaption class="lb__text">
        <span class="lb__count" aria-live="polite"></span>
        <h2 class="lb__name display" aria-live="polite"></h2>
        <i class="lb__latin" lang="la"></i>
        <p class="lb__cap"></p>
        <p class="lb__meta"></p>
        <a class="lb__from ui"></a>
      </figcaption>
    </figure>`;
  document.body.append(d);
  dialog = d;

  // A few old photos are iPhone HEIC files, which not every browser can draw.
  const failed = (what: string) => {
    const p = part('.lb__err');
    p.textContent = `This ${what} didn't open in this browser.`;
    p.hidden = false;
  };
  part('.lb__img').addEventListener('error', () => failed('photo'));
  part('.lb__video').addEventListener('error', () => {
    if (!part('.lb__video').hasAttribute('src')) return;
    letGo();
    part('.lb__video').hidden = true;
    failed('video');
  });
  part('.lb__close').addEventListener('click', () => d.close());
  part('.lb__nav--prev').addEventListener('click', () => step(-1));
  part('.lb__nav--next').addEventListener('click', () => step(1));
  // A click anywhere but the photo, its words or a button closes it. As a window, a click outside it does.
  d.addEventListener('click', (e) => {
    const inside = d.classList.contains('lb--card') ? '.lb__fig, button' : '.lb__img, .lb__video, .lb__text, button';
    if (!(e.target as Element).closest(inside)) d.close();
  });
  d.addEventListener('keydown', (e) => {
    // On the player the arrows are its own: they move along the video.
    if ((e.target as Element).closest('.lb__video')) return;
    if (e.key === 'ArrowLeft') step(-1);
    if (e.key === 'ArrowRight') step(1);
  });
  // Swipe between photos. Two fingers are a pinch, and left alone; so is a finger on
  // the video, which may be moving along its timeline.
  let startX: number | null = null;
  d.addEventListener('touchstart', (e) => {
    const onVideo = (e.target as Element).closest('.lb__video');
    startX = e.touches.length === 1 && !onVideo ? e.touches[0].clientX : null;
  }, { passive: true });
  d.addEventListener('touchend', (e) => {
    if (startX == null) return;
    const dx = e.changedTouches[0].clientX - startX;
    startX = null;
    if (Math.abs(dx) > 50) step(dx < 0 ? 1 : -1);
  }, { passive: true });
  // The page behind stays where it was, and stops scrolling, while this is open.
  d.addEventListener('close', () => {
    document.documentElement.classList.remove('lb-open');
    part<HTMLImageElement>('.lb__img').removeAttribute('src');
    letGo();
  });
  return d;
}

/** Opens the viewer on `list[start]`, and gives back its dialog for a caller that wants to know when it closes. */
export function openLightbox(list: Slide[], start = 0): HTMLDialogElement | null {
  if (!list.length) return null;
  const d = dialog ?? build();
  slides = list;
  n = Math.min(Math.max(start, 0), list.length - 1);
  show();
  document.documentElement.classList.add('lb-open');
  if (!d.open) d.showModal();
  return d;
}

/** A plain click, not one asking for a new tab or a download. */
export const plainClick = (e: MouseEvent) => e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;
