/**
 * The photographs and videos an entry's text holds: its <Photo> and <Video> lines, read as text.
 * One reader for everything that asks (the editor, the save, the cards, the trip maps), so they
 * agree about what is there. Whether the lines are right is mdx.ts's business, not this file's.
 */
export interface MediaLine {
  kind: 'Photo' | 'Video';
  /** The photograph, or the video's still. */
  src: string;
  caption: string;
  size: string;
  /** Where the line sits in the text. */
  start: number;
  end: number;
}

// Quotes close on their own line, so one left open while typing can't run on into the next line's.
const TAG = /<(Photo|Video)(?=[\s/>])(?:"[^"\n]*"|'[^'\n]*'|[^"'<>])*>/g;
/** One attribute, with the space before it. */
export const ATTR = /\s+([a-zA-Z]+)\s*=\s*("[^"\n]*"|'[^'\n]*')/g;

export function mediaIn(text: string): MediaLine[] {
  return [...text.matchAll(TAG)].map((m) => {
    const said = Object.fromEntries([...m[0].matchAll(ATTR)].map(([, name, value]) => [name, value.slice(1, -1)]));
    return {
      kind: m[1] as MediaLine['kind'], src: said.src ?? '', caption: said.caption ?? '', size: said.size ?? '',
      start: m.index, end: m.index + m[0].length,
    };
  });
}

/** What stands for an entry on a card or a map: its first photograph, or first video's still. */
export const firstStill = (text: string | undefined): string | null => mediaIn(text ?? '').find((m) => m.src)?.src ?? null;
