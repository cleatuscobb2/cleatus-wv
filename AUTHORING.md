# Writing on this site

For Beth, mostly, and for Andy. Written assuming you are tired, cold, on a phone,
and the wifi costs 400 rupees an hour.

**The short version: make a text file, put three lines at the top, save it in
`content/inbox`. That's it. Everything else on this page is optional.**

---

## On the trail — the way that always works

You need a text editor and nothing else. No internet, no build, no commands.

Make a file called anything you like, ending in `.md`, and save it into
`content/inbox/`:

```
---
title: The bee that almost killed me
date: 2026-01-05
author: beth
---

Write here. Just type. Blank line between paragraphs.

Swear as much as you like — nothing is spellchecked, corrected, or tidied up.
That is deliberate. The voice is the point.
```

Three lines at the top, between the `---` fences:

| Line | What to put | If you leave it out |
|---|---|---|
| `title:` | Whatever the entry is called | The filename is used |
| `date:` | `YYYY-MM-DD` | Today |
| `author:` | `beth` or `andy` | `beth` |

Next time anyone runs the site, those files turn into real entries automatically,
in the newest trip. **Your original file is moved, never deleted** — it ends up in
`content/inbox/promoted/`.

That is the whole offline flow. You can stop reading here.

### If it's not the newest trip

Add a `trip:` line. The names are the same as the web addresses:

```
trip: japan-2022
```

### If it's a numbered trek day

```
day: 9
```

Only the Karakoram trek uses day numbers. Everything else goes by date.

### If Beth cried

```
bethCried: true
```

It gets counted, listed on [/beth-cried-here](https://cleatusandthewestvirginian.com/beth-cried-here/),
and, once there are coordinates, marked on the map. Entirely straight-faced.

### If it isn't finished

```
draft: true
```

Drafts are kept out of the built site until you set it back to `false`.

---

## At home — with a computer

### Start a new trip

**From any browser:** start writing its first entry (**New entry**), open the
**Trip** list and choose **+ New trip…** at the bottom. Give it a title, a start
date and its countries — the short name, end date and summary can wait. The
trip goes on the site together with that first entry, as one change, and then
appears under **Trips**, where its summary, hero photograph and end date can be
filled in whenever you like.

**On the laptop with the repo**, do this once per trip, before the first entry:

```bash
npm run new:trip -- --title "Torres del Paine 2027" --countries CL,AR
```

It writes `src/content/trips/<slug>.mdx` and makes the entries folder, so you can
add entries straight away. Options: `--short` (the name used in nav and on cards),
`--slug`, `--start`, `--end`, `--regions`.

Countries are two-letter codes — `CL`, `AR`, `NP`. Every country in the world is
already known to the site (`src/data/countries.ts`), so a new one appears on the
map and in Places without anything else to do. A few that are too small for the
map's outlines — Andorra, Liechtenstein, the Maldives, Singapore — are drawn as
dots instead.

### Travel with no entries

The map counts everywhere you've been, not only the trips written up here. That
list — copied from Andy's "Countries I've Been" spreadsheet — lives in
`src/data/been-to.ts`: one line per country, with the months you were there
(`FR: ['2019-06', '2019-08']`). Countries in it with no entries are shaded a
darker teal on the map, and each month shows as a dot under the trips on the
timeline. To add a trip, add its month to the country's line (or a new line). A
month still in the future is left off until the site is next rebuilt after it.

The same file feeds the Numbers page — the year-by-year count, most-visited
countries, and the spreadsheet's tick boxes (`FLAGS`: dived, Muslim-majority,
communist at the time, lived in). Tick a new country by adding its code to the right list.

**Cities and places.** Every place an entry is pinned to (its "Where") is already a
dot on the map, named once you zoom in. For the towns you went through and never
wrote about, use **Map places** in the admin: paste a list, one place per line —
`Prague, Czech Republic 1988`, `Luang Prabang 2007 — the night market` — press
*Find them*, untick any wrong matches, and save. They're kept in
`src/content/places/visited.json` and show as yellow dots. A place in a country
that isn't in `been-to.ts` gets a warning; add the country there too. Add `(dive)` to a line, or tick 🤿, for a dive site: it gets a dive marker, and the
country's catch-all "Dived in …" marker goes away.

**Instagram.** Posts come from Instagram's *Download your information* export (JSON). `npm run ig -- import --from "<folder>" --account <name> --author <Andy or Beth>`, then `npm run ig -- geocode`, then `npm run ig -- review` for the review page. Nothing goes on the site until it's ticked there and published: the catalogue, your ticks and the home locations stay in `../cleatus-wv-instagram`, outside this public repo, and posts near home are refused. A published post gets a 📷 marker on the map and, if it has a trip, a place on that trip's page. To correct a wrong pin or attach a post to one entry, edit its line in `../cleatus-wv-instagram/decisions.json` (`pin`, `place`, `country`, `entry`, `onGlobe`) and publish again: a post with an `entry` shows on that entry instead of the trip's list.

**Analytics.** `/admin/analytics` shows where readers are, what they read, how long and how far, what they click (a click map over each page), where they came from, repeat visits, searches and page speed, with suggestions on the first tab. It's anonymous counts only (`src/admin/pulse.ts`), the About page tells readers what's counted, and your own signed-in visits don't count. Under `npm run dev` nothing is collected unless `PUBLIC_PULSE=1` is set. To show Vercel's numbers too, set `VERCEL_ANALYTICS_TOKEN` in Vercel; the Vercel tab has the steps.

**US states.** Home isn't counted among the countries, so the map shades the US by state instead. The states not yet visited are listed in `src/data/us-states.ts` (`NOT_YET`); take one off the list once you've been.

Then open the trip file and write the **summary** — two sentences, your words.
That's the only part nothing else can do for you.

### Editing a trip

**From any browser:** <https://cleatusandthewestvirginian.com/admin/trips> lists
the trips and what each still needs. Open one to write its summary, fix its
names and dates, set its countries and "start here" entry, and pick its hero from
every photograph in the trip. **Review & publish** shows exactly what will change;
**Publish** saves it as one change and the live site updates a minute or two later.
Fixing the dates fixes the day count with them.

**What the Trips page opens on:** the trip you are on, going by its dates, or the latest
one when you are home. Its large photo is the hero you picked. Until you pick one it is
the first photo of your newest entry, as long as that is wide and sharp enough to fill
the frame; if not, the page looks back to the last one that is.

**By hand:** open `src/content/trips/<slug>.mdx` and change it. Everything is
editable: summary, hero image, dates, countries, `startHere`, `featured`.

**One thing to know.** `npm run gen:trips` recalculates the derived numbers —
day count, entry count, trek miles, highest point — for every trip. On a trip a
person has edited it refreshes *only those numbers* (the day count from the
trip's own dates) and leaves the summary, hero and dates alone. It knows from
either of these lines:

```
summaryNeedsReview: false
handEdited: true
```

The admin writes `handEdited: true` on every save. **If you edit a trip file by
hand, add `handEdited: true` yourself**, or the next run will replace what you
wrote. `summaryNeedsReview: true` just means the summary is still the imported
placeholder.

(`--force` overrides all of that and regenerates everything. There is rarely a
reason to use it.)

### A trip's reel

About twenty silent seconds of the trip's own photos and videos, moving, at the top of
its page where the hero photo would be. Open the trip in the admin and choose **Trip
reel**. Nothing leaves the site to make one, and it costs nothing.

- It can use anything the trip already shows: photos and videos from its entries, its
  pictures, and its Instagram posts. A draft's are left out until it is published. Add a
  new photo to an entry first, then to the reel.
- Tap a face in a shot and the words keep clear of it.
- Saving makes two videos, one for phones and one for laptops, about 4 MB each, and
  publishes them. The page shows the new reel when the site has rebuilt, a few minutes later.
- If you hide something that is in the reel later (its entry made a draft, or the photo
  taken out), the trip's page goes back to the hero photo by itself. The trip's editor says
  so, and which shot it is: change it, and publish the reel again.
- Saving again replaces the old videos. **Remove the reel** takes them off and puts the
  hero photo back. The still each video began with stays in the site's files, as any photo
  you take out does, but no page shows it. The hero is still what the Trips page and shared links show, so keep
  one picked.
- On the page it starts by itself, has a Pause button, and rests when it is scrolled
  away. For a reader whose device asks for less motion it is a still photo with a Play
  button. The same goes for less data where the browser tells the site: Chrome on Android
  does, and an iPhone doesn't.
- If a trip with a reel is showing its photo instead, look in the build's log for a line
  that starts with `reel:` or says a reel can't be made out. A broken reel never
  stops the site from being published.

**By hand:** `src/content/reels/<trip>.json` says what the reel is made of. To take a reel
off by hand, delete that file and `assets/video/reels/<trip>/`. Don't write or change
one by hand: the file has to match the videos it names.

### Changing an entry that's already written

There are three ways in, and they all open the same editor:

- **From the site itself.** While you're signed in, every entry page has an
  **Edit this entry** button in the bottom corner. Trip pages and picture pages
  have the same button for the trip or the picture. Readers never see it.
- **From the admin:** press **Entries** in the bar (or **Edit an entry** on the
  Overview). Everything you've written is there, newest first, drafts included —
  a draft has no page on the site, so this is the way to reach one. **Find**
  searches titles and opening lines; **Trip** narrows the list to one trip.
- **The newest few, by their date,** are listed on the Overview, under
  **Latest entries**, each with its own Edit.

A trip's editor also lists that trip's entries, and each row on **Tags &
bylines** has an **Edit** button.

In the editor, the text is on the left and how the page will look is on the
right, updated as you type.

The button on the site shows up once you've opened any admin page after signing
in, and goes away when you sign out or your sign-in runs out. If it sends you to "Not found", your sign-in
has run out: go to `/admin` and sign in again.

The text is checked as you go. If something would break the site — a curly brace,
a stray `<`, a tag the site doesn't know — it's listed under the text with its
line number (click the number to jump there), and saving waits until it's fixed.
**Formatting**, above the text, lists everything you can use. **Review & publish**
shows every word you changed before anything is saved.

### Check the grammar

Above the preview there is a **Check grammar** button. It reads the title, the
text and the photo captions, and underlines what it finds in the preview: red for
spelling (and for names and foreign words it doesn't know), teal for grammar,
orange for punctuation.

- **It only suggests.** Nothing changes unless you tap a fix. Tap an underlined
  word (or use the list under the preview), then tap the word you want. **Undo**
  puts it back.
- **Keep as written** leaves a suggestion alone and stops asking about it on
  this device.
- **It's right — remember it** is for names and foreign words: Sa Pa, banh mi,
  Askole. A remembered word is never flagged again, in any entry, for either of
  you. The list of remembered words is at the bottom, with an **×** to take one
  back.
- Keep typing if you like. The underlines follow the text, and **Check again**
  looks it over afresh.
- It is not a gate. **Review & publish** tells you if suggestions are still open,
  and you can publish anyway. The words are yours.

The same button is in the picture editor (title, story, captions and updates)
and the trip editor (summary and title).

**Who reads the words.** Pressing the button sends that page's text to
LanguageTool (languagetool.org), a free grammar service, from your browser.
Nothing is sent until you press it, and nothing is sent while you type. If a
Claude key is set for the site (see ADMIN-PLAN.md), Claude reads the text
instead: it understands place names and catches more, and if it can't answer,
the free checker takes over. The note under the preview always says which one
read it.

### Start a new entry

**From any browser:** sign in at `/admin` and press **Write a new entry** (or
**New entry** in the bar). Choose the trip, check the date, add a trek day if it
is one, write. **Add photos or video** (or drag them onto the page) puts them in where the
cursor is, in the order they were taken — straight off a phone is fine. They are
shrunk to the site's size, and **where each was taken is kept for the map**: it is
saved to the entry's `_coords.json`, exactly as `import:photos` does, while the
photo file itself is cleaned of all its hidden data.

**A video** goes in the same way, straight off the phone, up to **one minute** long (trim a
longer one on the phone first). It takes a minute or two to get ready, and goes into the
text by itself, where the cursor was when you chose it (after the end of a sentence you were
in the middle of, never through it); carry on writing meanwhile, but
keep the page open. On the page it shows a still until somebody presses play. What
happens to the file is the same as for a video on a picture: see
[Add a picture, or a video](#add-a-picture-or-a-video). In the text it is a `<Video … />`
line, which can be moved, captioned and sized like a photo's. **Taking that line out and
saving deletes the video from the site.** A video in an entry isn't put on the map; for
that, add it as a picture.

**How large a photo or video is:** pick Small, Medium or Full by **Size for new ones** before
adding them. Under that, **Photo sizes** (**Photo and video sizes** once there is a video) lists every one
in the entry, new or old, with
the same three buttons, and the preview shows the change at once. Full is as wide as the
text; Medium is about two thirds of that and Small under half (a little more on a phone).
Readers can still press any photo to see it large.

**Tags** sit above the text: tap the ones that fit (and **Beth cried**, where it
applies). They're the same tags as on the Tags page, and the same row is in the
editor for an entry that already exists.

Tick **Draft — not on the site** to save it without publishing; untick it later
in the same editor to publish. Photos and text land together, as one change.

(Photos from an iPhone in HEIC format open in Safari; in other browsers, export
them as JPEG first.)

**On the laptop with the repo:**

```bash
npm run new:entry -- --title "Day 12 Home"
```

It picks the newest trip and today's date, and prints the file it made. Options:
`--trip`, `--author`, `--date`, `--day`.

### Add photographs

Point it at the folder off your camera or phone:

```bash
npm run import:photos -- --from "D:/DCIM/100MSDCF" --trip k2pakistanseasia2024 --entry day-9-gondogoro-la-gg-la
```

It reads the EXIF, puts them in **the order they were taken**, writes them into
the right place, and prints the lines to paste into your entry:

```
<Photo src="/photos/k2pakistanseasia2024/day-9-gondogoro-la-gg-la/01-IMG_2702.jpg" caption="" />
```

Paste each one **where it belongs in the writing** — between the paragraphs it
illustrates. That is the single biggest improvement over the old site, where every
photo was dumped in a heap at the bottom.

Add `--dry` to see what it would do without touching anything.

> **Your photos still have GPS in them; the ones on the old site do not.** Squarespace
> and Google stripped it from all 755 archived images. When you import from the
> original files, `import:photos` writes the coordinates to a `_coords.json` beside
> them — those are the first real coordinates this site has ever had, and they are
> what will eventually put pins on the map. A position near home, or outside the
> trip's countries, is left out of that file. The photo files it writes carry no
> hidden data at all: each one is written out afresh, upright, with only the
> picture in it (a phone's HEIC comes out as a JPEG; one it can't read is left
> out and named, to export as a JPEG first).

### Add a picture, or a video

A picture stands on its own: a photograph or a few, a story, tags and a place. It
needn't belong to a trip. Sign in at `/admin`, open **Pictures**, press **New
picture**, then **Add photos or video**.

**A video** goes in the same way, straight off the phone, up to **one minute** long
(trim a longer one on the phone first). The page does the work before anything is
sent, so keep it open until the row says it has finished:

- it makes a small silent clip for the map and a full version with the sound, and
  picks a still to stand for the video wherever a photograph would;
- the original never leaves the phone, and the new files carry nothing but the
  pictures and the sound: no place, no camera, no names. The site checks that for
  itself and refuses a file that carries anything else;
- **Remove** on its row gives up on a video part-way. If the connection drops for
  long enough that it fails, **Try again** sends it without preparing it a second time.

On the map a picture with a video has a film-camera marker. Its card plays the small
clip, and **Play with sound** opens the full video. Nothing heavy is fetched until
somebody asks for it.

**To be on the map** a picture needs a position as well as a place name: press **Find on
map** by the place (or paste a latitude and longitude). With only a name it is on
Pictures and its trip but not the map, and the editor says so when you save.

As the globe turns, small cards open by themselves over the places it passes. Every
picture on the map takes its turn on them, Pictures and Instagram alike, and a video
plays its small clip on the card, without sound. Pressing a card opens what it is showing.
Turn the globe by hand and the cards stay with it: the places nearest the middle open as
they come round, and where you let go they go on taking turns. A press on the open sea
puts them away, and **Reset view** sets it turning again.

There is room for four cards at once on a laptop and two on a phone, so a picture won't
be up every time round. Tick **Always pop up on the globe** for one that should be: its
card opens each time the map comes round to it, and the others from that place follow it.
After about eight seconds it makes way if other places are waiting, so choosing one
doesn't keep the rest off. (An Instagram post is chosen with `"onGlobe": true` on its line
in `decisions.json`.)

A video is about 200 KB for each second, kept in the site's public repository for
good, which is why it stops at a minute. Removing a video from a picture (or its line from
an entry) and saving takes its files off the site.

(If a phone's browser can't prepare video, the row says so. Use the phone's main
browser, up to date, or add it from the laptop.)

### See it

```bash
npm run dev
```

Then open http://localhost:4321. It reloads as you type.

### Publish

```bash
npm run build
```

Then commit and push. Vercel does the rest.

---

## Things you can put in the writing

None of these need importing. Just type them.

**A photograph**

```
<Photo src="/photos/…" caption="Ali Camp, 3am" />
```

Add `size="small"` or `size="medium"` to make it smaller. With no size it is as wide as
the text.

**Two side by side**

```
<PhotoPair shots={[{src: "/photos/…a.jpg"}, {src: "/photos/…b.jpg"}]} caption="" />
```

**A run of them**

```
<PhotoStrip shots={[{src: "/photos/…1.jpg"}, {src: "/photos/…2.jpg"}]} caption="" />
```

**An explanation, without breaking the story**

```
<Aside term="Gondogoro La">
A 5,585 m pass linking the Baltoro and Hushe valleys. People die on the descent.
</Aside>
```

**A line worth pulling out** — once or twice per entry at most, or it stops working:

```
<PullQuote>We passed the fuck out.</PullQuote>
```

---

## Trek stats

If an entry is a trek day, this block puts the numbers in a proper panel at the top
instead of a line of italics:

```
leg:
  from: "Ali Camp"
  to: "Khuispang"
  distanceMi: 6
  cumulativeMi: 67
  elevationHighFt: 18500
  elevationLowFt: 15100
```

Leave out anything you don't have. It is fine for a field to be missing — it is not
fine to guess it.

## Tags

Only these words work, and the build fails if you invent one — that is on purpose,
so you never end up with `wildlife` and `animals` as two separate pages:

`trekking` · `altitude` · `glacier` · `wildlife` · `food` · `border-crossing` ·
`gear-failure` · `near-miss` · `city` · `rest-day` · `logistics` · `people` ·
`water` · `illness` · `weather` · `transport` · `culture` · `diving` ·
`celebration` · `history`

Each has an emoji (in `src/data/tags.ts`) — that's the icon on the maps.

```
tags: ["trekking", "altitude"]
```

To add a new one, put it in `src/data/tags.ts` first (with an icon).

### How it felt, and where

Beside the tags, every entry can say how the day felt and where it happened.
Both show on the trip page (the story, its map, the "read these first" picks and
the mood strip), on the globe at /map/, and on the front page.

- **How it felt** — five dials, 0 to 3: **Stress**, **Danger**, **Effort**,
  **Awe** and **Fun** (0 none · 1 some · 2 a lot · 3 off the charts). Leave one
  "not rated" if it doesn't apply. Fun is newer than most trips, so a trip's mood
  strip only shows it once an entry on that trip rates it.
- **Where** — a place name, plus a position for the map. There are four ways to
  give the position, and any entry can have one:
  - **Find on map**: type the place, press the button, pick the right match.
  - **Latitude, longitude**: type or paste the two numbers into the box under the
    place name. Press and hold a spot in a maps app to see them. It reads
    `21.0285, 105.8542`, compass letters (`21.0285° N, 105.8542° E`), and
    degrees, minutes and seconds. A pasted maps link works when it marks one
    exact spot (a dropped pin or a place opened in Google Maps, Apple Maps or
    OpenStreetMap, in the long form the address bar shows). A short share link,
    directions, or a search does not say exactly where, so it is refused and
    the numbers are wanted instead: a wrong pin is worse than none. Empty the
    box to take the position off again.
  - **Use where I am now**: the phone's own position, rounded to about a
    kilometre so the hotel's front door isn't on the map. It is only accepted
    in one of the trip's countries.
  - A photo whose camera recorded where it was taken fills it in by itself,
    under the same rule.

  Whichever way it arrives, the position is checked before it is used (the
  line under the box says "Checking that position…"), and Review waits for the
  answer.

  The place name is published exactly as typed, so it has to be a name:
  coordinates, a maps link or a map code in the name box are refused when the
  entry is saved. Typed there and followed by **Find on map**, they are moved
  to the latitude and longitude box and checked like any other position.

  **check it on a map** opens the position on OpenStreetMap. On the **Entries**
  list, a pin marks the entries that are on the map and **Not on the map** shows
  the ones that aren't.

**The front page leads with the trip you're on.** While a trip is under way it
shows *On the road now*, the day of the trip, **Where are we now** (the place
of the newest entry that names one, on a small map with the stops so far), a
dial for every **How it felt** meter (each reads the newest entry that rated it),
and the latest entry. So on the road, give each entry a place and fill in
**How it felt**, and the front page keeps up by itself. Between trips the same
panel shows the latest trip: where you went and its average on every meter.

**Home never goes on the map.** A position near home is refused, whatever way
it was given: before the page uses it, before any outside service (the
place-name lookup) is told about it, and again when the entry, picture or map
place is saved. A photo's position near home is left off and the photo kept.
For this to work, set `HOME_ZONES` in Vercel yourself: one or more
`latitude,longitude,kilometres` circles separated by `;`, for example two
homes as `lat,lng,25; lat,lng,25` (leave the kilometres off for 25). Each
circle has to be in the US; one that isn't is taken for latitude and longitude
the wrong way round, and nothing is saved until it is fixed. The setting lives
only in Vercel, never in this repository. A circle needn't be centred on the
house: put its centre a few kilometres off and make it wide enough to cover
home, and even its exact edge says nothing about where the house is.

**Until `HOME_ZONES` is set, no new position anywhere in the US is saved**, not
even one typed in or found by name, because there is nothing to measure it
against. That reaches about 50 km past the border and the coast, since a point
that close can't be told from one inside. Positions abroad work as usual, a place name can always be saved
without a position, and pins already on the site are left alone. On the laptop
the same check reads the homes from the private Instagram folder beside the
repository, so nothing needs setting there.

In the file they're one line each:

```
meters: {"stress":2,"danger":3,"effort":2,"awe":3,"fun":3}
location: {"name":"Concordia","lat":35.7436,"lng":76.5133}
arrivedBy: "foot"
```

**How you got here**, under **Where** in the entry editor, is what took you there from the
entry before: plane, train, bus, car, boat, bike or on foot. Pick whatever covered most of
the way. The trip's map draws that leg in its own line, with a key to them on the map: a
plane curves in long dashes, a train has sleepers, a bus runs between two lines, a car on
one, a boat leaves a wave, a bike is dash and dot, and walking is dots. A leg with nothing
chosen is a thin broken line and reads "Not noted", except a day with trek miles logged,
which counts as walked. The past trips were filled in on 29 December 2026 from what each
entry says; change any that's wrong.

A layover, or a change on the way, is a stop: press **Add a stop on the way**, name it, find
it on the map and say how you got there. Each stop is a leg of its own on the map, and
**How you got here** is then the last one. The entry itself has to be on the map too. In the
file they are one line, between `location` and `arrivedBy`:

```
via: [{"name":"Phu Quoc","lat":10.17,"lng":103.99,"by":"plane"}]
```

**The first pass was a machine's.** On 2 November 2026 every entry got a proposed
place, tags and dials, read from its own text, and "Beth cried" was set only where
the entry says so in as many words. Places are pinned to the town, camp or park,
not a GPS track, and the dials are a stranger's reading of your days — change
anything that's wrong in the editor.

**One entry at a time:** the row of tags above the text in the entry editor
(**New entry**, or open the entry from **Entries**).

**Tagging lots of entries at once — from any browser:**

1. Go to <https://cleatusandthewestvirginian.com/admin>, type your email, press
   **Send me a link**.
2. Open the email ("Your sign-in link"), click **Sign in**, then **Sign in** again
   on the page it opens. The link works once, for 15 minutes. You stay signed in
   on that browser for 30 days.
3. **Tags & bylines** shows every entry as one row, with a checkbox per tag plus
   Beth-cried and the byline. Tick down a column, press **Review & publish**,
   check the list, press **Publish**. The live site updates a minute or two later.

If two of you edit the same entry at once, the second save is refused rather than
overwriting the first — it tells you which entry, and nothing is lost on the site.

**On the laptop with the repo**, the same screen is at
<http://localhost:4321/admin/curate> under `npm run dev`, with no sign-in. There,
saving makes a local commit and **Publish to live site** pushes it — so run
`git pull` first if anyone has edited through the website since.

---

## Readers' comments

Anyone can leave a comment under an entry. **None appears until one of you
publishes it**, unless it comes from a reader you trust (below). When something is
waiting you get one email (at most one an hour) with a link to `/admin/comments`.
There: tick the ones to keep, press **Publish selected** (they show on the site a minute or two later), and
**Delete selected** for the rest — deleted ones aren't kept anywhere. A published
comment can be taken down again with **Take down**.

**Replies.** Every comment on the site has a **Reply** button, and a reply is shown indented
under the comment it answers.

- **You two:** on a phone or computer where you're signed in to the admin, press **Reply**
  on the entry's page, write, and **Send reply**. No name to type: it is signed Andy or Beth
  from your sign-in, carries a small **Author** mark, and is on the page a minute or two
  later. The form at the bottom works the same way for a comment of your own.
- `/admin/comments` has **Reply** too, on the waiting and the published ones. Replying to a
  waiting comment publishes it, with your reply under it.
- **Readers** can reply as well. Theirs waits for you like any comment, or goes straight on
  if you trust them. Nobody can get the Author mark by typing your name.
- A reply to a reply stays at the same indent and says whom it is to, so it still reads
  well on a phone.
- **Take down** on a comment with replies takes the replies with it; it says how many first.
- Readers aren't told when someone replies, since the site never asks for an email address.

**Trusted readers.** Press **Trust this reader** on a waiting comment and everything they
have waiting is published. From then on, what they send goes on the site by itself, a
minute or two later, and you get an email saying so (at most one an hour).

- Their comments wear a badge, **Honorary West Virginian**, beside their name. Ones they
  sent before you trusted them don't have it: press **Badge … earlier comments** beside
  their name in the list of trusted readers. It lists the comments first, since anyone
  could have typed that name.
- It is the phone or computer that is trusted, not the name: names are on the site, so
  anyone could type one. On a new phone, or after clearing their cookies, their first
  comment waits for you again.
- Anyone else using that same browser is trusted too.
- **Stop trusting**, in the list of trusted readers, makes their next comments wait. What
  they have already posted stays up, badge and all; use **Take down** for that.
- Past 40 of these in a day, the rest wait for you, because every one updates the whole
  site and Vercel's free plan allows 100 updates a day.

One internet connection can send 30 comments an hour. After that the reader is asked
to try again later, and what they wrote stays in the box.

Only a name and the words are published, and no email address is asked for. Sending a
comment leaves a cookie in the reader's browser, which is how a trusted one is known
again; it is never published. Comments always show as plain text, so nothing a
stranger types can change the page.

---

## When something goes wrong

**"Unknown trip"** — the `trip:` line doesn't match. Run `npm run new:entry` with no
options to see the list.

**The build fails after you added a tag** — it isn't in the vocabulary above.

**A photo doesn't show** — the path must start `/photos/`, not `/assets/photos/`.

**Search finds nothing** — run `npm run build` once; the index is built from the
finished site.

**You want an entry gone** — set `draft: true`. Deleting the file also works, but the
original is always still in `raw/`, which is never touched.

---

## What is where

```
content/inbox/          drop plain .md files here
src/content/entries/    the entries, one folder per trip
src/content/trips/      one file per trip: title, dates, summary, hero
src/content/reels/      a trip's reel, for the trips that have one — made in the admin
src/data/been-to.ts     every country you've been, by month — for the map
src/content/people/     guides, cooks, porters — empty until you fill it
src/content/retrospectives/   looking back, years later
assets/photos/          every photograph
assets/video/           every full video, in parts; the build joins them
raw/                    the untouched backup of the old Squarespace site
```

**Never edit anything in `raw/`.** It is the only complete copy of the old site and
it is deliberately frozen.
