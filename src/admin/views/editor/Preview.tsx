/**
 * The preview pane: how the page will look on the site.
 *
 * This is the one file in the admin's views that puts HTML on the page (it is named for it in
 * ../../ui/api.test.ts). The HTML is the site's own rendering of the text, made on the server
 * by `renderPreview` (../../mdx.ts): the first one arrives as a prop, each later one from
 * /api/admin/preview. The first is drawn with the page, so it can be read before the script
 * arrives; React is given that same text on every render and so never writes it again. Each
 * later one goes into the same element through a ref and `innerHTML`. Nothing else is ever
 * written either way, here or anywhere.
 *
 * It is also the one light surface in the admin, on purpose (DESIGN.md §8): it keeps the public
 * site's snow ground, ink text and reading type so the preview looks like the page it previews.
 *
 *   const pane = useRef<PreviewHandle>(null);
 *   <Preview ref={pane} html={firstHtml} title={title || 'Untitled'} label="How the page will look (scrollable)" />
 *   pane.current?.show(html);   pane.current?.stale(true);   pane.current?.title('New title');
 */
import { useImperativeHandle, useRef, useState } from 'react';
import type { Ref } from 'react';

export interface PreviewHandle {
  /** Puts a new preview on the page. The caller then tells the grammar check (`rendered()`). */
  show(html: string): void;
  /** Dims the last preview while the text can't be drawn. */
  stale(on: boolean): void;
  /** Changes the title above the text. */
  title(text: string): void;
  /** Points pictures somewhere else: a photo not saved yet isn't on the server, so it shows the browser's own copy. */
  swapImages(urlFor: (src: string) => string | undefined): void;
  /** The element that holds the HTML, and the one that scrolls it: what the grammar check asks for. */
  content(): HTMLElement | null;
  scroller(): HTMLElement | null;
}

export function Preview({ ref, html, title, label }: {
  ref?: Ref<PreviewHandle>;
  /** The first preview, rendered on the server. */
  html: string;
  /** The title above the text; leave out for none. */
  title?: string;
  /** Names the pane for screen readers: "How the page will look (scrollable)". */
  label: string;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const [heading, setHeading] = useState(title);
  const [stale, setStale] = useState(false);
  // The same object for the life of the pane: React compares it, finds nothing new, and leaves
  // alone whatever `show` has put there since.
  const [first] = useState(() => ({ __html: html }));

  useImperativeHandle(ref, () => ({
    show(next) { if (content.current) content.current.innerHTML = next; },
    stale: setStale,
    title: setHeading,
    swapImages(urlFor) {
      for (const img of content.current?.querySelectorAll('img') ?? []) {
        const url = urlFor(img.getAttribute('src') ?? '');
        if (url) img.src = url;
      }
    },
    content: () => content.current,
    scroller: () => scroller.current,
  }), []);

  return (
    // The grammar check hangs its card inside the scroller, and looks for this class on it.
    <div ref={scroller} className="ed-preview gr-scroller" tabIndex={0} role="region" aria-label={label}>
      {heading !== undefined ? <p className="ed-preview__title">{heading}</p> : null}
      <div
        ref={content} className={stale ? 'prose-entry ed-preview__body is-stale' : 'prose-entry ed-preview__body'}
        dangerouslySetInnerHTML={first} suppressHydrationWarning
      />
    </div>
  );
}
