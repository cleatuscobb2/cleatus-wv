/**
 * Blog photos (<Photo />, <PhotoPair />, <PhotoStrip />) and the small pictures of
 * <ZoomTile /> open in the photo viewer, stepping through every photo on the page in
 * order. Each is a real link to the file, so with no JavaScript, or on ctrl-click, it
 * still opens by itself. (The Flora & Fauna cards open theirs themselves.)
 *
 * A tile says its own caption (data-caption, data-meta), and one with data-poster is a
 * video: the link is then the video file, and the poster its still.
 */
import { openLightbox, plainClick, type Slide } from './lightbox.ts';

const slide = (a: HTMLAnchorElement): Slide => ({
  src: a.dataset.poster ?? a.href,
  alt: a.querySelector('img')?.alt ?? '',
  caption: a.dataset.caption ?? a.closest('figure')?.querySelector('figcaption')?.textContent?.trim() ?? '',
  meta: a.dataset.meta,
  ...(a.dataset.poster ? { video: a.href } : {}),
});

document.addEventListener('click', (e) => {
  const a = (e.target as Element).closest?.<HTMLAnchorElement>('a[data-zoom]');
  if (!a || !plainClick(e)) return;
  e.preventDefault();
  const all = [...document.querySelectorAll<HTMLAnchorElement>('a[data-zoom]')];
  openLightbox(all.map(slide), all.indexOf(a));
});
