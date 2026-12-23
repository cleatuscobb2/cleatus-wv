/**
 * The "Edit this entry" button Andy and Beth see on the site itself.
 *
 * The public pages are static files, the same for every visitor, and the
 * session cookie is HttpOnly, so a page can't know who is reading it. Instead
 * the admin leaves a second, plain cookie — a mark, not a key — while someone
 * is signed in, and a few lines of script on entry, trip and picture pages
 * reveal the button when they find it.
 *
 * The mark opens nothing: the admin still checks the real session on every
 * request, so anyone who sets it by hand gets a button that leads to "Not
 * found". Readers are never given it — it is only ever written by an admin
 * page — so the site's promise of no cookies for readers stands.
 *
 * The address the button opens is put together in the browser and is never an
 * href in the static HTML, so no crawler is sent to /admin.
 */
export const EDITOR_COOKIE = 'cw_editor';

/** What a signed-in browser's `document.cookie` contains. */
export const EDITOR_MARK = `${EDITOR_COOKIE}=1`;

/** The cookie to set: for `seconds` more (the rest of the session), or 0 to take it away. */
export function editorMark(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${EDITOR_COOKIE}=${s ? '1' : ''}; Path=/; Max-Age=${s}; Secure; SameSite=Lax`;
}

export const hasEditorMark = (cookies: string) => cookies.split(/;\s*/).includes(EDITOR_MARK);

/** What the button opens, as a path under /admin/, and what it says. */
export interface EditTarget {
  to: string;
  label: string;
}

export const editEntry = (trip: string, slug: string): EditTarget => ({ to: `entry/${trip}/${slug}`, label: 'Edit this entry' });
export const editTrip = (trip: string): EditTarget => ({ to: `trips/${trip}`, label: 'Edit this trip' });
export const editPicture = (slug: string): EditTarget => ({ to: `pictures/${slug}`, label: 'Edit this picture' });
