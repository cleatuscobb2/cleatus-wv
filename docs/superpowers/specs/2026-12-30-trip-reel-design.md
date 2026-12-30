# Trip reel: design

Asked for by Andy 2026-12-30: turn a trip's photos and clips into a short animated walk through
it, with transitions and filters like the Prequel app, so a trip catches a visitor's attention
from the first second. He watched a sample made from the Vietnam photos and picked option 2 below.

## What it is

A silent moving opener of about 20 seconds at the top of a trip's page, where the still photo is
now. About ten shots, each drifting slowly, joined by quick moves, with one filter over it all,
the trip's title, and a place and a date as it goes along.

## Goals

- Andy or Beth can make one in the admin, on a phone or a laptop, starting from a suggested set.
- It costs nothing to make, and nothing leaves the site to make it.
- Two cuts from one plan: tall (3:4) for phones, wide (16:9) for laptops. A face isn't cut in half by either.
- The page is as quick as it is today: the still is there at once, and the reel follows it.

## Not goals

- Sound. The front page, the Trips page and the map. A timeline editor.
- Sending photos to Prequel: it has no service another site can use.

## Would make it a failure

- A page that waits for the reel, or shows a black box when there is something wrong with it.
- Motion nobody can stop, or motion for a reader whose device asks for less.
- A photo that shows what wasn't there, in the free part. (AI joins are the second part, below.)
- A build that fails because of a reel.

## Approaches considered

1. Like the sample: movement, joins and filters made in the browser. Free.
2. **That, and later AI morphs on two or three joins between shots without people (chosen).**
   About $1-3 a trip with retakes.
3. AI on every join. Up to about $8 a trip with retakes, and places that never existed.

The free part is made in the browser, as a video's own files are (Mediabunny, WebCodecs), and not
by the build or by the server: the build has no video tools, and a server would need paid time.

## Making one: `/admin/trips/<trip>/reel`

Opened from a "Trip reel" panel in the trip editor. Top to bottom:

- **The reel itself**, playing in a canvas, in the shape chosen by "Phone | Laptop".
- **Shots**, in order, as a row of pictures. A new reel starts with one from each entry, spread
  over the trip, with a video first when there is one. A shot can be moved earlier or later,
  swapped for any photo or video the trip already shows (not a draft's), or removed. 3 to 14.
- **The chosen shot**: tap the picture to set what stays in view; "Show the whole picture" (on a
  soft copy of itself, where the shape doesn't fit); how long it lasts; for a video, a slider for
  the moment it starts; its words (place) and small words (date), filled in from the entry; how it
  comes in (Cut, Whip, Zoom through, Melt).
- **Filter** for the whole reel, each shown on the trip's own picture: As shot, Warm film, Faded
  print, Neon night, Mountain air, Camcorder, Black & white.
- **Save**: makes both cuts here, sends them, and publishes. "Remove the reel" puts the still back.

## On the page

- The still is the reel's first frame and holds its place, so nothing moves when the reel starts.
- The reel is fetched only after the page has loaded, and only the cut that fits the screen. It
  plays muted, inline, on a loop, and rests while it is off the screen. There is a Pause button.
- With "reduce motion" or "save data" on, it stays a still with a Play button.
- The page's heading stays under it, for search and for screen readers.
- No reel, or one whose files are missing: the still photo, as today.

## What is kept

- `src/content/reels/<trip>.json`: the plan (so it can be opened and changed) and what its two
  files are. The shape is `Reel` in `src/admin/reel.ts`.
- Each cut is a full video and its still, exactly as a video in an entry is kept, under
  `reels/<trip>/NN-tall` and `NN-wide`, with no light clip. About 4 MB each, in the public
  repository for good. A new save takes the next numbers and deletes the old videos.
- The server trusts only its own receipts for the files, and takes a shot only if it is one of the
  trip's own photos or videos already on the site.

## Second part: AI morphs

- Through Vercel's AI Gateway: no key to look after, but Andy adds the credit himself.
- First a test on three pairs of his own photos, once he has said yes to the cost.
- Only between shots he marks as having no people in them. Only the two pictures are sent, never
  a name, a place or a position. The price is shown before each one, and a daily limit holds it.
- What comes back is encoded again in the browser like any other video.
- The trip page says, in small words, that some moves between places were made with AI.

## Knowing whether it helped

The admin's analytics already counts, for each page, how many visitors who landed there left
without going further. Note a trip page's number before its reel, and look again after two weeks.
