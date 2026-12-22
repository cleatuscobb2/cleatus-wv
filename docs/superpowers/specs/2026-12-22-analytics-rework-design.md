# Analytics, reworked: one connected, interactive page

Approved by Andy in chat, 22 December 2026 ("That sounds right, run with it after Pictures"). Build it after the Pictures feature has shipped.

## Why

/admin/analytics is where Andy and Beth check who's reading, and they will most likely check it from the road (Vietnam, from 23 December). Today it is:
- eight separate tabs;
- mostly bar lists and a trend chart;
- one hand-built 746-line script (src/admin/analytics-client.ts), so nothing on one tab responds to anything on another.

Andy asked for it to be "more interactive and engaging in look and feel", with React components where they fit.

## Goals

- **One connected page instead of tabs.** Clicking a country, a source or a page narrows every panel that has a breakdown for it.
  - A chip ("Showing: Germany ✕") says what is selected and clears it.
  - The selection lives in the URL hash, so a view can be reloaded or bookmarked.
- **Top strip:**
  - readers and views for the period as large numbers that count up;
  - the change against the previous period;
  - a trend line you can drag across to zoom into a stretch of days (a zoom of that chart only; see "Honest filters");
  - the busiest day, called out.
- **Globe of readers as the centrepiece:**
  - built on MapLibre, as the Where tab is now;
  - dots sized by readers;
  - hover shows the city and count;
  - click filters to that country.
- **Pages:**
  - a sortable, searchable table;
  - each row shows a small trend line, time read and how far down people scroll;
  - clicking a row opens that page's detail and click map beside the table.
- **Paths:** a flow from the page readers land on to the page they open next, drawn from the existing `journeys` data.
- **When:** a grid of weekday × hour showing when people read, with hover details.
- **Everything else stays reachable** in compact panels: sources and campaigns, devices / browsers / screens / languages, search terms (including zero-result searches), page speed, insights, and Vercel's numbers.
- **Look:** the site's dark "logbook by headlamp" style (DESIGN.md §7), not the admin's light pages.
  - Smooth transitions throughout.
  - `prefers-reduced-motion` turns off count-ups and animated transitions.
  - Chart colours and marks follow the dataviz skill's method, with the palette checked by its validator.
- **Phone:** the page works on a phone first, since that is where it will be read while travelling.

## Non-goals

- Collecting anything new, or changing how visits are counted (src/admin/pulse.ts `recordVisit` / `recordPulse` stay as they are).
- Real-time "reading now".
- Changing any public page. React loads only on the admin analytics page.

## Anti-goals

- Anything that identifies a reader. The counters are anonymous, and the page must not suggest otherwise.
- Showing a narrowed number that isn't really narrowed. See "Honest filters".
- Making the analytics page slower to open than it is now on a phone.

## Honest filters

The counters are kept as one hash per day (`an:<day>`, fields `<group>:<key>`), summed over the period by `readOverview`.
- **What a selection can narrow:**
  - **A country:** its pages (`countryPages`) and its trend line. The per-day hashes hold country counts, so the read side can return that country's daily series.
  - **A source:** its landing pages (`referrerLandings`) and its trend line, read the same way.
  - **A page:** everything `readPage` returns (countries, cities, sources, widths, where readers came from, the click map), plus its daily series.
- **What it can't:** a panel with no breakdown for the selection (for example devices for one country) stays as the site-wide figure. It is visibly marked "all readers", never silently left unfiltered.
- **The read API** (`/api/admin/analytics`, `readOverview` / `readPage`) may gain read-only fields or parameters for these daily series. Nothing new is written to the counters.

## Approaches considered

1. **Restyle the existing hand-built script in place.**
   - For: no new dependencies.
   - Against: making the panels talk to each other, with shared selection state, in 750 lines of hand-built DOM code is exactly what React is for, and Andy asked for React.
2. **React islands on the existing Astro admin page** *(chosen: Andy asked for React, and it fits)*.
   - Add `@astrojs/react` with `react` and `react-dom`.
   - The analytics page renders one React root (`client:only="react"`, since it is behind sign-in and has nothing to render on the server).
   - Selection state is shared through a small store (a React context).
   - Charts are drawn as SVG in React components, without a chart library: the shapes are simple and the look has to match the site.
   - The globe reuses the existing MapLibre helpers (src/scripts/map-kit.ts).
3. **A charting library (Recharts, visx or similar) on top of approach 2.**
   - Against: more weight on a page read on a phone over hotel Wi-Fi, and its default look fights the site's design.
   - Its components can be revisited if a chart proves hard to hand-build.

## Constraints

- **Routing and security:** the admin routes stay server-rendered behind `guard()`. `scripts/verify-build.ts` must still pass, with no admin markup in static files.
- **Text from readers** (paths, referrers, search terms, city names) is rendered as text, never as HTML. React does this by default; nothing may use `dangerouslySetInnerHTML`.
- **Signed-in visits** stay excluded, and the lede says so.
- **Reader-facing bundle:** React must not end up in the reader-facing bundles. Check the built `/_astro` files used by public pages.
- **Where to build it:** on its own branch, in the main checkout, after Pictures is merged. A second checkout would duplicate the 660 MB photo archive on OneDrive.

## Left to the builder

- **Component breakdown and file layout** under `src/admin/analytics/`.
- **Exact layout and breakpoints** of the panels.
- **Flow chart form** (Sankey or stepped columns), whichever reads better with the real `journeys` data.
- **Retiring the old script:** whether `analytics-client.ts` is deleted outright once every panel exists in React. It should be: one source of truth.
