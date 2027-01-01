# Design plan

Written before any UI code, per §10. Checked against the §6.4 avoid-list at the end.

---

## 1. The organising idea

> **You read on snow. You navigate in the dark.**

Two surfaces, and the split does real work rather than decorating.

**Reading surfaces are pale and quiet.** `--snow` ground, `--paper` for raised cards,
`--ink` text, Source Serif 4 at 19px on a 68–72 character measure. These are 800–3,000
word reads; nothing may compete with them. No accent colour appears in running prose
except on links.

**Navigation and data surfaces are dark.** `--ink` ground, `--rime` for interactive
elements, `--headlamp` reserved for *the one thing you are looking at now* — the current
day on a route line, the current trip on the archive spine. This is the beam. If it is
used for anything decorative it stops meaning anything.

On a trip's map the *shape* of a leg says how it was travelled (`LINES` in
`src/scripts/journey-map.ts`, and the same shapes in its key, `src/components/WayLine.astro`).
Its colour still says only how far along you are, so no kind of travel gets a colour of its own.
A layover or a change on the way (an entry's `via`) breaks the journey into legs, each with its own
shape, at a small hollow dot with a name: smaller than a stop, because there is no entry about it.

A trusted reader's badge under an entry is the one small dark thing on a reading page: a
stitched patch in ink and rime, never in headlamp, which is still only the beam.
Andy's and Beth's own replies carry the plain word "Author" in a thin rime outline: a label,
not a decoration. Replies step in once, along a rule, and never again.

That gives the palette logic in §6.2 a job: the warm/cold pairing is not a colour scheme,
it is the difference between light you are given and light you carry.

## 2. The signature element, made honest

§6.1 asks for one drawn route line in three roles, always carrying data. The archive as it
actually exists breaks the literal version: **one trip of thirteen has elevation data.**
An elevation profile that is flat and meaningless on twelve trips is decoration, which is
exactly what §6.4 forbids.

So the line is defined by what it always has, and gains detail where detail exists:

| | X axis | Y axis | Nodes |
|---|---|---|---|
| **Always** | elapsed days across the trip | flat baseline | one per entry, spaced by real date gaps |
| **With elevation** (2024 Karakoram) | elapsed days | elevation, to scale | day markers at their true altitude |

The date spacing alone is informative — it shows the rest days, the travel gaps, the
stretch in the Karakoram where entries come every single day. On the trek, the same line
rises to 18,500 ft and drops to 15,100. One graphic, degrading truthfully.

Its three roles are unchanged from the brief:

1. **Trip page** — horizontal, full content width, the trip's shape.
2. **Entry page** — the same path rotated vertical, in the left margin, sticky, showing
   where you are. Collapses to a slim top progress bar under 900px.
3. **Archive page** — the spine, 2009 at the top, now at the bottom, each trip a node.

It draws itself once on load, ~1.2s `stroke-dashoffset` ease-out, nodes appearing as the
line reaches them. Rendered complete and immediately under `prefers-reduced-motion`.
It is inline SVG generated at build time from real frontmatter — no client JS, works with
JavaScript off.

## 3. Type scale

| Role | Face | Size / spec |
|---|---|---|
| Trip title | Archivo Expanded 700 | `clamp(2.5rem, 6vw, 4.5rem)`, tight leading, wide tracking |
| Section head | Archivo Expanded 600 | 1.5rem, uppercase, letter-spaced |
| Entry title | Archivo 600 | `clamp(1.9rem, 4vw, 2.75rem)` |
| **Body** | **Source Serif 4** | **19px / 1.65, max 68ch** |
| Data | JetBrains Mono 500 | 0.8125rem, uppercase, `+0.06em` tracking |
| Caption | Source Serif 4 italic | 0.9375rem, `--stone` |

The mono is load-bearing, not texture. Every elevation, distance, coordinate, date and day
number is set in it, because that is what those numbers were when they were written down —
GPS readouts and logbook entries. It is the one thing that makes a 2011 hangover post and
a 2024 summit push feel like the same record.

## 4. Wireframes

### Trip page — "trailhead"

```
┌──────────────────────────────────────────────────────────────┐
│ CLEATUS & THE WEST VIRGINIAN   Trips · Map · Archive · About  │  ← nav, once
├──────────────────────────────────────────────────────────────┤
│                                                              │
│   ░░░░░░░░░  hero, 52vh not 100vh, image bleeds full width   │
│   ░░░░░░░░░  title sits BELOW it, not centred on top of it   │
│                                                              │
├──────────────────────────────────────────────────────────────┤
│  K2 PAKISTAN & SE ASIA                     ← Archivo Expanded│
│  29 JUL – 11 SEP 2024                      ← mono, --stone   │
│                                                              │
│  Two sentences of summary, serif, 60ch.                      │
│  → Start here: Day 9 Gondogoro La                            │
├──────────────────────────────────────────────────────────────┤
│ ▓▓▓ DARK PANEL ▓▓▓                                           │
│  25 ENTRIES   85 MI TREK   18,500 FT   4 COUNTRIES  ← mono   │
│                                                              │
│      ╭─╮                    ●18.5k                           │
│   ●──╯ ╰──●───●──╮      ╭──╯     ╲                           │  ← route line
│  D1      D3   D5  ╰──●──╯  D9     ●D11        (draws once)   │
│  ─────────────────────────────────────────────               │
│ ▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓                                           │
├──────────────────────────────────────────────────────────────┤
│  ┌────┬───────────────────────────────────────────────────┐  │
│  │IMG │ DAY 1 · 29 JUL · 13 MI · 10,500 FT      ← mono    │  │
│  │ or │ Turning 50 in the Karakorum        ← Archivo      │  │
│  │ ▁▁ │ "Askole to Jhula. We left at first light and…"    │  │
│  └────┴───────────────────────────────────────────────────┘  │
│  ┌────┬───────────────────────────────────────────────────┐  │
│  │    │ DAY 2 · 30 JUL · 13 MI · 11,500 FT                │  │
│  ...  forward chronological. Day 1 first. Always.            │
├──────────────────────────────────────────────────────────────┤
│  CAST        Azam — guide · Ali — guide · … (people coll.)   │
│  AFTERWARD   link to retrospective if one exists             │
└──────────────────────────────────────────────────────────────┘
```

The thumbnail cell collapses to a thin mono rule when a trip has no photographs, so the
two image-less trips read as deliberate rather than broken.

### Entry page

```
┌──────────────────────────────────────────────────────────────┐
│ CLEATUS & THE WEST VIRGINIAN   Trips · Map · Archive · About  │
├────┬─────────────────────────────────────────────────────────┤
│    │  K2 PAKISTAN & SE ASIA ›                    ← mono, sm  │
│ ●D1│  Day 9 Gondogoro La (GG La)!                            │
│ │  │  BETH · 18 AUG 2024                                     │
│ ●D3│  ┌───────────────────────────────────────────────────┐  │
│ │  │  │ ALI CAMP → KHUISPANG                    ← mono    │  │  leg block:
│ │  │  │ 6 MI · 67 MI TOTAL · ▲18,500 FT · ▼15,100 FT      │  │  structured,
│ ◉D9│  └───────────────────────────────────────────────────┘  │  not italic prose
│ │  │                                                         │
│ │  │  Up at 11 for our 11:30 PM departure. The entire camp   │
│ │  │  was bustling with nervous energy and people probably   │  ← 68ch serif
│ │  │  didn't get much rest…                                  │
│ │  │                                                         │
│ │  │  ┌─────────────────────────────────────────────────┐    │
│ │  │  │  ░░░░░░ photo, interleaved where it belongs ░░░ │    │  ← the single
│ │  │  └─────────────────────────────────────────────────┘    │    biggest
│ │  │  caption, serif italic, --stone                         │    reading win
│ │  │                                                         │
│ │  │  ╭──────────────────────────────────────────╮           │
│ │  │  │ ⓘ GONDOGORO LA  A 5,585 m pass linking   │           │  ← <Aside>
│ │  │  │   the Baltoro and Hushe valleys…         │           │
│ │  │  ╰──────────────────────────────────────────╯           │
│ ●D11  … prose continues …                                    │
│ ▲  │                                                         │
│rail│  ┌──────────────────┬──────────────────┐                │
│stky│  │ ‹ DAY 8          │          DAY 10 › │  ← forward    │
└────┴──┴──────────────────┴──────────────────┴────────────────┘
```

Under 900px the rail becomes a 3px progress bar pinned below the nav; the prose keeps the
full width.

## 5. Motion

One orchestrated moment: the route line draws on load, once, on trip and archive pages.
Everywhere else, 150ms on hover and focus only. `prefers-reduced-motion: reduce` renders
the line complete with no animation. Nothing animates on scroll.

**The trips page and the home page are the exception (November 2026).** Andy asked for
both to be livelier. The trips page opens on the trip they are on, or the latest one, and
stays there; pressing Play turns through every trip once above the strip of years and
comes to rest on that trip again (December 2026: until then it opened on the featured
trip and turned on its own). The home page moves on its own: it counts down to the next trip and
runs a slow reel of what is pinned to the map. (It also led with one picked trip, "Start with this one", until Andy had it taken
out on 30 December 2026.) The limits that still hold there: nothing is tied to scrolling, every number shown is a real one
(a clock to a departure date, not a count-up), `--headlamp` still marks only the thing
being looked at, a visitor who picks something stops the turning, and
`prefers-reduced-motion` stills all of it. Reading pages are unchanged.

**The cards in "Every trip" play (December 2026).** Andy asked for the row on the home page
to have the moving pictures the trips page and the reels have. Each card goes through up to
eight of its own trip's photographs: the cover, then the first of each entry, spread over the
trip. A trip with only a few of those shows every photograph in its entries, and one with
almost none shows its Instagram posts; a trip with no photographs keeps its panel. Each
photograph drifts slowly in or out and stays about four seconds, and they join the way a
reel's shots do: melt, whip, zoom through. The cards take turns, so one changes at a time and
a wave runs along the row. It follows the reel's rules: a 44px Pause button beside the arrows
from the first moment, rest off the screen and in a hidden tab, and with "reduce motion" or a
browser saving data nothing is fetched or moves until Play. Only cards on the screen fetch,
one photograph ahead. (`src/lib/sequence.ts` picks them, `src/lib/film-row.ts` plays them.)

**The trip in motion (December 2026).** Under the introduction the home page leads
with the trip they are on, or between trips the latest one. Its title goes by the
trip's dates: "Where are we now" from the first day to the last, "Most recent trip"
from the day after. That title, "Every trip", "The world we've experienced", "… By experience" and "… By the numbers"
are one size (`.band__title`), on whatever ground each is on. It shows where they are, how it
felt (a small dial for each of the five meters, all the same size), and the newest
entry. It is an instrument panel on ink, and it keeps the rules above. The day of the trip is a real count that the reader's own
clock moves on; each needle swings up to its reading once and then holds; the one
gold mark is the place they are now, with a ring that opens twice and then holds
still, and once the trip is over that mark is an ordinary stop and nothing on the
panel is gold (the panel is plain ink, and the day they are on is in rime). The
dials are drawings for the eye only: the heading and the word under each one say
the same thing to a screen reader, once. A meter
with no reading says "Not rated yet" and has no needle; a trip with no place says
"No pin yet". Nothing is estimated: the place is the one the newest entry carries, and a needle is the latest rating (the trip's average once they
are home). The map is drawn when the site is built (`src/lib/locator.ts`), so it
costs no script and no tiles.

**By the numbers, on the home page (December 2026).** Under the themes, six figures from the
numbers page as lines in a logbook: the figure in mono, then what it counts, with a link to
where it comes from. They are worked out by the same code as that page (`computeMetrics`),
and what the map's band already says is not said again. Not a row of big numbers, for the
reason in §6.

**The trip reel (December 2026)** is the other thing that moves by itself, on the pages of the
trips that have one: §11.

## 6. Checked against §6.4

| Forbidden | Status |
|---|---|
| Cream + high-contrast serif + terracotta | Not present. Ground is `--snow` #EDF1F3, a cold pale grey-blue. No warm neutral anywhere; the only warm value in the system is `--headlamp`, used as a point accent. |
| Numbered markers where content is not sequential | Day numbers appear **only** on the 2024 Karakoram trek, the one genuinely sequential run. Every other trip is marked by date. Trip cards are not numbered. |
| Parallax, scroll-jacking, animated counters, gradient text | None. The only animation is the one-shot line draw. |
| Full-viewport hero + centred text, every page | Hero is 52vh, on trip pages only, and the title sits **below** the image rather than floating over it. Entry pages open on type. A trip with a reel (§11) opens on up to 78% of the screen's height, with the title still below it. |

### Self-critique — what I changed and why

Two things in my first pass were the generic answer, and I rewrote them.

**The stat strip was a row of big numbers.** Four large numerals with small labels under
them is the house style of every SaaS landing page, and §6.4 rules out animated counters
for the same reason. It is now a single line of mono at caption size on the dark panel,
reading like an instrument label rather than an achievement. The numbers are evidence,
not a scoreboard — nobody walks 85 miles to a stat card.

**The entry list was a three-across card grid with a big thumbnail.** That is a blog
archive template, and it fails this material twice: it breaks the sequence a trek depends
on, and it collapses on the two trips with no photographs at all. It is now a single
forward-ordered column of full-width rows with a small fixed-size thumbnail cell — which
degrades to a mono rule when there is no image, keeps Day 1 unambiguously first, and lets
the leg stats sit on the same line as the title where they can actually be compared
down the column.

I also rejected the literal reading of the elevation-profile signature element, for the
reason given in §2 above: it would have been a flat, meaningless graphic on twelve of
thirteen trips.


## 7. Logbook by headlamp — the November 2026 pass

Andy asked for the whole site to be pushed further without changing who it is. The palette,
the three faces and the night/snow split all stay. What goes is the template chrome that had
crept in: tracked capitals on every small label, facts strung together with middle dots,
an arrow on the end of every link, and eyebrows that repeat what the content below already says.

### Tokens

| Name | Value | Job |
|---|---|---|
| Night ink | `#12161c` | Navigation and instrument surfaces |
| Snow | `#edf1f3` | Reading ground |
| Paper | `#f8fafb` | Raised surfaces on snow |
| Headlamp | `#ffc24b` | The one thing being looked at, on dark only (`--ember` `#8f6000` on light) |
| Rime | `#7fd8e8` | What you can click, on dark (`--rime-on-light` `#186e7f` on light) |
| Stone | `#545c66` | Secondary text on light (`--stone-on-dark` `#7b8592` on dark) |

Type scale: a major third from the 16px rem, as `--text-step--2` … `--text-step-6`
(0.64 / 0.8 / 1 / 1.25 / 1.563 / 1.953 / 2.441 / 3.052 / 3.815 rem). Body prose keeps 19px.
New sizes come from the scale; existing `clamp()` titles may stay where they already land
on it at their ends.

### The rules

1. **Mono means a measurement.** `.mono` is for dates, distances, heights, counts, day
   numbers, coordinates. It is never uppercased or tracked (the global rule no longer does
   either; don't add `text-transform: uppercase` or `letter-spacing` back locally). A word
   that isn't a measurement — a button, a section name, a status like "Up next" — uses
   `.ui` (Archivo at text width, 600) in sentence case.
2. **Labels earn their place.** Delete an eyebrow when the content under it already says
   what it is ("Written up" over a list of written-up countries can stay; "Most recent"
   over the most recent trip's dates can go). A section heading is a real heading
   (`.ui` or `.display`), in sentence case.
3. **Readouts, not dot strings.** Several facts on one line go in a `.readout` wrapper with
   each fact as its own element (`<span>`); the separator is drawn by CSS. Never join facts
   with `' · '` in markup or in a JS string. A fact that reads as a sentence can simply be
   a sentence ("25 entries over 45 days").
4. **Say what happens.** Links and buttons are named for their result ("Open the trip",
   "Read this day"), with no trailing `→`. Arrows stay only where they mean direction:
   from → to on a leg, ‹ › earlier/later, ← → on a carousel.
5. **One beam.** Gold marks the single current thing in a view, nothing decorative.
6. **One bold element.** The route line. Everything around it stays quiet.

### Checked against the defaults

A near-black page with one bright accent is a stock look; here it is the headlamp idea §1
set out before any of this, so it stays. The tracked-caps mono labels, middle-dot strings
and trailing arrows were defaults rather than choices, and those are what this pass removes.

## 8. Admin analytics

The admin analytics page is the dark, data-dense page; it breaks §6.4's counter ban on purpose.
Since December 2026 the rest of the admin wears its look too (§9).

- **Surfaces.** Page ground `#12161c`, panels `#171c23` with a 1px `#2a323c` border. Text `#edf1f3`, secondary text `#7b8592`, clickable text rime `#7fd8e8`.
- **Colour roles** (`VIZ` in `src/admin/analytics/palette.ts`, exposed as `--an-*`): `series` teal for the one thing plotted, `context` grey for comparison and de-emphasis, a five-step `heat` ramp for intensity, and `good`/`warn`/`poor` for status (always with an icon and a label), `up`/`down` for a change on the period before (with ▲/▼), and `hot`, the click map's red, drawn only over the light page preview.
- **Headlamp.** Gold `#ffc24b` marks only the current selection: the chip, the selected row, bar, node or globe dots. Never decoration.
- **Count-up.** The KPI numbers count up over 700ms with an ease-out, once per change of value. This overrides §6.4's counter ban for this page only; `prefers-reduced-motion` turns it off.
- **Changing colours.** Edit `palette.ts` only, then re-check with the dataviz skill's `scripts/validate_palette.js` (dark mode, surface `#171c23`).

## 9. The admin

Andy asked for every admin page to look and feel like the analytics page, built from React
components (December 2026). The admin is the instrument side of the site, so it takes the
night surfaces everywhere; the public pages are untouched.

- **One kit.** `src/admin/ui` holds the building blocks (`Page`, `Panel`, buttons, the
  one-of-several switch, fields, rows, bars, figures, `Dialog`) and `kit.css` draws them.
  A page is a React component in `src/admin/views`; its `.astro` route only checks the
  session, reads the content and hands over plain facts. A page with nothing to do is drawn
  on the server and sends no script.
- **Surfaces and colour.** §8's, from `palette.ts`, set on `<body>` by `AdminLayout`. No
  light-theme token appears in an admin view.
- **The one light surface** is an editor's preview: it shows the page as readers will see
  it, so it keeps the snow ground and the reading type inside a hairline frame.
- **Gold is one thing.** The primary button of a view (Save, Publish), or the current
  selection. States that can be on several at once (ticked tags, chosen rows) are teal.
- **Type.** Interface words in Archivo at text width (`.ui` for headings and buttons), mono
  for measurements, and the page's lede in the reading face, as on the analytics page.
- **Touch.** Written for 375px first. Anything tapped is 40px tall or more; every field is
  16px text, so a phone never zooms on focus.
- **Text, not HTML.** What the admin shows comes from files and from readers. It is drawn as
  text; the editor preview is the only place server-made HTML is put on the page, in one
  named file (`src/admin/ui/api.test.ts` keeps the list).
- **The three editors** (entry, trip, picture) are built from the same parts, in
  `src/admin/views/editor`: the place box and its position checks, photo adding, the grammar
  check, the preview, the list of problems, and the review of changes before a save.
  - **The bar at the foot** stays on screen. It says where things stand in one line (unsaved
    changes, a problem to fix, a position still being checked) and holds the one gold button.
  - **Review before a save.** The gold button opens a list of what will change, struck
    through and underlined as well as coloured; the save itself is in that dialog.
  - **Typed text is the box's own.** The long text boxes are not redrawn per key, and what
    was typed before the script arrived is kept (`kept-typing.ts`): React would otherwise
    put the saved text back when it wakes the page.
- §7's rules hold here as everywhere: mono means a measurement, no trailing arrows, no
  facts joined with middle dots.

## 10. Video

Andy asked for video on the map: a light version there, the heavy one on a tap (December
2026), then in entries. A video belongs to a picture or an entry and is listed as its
still, so every page that knows nothing of video shows a photograph.

- **Three files.** A still, a small silent clip (the first 6 seconds, 480 on the long side)
  and the full video (720p with its sound, up to a minute). The numbers are in
  `src/admin/video-rules.ts` and nowhere else.
- **Nothing heavy unasked.** No page requests a full video until a reader presses to play
  it. The map's card plays the clip; **Play with sound** opens the full video in the
  viewer. A picture's page, or an entry's, shows the still until its own play button is pressed.
- **Motion.** The clip is silent, small and loops only while its card is open. With
  "reduce motion" set it does not play at all: the still shows, under the same button.
- **The marker** for a post with a video is a film camera, unless the post has a moment
  icon of its own.
- **Made on the phone, checked on the server.** The editor makes the three files
  in the browser, so no original is ever sent. The server takes a video file only if it is
  laid out exactly as the editor makes them, with nothing in it but pictures and sound
  (`src/admin/mp4.ts`, an allow-list like `mdx.ts`). A box it has not been told about is
  refused, whatever it is for.
- **In parts.** A full video is too big for one request, so it is sent and stored in parts
  and joined by the build (`scripts/join-video.ts`) into `public/video`, which git ignores.
  A video that will not join is left out with a warning; it never fails a deploy.
- **In an entry** a video is a `<Video>` line naming its still (`src/components/Video.astro`),
  at a photograph's sizes and with a photograph's caption. An upright one stops short of the
  screen's height, so its controls are in view. If there is no video to play, the still
  stands as a photograph. An entry's video is not on the map, as its photographs are not.

## 11. The trip reel

Andy asked for a trip's photos and videos as a short moving opener, so a trip catches a
visitor in the first second (December 2026). It stands where the hero photo does, on the
trips that have one. The design is in `docs/superpowers/specs/2026-12-30-trip-reel-design.md`;
these are the rules the page keeps (`src/components/TripReel.astro`).

- **The still is the page's, the video is extra.** The page carries only the reel's first
  frame, asked for first, in a frame that already has its size. The video is made after the
  page has loaded, is drawn over the still from the same frame, and shows only once it is
  playing. So there is no wait and no jump, and if the video can't be had the still is a photo.
- **One cut.** Tall (3:4) on a phone held upright (under 700px wide), wide (16:9) everywhere
  else. 3:4 is what a phone's browser has room for above the page: a taller cut would lose its
  top there, and the editor would show a reel that no reader sees. A phone turned on its side
  changes to the other. Only the cut that fits is ever fetched.
- **Most of the screen, not all of it:** 78% of its height, so the start of the page shows
  below. The film fills the width where that costs about an eighth of the picture or less. On a
  wide, low window the whole film stands in a band of ink, because cropping would cut faces and
  the words. What a phone has to lose goes mostly from the top; the words are near the bottom.
- **Motion can be stopped.** A Pause button, 44px, from the first moment it moves, by mouse or
  keyboard. It rests off the screen and in a hidden tab. With "reduce motion", or a browser
  that says it is saving data (Chrome on Android does, Safari never does), nothing is fetched
  and nothing moves until **Play** is pressed, and a phone that won't start a video by itself
  shows the same still and the same button.
- **Silent.** A cut with a sound track is refused when it is saved.
- **What AI made is said to be AI's.** A shot can come in with a flight: three seconds of the
  camera going from one photo to the next over land that AI made up. Only between landscapes,
  never people, and one or two in a reel, so that it stays the trip. The page says under the reel
  "The flights between our photos were made with AI." in words that can be read out, and the
  build fails if a reel has a flight and its page doesn't say so. A flight starts and ends lying
  exactly over the two real photos, and wears the reel's filter as they do.
- **The words are pictures**, so nothing depends on them: the trip's heading, dates and
  summary are on the page as they always were.
- **Never a broken page, or a hidden photo.** A reel shows only when both videos and both
  stills are there and the right shape, and every photo in it is still on the site: one whose
  entry has been made a draft since takes the reel off the page. Otherwise the trip has the hero it had, byte for byte, and the build says
  why. `scripts/verify-build.ts` checks each page with a reel: its files are there, its still
  comes first, and no video would be fetched before the page is up.

## 12. Diving, and Flora & Fauna

Andy asked for more about the dive sites, the deepest dive at each, and a gallery of the
animals and plants (January 2027). Both pages gather what is already on the site:
`/diving/` from `src/data/dives.ts`, `/fauna-and-flora/` from `src/data/wildlife.ts`.

- **A depth is a record, never a guess.** It is on the page only if one of them wrote it
  down. Everywhere else says "not logged", and the chart leaves it out.
- **The chart hangs from the surface**, one line a dive, on the dark panel because it is data.
  Every line is labelled with its feet and metres, so nothing has to be read off the axis.
  The deepest is the one in headlamp. It is HTML and CSS: no JavaScript.
- **Every animal has its real common name and its Latin one.** From Andy's caption where he
  gave them; otherwise worked out from the photograph and the place, and marked `byEye` in the
  list. No further than the photograph can settle: a genus or a family where the species can't
  be told. What he called it himself ("Little dude") stays, in quotes, as the card's words.
- **A card opens as a window over the page**, from a click anywhere on it: the picture on one
  side, its name, Latin, whole story, place, date and entry on the other. It is the photo viewer
  (`src/scripts/lightbox.ts`) given a name to show, so arrows, swipes, Esc and videos work the
  same. It keeps one size from picture to picture, and its buttons lie over neither half.
- **Flora & Fauna is the trips page's sister**: the same full width, the same cards and the same
  chips (`src/styles/tools.css`), with square pictures, because most of the photographs are. The
  date sits with the place under the picture, never over it: Andy asked for it there, then took
  it back. The chips count what they would show with the other choices kept, and one that would
  show nothing is switched off. The tools appear only when their script runs; without it, the
  page is every card, kind by kind, and `#underwater` still lands on the first of its kind.
- **A phone gets twenty cards at a time.** One column of 156 is too far to scroll. The photo
  viewer still steps through every card that matches, shown yet or not.
- **Nothing outlives its source.** Take down a post or an entry and its photos and quotes
  leave both pages too, and the build carries on.
