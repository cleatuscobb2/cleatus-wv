# Admin and edit mode — plan

Decisions taken: **local first, public later**; **email magic-link sign-in** when it
goes public (revised 2026-11-01 — was GitHub OAuth); all four capability areas in
scope; **photographs stay in git** for now.

**Who it is for (2026-11-01):** Beth — Elizabeth Tisdale, `eliengler1` on WordPress.com
— will do most of the writing and editing. She works from a laptop, sometimes with the
repo checked out, often browser-only. So the browser admin (Phase B) is not a later
nicety; it is the version that serves the main author. Andy uses the same screens.

Nothing here is built yet. This is the plan to review before any of it lands.

---

## 1. The constraint everything else hangs off

The public site is 360 static pages with zero JavaScript bundles and 469 bytes
inline on an entry page. That is the single hardest-won property of this build and
the admin must not cost it.

So: **`output: 'static'` stays.** Only `/admin/*` and `/api/*` opt out, via
per-route `export const prerender = false`. Every public page keeps prerendering
exactly as it does today. If that ever stops being true, the admin is wrong.

## 2. Prerequisites, in order

| # | Step | Status |
|---|---|---|
| 1 | Push to GitHub | ✅ `cleatuscobb2/cleatus-wv`, public |
| 2 | Deploy to Vercel | ✅ live at cleatusandthewestvirginian.com since 2026-11-01; all 333 legacy links verified |
| 3 | Add `@astrojs/vercel` adapter | Phase B only. Phase A needs nothing. |
| 4 | Provision magic-link sign-in | Phase B only — see §5, "What Andy and Beth set up". |

## 3. Shape: one interface, two backends

The reason "local now, public later" is cheap is that every write goes through one
small seam:

```ts
interface ContentStore {
  read(path: string): Promise<{ text: string; version: string }>;
  write(edits: Edit[], message: string): Promise<void>;   // atomic, all-or-nothing
  list(glob: string): Promise<string[]>;
  putBinary(path: string, bytes: Uint8Array): Promise<void>;
}
```

- **Phase A — `FsStore`**: writes files with `node:fs`, no network, works on a plane.
  `version` is the file mtime+size.
- **Phase B — `GitHubStore`**: writes through the GitHub Git Data API with a
  repo-scoped bot token, setting the commit **author** to whoever is signed in, so
  Beth's edits still read as Beth's in the history. `version` is the blob SHA.

The UI never knows which it is talking to. Swapping backends is one line in a
factory, not a rewrite.

## 4. Phase A — local admin, no login

Runs under `npm run dev`: this laptop's files and git, no sign-in. Since Phase B
the same routes also exist in production, behind sign-in — `src/admin/mode.ts`
decides which admin is running.

The guards, because one is not enough:

1. The routes live in `src/admin/`, not `src/pages/`, and `src/admin/integration.ts`
   injects them as server routes (`prerender: false`). They run in the Vercel
   function; none is ever written out as a static file.
2. Every admin route runs `guard()` (`src/admin/guard.ts`). Hosted: no valid
   session is a 404. Local: only answers under `astro dev`. Either way every
   write needs the `x-cleatus-admin` header plus a same-origin `Origin`, so
   another site open in the same browser can't post to it.
3. `scripts/verify-build.ts` runs inside `npm run build` and fails it if an
   admin or API path exists as a static file, a sitemap lists one, an admin path
   isn't routed to the function, or a static page contains admin markup.

The last guard is the one that matters: it means shipping an unauthenticated
admin to production becomes impossible by accident rather than merely unlikely.

**Since the adapter (Phase B)** the build hands Vercel a ready-made
`.vercel/output`, and Vercel routes by its `config.json` rather than
`vercel.json`. `scripts/vercel-routes.ts` copies the 535 legacy redirects into it,
and `scripts/verify-routes.ts` walks all 333 legacy URLs through the result and
fails the build unless each one ends on a built page. `vercel.json` stays the
place to edit redirects (`npm run redirects` regenerates it).

### Views

**`/admin` — dashboard.** What is done and what is left, read live from the content.
See §7 for the proposed trends panel.

**`/admin/curate` — the one that earns its keep.**
All 295 entries in a dense table, 60 rows to a screen: title, trip, date, byline,
tag chips, `bethCried`. Tags toggle inline by click or keyboard. Filter by trip,
by untagged, by author. Nothing saves until you press Commit, and then it is
**one commit for the whole session**, not one per entry.

This is the difference between clearing the tagging backlog in an afternoon and
never clearing it. A conventional CMS form would make this 295 loads and 295
commits.

**`/admin/trips` — the 13 trips.**
Summary (the auto-derived text pre-filled and clearly marked as needing a rewrite),
hero picker showing every photograph in the trip, real `dateStart`/`dateEnd` to fix
Japan 2022, countries, `startHere`. Clears `TRIPS-TODO.md` directly.

**`/admin/entries` — the way in to anything already written.**
Every entry, drafts included, grouped by trip and newest first, each row opening
its editor. Signed in, the public entry, trip and picture pages also show an
"Edit this …" button (`src/lib/edit-link.ts`): the admin sends a plain marker
cookie for the rest of the session, and the static page reveals the button when
it finds it. The marker opens nothing — the session is still checked on every
request — and no static page ever carries a link to `/admin`: the button ships
empty and its address is put together in the browser (`scripts/verify-build.ts`
fails the build if a link appears).

**`/admin/entry/[trip]/[slug]` — prose editing.**
Raw MDX in a plain textarea (monospace, no rich-text), rendered preview beside it,
diff before save.

**Check grammar** (added 2026-12-23) sits above the preview in the entry, picture
and trip editors. It is suggest-only by design: the checker returns ranges, the
author taps the fixes they want, and nothing is rewritten. The server
(`POST /api/admin/grammar`, `src/admin/grammar-extract.ts`) turns the boxes into
plain reading text plus a map back to the exact source characters, so a fix can
only ever replace the characters that were flagged; where the map isn't
character-for-character (an escape, an entity) the issue is shown but fixed by
hand. A fix is also withheld where it would bring in Markdown (a `*`, a line
that would start with `export` or `#`). Code blocks are not read; inline code
goes along with its sentence so the sentence reads whole, but is never flagged.
The page tracks its own boxes by comparing them before every action, because a
page writes to them without an `input` event (a photo dropped into the text).
Two engines:

- **LanguageTool's free service**, called from the author's own browser
  (`src/admin/grammar-ui.ts`), so its per-person limits apply to the person and
  no key is needed. Style, typography and register rules are filtered out
  (`src/admin/grammar-core.ts`).
- **Claude**, when `ANTHROPIC_API_KEY` is set in Vercel (`src/admin/grammar-claude.ts`,
  the official SDK, 60 checks an hour per author, text up to 96,000 characters).
  It is asked only to point at
  clear mistakes and copy the flagged text back; the server places that text
  itself and drops anything it can't place exactly. `GRAMMAR_MODEL` picks the
  model (default `claude-haiku-5-5`, well under a cent a check;
  `claude-opus-5-5` is more thorough at a few cents and a longer wait). Any
  failure falls back to LanguageTool with a note saying why.

Words marked "remember it" are shared in the KV store (`grammar:keep`);
"keep as written" is per device. The check is never a publishing gate.

**Positions, and keeping home off the map** (December 2026). An entry's "Where"
takes a position four ways: a place found by name, a latitude and longitude
typed or pasted (`src/lib/latlng.ts` reads decimal pairs, compass letters,
degrees-minutes-seconds and maps links), the phone's own fix (rounded to two
decimal places, about a kilometre), or the GPS of an uploaded photograph.
`/admin/entries` marks which entries are pinned and filters to the ones that
aren't.

Every position is judged by the rules in `src/admin/home-zones.ts` before it is
used and again when it is saved. `src/admin/home-guard.ts` applies them
wherever a position is written into the repository: the entry and picture
saves, the photo positions that go to `_coords.json`, the hand-added map
places, and the two laptop scripts, `scripts/import-photos.ts` and
`scripts/instagram.ts` (which keeps its own check as well).

A photograph can carry its position inside it, so no original is ever copied
into `assets/photos`: the admin's uploader redraws each one in the browser and
the server cuts out every metadata segment (`src/admin/jpeg.ts`), and the
import script writes each one out afresh the same way
(`scripts/clean-photo.ts`).

- `HOME_ZONES` (Vercel only, never in the repository) lists circles as
  `lat,lng,km; lat,lng,km`. A position inside one is refused, whatever its
  source; a photograph's is dropped from `_coords.json` and the photograph
  kept. A value that can't be read, or a circle outside the home country
  (almost always latitude and longitude swapped), refuses every position
  rather than guess.
- While `HOME_ZONES` is unset there is nothing to measure against, so every
  position in the home country is refused, typed and found ones included.
  "In" means inside it or within 50 km of it (`nearCountry` in
  `src/lib/country-at.ts`): the map's outline is coarse enough to draw a
  border town on the wrong side of the line. The territories count too.
- A position nobody chose by hand must also be in one of the trip's countries.
  The page says where each position came from (`photo`, `device`, `typed`,
  `found`); one that doesn't say, as from a tab left open across a deploy, is
  treated as nobody's choice.
- A position the file already holds is not rechecked, or one old pin would
  block every later edit to its entry.
- A place name is published as typed, so a new name that is, or hides, a
  position (coordinates, a map link, a map code: `looksLikePosition` in
  `src/lib/latlng.ts`) is refused. The same test keeps such text away from
  the place search.
- `POST /api/admin/position` gives the editors the answer before they use a
  position and before any outside service (the place-name lookup) hears of it
  (`src/admin/position-client.ts`). It stores and logs nothing and returns no
  coordinate. The place search is sent names only: text that is, or hides, a
  position is checked here instead and never searched for.
- On the laptop, where there are no Vercel settings, the homes come from the
  private Instagram folder beside the repository (the list
  `scripts/instagram.ts` already keeps there). All of them or none: a list
  with one home that can't be read refuses every position.

Deliberately **not** `contenteditable` on the rendered page. Saving edited HTML
means converting it back to MDX on every save, and that direction is lossy — the
one-way conversion in Phase 0 needed a character-level fidelity check across all
295 entries before I trusted it. The prose is the asset; it does not get a lossy
round-trip for the sake of a nicer interaction.

**`/admin/new` — new entry and photographs.**
Frontmatter form plus body. Drag photographs in: they are written to
`assets/photos/<trip>/<slug>/`, EXIF is read for capture order and GPS exactly as
`import:photos` already does, and `<Photo />` blocks are inserted in capture order.

This overlaps with the existing `content/inbox` flow on purpose. The inbox stays —
it is the thing that works from a tea house at 15,000 ft, and no browser UI beats
a text file on a bad connection.

## 5. Phase B — public, email magic-link sign-in

Chosen over GitHub OAuth because the main author should not need a GitHub account
she would never otherwise use. Passwords were never on the table.

**The flow.** Beth goes to `/admin`, types her email, and gets a sign-in link. Clicking
it sets a session cookie, and she stays signed in on that laptop for 30 days.

- `POST /api/auth/request` with an email address. The reply is always the same —
  *"if that address can sign in, a link is on its way"* — so the form never reveals
  which addresses are allowed. Only addresses in `ADMIN_EMAILS` are actually sent mail.
- The link carries a token signed with Web Crypto HMAC: email, a 15-minute expiry,
  and a nonce. **Single-use**: the nonce is recorded when spent, so a forwarded or
  intercepted link is dead once used.
- `GET /api/auth/verify` checks it and sets a signed, `httpOnly`, `Secure`,
  `SameSite=Lax` session cookie (30 days).
- Link requests are **rate-limited per address and per IP**, so nobody can use the
  form to flood Beth's inbox.
- Everything under `/admin` and `/api` (except the auth routes) checks the session
  and 404s — not 401s — when absent. An admin that does not announce itself is a
  smaller target.

**Honest history without GitHub accounts.** Commits are made by a bot token scoped to
this one repository, with the commit *author* set to the signed-in person. The log
still says Beth wrote Beth's edits.

**Mind the address that goes into public history.** The repo is public, so a commit
author's email is readable by anyone. Commits use a display address — e.g.
`beth@cleatusandthewestvirginian.com` — never the address the sign-in link is
mailed to, if that is a personal one.

**One small store.** Spent nonces and rate limits need somewhere to live. A free
Upstash Redis via the Vercel Marketplace covers both, and the comments pending queue
(§7b) later reuses it — one store, not three.

### What Andy and Beth set up

Nothing here can be done from code; each is a few minutes in a dashboard.

| | Where | What |
|---|---|---|
| 1 | **Resend** (resend.com, free tier) | Account and an API key. It sends the sign-in emails. |
| 2 | **WordPress.com DNS** | The records Resend gives for a `send.` subdomain. They live on the subdomain, so **Titan's MX and SPF on the main domain are untouched** — the same records that must never move. |
| 3 | **GitHub** | A fine-grained token for `cleatuscobb2/cleatus-wv` only, permission *Contents: read and write*. |
| 4 | **Vercel Marketplace** | Upstash Redis (free), connected to the project — it adds its own env vars. |
| 5 | **Vercel env vars** | `RESEND_API_KEY`, `GITHUB_TOKEN`, `SESSION_SECRET` (I generate it), `ADMIN_EMAILS` (both your sign-in addresses), `BETH_EMAIL` (Beth's sign-in address, so her saves are credited to her — anyone the admin doesn't recognise is credited to "Site admin"). |
| 6 | **Anthropic Console** (optional) | An API key, added in Vercel as `ANTHROPIC_API_KEY`, switches **Check grammar** from the free checker to Claude. Without it the free checker is used. Optional `GRAMMAR_MODEL` picks the model. |
| 7 | **Vercel env var `HOME_ZONES`** | Where home is, as `lat,lng,km; lat,lng,km` (each circle in the US), so no position near it can be published. Set it yourselves; it is never written anywhere else. Until it is set, no new position anywhere in the US is saved. |

### Rails, because this writes to an irreplaceable archive

- **`raw/` is never writable.** Not by the admin, not by any route. It is the
  evidence layer and `.gitattributes` already marks it `-text`; the store rejects
  any path under it outright.
- **Optimistic locking.** Every write carries the version it read. Mismatch means
  someone (or the other laptop) changed it first: reject and show the diff.
- **Diff before commit**, every time, including bulk.
- **Never force-push, never rewrite history.** Only additive commits.
- **Rate limit** the write endpoints, and log who wrote what.
- Admin routes carry `noindex` and stay out of the sitemap.

## 6. Build order

Revised 2026-11-01 for Beth being the main, often browser-only, author. Phase B
moves up from last to third, so she can do real work in a browser as soon as the
first editing screen exists — rather than after every screen is built locally.

1. ✅ `ContentStore` + `FsStore` + the build guard (the seam and the safety net)
2. ✅ `/admin/curate` (clears the largest backlog) — usable locally straight away
3. ✅ **Phase B**: adapter, magic-link sign-in, `GitHubStore` — puts 2 in a browser.
   Test it locally with `npm run dev:hosted -- <throwaway-branch>`: links print to
   the terminal and saves commit to that branch, never main.
4. ✅ `/admin/trips` (clears `TRIPS-TODO.md` — and shows the same list live, so
   the file is now only a snapshot from the last `gen:trips` run)
5. ✅ `/admin/entry/…` prose editor. Every body is parsed with the build's own MDX
   parser and held to what the 295 entries actually use (`src/admin/mdx.ts`):
   Markdown plus `<Photo>`, `<PullQuote>`, `<Aside>` with plain-text attributes.
   No `{…}` expressions (they run at build time, where the secrets are), no
   imports/exports, no raw HTML, no non-http(s)/mailto links. Import lines are
   managed automatically. The save endpoint re-checks on its own, so a body that
   would break the build — and with it every deploy — can't be committed.
6. ✅ `/admin/new` + photo upload (the entry editor in "new" mode; photos can also
   be added to existing entries). The browser shrinks each photo to ≤ 2500 px and
   re-encodes it — under Vercel's 4.5 MB request cap, and with EXIF (GPS
   included) gone. The server re-checks it's a JPEG and strips every metadata
   segment again (`src/admin/jpeg.ts`), then stages it as an unreferenced git
   blob; the save commits entry and photos together. Draft is a checkbox in the
   same editor. GPS is read in the browser before re-encoding and merged into
   the folder's `_coords.json` (same format as `import:photos`) — kept for the
   map at the owners' request (2026-11-02), never in the published file.
   Added 2026-11-02 at the owners' request: **tags + Beth-cried** in the editor
   (new and existing entries, validated against `tags.ts`), and **+ New trip…**
   in the trip list — title, dates, countries, optional summary — committed in
   the same commit as its first entry (`src/admin/trip-new.ts`, shared with
   `npm run new:trip`), so the site never has an empty trip. The country picker
   covers every ISO country (`src/data/countries.ts`, numeric codes checked
   against world-atlas), not only the 28 already visited.

1–2 need nothing from anyone. 3 needs the five set-up steps in §5, which can happen
in parallel with 1–2.

## 7. Proposed: archive health on the dashboard

> **Flagged for confirmation.** A request came in for "health trends on the
> dashboard" — there is no health data in this archive, so this is my reading of
> it as *archive* health. If something else was meant, ignore this section.

The dashboard shows completeness, and tracks it over time so the backlog visibly
shrinks:

| Measure | Today |
|---|---|
| Entries tagged | 0 / 295 |
| Entries with `bethCried` decided | 0 / 295 |
| Trips with a written summary | 0 / 13 |
| Trips with a chosen hero | 0 / 13 |
| Entries with photographs | 643 photos across 295 entries |
| People recorded | 0 |
| Retrospectives written | 0 |
| Entries with coordinates | 0 / 295 |

**Trend** comes free and honestly: each measure is recomputed per commit, so a
sparkline per row can be built from `git log` without storing any state. It shows
real progress rather than a number invented for a dashboard.

This would also be the natural home for the flags already sitting in
`migration-review.md` — the four suspect bylines, the leg-stat assumptions — so
they get resolved rather than living in a file nobody opens.

## 7a. `/admin/readers` — who is actually reading this

✅ Built 2026-11-02. Behind the login, read live on each visit.

Behind the login because the data is about other people. An unlinked page is
obscurity, not protection — anyone the URL reaches would see where your readers
are and what they read. That is worth a session cookie, not a secret URL.

**Counted by the site itself, not read from Vercel Analytics.** Vercel's query
API needs an access token, and Vercel tokens can't be limited to one project or
to reading — one in this site's function could change or read every project on
the account (Tisdale Finance's database credentials included). So the site keeps
its own count in the Upstash store the admin already uses (`src/admin/readers.ts`).
Vercel Analytics still runs alongside and keeps its own dashboard copy.

- Every public page sends one beacon per view (`POST /api/hit`, a few lines in
  `Base.astro`, production only): path and referrer. No cookie, nothing stored on
  the reader's machine; browsers sending Global Privacy Control or DNT send nothing.
- Stored by day, aggregate only: one hash of counters per day — views, and views
  per page, country (Vercel's edge header), referring site, device, browser,
  system — kept 400 days. No row per visit.
- Visitors: a hash of address + browser under a secret that changes daily, put into
  a HyperLogLog, which keeps only an estimate of distinct values. No hash is stored
  and no visitor can be followed from one day to the next.
- Bots, non-page paths, other sites' requests and more than 300 hits an hour from
  one address are ignored. The beacon always answers 204 either way.

**`/admin/analytics` (added 2026-11-05) goes deeper, on the same terms:** cities, time
on page, scroll depth, click maps, journeys, searches and page speed, all as per-day
counters (`src/admin/pulse.ts`), with no row per visit and no visitor id. Two changes
from the above, made at Andy's request: browsers now keep a small note of their last
visit, reported only as a rough range so returning visits can be totalled; and Vercel's
own numbers appear on the page if `VERCEL_ANALYTICS_TOKEN` is set, accepting the token's
reach described above. The About page tells readers what's counted.

| Panel | From |
|---|---|
| Views, visitors (estimate), countries | with the previous period beside it |
| Page views per day | columns + a table view |
| Most read | page paths, named from the content |
| Where they are | country, marked where the trips have been |
| How they arrived | referrer hostname |
| What they read on | device, browser, system |

**What it will not show, and cannot:** how often one person comes back, or what one
person read. That needs an identifier on the reader's device and, for European
readers, consent. The page says so, so the absence reads as deliberate.

## 7b. Comments — public, not just family

Decided: open to public readers as well as family. That is the more demanding of
the two shapes, and it settles most of the design by itself.

**✅ Built 2026-11-02** (everything below except recovering the old 176, which
needs the Squarespace export). As built:

- The form under every entry posts to `POST /api/comment` (works with no
  JavaScript; with it, sends in place and keeps the text on an error). Name and
  words only — **no email field at all**, the strongest form of "never display an
  email".
- Bot barrier: hidden honeypot field, a too-fast-to-be-human check, 30 comments an
  hour per address, a 300-comment cap on the queue, and Cloudflare Turnstile once
  `PUBLIC_TURNSTILE_SITE_KEY` / `TURNSTILE_SECRET_KEY` are set (its script loads
  only when someone starts typing). Bots are told "sent" and learn nothing.
- Pending queue: an Upstash hash, nothing on disk. One email an hour at most to
  `ADMIN_EMAILS` when comments are waiting.
- Trusted readers (2026-12-29): a browser you trust publishes without waiting. Known by a random
  cookie, never by name; only its fingerprint is stored (`src/admin/trusted.ts`), and at most 40 a day.
- `/admin/comments`: read, select, publish (one commit) or delete; published ones
  can be taken down again (a commit deleting the file) — the deletion path.
- Committed as **JSON**, not Markdown: `src/content/comments/<trip>/<entry>/<id>.json`
  with entry, name, date, body. A stranger's words are always shown as plain text;
  nothing in them is ever rendered as HTML or can affect the build.
- Recovered comments go in the same collection with `"archival": true` and show
  "from the old site".

### Before building anything: recover the 176 you already have

The old site carries **176 comments across 103 posts** — eight on Day 9
Gondogoro La, nine on "Getting Prepared" from 2009, seven on the last day in
Nepal. The archive captured the *counts only*; not one word of the text.

They are not reachable from the JSON API (item-level returns `commentCount` and
nothing more) and the widget's endpoint is crumbed, so scraping will not get
them. The route that works is **Settings → Advanced → Import/Export → export as
WordPress XML**, which includes comment bodies and authors.

That export dies with the subscription. Restoring fifteen years of family saying
*be careful* is worth more than anything a new system collects in its first year,
and it is a five-minute job that cannot be done later.

### What "public" changes

| | Family-only | Public |
|---|---|---|
| Spam | rare | continuous, from day one |
| Abuse | negligible | has to be assumed |
| Volume | a handful per trip | unbounded |
| Moderation | occasional | a standing job |
| Personal data | people you know | strangers, incl. EU residents |

So three things stop being optional:

**Default-deny.** Nothing appears until approved. This is not primarily about
spam — it is that Andy and Beth vanish for six weeks at a time. Anything that
publishes on submission means abuse sitting on the site, in public, while they
are on a glacier and cannot see it.

**A real bot barrier.** Honeypot field, per-IP rate limit, and Cloudflare
Turnstile — free, privacy-preserving, and invisible to most readers. A public
form on 295 indexed pages gets bot traffic within days.

**A data answer.** Storing a stranger's name and email is a retention
obligation. Store a name, never display an email, and have a deletion path.

### Shape

Reader submits → serverless function validates and rate-limits → comment lands
in a pending queue → approved from `/admin/comments` in the same batch-commit UI
as the tagging view → approved comments are committed to
`src/content/comments/<trip>/<entry>/<id>.md` and the site rebuilds.

Git-backed for the reason that matters here: **their comments have already died
once.** A hosted service is exactly how the first 176 were lost. Committed to the
repo, comments sit beside the writing and survive any platform, exportable
forever.

Recovered comments land in the same collection, marked `archival: true` and
dated, so 2009's replies render alongside next year's.

Volume makes this workable: 176 comments in fifteen years is about one a month,
so a rebuild per approval costs nothing.

### Effort

Roughly a day or two **on top of** Phase B — it reuses the auth, the
`ContentStore`, and the batch-commit moderation UI. Very little of it is new
machinery; comments are mostly another content type flowing through the same
pipe.

## 8. Open questions

1. ~~GitHub accounts?~~ Settled 2026-11-01: email magic link, no GitHub needed.
2. Should the admin be able to **delete** an entry, or only set `draft: true`?
   My recommendation is draft-only: nothing in this archive should be one
   mis-click from gone.
3. ~~Vercel account?~~ Settled: the site is live on it.
4. ~~Sign-in addresses?~~ Settled 2026-11-01. The real addresses live only in the
   Vercel env var `ADMIN_EMAILS`, never in this public repo. Beth's commits show
   `Beth Tisdale <beth@cleatusandthewestvirginian.com>`; Andy's use his existing
   git identity.
