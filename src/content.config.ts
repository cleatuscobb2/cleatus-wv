import { defineCollection, reference, z } from 'astro:content';
import { file, glob } from 'astro/loaders';
import { TAGS, METERS, type Meter } from './data/tags.ts';
import { VIA_MAX, WAYS } from './data/ways.ts';
import { reelsLoader } from './lib/reel.ts';

const tag = z.enum(TAGS);

const trips = defineCollection({
  loader: glob({ pattern: '**/*.mdx', base: './src/content/trips' }),
  schema: z.object({
    title: z.string(),
    shortTitle: z.string(),
    year: z.number(),
    dateStart: z.date(),
    dateEnd: z.date(),
    countries: z.array(z.string()),
    regions: z.array(z.string()).default([]),
    summary: z.string(),
    /** Path under /photos/. Null on the two trips with no photographs at all. */
    hero: z.string().nullable().default(null),
    stats: z.object({
      days: z.number(),
      /** As of gen-trips' last run — goes stale as entries are added. Display entryCounts() instead. */
      entries: z.number(),
      trekMiles: z.number().optional(),
      maxElevationFt: z.number().optional(),
      countriesCount: z.number(),
    }),
    gpx: z.string().optional(),
    /** The trip the home page used to start with. Nothing shows it since December 2026. */
    featured: z.boolean().default(false),
    startHere: z.string().optional(),
    /** Set where a summary is still auto-derived and wants a human rewrite. */
    summaryNeedsReview: z.boolean().default(false),
    /** Chosen in /admin/trips for the trip's next reel. They wait here until a reel is saved, which then holds its own. */
    reelPhotos: z.array(z.string()).optional(),
    /** A person has edited this trip (via /admin/trips); gen-trips keeps their edits. */
    handEdited: z.boolean().default(false),
  }),
});

const entries = defineCollection({
  loader: glob({ pattern: '**/*.mdx', base: './src/content/entries' }),
  schema: z.object({
    title: z.string(),
    trip: reference('trips'),
    day: z.number().nullable().default(null),
    date: z.date(),
    authors: z.array(z.enum(['andy', 'beth'])),
    location: z
      .object({
        name: z.string(),
        lat: z.number().optional(),
        lng: z.number().optional(),
        elevationFt: z.number().optional(),
      })
      .optional(),
    /**
     * The way here from the previous place, where a straight line would lie: the
     * off-road drive from Skardu to Askole. [lng, lat] pairs, drawn on the trip's
     * journey map. Its own line, so the admin's location editor leaves it alone.
     */
    pathIn: z
      .object({
        label: z.string().optional(),
        coords: z.array(z.tuple([z.number(), z.number()])).min(1),
      })
      .optional(),
    /** How they got here from the last place (src/data/ways.ts): draws that leg's line on the trip's map. */
    arrivedBy: z.enum(WAYS).optional(),
    /** The stops on the way, in order: a layover, a change. Each is a leg of its own on the map; `arrivedBy` is the last one. */
    via: z.array(z.object({ name: z.string(), lat: z.number(), lng: z.number(), by: z.enum(WAYS).optional() })).max(VIA_MAX).optional(),
    leg: z
      .object({
        from: z.string().nullable(),
        to: z.string().nullable(),
        distanceMi: z.number().nullable(),
        cumulativeMi: z.number().nullable(),
        elevationHighFt: z.number().nullable(),
        elevationLowFt: z.number().nullable(),
        /** The original italic line, kept so the parse stays auditable. */
        sourceLine: z.string().optional(),
      })
      .optional(),
    tags: z.array(tag).default([]),
    people: z.array(reference('people')).default([]),
    bethCried: z.boolean().default(false),
    /** How it felt, 0–3 each (src/data/tags.ts METERS). Unset means not rated. */
    meters: z
      .object(Object.fromEntries(METERS.map((m) => [m, z.number().int().min(0).max(3).optional()])) as Record<Meter, z.ZodOptional<z.ZodNumber>>)
      .default({}),
    draft: z.boolean().default(false),
    // Provenance, written by scripts/convert.ts. Not for hand editing.
    sourceUrl: z.string().optional(),
    sourceId: z.string().optional(),
  }),
});

const people = defineCollection({
  loader: glob({ pattern: '**/*.mdx', base: './src/content/people' }),
  schema: z.object({
    name: z.string(),
    role: z.string(),
    trips: z.array(reference('trips')).default([]),
    note: z.string().optional(),
  }),
});

const retrospectives = defineCollection({
  loader: glob({ pattern: '**/*.mdx', base: './src/content/retrospectives' }),
  schema: z.object({
    trip: reference('trips'),
    author: z.enum(['andy', 'beth']),
    writtenAt: z.date(),
    title: z.string(),
  }),
});

/**
 * Readers' comments, one JSON file each at comments/<trip>/<entry>/<id>.json.
 * Committed only once approved in /admin/comments (ADMIN-PLAN.md §7b), so they
 * live beside the writing and survive any platform — the old site's 176 died
 * with its hosting. JSON rather than Markdown: a stranger's words are kept and
 * shown exactly as plain text, and nothing in them is ever rendered as HTML.
 */
const comments = defineCollection({
  loader: glob({ pattern: '**/*.json', base: './src/content/comments' }),
  schema: z.object({
    /** `trip/entry-slug` */
    entry: z.string(),
    /** The comment this one answers: its file's name, without the ending. */
    replyTo: z.string().optional(),
    name: z.string(),
    /** One of the two of you, written while signed in. A name anyone types never sets it. */
    by: z.enum(['andy', 'beth']).optional(),
    date: z.coerce.date(),
    body: z.string(),
    /** Recovered from the old Squarespace site. */
    archival: z.boolean().default(false),
    /** From a reader the two of you trust: shows the patch beside their name (src/components/ReaderBadge.astro). */
    badge: z.boolean().default(false),
  }),
});

/**
 * Cities and places they've been that no entry is pinned to — added in
 * /admin/places, one array in one file. The globe merges these with every
 * entry's place (src/lib/places.ts).
 */
const places = defineCollection({
  loader: file('src/content/places/visited.json'),
  schema: z.object({
    name: z.string().min(1).max(80),
    country: z.string().regex(/^[A-Z]{2}$/),
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
    when: z.string().regex(/^\d{4}(-(0[1-9]|1[0-2]))?$/).optional(),
    note: z.string().max(140).optional(),
    /** They dived here: a dive marker on the map instead of one mid-country. */
    dived: z.boolean().optional(),
  }),
});

/**
 * Instagram posts someone has ticked for the site (npm run ig -- review). The
 * rest of the archive, and the home locations, stay out of this public repo.
 */
const instagram = defineCollection({
  loader: file('src/content/instagram/posts.json'),
  schema: z.object({
    author: z.string(),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    caption: z.string(),
    lat: z.number().min(-90).max(90).optional(),
    lng: z.number().min(-180).max(180).optional(),
    place: z.string().optional(),
    country: z.string().optional(),
    trip: z.string().optional(),
    /** The entry of that trip it belongs with: shown there, not in the trip's own list. */
    entry: z.string().optional(),
    /** An emoji that marks it on the globe in place of the camera, for a moment worth flagging. */
    icon: z.string().optional(),
    /** Chosen to pop up by itself every time the globe on /map/ comes round, as `onGlobe` does on a picture. */
    onGlobe: z.boolean().optional(),
    /** Shown instead of the date when only the season is known ("Winter 2025–26"). */
    dateLabel: z.string().optional(),
    media: z.array(z.object({
      src: z.string(),
      thumb: z.string(),
      poster: z.string().optional(),
      w: z.number(),
      h: z.number(),
      video: z.boolean().optional(),
      /** A video's light, silent clip, which the map plays (scripts/instagram-clips.ts). */
      clip: z.string().optional(),
    })).min(1),
  }),
});

/**
 * Pictures: one photograph (or a few) with a story, tags, an optional place and
 * an optional trip. One MDX file each, written whole by /admin/pictures
 * (src/admin/picture.ts). Updates are dated notes added later.
 */
const pictures = defineCollection({
  loader: glob({ pattern: '*.mdx', base: './src/content/pictures' }),
  schema: z.object({
    title: z.string(),
    date: z.date(),
    authors: z.array(z.enum(['andy', 'beth'])).min(1),
    tags: z.array(tag).default([]),
    location: z
      .object({
        name: z.string(),
        lat: z.number().optional(),
        lng: z.number().optional(),
        elevationFt: z.number().optional(),
      })
      .optional(),
    trip: reference('trips').optional(),
    /** Chosen to pop up by itself as the globe on /map/ turns, ahead of the rest of its place. */
    onGlobe: z.boolean().default(false),
    photos: z.array(z.object({
      src: z.string(),
      w: z.number(),
      h: z.number(),
      caption: z.string().default(''),
      /** Set when the item is a video: `src` above is then its still. PictureVideo in src/admin/video-rules.ts. */
      video: z.object({
        src: z.string(),
        clip: z.string(),
        secs: z.number(),
        bytes: z.number(),
        parts: z.number(),
        sound: z.boolean(),
      }).optional(),
    })).min(1),
    updates: z.array(z.object({
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      text: z.string(),
    })).default([]),
    draft: z.boolean().default(false),
  }),
});

/** One finished cut of a trip's reel. */
const cut = z.object({ src: z.string(), still: z.string() });

/**
 * A trip's reel (src/admin/reel.ts), one file for each trip that has one. Only what the page needs
 * is asked for here: its two cuts, which photos are in it, so that one hidden since can be told, and
 * how each comes in, since the page says when AI made any of that.
 * The rest of the plan is the editor's, and was checked when it was saved.
 */
const reels = defineCollection({
  loader: reelsLoader(),
  schema: z.object({ tall: cut, wide: cut, shots: z.array(z.object({ src: z.string(), join: z.string().optional() })) }),
});

export const collections = { trips, entries, people, retrospectives, comments, places, instagram, pictures, reels };
