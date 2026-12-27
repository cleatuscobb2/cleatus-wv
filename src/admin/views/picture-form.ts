/**
 * The picture editor's own rules (/admin/pictures/new and /admin/pictures/<slug>), free of React
 * and of the page: what the boxes hold, what a save sends, what stops one, and the words for
 * each. PictureEditor.tsx draws it; nothing here asks the network for anything.
 *
 * The place and its position are not here: they are the Where block's (./editor/where.ts), whose
 * rules keep home off the map. This file only ever sees the place that block hands over.
 */
import { stemOf } from '../photo-client.ts';
import type { Source } from '../position-client.ts';
import type { PictureVideo, VideoSent } from '../video-rules.ts';

export interface Problem { line: number | null; message: string }
export interface Place { name: string; lat?: number; lng?: number }
export interface LatLng { lat: number; lng: number }

/** What the route hands over about the picture itself. */
export interface PictureData {
  /** Signed in on the live site, where saving is publishing. */
  hosted: boolean;
  isNew: boolean;
  /** Fixed once a picture has been saved; empty on a new one. */
  slug: string;
  /** The file's version when the page was made; the server refuses a save made over a newer one. */
  version: string | null;
  slugPattern: string;
  /** Every web address already used (new pictures only). */
  taken: string[];
  /** Past every photo listed and every photo file on disk. */
  nextNumber: number;
  /** What to say about a component in the text. */
  noComponents: string;
  meta: {
    title: string; date: string; authors: string[]; tags: string[]; location: Place | null; trip: string | null;
    photos: { src: string; w: number; h: number; caption: string; video?: PictureVideo }[];
    updates: { date: string; text: string }[];
    draft: boolean;
    onGlobe?: boolean;
  };
  body: string;
  problems: { story: Problem[]; updates: Problem[][] };
  tripCountries: Record<string, string[]>;
}

export const MAX_PHOTOS = 60;
export const MAX_UPDATES = 50;
export const AUTHORS = [{ id: 'andy', name: 'Andy' }, { id: 'beth', name: 'Beth' }] as const;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const pad = (n: number) => String(n).padStart(2, '0');

/* ---- days ---------------------------------------------------------------------------- */

/** A local day, YYYY-MM-DD, or null for no date (or a camera clock that was never set). */
export function dayOf(ms: number | null, now: number): string | null {
  if (ms == null || !Number.isFinite(ms) || ms > now + 86_400_000) return null;
  const d = new Date(ms);
  if (d.getFullYear() < 1900) return null; // "0000:00:00 00:00:00" reads as 1899
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
/** The browser's own today: a late evening isn't tomorrow. */
export const today = (now: number) => dayOf(now, now)!;

/** A date box shows nothing for a day that doesn't exist, so the form starts from nothing too. */
function asDay(s: string): string {
  if (!DAY.test(s)) return '';
  const [y, m, d] = s.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? s : '';
}
// What a one-line box and a text box hold of a value: the form starts from exactly that.
const inBox = (s: string) => s.replace(/[\r\n]/g, '');
const inArea = (s: string) => s.replace(/\r\n?/g, '\n');

/* ---- the web address ------------------------------------------------------------------- */

export const titleOf = (raw: string) => raw.replace(/\s+/g, ' ').trim();

export const slugify = (s: string) =>
  s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80).replace(/-+$/, '');

/** A web address no picture has, and not the New picture page's own. */
export function uniqueSlug(base: string, taken: readonly string[]): string {
  if (!base) return '';
  const used = new Set([...taken, 'new']);
  let s = base;
  for (let n = 2; used.has(s); n++) s = `${base.slice(0, 80 - String(n).length - 1).replace(/-+$/, '')}-${n}`;
  return s;
}

/** What the web address box keeps of what is typed into it. */
export const cleanSlug = (typed: string) => typed.toLowerCase().replace(/[^a-z0-9-]/g, '');

export const photoPrefix = (slug: string) => `/photos/pictures/${slug}/`;

/* ---- photos ---------------------------------------------------------------------------- */

/** A photo in the list, or a video, which is listed as its still. */
export interface PhotoRow {
  /** For drawing only; never sent. */
  key: number;
  name: string;
  w: number;
  h: number;
  caption: string;
  /** What the list shows: the saved file, or the upload still held by this browser. */
  url: string;
  /** While it is uploaded but not saved yet. */
  token?: string;
  /** Where the camera says it was taken. It only ever lives here, for "Use where this was taken". */
  gps?: LatLng;
  /** Only on a video: how long it is, and whether it had sound that this browser could not keep. */
  video?: { secs: number; soundLost?: boolean };
  /** Only on a video that is not saved yet: the server's receipts for its files, which the save hands back. */
  sent?: VideoSent;
}

/** `7` and `IMG_2041 (1).JPG` as `07-img-2041-1.jpg`. */
export const photoName = (n: number, file: string) => `${pad(n)}-${stemOf(file)}.jpg`;

/** How many of the chosen files there is room for, and what to say when it isn't all of them. */
export function roomFor(chosen: number, listed: number, uploading: number): { take: number; note: string | null } {
  const room = MAX_PHOTOS - listed - uploading;
  if (room <= 0) return { take: 0, note: `A picture holds at most ${MAX_PHOTOS} photos and videos.` };
  if (chosen > room) return { take: room, note: `Only ${room} more fit — a picture holds at most ${MAX_PHOTOS} photos and videos.` };
  return { take: chosen, note: null };
}

export type PhotoAct = 'up' | 'down' | 'remove';

/**
 * Which button of the row now at `index` takes the keyboard after a photo is moved or removed:
 * the same one if it can still be pressed, else Remove.
 */
export function focusAfter(act: PhotoAct, index: number, count: number): PhotoAct {
  if (act === 'up' && index === 0) return 'remove';
  if (act === 'down' && index === count - 1) return 'remove';
  return act;
}

/** The first listed photo whose camera recorded where it was. Used only when the button is pressed. Never a video. */
export const gpsPhoto = (photos: readonly PhotoRow[]) => photos.find((p) => p.gps && !p.video);

/* ---- the form -------------------------------------------------------------------------- */

export interface UpdateRow {
  /** For drawing and for matching a check to its box; never sent. */
  id: number;
  date: string;
  text: string;
  problems: Problem[];
  /** The last check didn't answer: say so where the problems go. The problems themselves stand. */
  failed: boolean;
}

/** Everything the editor holds. The place and its position are kept by the Where block. */
export interface Editor {
  readonly isNew: boolean;
  readonly tagOrder: readonly string[];
  readonly pattern: RegExp;
  title: string;
  slug: string;
  date: string;
  /** In the order the boxes are drawn in, whatever order they were ticked in. */
  authors: string[];
  tags: string[];
  trip: string;
  body: string;
  draft: boolean;
  /** Pops up by itself as the globe on the map turns. */
  onGlobe: boolean;
  photos: PhotoRow[];
  /** The name of every video that is or has been on the list, so one taken off is still known for a video. */
  videos: string[];
  updates: UpdateRow[];
  storyProblems: Problem[];
  storyFailed: boolean;
  /** A photo taken off the list keeps its file, so its number stays used. */
  nextNumber: number;
  nextKey: number;
  nextUpdate: number;
  /** The web address follows the title until someone types one. */
  slugTouched: boolean;
  dateTouched: boolean;
  /** On a new picture the first photo added sets the date: once, and only from its own record. */
  dateFromPhoto: boolean;
  taken: string[];
}

export function start(data: PictureData, tagOrder: readonly string[]): Editor {
  const { meta } = data;
  return {
    isNew: data.isNew,
    tagOrder,
    pattern: new RegExp(data.slugPattern),
    title: inBox(meta.title),
    slug: data.isNew ? '' : data.slug,
    date: asDay(meta.date),
    authors: AUTHORS.map((a) => a.id as string).filter((a) => meta.authors.includes(a)),
    tags: tagOrder.filter((t) => meta.tags.includes(t)),
    // The trip list holds nothing for a trip that is no longer one, and shows "None".
    trip: meta.trip != null && Object.prototype.hasOwnProperty.call(data.tripCountries, meta.trip) ? meta.trip : '',
    body: inArea(data.body),
    draft: meta.draft,
    onGlobe: meta.onGlobe === true,
    videos: meta.photos.filter((p) => p.video).map((p) => p.src.split('/').pop()!),
    photos: meta.photos.map((p, key) => ({
      key, name: p.src.split('/').pop()!, w: p.w, h: p.h, caption: inBox(p.caption), url: p.src, ...(p.video ? { video: { secs: p.video.secs } } : {}) })),
    updates: meta.updates.map((u, i) => ({
      id: i + 1, date: asDay(u.date), text: inArea(u.text), problems: data.problems.updates[i] ?? [], failed: false,
    })),
    storyProblems: data.problems.story,
    storyFailed: false,
    nextNumber: data.nextNumber,
    nextKey: meta.photos.length,
    nextUpdate: meta.updates.length + 1,
    slugTouched: false,
    dateTouched: false,
    dateFromPhoto: data.isNew,
    taken: data.taken,
  };
}

/** The position the file came with, if it has one. */
export const savedPosition = (l: Place | null): LatLng | null => (l?.lat != null && l.lng != null ? { lat: l.lat, lng: l.lng } : null);

/** The place as the Where block gives it before anything is touched: a name, and the position only when the file has both numbers. */
export function placeAtStart(l: Place | null): Place | null {
  const name = inBox(l?.name ?? '').trim();
  return name ? { name, ...(savedPosition(l) ?? {}) } : null;
}

export type Act =
  | { do: 'title'; value: string }
  | { do: 'slug'; value: string }
  | { do: 'date'; value: string }
  /** The browser's own today, put in on a new picture. Not something anyone typed. */
  | { do: 'today'; value: string }
  | { do: 'author'; id: string; on: boolean }
  | { do: 'tag'; id: string; on: boolean }
  | { do: 'trip'; value: string }
  | { do: 'body'; value: string }
  | { do: 'draft'; on: boolean }
  | { do: 'onGlobe'; on: boolean }
  | { do: 'caption'; key: number; value: string }
  | { do: 'move'; from: number; to: number }
  | { do: 'remove'; index: number }
  /** A photograph is uploaded: `file` is the name it was chosen under, `day` the day its own record says it was taken. */
  | { do: 'uploaded'; file: string; w: number; h: number; url: string; token: string; gps?: LatLng; day: string | null }
  /** A video is uploaded: its still's size and token, and the receipts for its files. It offers no position and no date. */
  | { do: 'uploadedVideo'; file: string; w: number; h: number; url: string; token: string; secs: number; soundLost: boolean; sent: VideoSent }
  | { do: 'addUpdate'; today: string }
  | { do: 'updateDate'; id: number; value: string }
  | { do: 'updateText'; id: number; value: string }
  | { do: 'removeUpdate'; id: number }
  /** A check answered: `key` is 'story' or an update's id. */
  | { do: 'checked'; key: 'story' | number; problems: Problem[] }
  | { do: 'checkFailed'; key: 'story' | number }
  /** The save came back with Markdown that wouldn't build. */
  | { do: 'refused'; problems: Problem[] }
  /** A save went through: `names` are the photos it carried. */
  | { do: 'saved'; names: string[] }
  | { do: 'taken'; slug: string };

const pick = (order: readonly string[], now: string[], id: string, on: boolean) => order.filter((x) => (x === id ? on : now.includes(x)));
const byDate = (a: { date: string }, b: { date: string }) => a.date.localeCompare(b.date);
/** Every update's list drawn again from its problems, as when the list itself changes. */
const redrawn = (updates: UpdateRow[]) => updates.map((u) => (u.failed ? { ...u, failed: false } : u));

/**
 * Problems from the server, shared out: "Update N: …" counts updates in date order, as it
 * saved them; everything else is the story's.
 */
export function shareProblems(ps: readonly Problem[], updates: readonly { id: number; date: string }[]): { story: Problem[]; byUpdate: Map<number, Problem[]> } {
  const inOrder = [...updates].sort(byDate);
  const story: Problem[] = [];
  const byUpdate = new Map<number, Problem[]>();
  for (const p of ps) {
    const m = p.message.match(/^Update (\d+): (.*)$/s);
    const u = m ? inOrder[Number(m[1]) - 1] : undefined;
    if (u && m) byUpdate.set(u.id, [...(byUpdate.get(u.id) ?? []), { ...p, message: m[2] }]);
    else story.push(p);
  }
  return { story, byUpdate };
}

export function edit(s: Editor, a: Act): Editor {
  switch (a.do) {
    case 'title':
      return { ...s, title: a.value, slug: s.isNew && !s.slugTouched ? uniqueSlug(slugify(titleOf(a.value)), s.taken) : s.slug };
    case 'slug': {
      if (!s.isNew) return s;
      const slug = cleanSlug(a.value);
      return { ...s, slug, slugTouched: !!slug }; // cleared: the title fills it again as it changes
    }
    case 'date': return { ...s, date: a.value, dateTouched: true };
    case 'today': return s.isNew ? { ...s, date: a.value } : s;
    case 'author': return { ...s, authors: pick(AUTHORS.map((x) => x.id), s.authors, a.id, a.on) };
    case 'tag': return { ...s, tags: pick(s.tagOrder, s.tags, a.id, a.on) };
    case 'trip': return { ...s, trip: a.value };
    case 'body': return { ...s, body: a.value };
    case 'draft': return { ...s, draft: a.on };
    case 'onGlobe': return { ...s, onGlobe: a.on };
    case 'caption': return { ...s, photos: s.photos.map((p) => (p.key === a.key ? { ...p, caption: a.value } : p)) };
    case 'move': {
      if (a.from === a.to || !s.photos[a.from] || !s.photos[a.to]) return s;
      const photos = [...s.photos];
      [photos[a.from], photos[a.to]] = [photos[a.to], photos[a.from]];
      return { ...s, photos };
    }
    case 'remove': return s.photos[a.index] ? { ...s, photos: s.photos.filter((_, i) => i !== a.index) } : s;
    case 'uploaded': {
      const photo: PhotoRow = {
        key: s.nextKey, name: photoName(s.nextNumber, a.file), w: a.w, h: a.h, caption: '', url: a.url, token: a.token,
        ...(a.gps ? { gps: a.gps } : {}),
      };
      return {
        ...s, photos: [...s.photos, photo], nextNumber: s.nextNumber + 1, nextKey: s.nextKey + 1, dateFromPhoto: false,
        date: s.dateFromPhoto && a.day && !s.dateTouched ? a.day : s.date, // no date in the photo: it stays today
      };
    }
    case 'uploadedVideo': {
      const name = photoName(s.nextNumber, a.file);
      const photo: PhotoRow = {
        key: s.nextKey, name, w: a.w, h: a.h, caption: '', url: a.url, token: a.token,
        video: { secs: a.secs, ...(a.soundLost ? { soundLost: true } : {}) }, sent: a.sent,
      };
      // The date is left for the first photograph to set: a video's own is not read.
      return { ...s, photos: [...s.photos, photo], videos: [...s.videos, name], nextNumber: s.nextNumber + 1, nextKey: s.nextKey + 1 };
    }
    case 'addUpdate':
      if (s.updates.length >= MAX_UPDATES) return s;
      return {
        ...s, nextUpdate: s.nextUpdate + 1,
        updates: [...redrawn(s.updates), { id: s.nextUpdate, date: a.today, text: '', problems: [], failed: false }],
      };
    case 'updateDate': return { ...s, updates: s.updates.map((u) => (u.id === a.id ? { ...u, date: a.value } : u)) };
    case 'updateText': return { ...s, updates: s.updates.map((u) => (u.id === a.id ? { ...u, text: a.value } : u)) };
    case 'removeUpdate': return { ...s, updates: redrawn(s.updates.filter((u) => u.id !== a.id)) };
    case 'checked':
      if (a.key === 'story') return { ...s, storyProblems: a.problems, storyFailed: false };
      return { ...s, updates: s.updates.map((u) => (u.id === a.key ? { ...u, problems: a.problems, failed: false } : u)) };
    case 'checkFailed':
      if (a.key === 'story') return { ...s, storyFailed: true };
      return { ...s, updates: s.updates.map((u) => (u.id === a.key ? { ...u, failed: true } : u)) };
    case 'refused': {
      const { story, byUpdate } = shareProblems(a.problems, s.updates);
      return {
        ...s, storyProblems: story, storyFailed: false,
        updates: s.updates.map((u) => ({ ...u, problems: byUpdate.get(u.id) ?? [], failed: false })),
      };
    }
    case 'saved': {
      // In the commit now.
      const photos = s.photos.map((p) => {
        if (!p.token || !a.names.includes(p.name)) return p;
        const { token: _token, sent: _sent, ...rest } = p;
        return rest;
      });
      // Updates in date order, as the server keeps them (a stable sort, like its own).
      const sorted = [...s.updates].sort(byDate);
      const moved = sorted.some((u, i) => u !== s.updates[i]);
      return { ...s, photos, updates: moved ? redrawn(sorted) : s.updates };
    }
    case 'taken': return { ...s, taken: [...s.taken, a.slug] };
  }
}

/* ---- what a save sends ----------------------------------------------------------------- */

/** Stored as the server stores it: no trailing space, the story ending in one newline. */
export const story = (s: string) => { const t = s.replace(/\s+$/, ''); return t ? `${t}\n` : ''; };
export const updateText = (s: string) => s.replace(/\s+$/, '');

/** The picture as it stands, in the API's shape. `location` is the Where block's place. */
export function pictureNow(s: Editor, location: Place | null) {
  const prefix = photoPrefix(s.slug);
  return {
    title: titleOf(s.title), date: s.date, authors: s.authors, tags: s.tags,
    location, trip: s.trip || null,
    photos: s.photos.map((p) => ({ src: prefix + p.name, w: p.w, h: p.h, caption: p.caption.replace(/\s+/g, ' ').trim() })),
    updates: s.updates.map((u) => ({ date: u.date, text: updateText(u.text) })),
    draft: s.draft, body: story(s.body),
    ...(s.onGlobe ? { onGlobe: true } : {}),
  };
}
export type Picture = ReturnType<typeof pictureNow>;

/** It names a place, or was chosen for the globe, but has no position: the map can't show it. No place at all is a choice (taken at home). */
export const offMap = (p: Picture) => p.location?.lat == null && (p.location != null || p.onGlobe === true);

/** What "changed" is measured against. */
export const snapshot = (p: Picture) => JSON.stringify(p);
/**
 * The picture as the page was handed it. On a new picture `day` is the browser's own today, which
 * the date box is given when the page arrives: that is where a new picture starts, not a change.
 */
export function firstSnapshot(data: PictureData, tagOrder: readonly string[], day?: string): string {
  const s = start(data, tagOrder);
  return snapshot(pictureNow(day && s.isNew ? { ...s, date: day } : s, placeAtStart(data.meta.location)));
}
/** The same, for a picture that has just been saved: the server keeps its updates in date order. */
export const savedSnapshot = (p: Picture) => JSON.stringify({ ...p, updates: [...p.updates].sort(byDate) });

/** Uploaded but not saved yet: the save carries them. */
export const stagedOf = (s: Editor) => {
  const prefix = photoPrefix(s.slug);
  return s.photos.filter((p) => p.token).map((p) => ({ src: prefix + p.name, token: p.token! }));
};

/** The picture with each new video's receipts on its item. A video already saved sends nothing: the server keeps what its file says. */
function withVideos(s: Editor, picture: Picture) {
  const sent = new Map(s.photos.filter((p) => p.token && p.sent).map((p) => [photoPrefix(s.slug) + p.name, p.sent!]));
  if (!sent.size) return picture;
  return { ...picture, photos: picture.photos.map((p) => (sent.has(p.src) ? { ...p, video: sent.get(p.src)! } : p)) };
}

/** The body of POST /api/admin/picture. */
export function saveBody(s: Editor, now: Picture, source: Source | null, version: string | null) {
  const picture: Picture = withVideos(s, now);
  return {
    slug: s.slug, isNew: s.isNew, version, staged: stagedOf(s),
    // Where the position came from goes along, so the server knows how strictly to check it.
    picture: picture.location?.lat != null && source ? { ...picture, location: { ...picture.location, source } } : picture,
  };
}

/* ---- what stops a save ----------------------------------------------------------------- */

export function slugProblem(s: Editor): string | null {
  if (!s.isNew) return null;
  if (!s.slug) return 'Give it a web address — letters a–z, numbers and hyphens';
  if (s.slug.length > 80 || !s.pattern.test(s.slug)) return 'The web address can only use a–z, 0–9 and single hyphens.';
  if (s.slug === 'new') return 'That web address is the New picture page’s — choose another.';
  if (s.taken.includes(s.slug)) return 'A picture already has that web address.';
  return null;
}

/** Under the web address box: nothing until there is a title, or an address someone typed. */
export const slugMessage = (s: Editor) => (titleOf(s.title) || s.slugTouched ? slugProblem(s) ?? '' : '');

export const problemCount = (s: Editor) => s.storyProblems.length + s.updates.reduce((n, u) => n + u.problems.length, 0);

/** Why this can't be saved yet, or null. `where` is the Where block's position and place name. */
export function blocker(s: Editor, where: { pos: boolean; name: string }): string | null {
  const n = problemCount(s);
  if (n) return `${n} ${n === 1 ? 'problem' : 'problems'} to fix before saving`;
  if (!s.photos.length) return 'Add at least one photo or video.';
  if (!titleOf(s.title)) return 'Give it a title.';
  const address = slugProblem(s);
  if (address) return address;
  if (!DAY.test(s.date)) return 'Give it a date.';
  if (!s.authors.length) return 'Tick who wrote it.';
  if (where.pos && !where.name.trim()) return 'Give the place a name, or remove the position.';
  if (s.updates.some((u) => !DAY.test(u.date))) return 'Give each update a date.';
  if (s.updates.some((u) => !u.text.trim())) return 'Write something in each update, or remove it.';
  return null;
}

const counted = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

/** What has been added to the list and taken off it since `orig` (a snapshot), videos apart from photos: "1 new photo, 1 video removed". */
export function listChanges(s: Editor, orig: string): string {
  const was = (JSON.parse(orig) as Picture).photos.map((p) => p.src.split('/').pop()!);
  const names = s.photos.map((p) => p.name);
  const added = names.filter((n) => !was.includes(n));
  const gone = was.filter((n) => !names.includes(n));
  const isVideo = (n: string) => s.videos.includes(n);
  const isPhoto = (n: string) => !isVideo(n);
  const count = (list: string[], kind: (n: string) => boolean) => list.filter(kind).length;
  const lines: [number, (n: number) => string][] = [
    [count(added, isPhoto), (n) => counted(n, 'new photo')],
    [count(added, isVideo), (n) => counted(n, 'new video')],
    [count(gone, isPhoto), (n) => `${counted(n, 'photo')} removed`],
    [count(gone, isVideo), (n) => `${counted(n, 'video')} removed`],
  ];
  return lines.filter(([n]) => n).map(([n, say]) => say(n)).join(', ');
}

/** The line at the foot. `uploading` counts every file on its way, `videos` how many of those are videos; `changes` is listChanges'. */
export function statusText(uploading: number, blocked: string | null, dirty: boolean, videos = 0, changes = ''): string {
  if (uploading) {
    const photos = uploading - videos;
    return `Adding ${[photos ? counted(photos, 'photo') : '', videos ? counted(videos, 'video') : ''].filter(Boolean).join(' and ')}…`;
  }
  return blocked ?? (dirty ? `Unsaved changes${changes ? `: ${changes}` : ''}` : 'No unsaved changes');
}

/* ---- the answers to a save --------------------------------------------------------------- */

export interface Note {
  text: string;
  tone?: 'error' | 'good';
  /** The address is taken: offer the picture that has it. `text` is then the words before the link. */
  open?: string;
}

/** "…a picture already has that web address": the first save may have landed with its answer lost, so offer the picture itself. */
export const TAKEN_NOTE = {
  before: 'Nothing was saved: a picture already has that web address. It may be the picture you just saved — ',
  link: 'open it',
  after: ' — or change the web address to save a new one.',
} as const;

/** What to say when the server refuses a save. `taken` marks the web address as used from here on. */
export function refusedNote(status: number, reason: string, s: { isNew: boolean; slug: string }): { note: Note; taken: boolean } {
  if (status === 409) {
    if (!s.isNew) return { note: { tone: 'error', text: 'Someone else saved this since you opened it — reload to see their changes' }, taken: false };
    if (reason === 'conflict') {
      return { note: { tone: 'error', text: 'Nothing was saved: there are already photos at that web address. Change it and save again.' }, taken: false };
    }
    return { note: { tone: 'error', text: TAKEN_NOTE.before, open: s.slug }, taken: true };
  }
  return { note: { tone: 'error', text: `Nothing was saved: ${reason}` }, taken: false };
}

/** `unplaced` is offMap's answer for the picture that was sent. */
export function savedNote(commit: string | null | undefined, draft: boolean, hosted: boolean, unplaced = false): string {
  if (!commit) return 'Nothing needed saving.';
  if (draft) return `Saved as a draft (${commit}). It isn't on the site until you untick Draft.`;
  const done = hosted
    ? `Published as ${commit}. The live site updates in a minute or two.`
    : `Saved on this laptop as ${commit}. Publish from the Tags page.`;
  return unplaced ? `${done} It isn’t on the map, because its place has no position: press Find on map, then save again.` : done;
}

/*
 * The note about a save, kept for a moment: under `astro dev` a save can reload the page, and a
 * new picture moves to its own editor. "<ms>|<href>|<arrived>|<note>".
 */
export const FLASH = 'pe-flash';
export const flashValue = (at: number | string, href: string, arrived: boolean, note: string) => `${at}|${href}|${arrived ? 1 : 0}|${note}`;

export type Flash =
  /** A new picture was saved and the page has still to move to its editor. */
  | { do: 'go'; href: string }
  /** This is the page the note is for: show it, and keep `keep` in its place. */
  | { do: 'note'; note: string; keep: string }
  /** Too old, or unreadable: take it away. */
  | { do: 'forget' }
  /** For another page: leave it. */
  | { do: 'leave' };

export function readFlash(raw: string | null, now: number, here: { isNew: boolean; pathname: string }): Flash {
  const [at, href, arrived, ...rest] = (raw ?? '').split('|');
  if (!at || !(now - Number(at) < 15_000)) return { do: 'forget' };
  if (here.isNew && arrived === '0' && href?.startsWith('/admin/pictures/')) return { do: 'go', href };
  if (href === here.pathname) return { do: 'note', note: rest.join('|'), keep: flashValue(at, href, true, rest.join('|')) };
  return { do: 'leave' };
}

/* ---- checking the text ------------------------------------------------------------------- */

/** The body of POST /api/admin/preview. `marks` are the grammar check's spots to underline. */
export const previewBody = (text: string, marks?: readonly unknown[]) => ({ body: text, ...(marks?.length ? { marks } : {}) });

// The preview renders <Photo>, <PullQuote> and <Aside> as these; Markdown alone can't make them.
const COMPONENT = /<(?:figure class="photo|blockquote class="pull"|aside class="note")/;

/** The entries' check, plus pictures' own rule: no components at all. */
export function checkedOf(out: { problems?: Problem[]; html?: string | null }, noComponents: string): { problems: Problem[]; html: string | null } {
  // An answer with no list in it (cut off on the way) says nothing about the text: it is a check that failed, not one that passed.
  if (!Array.isArray(out.problems)) throw new Error('no answer');
  const problems: Problem[] = [...out.problems];
  if (out.html && COMPONENT.test(out.html)) problems.push({ line: null, message: noComponents });
  return { problems, html: out.html ?? null };
}

export const STORY_UNCHECKED = 'Couldn’t check the text just now — it will try again as you type.';
export const UPDATE_UNCHECKED = 'Couldn’t check this update just now — it will try again as you type.';

/* ---- where ------------------------------------------------------------------------------- */

/** The trip's countries, for the position check; nothing when no trip is chosen. */
export const countriesFor = (trip: string, tripCountries: Record<string, string[]>): string[] | undefined => (trip ? tripCountries[trip] : undefined);
