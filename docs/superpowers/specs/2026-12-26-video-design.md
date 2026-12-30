# Video on pictures and the map — design

Approved by Andy 2026-12-26: full videos live in the site's own repository.

## What it is for

Andy and Beth can add a short video to a picture from their phones. On the map the video
shows as a light clip; tapping it opens the full video. Nothing heavy loads until asked for.

## Goals

- "Add a picture" takes video as well as photos.
- The map never downloads a full video unasked: its card plays a small silent clip, and a tap
  opens the full video with sound in the pop-up viewer.
- The 15 Instagram videos already on the map behave the same way.
- A video file can never make a home location public. No original ever leaves the phone, and
  the server refuses any video file that carries anything but pictures and sound.

## Not goals

- Video inside entries (the `<Photo>` component). Pictures only. *(Added 2026-12-30, at Andy's
  asking: the same three files under `<trip>/<entry>` in place of `pictures/<slug>`, and a
  `<Video>` line in the text naming the still. See DESIGN.md §10.)*
- Trimming or editing video in the page. Over 60 seconds is refused, with words.
- Streaming formats, multiple qualities, captions.

## Would make it a failure

- A full video fetched by the map page before a tap.
- An original phone file, or any hidden data, reaching the public repository.
- A build that fails because of a video. A bad video is skipped with a warning, never a failed deploy.

## Approaches considered

1. **In the repository, in parts (chosen).** Same home as the photos; every byte passes the
   server's check before it is public; nothing for Andy to set up. Costs about 200 KB a second
   in the public repository for good, so videos stop at 60 seconds.
2. Vercel Blob. Keeps the repository small and allows long videos, but needs a store Andy
   creates, and a file reaches storage before the server can check it.
3. YouTube links. Nothing stored, but no moving clip on the map, and YouTube's player.

## The three files

Made in the browser by `src/admin/views/video/prepare.ts` (WebCodecs through Mediabunny,
loaded only when a video is chosen). Numbers live in `src/admin/video-rules.ts`.

| File | What | Where in the repo | Served at |
|---|---|---|---|
| still | JPEG, the full video's size | `assets/photos/pictures/<slug>/NN-name.jpg` | `/photos/pictures/<slug>/NN-name.jpg` |
| clip | MP4 H.264, silent, first 6 s, long side 480, about 350 kbps | `assets/photos/pictures/<slug>/NN-name-clip.mp4` | `/photos/pictures/<slug>/NN-name-clip.mp4` |
| full | MP4 H.264 + AAC, long side 1280, about 1.5 Mbps, up to 60 s | `assets/video/pictures/<slug>/NN-name.mp4.p01` … `.pNN` (parts of at most 3,500,000 bytes) | `/video/pictures/<slug>/NN-name.mp4` (joined by the build into `public/video/`, which git ignores) |

`videoPaths(still)` in `video-rules.ts` gives all of these from the still's address.

Every file Mediabunny writes is laid out `ftyp`, `moov`, `mdat`, in that order, with nothing
after. Inside `moov` it writes only: `mvhd`, `trak`, `tkhd`, `mdia`, `mdhd`, `hdlr`, `minf`,
`vmhd`, `smhd`, `dinf`, `dref`, `url `, `stbl`, `stsd`, `avc1` (`avcC`, `colr`, `pasp`,
`btrt`), `mp4a` (`esds`, `btrt`), `stts`, `stsc`, `stsz`, `stco`, `stss`, `sgpd`, `sbgp`, and
for some inputs `ctts`, `cslg`, `edts`, `elst`. (`co64` only past 4 GB, which the site never
reaches.) A phone's own file puts `moov` last and carries `udta`/`meta`.

## A picture's file

A video is an item of `photos` whose still is the item itself, plus `video`:

```
photos: [{"src":"/photos/pictures/hanoi/01-clip-of-traffic.jpg","w":1280,"h":720,"caption":"",
  "video":{"src":"/video/pictures/hanoi/01-clip-of-traffic.mp4","clip":"/photos/pictures/hanoi/01-clip-of-traffic-clip.mp4","secs":12,"bytes":2392018,"parts":1,"sound":true}}]
```

`PictureVideo` in `video-rules.ts` is that shape. Anything that reads `photos` and knows
nothing of video shows the still, which is right everywhere a photo is small.

## The server's check — `src/admin/mp4.ts`

Pure (Uint8Array and DataView only), so the browser runs the same check before it uploads.

- `checkWhole(bytes): Mp4Facts` — the file is exactly `ftyp`, `moov`, `mdat`; the three sizes
  add up to the file's length; every box inside `moov`, at any depth, is on the list above;
  exactly one video track; at most one sound track. Anything else throws `Mp4Error` with a
  reason in plain words.
- `checkFirst(bytes): Mp4Facts` — the same for the first part of a file: `ftyp` and the whole
  of `moov` are in these bytes, then the `mdat` header. `total` is where `mdat` ends.
- `Mp4Facts = { total: number; w: number; h: number; secs: number; sound: boolean }`, read
  from `tkhd`/`mvhd`/`hdlr`.

The check is an allow-list on purpose, like `mdx.ts`: a box it has not been told about is
refused. After the first review it was tightened to three layers, because a list of box names
alone left room for free text inside the listed boxes and inside `mdat`:

- **which boxes**, as above, one of each (but for the tracks);
- **what is in them**: each listed box is exactly as long as what it holds, and wherever
  Mediabunny always writes the same thing (zeros, the handler names, the `ftyp` brands, the
  "Mediabunny vN.N.N" encoder name) that thing has to be there. Tables must agree with the
  number of frames;
- **that they agree**: the frames the tables describe, laid end to end, are the whole of
  `mdat`, with no byte before, between or after.

Every rule is justified from Mediabunny's writer (`isobmff-boxes.ts`, `isobmff-muxer.ts`,
version 1.66.8, pinned exactly in `package.json`). Read those two files again before changing
the version: a rule that is wrong stops the owners adding any video. What the phone's encoder
decides (the H.264 and AAC settings, frame times) is held to loose limits only, so up to a
few dozen bytes there are not accounted for.

## Uploading — `POST /api/admin/video?kind=clip|first|rest`

Body: the raw bytes. Guarded and rate-limited like `/api/admin/photo`. Each answer carries a
`receipt`: the facts the server checked, signed with HMAC-SHA256 (`src/admin/receipt.ts`; key
from `SESSION_SECRET`, or a per-process random key on the laptop). Shapes in `video-rules.ts`.

- `clip`: at most `MAX_CLIP_BYTES`; must pass `checkWhole` and have no sound track.
  Answers `{ token, bytes, receipt }`.
- `first`: at most `PART_BYTES`; must pass `checkFirst`; `total` at most `MAX_FULL_BYTES`;
  `secs` at most `MAX_VIDEO_SECS + 1`. Answers `{ token, bytes, receipt, total, w, h, secs, sound }`.
- `rest`: at most `PART_BYTES`, not empty, and not the start of a file in its own right (a
  JPEG, PNG, another MP4 and so on are refused by how they begin). Answers `{ token, bytes, receipt }`.

A refusal is `400 { error }` with words fit to show beside the file's name.

## Saving — `/api/admin/picture`

A photo item that is a new video also sends `video: { clip: <receipt>, parts: [<receipt>, …] }`
(`VideoSent`). The server trusts only what the receipts say:

- every receipt verifies and is of the right kind, in the right place (`clip`; `first`, then `rest`…);
- the parts' bytes add up to the first part's `total`; at most `MAX_PARTS`;
- the item has a staged still (a video cannot be added to a photo already saved).

It then writes the still, the clip and the parts in the same commit as the picture, and the
item's `video` from `videoPaths(src)` and the receipts' facts. A video already saved is kept
exactly as the file has it, matched by `src`; the page cannot change its `video`. Removing a
video item removes its clip and parts from the repository in that commit.

## The build — `scripts/join-video.ts` (`npm run videos`, in `dev` and `build` after `covers`)

For every group of parts under `assets/video/`, puts the parts together and runs `checkWhole`
on the result, every time. A video that passes is written under `public/video/` (unless the
same bytes are there already); one that fails is left out, any earlier copy of it is removed,
and the build warns. Removes joined files whose parts are gone and its own leftover temporary
files. Does nothing at all if `public/video` is a link to somewhere else. Never fails the
build. On the laptop the picture save runs the same join afterwards, so the local site shows
the video.

## The editor

"Add photos or video". A video shows a row while it is prepared ("preparing video… 40%",
"uploading… 2 of 4") and then joins the photo list as its still, marked "Video, 0:12", with a
caption like any photo. It can be moved and removed like a photo. The picture editor has no
review dialog (only the entry and trip editors do), so the line at the foot counts videos
apart from photos ("Unsaved changes: 1 new video"). If the browser cannot prepare video, or
the video is over 60 seconds, the row says so and nothing is uploaded. If the sound could not
be kept, the row says "without its sound".

Added after the first review, for a phone on hotel Wi-Fi:

- **Remove** on a row stops a video that is waiting, being prepared or being sent.
- A lost connection is tried again after 1, 3, 6, 15 and 30 seconds, and each request has
  three minutes. If the upload still fails, the prepared files are kept and the row offers
  **Try again**, which sends them without preparing a second time.
- The screen is kept awake from the start of preparing to the end of the upload.
- Failures are said in words ("you've been signed out…", "the site didn't take it…"), never
  as a status code.

## The site

- **Map** (`world-globe.ts`): a post with a video gets a movie-camera marker (unless it has a
  moment icon). In the card, a video item plays its clip, silent and looping, under a "Play
  with sound" button; the button opens the pop-up viewer with the full video. With "reduce
  motion" set the clip does not play by itself; the still shows instead. The full video is
  never requested before the button is pressed. `map-data.json` media items gain `clip`.
- **Cards on the turning globe** (`globe-cameos.ts`): a video plays its clip on the small card
  too, silent, over its still, which stays if the clip can't play. Every picture on the map
  takes its turn there; the rules are at the top of that file.
- **Pop-up viewer** (`lightbox.ts`): a slide may be a video (`video`, `poster`); it plays with
  controls and sound, and stops when the viewer closes or moves on.
- **Picture page**: a video item is a player with the still as its poster, `preload="none"`.
- **Instagram videos**: `scripts/instagram-clips.ts` makes a clip beside each published video
  with ffmpeg (same numbers as above) and records it as `clip` in `posts.json`. It reads only
  `assets/photos/instagram` and `src/content/instagram/posts.json`.

## Left to the builders

Names inside each file, CSS, the exact words of refusals (plain, no jargon), tests.

## Known limits

- The converting runs in the phone's browser. It was tried in desktop Chrome only (H.264,
  HEVC, WebM, rotated and 4K inputs all worked). iPhone and Android browsers are untried.
- An iPhone before iOS 26 cannot encode sound. Sound that is already AAC (a phone's own) is
  copied as it stands, so it is kept there too; any other kind is left out on such a phone and
  the row says so. (The first build asked for a bitrate, which forces encoding and would have
  dropped the sound of every video on those phones. Fixed after review.)
- The server's check is tied to Mediabunny 1.66.8 (see above).
- A later part of a video is the middle of a file, so the server can only check its size and
  that it is not the start of another file. It can only ever be saved as part of a video: a
  photograph has a receipt of its own kind (`photo`, signed by `/api/admin/photo` once it has
  cleaned the file), and the entry, new-entry and picture saves take nothing else for one. The
  receipt travels in the answer's `token`, which the page hands back unread, so a page that was
  open when the site was updated can still add photos. One added before the update is refused
  by name, to take out and add again.
- Parts are not tied to their first part, and receipts do not expire. Swapping parts by hand
  gives a broken video, not a leak.
