/**
 * A photograph already on the site, found again by its address, with what the
 * place it was published says about it. For pages that gather photos from all
 * over (/fauna-and-flora/, /diving/).
 *
 * Pure: the posts and entries are handed in. A photo whose post or entry has
 * been taken down, or that was taken out of its entry, comes back null, so it
 * disappears from those pages too instead of staying up or breaking the build.
 */
export interface PostLike {
  id: string;
  date: string;
  /** Said instead of the date when only the days around it are known ("5–6 Jan 2026"). */
  dateLabel?: string;
  caption: string;
  trip?: string;
  media: { src: string; thumb: string; poster?: string; clip?: string; video?: boolean }[];
}
/** A published entry, by trip/slug. */
export interface EntryLike { date: string; title: string; body: string }

export interface SitePhoto {
  /** What opens when it is clicked: the photo itself, or a video's file. */
  href: string;
  /** The small picture, before src/lib/covers.ts has its say. */
  thumb: string;
  /** Set for a video: its still, at full size. */
  poster?: string;
  /** A video's few silent seconds, where it has them. */
  clip?: string;
  /** When it was taken, ISO. */
  date: string;
  /** Said instead, when only the days around it are known. */
  dateLabel?: string;
  year: string;
  /** His caption, where it is about this one picture: a post of ten has one caption for them all. */
  caption: string;
  /** Where it was first published, if that is a page here. */
  from: { href: string; title: string } | null;
}

export function sitePhotos(posts: PostLike[], entries: Map<string, EntryLike>, tripTitles: Map<string, string>) {
  const bySrc = new Map<string, { post: PostLike; media: PostLike['media'][number] }>();
  for (const post of posts) for (const media of post.media) bySrc.set(media.src, { post, media });

  return (src: string): SitePhoto | null => {
    const ig = bySrc.get(src);
    if (ig) {
      const { post, media } = ig;
      const title = post.trip ? tripTitles.get(post.trip) : undefined;
      return {
        href: src,
        thumb: media.thumb,
        ...(media.video ? { poster: media.poster ?? media.thumb } : {}),
        ...(media.video && media.clip ? { clip: media.clip } : {}),
        date: post.date,
        ...(post.dateLabel ? { dateLabel: post.dateLabel } : {}),
        year: post.date.slice(0, 4),
        caption: post.media.length === 1 ? post.caption : '',
        from: title ? { href: `/${post.trip}/`, title } : null,
      };
    }
    const id = src.match(/^\/photos\/([^/]+\/[^/]+)\/[^/]+$/)?.[1];
    const entry = id ? entries.get(id) : undefined;
    if (!id || !entry || !entry.body.includes(src)) return null;
    return {
      href: src, thumb: src, date: entry.date, year: entry.date.slice(0, 4),
      caption: '', from: { href: `/${id}/`, title: entry.title },
    };
  };
}
