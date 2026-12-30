/**
 * "Photo sizes": every photo in the entry's text, and every video by its still, with how large it
 * is on the page, so a size is a tap and not something to type. The text stays the truth: this is
 * read from it, and a choice is written back into that line (`resize`, ../entry-logic.ts).
 */
import { Segmented } from '../../ui/index.ts';
import { PHOTO_SIZES, type PhotoInText, type PhotoSize } from '../entry-logic.ts';

export type ListedPhoto = Pick<PhotoInText, 'kind' | 'src' | 'caption' | 'size'>;

export function PhotoSizes({ photos, urlFor, onSize }: {
  photos: readonly ListedPhoto[];
  /** Where to load a photo from: one not on the site yet shows the browser's own copy. */
  urlFor(src: string): string;
  /** The nth photo (from 0) at a new size. */
  onSize(n: number, size: PhotoSize): void;
}) {
  if (!photos.length) return null;
  return (
    <details className="ee-sizes" open>
      <summary>{photos.some((p) => p.kind === 'Video') ? 'Photo and video sizes' : 'Photo sizes'}</summary>
      <ul>
        {photos.map((p, i) => (
          // By place in the text: the same photo can be there twice.
          <li key={i}>
            <img src={urlFor(p.src)} alt="" loading="lazy" decoding="async" />
            <div>
              <span className="ee-sizes__name">{p.caption || `${p.kind} ${i + 1}`}</span>
              <Segmented
                label={`Size of ${p.kind.toLowerCase()} ${i + 1}${p.caption ? `, ${p.caption}` : ''}`}
                choices={PHOTO_SIZES} value={p.size} onChange={(size) => onSize(i, size)}
              />
            </div>
          </li>
        ))}
      </ul>
    </details>
  );
}
