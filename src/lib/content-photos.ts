import { getCollection } from 'astro:content';
import { tripIdOf, entrySlug } from './entries.ts';
import { sitePhotos } from './site-photo.ts';

/** sitePhotos() over what is published: every Instagram post and every entry that isn't a draft. */
export async function photoFinder() {
  const [posts, entries, trips] = await Promise.all([
    getCollection('instagram'),
    getCollection('entries', ({ data }) => !data.draft),
    getCollection('trips'),
  ]);
  return sitePhotos(
    posts.map((p) => ({ id: p.id, date: p.data.date, dateLabel: p.data.dateLabel, caption: p.data.caption, trip: p.data.trip, media: p.data.media })),
    new Map(entries.map((e) => [`${tripIdOf(e)}/${entrySlug(e)}`, {
      date: e.data.date.toISOString().slice(0, 10), title: e.data.title, body: e.body ?? '',
    }])),
    new Map(trips.map((t) => [t.id, t.data.shortTitle])),
  );
}
