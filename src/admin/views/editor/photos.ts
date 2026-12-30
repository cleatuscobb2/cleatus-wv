/**
 * Adding photographs, the parts every editor does the same way: put them in the order they
 * were taken, and send one to the server.
 *
 * A photograph is shrunk and re-encoded in the browser first (`prepare`, ../../photo-client.ts),
 * which also drops its EXIF, GPS included; the server cleans it again and holds it until the
 * save. Where the camera recorded a position it is read before that (`readExif`) and kept
 * apart from the file. adding.ts sees each chosen file through, videos too; what an editor does
 * with one that is in is its own business (an entry writes a line in its text, a picture adds
 * to its list).
 */
import { ADMIN_HEADERS, reasonOf } from '../../ui/api.ts';
import type { PhotoFacts } from '../../photo-client.ts';

export type { PhotoFacts };

/** The file types "Add photos or video" offers. `video/*` is what makes a phone's library offer videos. */
export const MEDIA_ACCEPT = 'image/jpeg,image/png,image/webp,image/heic,image/heif,video/mp4,video/quicktime,video/webm,video/*';

/** Whether a chosen file is a video, by its type, or by its name when it arrives with none. */
export const isVideoFile = (f: { type: string; name: string }) => (f.type ? f.type.startsWith('video/') : /\.(mp4|m4v|mov|webm)$/i.test(f.name));

/** Whether a dropped file is a photograph (a phone's HEIC often arrives with no type at all). */
export const isPhotoFile = (f: { type: string; name: string }) => f.type.startsWith('image/') || /\.(heic|heif)$/i.test(f.name);

export interface TimedPhoto { file: File; facts: PhotoFacts }

/** Capture order, as the laptop importer does; file date when there's no EXIF. */
export async function byCapture(files: File[], read: (file: File) => Promise<PhotoFacts>): Promise<TimedPhoto[]> {
  const timed = await Promise.all(files.map(async (file) => {
    const facts = await read(file);
    return { file, facts, at: facts.taken ?? file.lastModified };
  }));
  timed.sort((a, b) => a.at - b.at);
  return timed.map(({ file, facts }) => ({ file, facts }));
}

/** What the server says of a photograph it has taken in and is holding. `token` is its signed receipt (../../receipt.ts), handed back unread with the save. */
export interface StagedPhoto { token: string; width: number; height: number; bytes: number }

export type Send = (input: string, init?: RequestInit) => Promise<Response>;

/** What to do about a refusal: after signing in again, and otherwise. */
export interface Again { then: string; or: string }
/**
 * What to say when the site refuses a file and gives no words of its own. A 404 is the guard's
 * answer once the sign-in has run out (../../guard.ts).
 */
export const refusedWords = (status: number, again: Again = { then: 'then add it again', or: 'try adding it again' }) =>
  status === 404 ? `you’ve been signed out: sign in again in another tab, ${again.then}` : `the site didn’t take it — ${again.or}`;

/**
 * Sends one prepared JPEG to /api/admin/photo. Throws an Error whose message is fit to show
 * beside the photo's name: the server's own words, or that the site couldn't be reached.
 */
export async function sendPhoto(jpeg: Blob, send: Send = fetch, again?: Again): Promise<StagedPhoto> {
  let res: Response;
  try {
    res = await send('/api/admin/photo', {
      method: 'POST',
      headers: { 'content-type': 'image/jpeg', ...ADMIN_HEADERS },
      body: jpeg,
    });
  } catch (e) {
    throw new Error(reasonOf(e));
  }
  const out = await res.json().catch(() => null);
  // An answer that can't be read, even a good one, is not a photograph the site is holding.
  if (!res.ok || typeof out?.token !== 'string') throw new Error(String(out?.error || refusedWords(res.status, again)));
  return out as StagedPhoto;
}

const counted = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
/** The foot's line while files are on their way: `videos` of the `uploading` are videos. */
export const addingText = (uploading: number, videos: number) =>
  `Adding ${[uploading > videos ? counted(uploading - videos, 'photo') : '', videos ? counted(videos, 'video') : ''].filter(Boolean).join(' and ')}…`;

/** What a save sends for a photograph: where it goes, the server's token, and its position and time when the camera recorded them. */
export function photoSent(src: string, token: string, facts: PhotoFacts): { src: string; token: string; lat?: number; lng?: number; taken?: string } {
  return {
    src, token,
    ...(facts.lat != null ? { lat: facts.lat, lng: facts.lng, ...(facts.taken ? { taken: new Date(facts.taken).toISOString() } : {}) } : {}),
  };
}

/** One line of the list under the button. */
export interface UploadRow {
  id: number;
  /** The file's own name. */
  name: string;
  /** "waiting…", "shrinking…", "uploading…", or why it failed. */
  state: string;
  bad?: boolean;
  /** The browser's own copy, once it is uploaded. */
  thumb?: string;
  /** In place of `state` when it is in: each fact its own item ("added", "position saved for the map"). */
  facts?: UploadFact[];
  /** What can be done about it: "Remove", "Try again". */
  buttons?: RowButton[];
}
/** `name` is the whole of it for a screen reader, starting with the words on the button: "Remove boats.mp4". */
export interface RowButton { label: string; name: string; press(): void }
/** A plain word or two, or a measurement (set in mono): `{ measure: '412 KB' }`. */
export type UploadFact = string | { measure: string };
