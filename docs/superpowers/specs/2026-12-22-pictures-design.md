# Pictures: single photographs with a story, added from the admin

Approved by Andy in chat, 22 December 2026 ("That sounds right, run with it").

## Why

Andy and Beth have a lot of good single pictures (home, weekends, short trips) that never got a write-up. Today the only place a written story can go is an entry, and every entry must belong to a trip (`trip: reference('trips')` in src/content.config.ts). The Instagram photos come closest: 98 of the 276 have no trip. But they carry no story or tags, and they only arrive through the laptop's Instagram review script, which rewrites `src/content/instagram/posts.json` wholesale. This feature gives a standalone picture a home of its own, and they can edit it and add to it later.

## Goals

- In the admin, a **Pictures** tab:
  - It lists every picture, newest first, with a **New picture** button.
  - The editor holds:
    - one or more photos;
    - a title and the story, with the same Markdown rules and preview as entries;
    - the date taken;
    - who wrote it;
    - tags, from the same list as entries (src/data/tags.ts);
    - an optional place, set on the place picker;
    - an optional trip;
    - a draft switch.
- **Amend:** open any picture later, change anything, save. Saving publishes, the same way as entries (local saves are commits; hosted saves go to GitHub, and Vercel redeploys).
- **Append:**
  - Add more photos to an existing picture, appended at the end.
  - Add a dated update below the story ("Added 3 March 2027: …"). Updates stay in date order and can be edited later.
- **On the site:**
  - **The picture's own page,** at `/pictures/<slug>/`, shows:
    - the photos, with the same zoom as entry photos;
    - the title;
    - the date and place;
    - the tags;
    - the story;
    - the updates.
  - **A page of all of them** at `/pictures/`: a grid of first photos, newest first.
  - **On the map,** every picture that has a place joins the globe's existing "Photos" layer as a camera marker. Its popup shows the title, the photos, the opening of the story, and a link to the picture's page.
  - **On tag pages,** pictures appear under their tags, beside the entries.
  - **On the home page,** pictures that have a place join the reel.
  - **On trip pages,** if a picture is linked to a trip, it appears in a strip of pictures on that trip's page.
  - **In search,** picture pages are indexed like entries.

## Non-goals (left for later)

- Editing the Instagram photos in this editor.
- Comments on pictures.
- Pictures in the RSS feed.
- Holiday or kind markers for pictures on the map. They always use the camera marker, whatever their tags.
- Deleting a picture from the admin. The draft switch takes it off the site. The store can only delete published comments, and that stays true.
- Counting pictures in the home page's themes, in /numbers, or in trip stats.
- Linking a picture to one particular entry. It links to a trip only.

## Anti-goals (would make it a failure even if it works)

- **A home location becomes public.** Pictures taken at home must not leak where home is.
  - The photo file's own GPS position is never published. It is stripped in the browser and again on the server (jpeg.ts).
  - A picture never gets a place unless someone chose one.
  - Unlike entries, picture uploads never write a `_coords.json`.
- **The globe behaves differently.** The only change to the map is more camera markers on the existing "Photos" layer, and their popups.
- **The Instagram data is touched.** posts.json and its review script stay as they are.

## Approaches considered

1. **Store pictures in the Instagram list (posts.json), with tags and story added to it.**
   - For: the map, the home reel and trip pages already show those.
   - Against:
     - The Instagram script rewrites that file from its own catalogue, so admin edits would be wiped on the next import.
     - Stories would sit inside a single JSON string.
     - Every save would touch one shared file.
2. **Make pictures entries with an optional trip.**
   - Against: entry URLs are `/<trip>/<entry>/`, and trip maps, trip counts, timelines and the curate grid all assume a trip. Loosening that touches most of the site for one feature.
3. **A new `pictures` collection, one MDX file per picture.** *(Chosen: Claude's call; Andy handed over the how.)*
   - For:
     - It works like entries: frontmatter plus a Markdown story.
     - Each picture is its own file, so each save is a small commit.
     - The admin's existing pieces (frontmatter helpers, the Markdown checker and preview, photo upload, place picker, tag list, store, guard) carry over.
   - Cost: the map, tag pages, home reel and trip pages need to read a second source.

## The design

**Content file:** `src/content/pictures/<slug>.mdx`:

```
---
title: "The flower wall"
date: 2026-11-03
authors: ["andy"]
tags: ["city", "people"]
location: {"name":"Lisbon","lat":38.7223,"lng":-9.1393}      # optional
trip: "japan-2022"                                            # optional
photos: [{"src":"/photos/pictures/the-flower-wall/01-img-1234.jpg","w":2500,"h":1667,"caption":""}]
updates: [{"date":"2027-03-03","text":"We went back a year later…"}]   # optional, oldest first
draft: false
---

The story, in the same Markdown the entries use.
```

- **Schema:** a new collection in src/content.config.ts.
  - `title` and `date` are required, and so is `photos`, with at least one.
  - `authors` takes `andy` and/or `beth`, as entries do.
  - `tags` uses the entries' tag enum.
  - `location` is optional, in the entries' shape.
  - `trip` is optional, as `reference('trips')`.
  - `updates` defaults to `[]`. Each update is a date plus text; the text is Markdown with the same rules as the story.
  - `draft` defaults to false.
- **Photos:**
  - They are stored at `assets/photos/pictures/<slug>/NN-stem.jpg`. That already matches the store's `PHOTO_PATH`, so the existing upload (`/api/admin/photo`) and staged-photo commit work unchanged.
  - Appended photos take the next free number.
  - The order of the frontmatter list is the order shown, and the first photo is the cover.
- **Date:** the date the first photo was taken (EXIF, read in the browser before the data is stripped), which can be changed. If the photo has no date, today's date is used. This follows the site's rule that a photo's capture date is the truth.
- **Place:**
  - It starts empty.
  - If the photo recorded where it was taken, the editor offers a **Use where this was taken** button. The position is used only if someone clicks it.
  - The place picker is the one entries use.
- **Web address:** made from the title, editable before the first save and fixed afterwards. The same rule as entries.
- **Admin:**
  - **Pages:**
    - `/admin/pictures` (the list);
    - `/admin/pictures/new`;
    - `/admin/pictures/<slug>`, for editing (amend and append).
  - **API:** `/api/admin/picture` creates and saves.
    - It re-checks everything on the server: Markdown problems, tags, dates, the trip exists, photos are in the picture's own folder.
    - It refuses when the file changed since it was loaded (version conflict), as entries do.
    - It has the same per-hour save limit.
  - **Nav:** a "Pictures" link is added.
- **Public pages:**
  - `src/pages/pictures/index.astro` and `src/pages/pictures/[slug].astro`, styled to the site's existing design rules (DESIGN.md).
  - Small copies for the grid and the map come from the covers script, which is extended to include picture photos.
  - Drafts are left out everywhere, as with entries.
- **Map** (`src/pages/map-data.json.ts`): pictures that have a place are added to the `photos` list in the same shape as Instagram posts.
  - The caption is the title plus the story's opening.
  - The link goes to the picture's page.
  - `world-globe.ts` changes only if the popup needs to show a title or a "read the story" link differently.
- **Tags** (`src/pages/tags/[tag].astro`): a "Pictures" section is added under the entries.
  - A tag that has only pictures still gets a page.
  - The tags index counts include pictures.
- **Home reel and trip pages:** pictures are merged in next to the Instagram photos.

## Left to the builder

- **Popup:** the exact wording and layout.
- **Grid:** the size and layout of the /pictures/ grid, within DESIGN.md.
- **Updates in the editor:** how the update boxes are built (add, edit, remove a box before saving).
- **Commit messages,** in the style of the existing ones ("New picture …", "Edit picture …").

## Checks

- **The build:** `npm run build` (verify-build, verify-routes) passes, and verify-build confirms the new admin routes are server-only.
- **The admin in dev:**
  - create a picture with two photos, a place and tags;
  - reopen it, change the story, append a photo and an update, and save;
  - change a file underneath and confirm the save is refused as a conflict.
- **The public pages:** the page, the grid, a tag page, the map marker and popup, and the home reel, checked in the browser preview.
- **Privacy:**
  - the published JPEGs carry no EXIF;
  - no `_coords.json` is written for pictures;
  - a picture with no place is absent from map-data.json.
- **Hosted:** the hosted flow is tested on a throwaway branch, never main.
