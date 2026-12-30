/**
 * The one seam every admin write goes through (ADMIN-PLAN.md §3).
 *
 * Phase A implements it with the local filesystem and a local git commit
 * (`FsStore`). Phase B swaps in the GitHub API (`GitHubStore`) so the same
 * screens work from a browser with nothing installed. Nothing above this
 * interface knows which one it is talking to.
 */
import { createHash } from 'node:crypto';

export interface Edit {
  /** Repo-relative, forward slashes, e.g. `src/content/entries/japan-2022/onsen.mdx`. */
  path: string;
  /** New text of a content file. Exactly one of `text` / `staged`. */
  text?: string;
  /** A photograph, or a piece of a video, uploaded earlier with `stage()`: the token it returned. */
  staged?: string;
  /** Delete the file (published comments, a trip's reel and a video's files only — see editKind). */
  remove?: boolean;
  /**
   * The version the editor read; the write is refused if the file has changed
   * since. `null` creates a file, and is refused if one is already there. A
   * video file's removal is `null` too: it is written once and never changed, so
   * there is no version to check, and one already gone is not an error.
   */
  baseVersion: string | null;
}

export interface Author {
  name: string;
  email: string;
}

export interface WriteResult {
  /** Short hash of the commit that now holds the change. */
  commit: string;
  /** New version of every path written. */
  versions: Record<string, string>;
}

export interface ContentStore {
  readonly kind: 'fs' | 'github';
  read(path: string): Promise<{ text: string; version: string }>;
  /** Every file under `prefix` ending in `ext`, repo-relative. */
  list(prefix: string, ext: string): Promise<string[]>;
  /** All-or-nothing: either every edit lands in one commit, or none do. */
  write(edits: Edit[], message: string, author?: Author): Promise<WriteResult>;
  /**
   * Hold a photograph, or a piece of a video, until a write commits it, without committing anything.
   * Returns a token for `Edit.staged`. Abandoned uploads are simply never used.
   */
  stage(bytes: Uint8Array): Promise<string>;
  /** File names directly inside `dir` — empty if it doesn't exist. */
  listDir(dir: string): Promise<string[]>;
}

/** Tokens from `stage()` are always a 40-hex-digit hash. */
export const STAGE_TOKEN = /^[0-9a-f]{40}$/;

/**
 * What a save says of a photograph that doesn't come with a good receipt (../receipt.ts). Most
 * often the site was updated, or the laptop's server restarted, since the photo was added.
 */
export const photoExpired = (src: string) => `the upload of ${src.split('/').pop()} has expired — take it out and add it again`;

/** Thrown when a file changed between being read and being written. */
export class ConflictError extends Error {
  // Not a parameter property: node's type-stripping (used by npm test) can't run those.
  paths: string[];
  constructor(paths: string[]) {
    super(`changed since it was loaded: ${paths.join(', ')}`);
    this.paths = paths;
  }
}

/** Content hash, so the same text has the same version on every machine. */
export const versionOf = (text: string) => createHash('sha1').update(text, 'utf8').digest('hex');

/*
 * Where the admin may write. Deliberately narrow: content only. In particular
 * `raw/` — the untouched archive of the original site — is unreachable from
 * here by construction, not by convention.
 */
const WRITABLE = ['src/content/'];

/** Photographs: new JPEGs in an entry's own folder, nothing else. */
export const PHOTO_PATH = /^assets\/photos\/[a-z0-9-]+\/[a-z0-9-]+\/\d{2,3}-[a-z0-9][a-z0-9-]*\.jpg$/;
/** Where each photo in an entry's folder was taken, for the map (as import:photos writes it). */
export const COORDS_PATH = /^assets\/photos\/[a-z0-9-]+\/[a-z0-9-]+\/_coords\.json$/;

/** The light clip of a video in an entry or on a picture, beside its still. */
export const CLIP_PATH = /^assets\/photos\/[a-z0-9-]+\/[a-z0-9-]+\/\d{2,3}-[a-z0-9][a-z0-9-]*-clip\.mp4$/;
/** One part of a full video, a trip's reel among them (assets/video/reels/<trip>); the build joins them (scripts/join-video.ts). */
export const VIDEO_PART_PATH = /^assets\/video\/[a-z0-9-]+\/[a-z0-9-]+\/\d{2,3}-[a-z0-9][a-z0-9-]*\.mp4\.p(?!00)\d{2}$/;
const isVideoPath = (path: string) => CLIP_PATH.test(path) || VIDEO_PART_PATH.test(path);

/** @param kind `upload` for bytes held by `stage()`, which may only go to a photograph's or a video's own place. */
export function assertWritable(path: string, kind: 'text' | 'upload' = 'text'): void {
  if (typeof path !== 'string' || !path) throw new Error('empty path');
  if (path.includes('\\') || path.includes('\0')) throw new Error(`bad path: ${path}`);
  if (path.startsWith('/') || /(^|\/)\.\.(\/|$)/.test(path)) throw new Error(`bad path: ${path}`);
  if (path.startsWith('raw/') || path.includes('/raw/')) throw new Error(`raw/ is never writable: ${path}`);
  if (kind === 'upload') {
    if (!PHOTO_PATH.test(path) && !isVideoPath(path)) throw new Error(`not a photo path: ${path}`);
    return;
  }
  if (!WRITABLE.some((w) => path.startsWith(w)) && !COORDS_PATH.test(path)) throw new Error(`not a content path: ${path}`);
}

/** A published comment: with a trip's reel and a video's files, the only kind of file the admin may delete. */
export const COMMENT_PATH = /^src\/content\/comments\/[a-z0-9-]+\/[a-z0-9-]+\/[a-z0-9-]+\.json$/;
/** A trip's reel: what it is made of, and the names of its two videos (../reel.ts). */
export const REEL_PATH = /^src\/content\/reels\/[a-z0-9-]+\.json$/;

/** Checks the shape of an edit and returns what kind of change it is. */
export function editKind(e: Edit): 'text' | 'upload' | 'remove' {
  if (e.remove) {
    if (typeof e.path === 'string' && isVideoPath(e.path)) {
      if (e.text != null || e.staged != null || e.baseVersion !== null) throw new Error(`a video's removal can only name its file: ${e.path}`);
      assertWritable(e.path, 'upload');
      return 'remove';
    }
    if (e.text != null || e.staged != null || !e.baseVersion) throw new Error(`a removal can only name a file and its version: ${e.path}`);
    assertWritable(e.path);
    if (!COMMENT_PATH.test(e.path) && !REEL_PATH.test(e.path)) throw new Error(`only published comments and trip reels can be removed: ${e.path}`);
    return 'remove';
  }
  const isText = typeof e.text === 'string';
  const isUpload = typeof e.staged === 'string';
  if (isText === isUpload) throw new Error(`an edit needs exactly one of text or staged: ${e.path}`);
  if (isUpload && (!STAGE_TOKEN.test(e.staged!) || e.baseVersion !== null)) throw new Error(`photos can only be added: ${e.path}`);
  const kind = isUpload ? 'upload' : 'text';
  assertWritable(e.path, kind);
  return kind;
}
