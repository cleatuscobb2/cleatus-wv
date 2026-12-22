# Analytics Rework Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the eight-tab, hand-built /admin/analytics with one dark, connected React page: a selection (country, source or page) narrows every panel that really has a breakdown for it and visibly marks the rest "All readers".

**Architecture:**
- **Server:** `readOverview` / `readPage` stay. The read API gains read-only fields and one parameter: per-page sparklines in the overview, and a daily series for one country, source or page read from the existing `rd:<day>` hashes.
- **Client:** one React root (`client:only="react"`) on the admin analytics page. Pure logic (hash, reducer, honest-filter scope, formatting, chart geometry) lives in plain `.ts` modules tested with `node:test`. Hand-built SVG chart components and a MapLibre globe read one context store.
- **Development:** a generated, anonymised fixture is served under `astro dev` with `?fixture=1`, so every panel can be built and looked at without the live store. The build fails if React reaches a public page or the fixture reaches the build output.

**Tech Stack:** Astro 5.18 with the Vercel adapter, `@astrojs/react` 4 with React 19, MapLibre GL 6 (already a dependency), TypeScript run by `node --experimental-strip-types` (Node 24) and `node:test`.

**Spec:** `docs/superpowers/specs/2026-12-22-analytics-rework-design.md`

## Parallel lanes

| When | Task | Owns (creates or edits only these) |
|---|---|---|
| First, alone | **1 Foundation** | Every shared file:<br>• `package.json`, `package-lock.json`, `astro.config.mjs`, `DESIGN.md`<br>• `scripts/verify-build.ts`, `src/admin/public-bundle.ts` (+ test), `src/admin/series.ts` (+ test)<br>• `src/admin/pages/analytics.astro`<br>• under `src/admin/analytics/`: `AnalyticsApp.tsx`, `store.tsx`, `selection.ts`, `scope.ts`, `format.ts`, `palette.ts`, `types.ts`, `data.ts` (+ tests), `ui/`, `frame/`, `dev/`, `shell.css`, `no-html.test.ts`<br>• the **stub** component and empty CSS file in every lane folder below |
| Then, in parallel | **2 Lane A — top strip** | `src/admin/analytics/kpis/`, `trend/`, `insights/` |
| | **3 Lane B — globe, when, speed** | `src/admin/analytics/globe/`, `when/`, `speed/`; `scripts/country-centroids.ts` |
| | **4 Lane C — pages** | `src/admin/analytics/pages/` |
| | **5 Lane D — paths and the compact panels** | `src/admin/analytics/paths/`, `more/` |
| | **6 Lane E — read API** | `src/admin/readers.ts`, `pulse.ts`, `pulse.test.ts`, `kv.ts`, `api/analytics.ts` |
| Last, alone | **7 Integration** | Anything. It deletes `src/admin/analytics-client.ts`. |

**How the lanes stay apart:**
- **No two lanes edit the same file.** A lane only replaces the stub component and empty CSS file it owns, and adds new files inside its own folders.
- The shell (Task 1) already imports and mounts every panel from its fixed path. `analytics.astro` already imports every lane's CSS file.
- The fixture (Task 1) already carries the series and sparkline fields, so Lanes A–D don't wait for Lane E.
- **A lane that needs a shared file changed doesn't edit it.** It works around the problem inside its own folder and reports the needed change to the controller.
- No lane adds a dependency.

## Global Constraints

- **Where:**
  - Task 1 and Task 7 run in `C:\Users\cleat\Projects\cleatus-wv-analytics` on branch `analytics`. Each lane gets its own worktree, branched from Task 1's last commit.
  - In a new worktree:
    1. `MSYS_NO_PATHCONV=1 git sparse-checkout set --no-cone '/*' '!/assets/photos/'`
    2. `npm ci`
  - Never touch `C:\Users\cleat\OneDrive\Documents\Projects\AI\cleatus-wv`.
  - Don't merge to `main`.
- **Dev server ports** (run with `npx astro dev --port <n>`; `npm run dev` fails here for lack of the photo archive):

  | Who | Port |
  |---|---|
  | Tasks 1 and 7 | 4331 |
  | Lane A | 4332 |
  | Lane B | 4333 |
  | Lane C | 4334 |
  | Lane D | 4335 |
  | Lane E | 4336 |

  Stop the server you started, by its process id, before you finish.
- **Build** (Tasks 1 and 7 only): `npx astro build && npm run routes && npm run verify:build`. `npm run build` stops at the missing photo archive.
- **Tests:** `npm test`, which is `node --experimental-strip-types --test "src/**/*.test.ts"`, using `node:test` and `node:assert/strict`. A module a test loads:
  - is a plain `.ts` file: no React, no `.tsx`, no `astro:*`;
  - imports with explicit `.ts` extensions, using erasable TypeScript only (no enums, namespaces or parameter properties);
  - takes types from server modules with `import type { … }` only.
  - Client code never value-imports `pulse.ts`, `readers.ts`, `kv.ts` or `vercel-analytics.ts`; they pull `node:crypto` and the store into the browser.
- **React:**
  - Use `@astrojs/react` with `include: ['**/src/admin/analytics/**']`.
  - Mount one root, `AnalyticsApp`, with `client:only="react"`, on /admin/analytics only.
  - No chart or UI library. No jsdom or testing-library: components are checked in the browser at the end of each UI task, because the logic worth unit-testing is already in pure modules.
- **Counting:** nothing new is written to the counters. `recordHit`, `recordVisit` and `recordPulse` are unchanged, and every API change is read-only.
- **Security:**
  - Admin routes stay server-rendered behind `guard()`.
  - `scripts/verify-build.ts` must pass. It fails the build when React reaches a public page's JS, or the dev fixture reaches `/_astro`.
- **Reader text is text:**
  - Paths, titles, referrers, search terms and cities are never HTML. Nothing under `src/admin/analytics/` uses `dangerouslySetInnerHTML`, `innerHTML`, `outerHTML`, `insertAdjacentHTML` or MapLibre `setHTML`: `no-html.test.ts` (Task 1) fails if anything does.
  - Long text wraps (`overflow-wrap: anywhere`). SVG labels are shortened with `clip()` (`format.ts`), and the full text stays in the tooltip and the table view.
- **Copy:**
  - Follow DESIGN.md §7: sentence case, and `.mono` only for measurements, never uppercased or tracked. Use `.ui` for interface words.
  - Never join facts with `' · '` in a string; use the site's `.readout` wrapper.
  - Links and buttons say what happens, with no trailing `→`.
  - Readers are counted, never identified. Say "views", "readers" and "visits", never "users". A city reads "312 views from Hanoi".
  - Port wording from `src/admin/analytics-client.ts` wherever an equivalent exists. It stays on disk, for reference, until Task 7.
- **Look (DESIGN.md §7, "logbook by headlamp"):**
  - Page ground ink `#12161c`. Panels `#171c23` with a 1px `#2a323c` border.
  - Text `#edf1f3`, secondary text `#7b8592`, clickable text rime `#7fd8e8`.
  - Headlamp `#ffc24b` marks only the current selection: the chip, the selected row, bar, node or globe dots.
  - Face: Archivo at text width (`var(--font-display)`, `font-stretch: 100%`). Mono for numbers in tables and on axes.
- **Charts (dataviz skill):**
  - `palette.ts` `VIZ` is the only source of chart colours; components use the `--an-*` CSS variables.
  - Use one y-axis only.
  - Marks:
    - lines 2px with round joins;
    - bars at most 24px thick, with a 4px rounded data end and a square end at the baseline;
    - markers r ≥ 4 with a 2px ring in the surface colour;
    - area wash at 10%;
    - grid 1px solid `#2a323c`, never dashed.
  - Text is never in a series colour.
  - A legend for two or more series, plus direct end labels.
  - Every chart:
    - has a hover tooltip, shown on keyboard focus as well, with the value bold first, the name after and line keys;
    - has hit targets of at least 24px;
    - has a `<details>` table view summarised "Table view".
  - Filters sit in one row above everything.
  - A refetch holds the previous render at 0.55 opacity: no skeleton, no layout jump.
- **Motion:**
  - Transitions of 150–200ms, on opacity, colour and transform only.
  - The KPI numbers count up for 700ms with an ease-out, once per change of value. The approved spec overrides DESIGN.md §6.4's counter ban, for this admin page only.
  - `prefers-reduced-motion: reduce` turns all of these off:
    - the count-up;
    - transitions;
    - animated map moves (duration 0);
    - smooth scrolling (`behavior: 'auto'`).
- **Phone first:**
  - Base CSS is written for 375px. Breakpoints: 560px (chart forms), 900px (two columns), 1100px (table and detail side by side).
  - No sideways scroll at 375px: `document.documentElement.scrollWidth <= 375`.
  - A vertical swipe over the trend chart or the globe scrolls the page: `touch-action: pan-y` on the plot, and MapLibre `cooperativeGestures: true`.
- **Speed:**
  - The island's initial JS is at most 100 KB gzip. MapLibre and its worker load lazily, when the globe is near the viewport.
  - The overview fetch starts from an inline script before React loads.
- **Selection:** one at a time (country, source or page), held in the URL hash with the period. A chart zoom is not in the hash.
- **Commits:**
  - Commit by path (`git add <paths>`), never `-A`.
  - The home directory is also a git repo: check `git rev-parse --show-toplevel` prints the worktree.
  - Messages end with `Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>`.
- **Merge with Pictures:**
  - The `pictures` branch adds the identical `"test"` line to package.json, in the same place (after `"check"`).
  - It also edits `src/admin/AdminLayout.astro` and `src/admin/integration.ts`. Nobody edits those two files.
- **Browser checks:**
  - Use the built-in browser pane, or Claude in Chrome, on `http://localhost:<port>/admin/analytics?fixture=1`.
  - Check the phone preset (375×812) and the desktop size.
  - The console shows no errors.
  - Reset the viewport to desktop when done.

## Review Focus

1. **Quick successive picks.** Germany then France, or 30 → 90 days while a selection loads: the last pick's numbers show, never an earlier response arriving late. *Task 1:* `makeGate keeps only the latest request`, and the store routes every fetch through a gate. *Task 2:* a browser step.
2. **Signed out on the road.** An expired session makes the API answer 404 with plain text. The page says to sign in again; it never shows a JSON parse error. *Task 1:* `apiSource explains a plain-text 404`.
3. **Nothing counted yet** (a new period, the first day, a page with no clicks). Every panel shows its empty note: no `NaN`, no `Infinity`, no broken axis.
   - *Tests:* `change(0, 0)` and `heatStep` with top 0 (Task 1); `niceMax(0)` and `busiest` of zeros (2); `siteDots` empty and `whenCells` of zeros (3); `flowData([])` (5).
   - *Browser:* `?fixture=empty` in every UI task.
4. **An old or hand-edited link.** For example `#tab=heat&page=/x/&device=phone`, `#country=de`, `#page=/admin/` or broken %-encoding. The page opens on what it can make sense of, never blank. *Task 1:* the `decodeHash` tests.
5. **Long or odd reader text.** A 120-character title, `São Paulo`, `beth's visa`, an 80-character hostname, `(direct)`: shown as text, wrapping on a phone without sideways scroll.
   - *Task 1:* the fixture carries them; `clip`; `no-html.test.ts`.
   - *Lanes:* browser checks at 375px.
   - *Task 7:* the full 375px check.

---

### Task 1: Foundation

Four parts, committed separately, in order. When this task is done:
- every interface below exists;
- the page shows the filter row and every panel as a titled stub, on the fixture;
- the build check passes.

**Files:**
- Create:
  - `src/admin/public-bundle.ts`, `src/admin/series.ts`, each with its test;
  - under `src/admin/analytics/`:
    - `selection.ts`, `scope.ts`, `format.ts`, `palette.ts`, `data.ts`, each with its test;
    - `types.ts`, `store.tsx`, `AnalyticsApp.tsx`, `shell.css`, `no-html.test.ts`;
    - `ui/Panel.tsx`, `ui/Tooltip.tsx`, `ui/Bars.tsx`, `ui/hooks.ts`, `frame/FilterRow.tsx`;
    - `dev/fixture.ts`, `dev/fixture.test.ts`;
  - the stubs listed in part 1d.
- Modify:
  - `package.json` and `package-lock.json`;
  - `astro.config.mjs`, `src/admin/pages/analytics.astro`, `scripts/verify-build.ts`, `DESIGN.md`.

**Interfaces — produced for every later task:**
```ts
// src/admin/series.ts — no imports; used by the server (Lane E) and the fixture
export type SeriesKind = 'country' | 'source' | 'page';
export interface SeriesPoint { day: string; views: number }
export interface Series { kind: SeriesKind; key: string; days: SeriesPoint[]; views: number; prevViews: number }
export function bucketSeries(values: number[], maxPoints: number): number[];

// src/admin/public-bundle.ts — pure, used by verify-build
export const REACT_MARKER: RegExp;   // /react\.transitional\.element|react\.dev\/errors\/|__reactFiber\$|Symbol\.for\(["']react\.element["']\)/
export function hasReact(text: string): boolean;
export function jsRefs(text: string, assets: ReadonlySet<string>): string[];        // names in assets mentioned anywhere; unique, sorted
export function staticImports(text: string, assets: ReadonlySet<string>): string[]; // static import/export-from of "./x.js" only
export function closureOf(start: string[], read: (name: string) => string, assets: ReadonlySet<string>): Set<string>;

// analytics/selection.ts
export const PERIODS: readonly [7, 30, 90, 365];
export type Days = 7 | 30 | 90 | 365;
export type SelKind = 'country' | 'source' | 'page';
export type Sel = { kind: SelKind; key: string };
export type Selection = Sel | null;
export interface View { days: Days; sel: Selection; zoom: [string, string] | null }
export const INITIAL: View;   // { days: 30, sel: null, zoom: null }
export type Action = { type: 'days'; days: Days } | { type: 'select'; sel: Sel } | { type: 'clear' }
  | { type: 'zoom'; range: [string, string] | null } | { type: 'replace'; view: View };
export function reduce(v: View, a: Action): View;
export function validSelection(kind: string, key: string): Selection;
export function decodeHash(hash: string): View;   // with or without '#'
export function encodeHash(v: View): string;     // without '#'

// analytics/scope.ts
export type PanelId = 'views' | 'readers' | 'trend' | 'insights' | 'globe' | 'narrowedPages' | 'pages'
  | 'detail' | 'paths' | 'when' | 'sources' | 'people' | 'search' | 'speed' | 'vercel';
export type Scope = 'site' | 'narrowed' | 'all-readers' | 'hidden';
export function scopeOf(panel: PanelId, sel: Selection): Scope;
export function selectionLabel(sel: Sel, titleOf: (p: string) => string, countryName: (cc: string) => string): string;

// analytics/types.ts — re-exports Overview, PageDetail, PageRow, Insight (pulse.ts), VercelResult (vercel-analytics.ts)
// and Series, SeriesPoint, SeriesKind (../series.ts), all as types, plus:
export interface AnalyticsData extends Overview {
  spark: Record<string, number[]>;   // path → at most 30 points, oldest first (Lane E adds the same field to Overview)
  insights: Insight[]; titles: Record<string, string>; tripOf: Record<string, string>; entryCount: number; fixture?: string;
}
export type Row = { key: string; value: number };
export type City = Overview['cities'][number];
export type Journey = Overview['journeys'][number];
export interface BarRow { key: string; value: number; label?: string; sub?: string }

// analytics/format.ts
export function fmt(n: number): string;                 // 1284 → '1,284'
export function compact(n: number): string;             // < 10,000 → fmt; 12940 → '12.9K'; 1250000 → '1.3M'
export function dur(secs: number): string;              // 0 → '–', 45 → '45s', 125 → '2m 5s', 120 → '2m'
export function pct(a: number, b: number): number;      // b = 0 → 0; rounded
export type Change = { dir: 'up' | 'down' | 'same'; pct: number } | { dir: 'new' } | { dir: 'none' };
export function change(now: number, before: number): Change;
export function changeText(c: Change, days: Days): string;
export function dayLabel(day: string): string;          // '2026-12-03' → '3 Dec'
export function rangeLabel(a: string, b: string): string;
export function countryName(cc: string): string;        // 'DE' → 'Germany', 'XX' → 'Unknown'
export function langName(code: string): string;
export function sourceName(key: string): string;        // '(direct)' → 'Direct or unknown'
export function clip(text: string, max: number): string;

// analytics/palette.ts
export const VIZ: {
  ground: '#12161c'; panel: '#171c23'; rule: '#2a323c'; axis: '#3b4450'; text: '#edf1f3'; muted: '#7b8592'; link: '#7fd8e8';
  series: '#1fb0c9'; context: '#69727f'; beam: '#ffc24b';
  heat: readonly ['#0c5764', '#077688', '#1696ad', '#3cb6ce', '#6fd5ec']; empty: '#1e252e';
  good: '#0aac23'; warn: '#fbb315'; poor: '#dc3c3d'; up: '#53c556'; down: '#ff7b6e';
};
export function vizVars(): Record<string, string>;   // '--an-<name>'; heat as '--an-heat-1'…'--an-heat-5'
export function heatStep(v: number, top: number): 0 | 1 | 2 | 3 | 4 | 5;

// analytics/data.ts
export interface Source {
  overview(days: Days): Promise<AnalyticsData>; page(path: string, days: Days): Promise<PageDetail>;
  series(sel: Sel, days: Days): Promise<Series>; vercel(days: Days): Promise<VercelResult>;
}
export function apiSource(fetcher?: typeof fetch): Source;
export function makeGate(): { next(): number; current(id: number): boolean };
export async function pickSource(): Promise<Source>;

// analytics/dev/fixture.ts
export const FIXTURE_MARKER = 'cleatus-analytics-fixture';
type Opts = { end?: string; variant?: 'full' | 'empty' };   // end 'YYYY-MM-DD', default today in America/Los_Angeles
export function makeOverview(days: Days, opts?: Opts): AnalyticsData;
export function makePage(path: string, days: Days, opts?: Opts): PageDetail;
export function makeSeries(sel: Sel, days: Days, opts?: Opts): Series;
export function makeVercel(days: Days, opts?: Opts): VercelResult;
export function fixtureSource(variant: 'full' | 'empty' | 'error'): Source;   // 300 ms per call; 'error' overview rejects

// analytics/store.tsx
export interface SelData { series: Series | null; page: PageDetail | null; loading: boolean; error: string | null }
export interface Store {
  view: View; dispatch(a: Action): void; data: AnalyticsData | null; loading: boolean; error: string | null; retry(): void;
  sel: SelData; source: Source; titleOf(path: string): string; label(sel: Sel): string;
}
export function AnalyticsProvider(p: { source: Source; children: ReactNode }): JSX.Element;
export function useAnalytics(): Store;

// analytics/ui/*
export function Panel(p: { id: PanelId; title: string; note?: ReactNode; actions?: ReactNode; className?: string; children: ReactNode }): JSX.Element | null;
export function ScopeBadge(p: { id: PanelId }): JSX.Element | null;   // narrowed → '<label> only'; all-readers → 'All readers'
export function TooltipProvider(p: { children: ReactNode }): JSX.Element;
export function useTooltip(): { show(at: { x: number; y: number }, content: ReactNode): void; hide(): void };   // client px
export function Bars(p: { rows: BarRow[]; onPick?(key: string): void; picked?: string | null; unit?: string; empty?: string }): JSX.Element;
export function useWidth<T extends Element>(): [React.RefObject<T>, number];   // ui/hooks.ts, ResizeObserver
export function useReducedMotion(): boolean;                                  // ui/hooks.ts
```

#### 1a — React on the analytics page only, and the build checks

- [ ] **Step 1: Add the test script.** In package.json, insert `"test": "node --experimental-strip-types --test \"src/**/*.test.ts\"",` directly after the `"check"` line (byte-identical to the `pictures` branch).
- [ ] **Step 2: Write the failing tests** in `public-bundle.test.ts` and `series.test.ts`:
  - `hasReact spots React's production markers`: true for `x=Symbol.for("react.transitional.element")`, `https://react.dev/errors/` and `__reactFiber$`. False for `reactive`, `react-to-scroll` and `''`.
  - `jsRefs finds script names that exist in /_astro`. With assets `a.B1.js, b.C2.js, c.D3.js, d.E4.js, e.F5.js`:
    - The HTML `<script type="module" src="/_astro/a.B1.js"></script><link rel="modulepreload" href="/_astro/b.C2.js"><script src="/_astro/missing.js">` gives `['a.B1.js','b.C2.js']`.
    - The JS `import{x}from"./c.D3.js";import("./d.E4.js");__vite__mapDeps(["_astro/e.F5.js"])` gives `['c.D3.js','d.E4.js','e.F5.js']`.
  - `staticImports ignores dynamic imports`: `import{x}from"./c.js";import"./f.js";import("./d.js");export{y}from"./e.js"` gives `['c.js','e.js','f.js']`.
  - `closureOf follows static and dynamic imports and stops on cycles`: a imports c statically, c imports d dynamically, d imports a. The result is `{a, c, d}`.
  - `bucketSeries keeps the total and caps the points`:
    - `bucketSeries([1,2,3,4,5,6], 3)` gives `[3,7,11]`;
    - `bucketSeries([1,2,3], 30)` gives `[1,2,3]`;
    - 365 ones into 30 gives length 30 with sum 365;
    - `bucketSeries([], 30)` gives `[]`.
- [ ] **Step 3: Run `npm test`.** Expected: FAIL (missing modules).
- [ ] **Step 4: Implement both modules.**
  - `jsRefs` matches every `[\w.-]+\.m?js` token and keeps those in `assets`.
  - `staticImports` uses `/(?:import|export)\s*(?:[^"'();]*?from\s*)?["']\.\/([\w.-]+\.m?js)["']/g`.
  - `bucketSeries`: `m = min(maxPoints, n)`. Bucket `i` sums indexes `[floor(i·n/m), floor((i+1)·n/m))`.
- [ ] **Step 5: Run `npm test`.** Expected: PASS.
- [ ] **Step 6: Install React:** `npm install @astrojs/react@^4 react@^19 react-dom@^19`. npm's `install-scripts` warnings are expected. In `astro.config.mjs`, import `react` from `@astrojs/react` and add `react({ include: ['**/src/admin/analytics/**'] })` after `mdx()`.
- [ ] **Step 7: Rewrite `analytics.astro`.**
  - Keep the guard and user code, the h1 "Analytics" and the lede verbatim: "How the site is read, counted anonymously. Your own signed-in visits aren't included."
  - Import `../analytics/shell.css`, created now. 1d adds the rest of its rules and the lane CSS imports. It starts with:
    - `body.admin:has([data-analytics-root]) { background: var(--color-ink); color: var(--color-snow); }`;
    - `.ad-lede` on that page in `#7b8592`;
    - `.an { font-family: var(--font-display); font-stretch: 100%; max-width: 86rem; margin: 0 auto; }`.
  - Render `<div class="an" data-analytics-root><AnalyticsApp client:only="react" /></div>`.
  - Delete the old `<script>` import and the old `<style is:global>` block. Leave `analytics-client.ts` on disk.
  - Add this inline script before the root:
  ```html
  <script is:inline>
    (() => {
      if (new URLSearchParams(location.search).has('fixture')) return;
      const d = Number(new URLSearchParams(location.hash.slice(1)).get('days'));
      const days = [7, 30, 90, 365].includes(d) ? d : 30;
      window.__anFirst = { days, res: fetch('/api/admin/analytics?days=' + days) };
    })();
  </script>
  ```
  Until 1d, `AnalyticsApp.tsx` just renders `<p className="an-empty">Reading the numbers…</p>`.
- [ ] **Step 8: Extend `verify-build.ts`.** It reads `STATIC/_astro`, collects the `.js`/`.mjs` names, memoises reads, and records these problems:
  - `no React found in /_astro: the public-bundle check can't see React (did its markers change?)`. This is the positive control: the admin island must be detectable.
  - `no public page loads an /_astro script: the public-bundle check found nothing to check`.
  - For each static `.html`: `<file> has React inline` if `hasReact(html)`; else `<file> loads React through /_astro/<name>` for the first React file in `closureOf(jsRefs(html))`. Memoise closures by joined refs.
  - On success, log `verify-build: React reaches none of the <N> public pages (<M> scripts checked) ✓`.
  - Log, without failing: `verify-build: analytics island <K> KB gzip before the globe loads`. K is the `gzipSync` total of the `staticImports` closure from `AnalyticsApp.*.js` and `client.*.js`. If neither is found, log `verify-build: couldn't find the analytics island's chunks to measure`.
- [ ] **Step 9: Build:** `npx astro build && npm run routes && npm run verify:build`. Expected:
  - the React line with N > 1000;
  - the island size line;
  - `admin is server-only … ✓`;
  - `verify-routes: … ✓`.
- [ ] **Step 10: Commit:** "Analytics: React on the analytics page only, and a build check that keeps it off public pages".

#### 1b — The pure core: selection, scope, formatting, palette, data source

- [ ] **Step 1: Write the failing tests.**
  - `reduce`:
    - `days` sets the period, clears `zoom` and keeps `sel`.
    - `select` with the current selection clears it (toggle). A different one replaces it and keeps `zoom`.
    - `clear` gives `sel: null`.
    - `zoom ['2026-12-10','2026-12-03']` is stored swapped. An equal pair gives `null`.
    - `replace` returns the view given.
  - `validSelection`:
    - country `DE` and `XX` are valid; `de` and `DEU` are not;
    - source `(direct)` and `t.co` are valid; `'a'.repeat(81)` and `a b` are not;
    - page `/k2/day-9/` is valid; `/k2/day-9` (no trailing slash), `/admin/x/`, `/api/x/` and `//x` are not;
    - kind `city` is not.
  - `encodeHash`: `{days:90, sel:{kind:'page',key:'/k2/day-9/'}}` gives `days=90&page=%2Fk2%2Fday-9%2F`. `{days:30, sel:null}` gives `days=30`. Zoom is never written.
  - `decodeHash`:
    - `'#days=7&country=DE'` gives `{days:7, sel:{kind:'country',key:'DE'}, zoom:null}`;
    - `''` gives `INITIAL`;
    - `'#days=12'` gives days 30;
    - `'#country=de'` gives sel `null`;
    - the old link `'#days=90&tab=heat&page=/k2/day-9/&device=phone'` gives that page with days 90;
    - `'#page=/admin/'` gives sel `null`;
    - `'#source=%28direct%29'` gives source `(direct)`;
    - `'#page=/a/&country=DE'` gives the page (precedence: page, then country, then source);
    - `'#days=30&page=%E0%A4%A'` does not throw.
    - Round trip: `decodeHash(encodeHash(v))` deep-equals `v` with `zoom: null`, for one view of each kind.
  - `scopeOf follows the matrix`: table-driven over every panel × `[null, country, source, page]`. `site` and `hidden` are shown as written; `all` means `all-readers`:

    | panel | none | country | source | page |
    |---|---|---|---|---|
    | views, trend | site | narrowed | narrowed | narrowed |
    | readers, insights, pages, when, people, search, vercel | site | all | all | all |
    | globe | site | narrowed | all | narrowed |
    | narrowedPages | hidden | narrowed | hidden | hidden |
    | detail | hidden | hidden | hidden | narrowed |
    | paths, speed | site | all | all | narrowed |
    | sources | site | all | narrowed | narrowed |

  - `selectionLabel`:
    - country `DE` gives the name passed by `countryName` (`'Germany'`);
    - source `(direct)` gives `Direct or unknown`, and `google.com` stays `google.com`;
    - a page gives `titleOf(path)`.
  - `format`:
    - `fmt(1284)` gives `1,284`.
    - `compact`: 9999 → `9,999`, 12940 → `12.9K`, 1250000 → `1.3M`.
    - `dur`: 0, 45, 125 and 120 as above.
    - `pct(1, 0)` is 0.
    - `change`:
      - `(110,100)` → up 10; `(90,100)` → down 10;
      - `(100,100)` and `(1001,1000)` → same 0;
      - `(5,0)` → new; `(0,0)` → none; `(0,50)` → down 100.
    - `changeText`:
      - up 12 over 30 gives `▲ 12% vs the 30 days before`;
      - down 5 over 365 gives `▼ 5% vs the year before`;
      - same gives `= 0% vs the 30 days before`;
      - new gives `New this period`; none gives `''`.
    - `dayLabel('2026-12-03')` gives `3 Dec`.
    - `rangeLabel`: `('2026-12-03','2026-12-10')` gives `3–10 Dec`; `('2026-11-28','2026-12-04')` gives `28 Nov – 4 Dec`.
    - `countryName`: `DE` → `Germany`, `XX` → `Unknown`, `ZZ` → `ZZ`.
    - `sourceName('(direct)')` gives `Direct or unknown`.
    - `clip`:
      - `('Day 9 Gondogoro La', 12)` gives `Day 9…`;
      - `('Abcdefghijklmnop', 8)` gives `Abcdefg…`;
      - `('Short', 12)` gives `Short`.
      - Rule: cut to `max−1`, back up to a space if one lies in the last 8 characters, trim, and add `…`.
  - `palette`:
    - `vizVars names every colour once`: the keys are exactly `--an-ground --an-panel --an-rule --an-axis --an-text --an-muted --an-link --an-series --an-context --an-beam --an-heat-1 … --an-heat-5 --an-empty --an-good --an-warn --an-poor --an-up --an-down`, and every value matches `/^#[0-9a-f]{6}$/`.
    - `heatStep`: `(0,100)` 0, `(100,100)` 5, `(1,100)` 1, `(25,100)` 3, `(4,100)` 1, `(5,0)` 0. The formula is `ceil(5·sqrt(v/top))`, clamped to 1–5.
  - `data`:
    - `apiSource builds the four URLs`, with a fake fetch recording URLs:
      - `overview(30)` → `/api/admin/analytics?days=30`;
      - `page('/k2/day-9/', 7)` → `/api/admin/analytics?days=7&path=%2Fk2%2Fday-9%2F`;
      - `series({kind:'source',key:'(direct)'}, 90)` → `/api/admin/analytics?days=90&series=source&key=(direct)`;
      - `vercel(365)` → `/api/admin/analytics?days=365&vercel=1`.
    - `apiSource explains a plain-text 404`: `new Response('Not found', {status: 404})` rejects with `Couldn't read the numbers (404). If you've been signed out, sign in again.`
    - `apiSource passes on the server's error`: a 500 with `{ error: 'Upstash 500: down' }` rejects with `Upstash 500: down`.
    - `apiSource uses the early fetch once, for the same period`:
      - With `globalThis.__anFirst = { days: 30, res: Promise.resolve(Response.json({...})) }`, the first `overview(30)` doesn't call the fetcher and the second does.
      - With `__anFirst.days = 7`, `overview(30)` calls the fetcher and clears `__anFirst`.
    - `makeGate keeps only the latest request`: `next()` gives 1 then 2; `current(1)` is false and `current(2)` is true.
- [ ] **Step 2: Run `npm test`.** Expected: FAIL.
- [ ] **Step 3: Implement.**
  - **Page keys:** must match `/^\/[a-z0-9\-\/]{0,160}$/`, end with `/` and not start with `/admin/` or `/api/`. The server's `seriesField` (Lane E) follows the same rules, and Lane E tests that the two agree.
  - **Hash:** `URLSearchParams` in both directions.
  - **Names:** `countryName` and `langName` use `Intl.DisplayNames(['en'])` and fall back to the code. `dayLabel` reads the day at 12:00 UTC.
  - **`pickSource`:** when `import.meta.env.DEV` (written exactly so, which lets Vite drop the branch) and `?fixture` is present, use `(await import('./dev/fixture.ts')).fixtureSource(...)`: `empty` → `'empty'`, `error` → `'error'`, anything else → `'full'`. Otherwise use `apiSource()`. Nothing else imports `dev/fixture.ts`. Write the fixture's exports as stubs until 1c, so the import resolves.
- [ ] **Step 4: Run `npm test`.** Expected: PASS.
- [ ] **Step 5: Run the dataviz validator.** It is `scripts/validate_palette.js` in the dataviz skill's base directory: at planning time `C:/Users/cleat/AppData/Local/Temp/claude/bundled-skills/2.1.345/95e68929aef870b11d1acb0abd40f96a/dataviz/scripts/validate_palette.js`. If it isn't there, load the dataviz skill and use its base directory. Expected results:
  - `"#1fb0c9" --mode dark --surface "#171c23"` → ALL CHECKS PASS.
  - `"#1fb0c9,#69727f" --mode dark --surface "#171c23"` → CVD 15.1 PASS, normal-vision 18.0 PASS, contrast PASS. The chroma FAIL on `#69727f` is expected: it is the de-emphasis grey role, not a categorical hue.
  - `"#0c5764,#077688,#1696ad,#3cb6ce,#6fd5ec" --ordinal --mode dark --surface "#171c23"` → ALL CHECKS PASS.
  - `"#0aac23,#fbb315,#dc3c3d" --mode dark --surface "#171c23"` → CVD 8.9 PASS, normal-vision 26.4 PASS, contrast PASS. The band FAIL on `#fbb315` is expected: status steps are fixed by the skill and always carry icon and label.
  - If any value moves, stop and report rather than re-picking colours.
- [ ] **Step 6: Add DESIGN.md §8 "Admin analytics"** (at most 15 lines):
  - the dark page and panel surfaces;
  - the `VIZ` roles: series, context grey, heat ramp, status;
  - headlamp marking the current selection only;
  - the count-up exception to §6.4;
  - that colours change in `palette.ts` and get re-checked with the validator.
- [ ] **Step 7: Commit:** "Analytics: selection, hash, honest-filter scope, formatting, a validated palette and the data source".

#### 1c — The development fixture

- [ ] **Step 1: Write the failing tests** in `dev/fixture.test.ts`, with `end: '2026-12-22'`:
  - `makeOverview is deterministic`: two calls deep-equal.
  - `every breakdown adds up to the views`: the sum of `days.views`, `countries`, `referrers`, `devices`, `browsers`, `systems` and `pages[].views` each equals `views`.
  - `cities never exceed their country`.
  - `series match the rows they narrow`:
    - For every country and every referrer, and the top 5 pages, `makeSeries(...).views` equals that row's value.
    - Its `days[].day` equal the overview's `days[].day`.
  - `page detail stays inside the page's views`: `makePage(p).views` equals the row's views, and the sum of its countries is at most that.
  - `every path has a title`: every path in pages, journeys, landing pages, `countryPages` and `referrerLandings` is in `titles`.
  - `the awkward text is in there`:
    - a title of at least 120 characters;
    - a city `São Paulo`;
    - a search `beth's visa`;
    - a referrer of at least 70 characters;
    - `(direct)`.
  - `the empty variant counts nothing`: `views` is 0, `countries` is `[]`, every `hours` cell is 0, `days` has length 30, `measuredSince` is `null`, and `spark` is `{}`.
  - `the fixture is marked`: `data.fixture === FIXTURE_MARKER`.
  - `it has every field the server sends`: its keys include every `Overview` key from pulse.ts (listed by hand in the test), plus `insights`, `titles`, `tripOf`, `entryCount` and `spark`.
- [ ] **Step 2: Run `npm test`.** Expected: FAIL.
- [ ] **Step 3: Implement the generator.** Use the PRNG `mulberry32(20261222)`.
  - Make the site's daily views first:
    - 80 a day;
    - ×1.2 on Saturday and Sunday;
    - rising by up to +60% over the last 10 days;
    - one ×3 spike at day `floor(n/2)`;
    - ±15% noise.
    - Daily visitors are `round(0.58 × views)`.
  - Split each day's views across countries, referrers, pages and devices by the fixed shares below, with largest-remainder rounding. Every breakdown then sums to its day, and those per-entity arrays feed `makeSeries`. Memoise by days, end and variant.
  - Shares:
    - **Countries:** US .41, GB .12, DE .08, CA .07, AU .06, PK .05, VN .05, FR .04, NL .03, IN .03, JP .02, NZ .02, BR .01, XX .01. About 70% of each country's views go to at least 26 named cities, with their real coordinates. Include São Paulo, Düsseldorf, Hanoi and Skardu.
    - **Referrers:** `(direct)` .52, google.com .18, instagram.com .09, facebook.com .06, l.facebook.com .03, bing.com .03, duckduckgo.com .02, reddit.com .02, t.co .02, plus one hostname of 75–80 characters from `[a-z0-9.-]` at .03.
    - **Pages:** 18 entry URLs `/<trip>/<slug>/`, from at least 4 trips. Look them up once in `src/content/entries/<trip>/<slug>.mdx` and copy them, with their frontmatter titles and trip short titles, into the fixture as constants. The fixture runs in the browser, so it reads no files. Add `/`, `/map/`, `/trips/`, `/search/`, `/archive/` and `/about/`. Add `/fixture/long-title/` with a 120-character title (it has no real page). Use Zipf shares, `1/rank^0.9`.
    - **Devices:** Phone .62, Computer .31, Tablet .07, with `widths` phone/tablet/desktop matching and `avgSecs` 48/71/96.
    - **Browsers:** Safari .41, Chrome .38, Firefox .07, Edge .06, Samsung Internet .05, Other .03.
    - **Systems:** iOS .45, Android .20, Windows .17, macOS .14, Linux .02, Other .02.
    - **Languages:** en .78, de .07, fr .04, vi .04, ur .03, ja .02, nl .02.
    - **Colour scheme:** dark .58, light .42.
  - Other fields:
    - 8 screen sizes.
    - `hours`: weekday peak at 19–22, weekend peak at 9–12, some night cells 0.
    - 30 journeys between fixture pages (from ≠ to).
    - Landing pages at about 40% of views.
    - utm `newsletter|december` and `instagram|bio`.
    - 15 searches, including `vietnam` (4 with no results), `packing list` (2 with no results) and `beth's visa`.
    - 4 hand-written insights: a fix, a good and an idea with paths, and an idea without one. Don't import `insightsFrom`, which would pull the server into the browser.
    - Two pages with at least 30% poor LCP.
    - `prevViews ≈ 0.85·views`; `measuredSince` and `firstDay` are the first day.
    - `spark` comes from `bucketSeries` (`../../series.ts`) of each page's day array, with at most 30 points.
  - `makePage`:
    - countries, and cities as `"City, CC"`, inside the page's views;
    - `cameFrom` from journeys into the page;
    - 10 targets across `link out ui photo map dead`;
    - heat for phone, tablet and desktop, with 60–200 cells around 4 hotspots in the top half.
  - `makeSeries`: an unknown key gives zeros on the same days.
  - `makeVercel`: `days = min(d, 30)` and the last `min(d, 30)` days at ×0.92 views.
  - The empty variant is all zeros and empty arrays.
- [ ] **Step 4: Extend `verify-build.ts`.** Import `FIXTURE_MARKER` from `../src/admin/analytics/dev/fixture.ts`. Record the problem `/_astro/<name> contains the analytics dev fixture` for any `_astro` file containing it.
- [ ] **Step 5: Run `npm test`.** Expected: PASS.
- [ ] **Step 6: Commit:** "Analytics: a generated sample dataset for building the page under astro dev".

#### 1d — The page frame, shared UI and panel stubs

- [ ] **Step 1: Write the guard test.** `no-html.test.ts` → `no file under src/admin/analytics writes HTML`. It walks `src/admin/analytics` and asserts that no `.ts`/`.tsx` file contains `dangerouslySetInnerHTML`, `innerHTML`, `outerHTML`, `insertAdjacentHTML` or `setHTML(`.
- [ ] **Step 2: Build the store.**
  - The first view is `decodeHash(location.hash)`.
  - When `encodeHash(view)` differs from the current hash, write it with `history.replaceState(null, '', '#' + …)`.
  - `hashchange` dispatches `replace`.
  - The overview reloads when `view.days` changes. The selection reloads when `(sel, days)` change: `source.series` for every kind, plus `source.page` for a page, in parallel.
  - Every load takes a `makeGate()` id and drops stale answers.
  - Data in hand stays while a reload runs (`loading` true).
  - `titleOf` falls back to the path. `label` is `selectionLabel` with `countryName`.
- [ ] **Step 3: Build the shared UI.**
  - **Panel:**
    - renders `<section class="an-panel" data-panel={id} aria-labelledby>`, with an h2 `.ui` title, the `ScopeBadge`, the note and the actions;
    - returns `null` when `scopeOf` is `hidden`.
  - **Badges:**
    - narrowed: an outline in `--an-link` with the text `<label> only`;
    - all-readers: an outline in `--an-muted` with the text `All readers`.
  - **Bars:**
    - one row per item: a label (with `sub`) and the value in mono, over a 6px bar in `--an-series`;
    - the picked bar in `--an-beam`;
    - 4px rounded end, square start;
    - rows are `<button aria-pressed>` when `onPick` is given;
    - `empty` (default "Nothing counted yet.") when there are no rows.
  - **Tooltip:** fixed position, 10px above the point, flipping below near the top, clamped to the viewport, on `--an-ground` with `--an-text`.
  - **Hooks** (`ui/hooks.ts`): `useWidth` and `useReducedMotion` (a `matchMedia` listener).
- [ ] **Step 4: Build the frame.** `AnalyticsApp` awaits `pickSource()` once, then renders `TooltipProvider` › `AnalyticsProvider` › the layout.
  - The root `div` gets `style={vizVars()}`, plus `aria-busy` and class `is-loading` (panels at 0.55 opacity) while loading.
  - **FilterRow** (`frame/FilterRow.tsx`):
    - A period group (`role="group"`, `aria-label="Period"`) of buttons `7 days`, `30 days`, `90 days`, `1 year` with `aria-pressed`.
    - The chip `Showing: <label>`, with a ✕ button whose `aria-label` is `Clear the selection`.
  - **Banners:**
    - When `data.fixture`: "Sample numbers for building this page. None of them are real readers."
    - When `measuredSince` is null: the old copy that clicks and time start counting later.
  - **Error, with no data:** a panel "Couldn't read the numbers", with the message and a "Try again" button. With data in hand: a slim banner with the same button.
  - **Mounts**, in this order:
    1. `kpis/Kpis`
    2. `trend/TrendPanel`
    3. `insights/Insights`
    4. `globe/Globe`
    5. `pages/NarrowedPages`
    6. `<div class="an-pages-grid">` holding `pages/Pages` and `pages/PageDetail`
    7. `<div class="an-two">` holding `paths/Paths` and `when/When`
    8. `<div class="an-compact">` holding `more/Sources`, `more/People`, `more/Search`, `speed/Speed` and `more/Vercel`
  - **`shell.css`:**
    - the panel, badge, chip, Bars and tooltip styles;
    - the `is-loading` dim (opacity transition 150ms);
    - `.an-two`: two columns at 900px and up;
    - `.an-pages-grid:has(> [data-panel="detail"])`: two columns, `minmax(0,1.3fr) minmax(20rem,1fr)`, at 1100px and up;
    - `.an-compact`: `repeat(auto-fit, minmax(min(100%, 20rem), 1fr))`;
    - the global reduced-motion rule: `.an *` gets no transitions or animations.
- [ ] **Step 5: Write the stubs**, one per mount. Each default-exports a component that renders the final panel id and title, and `<p className="an-empty">Not built yet.</p>`.

  | Stub | Panel id | Title |
  |---|---|---|
  | `kpis/Kpis.tsx` | `views` | Headline numbers |
  | `trend/TrendPanel.tsx` | `trend` | Views over time |
  | `insights/Insights.tsx` | `insights` | What to do next |
  | `globe/Globe.tsx` | `globe` | Where readers are |
  | `pages/NarrowedPages.tsx` | `narrowedPages` | What readers in <label> read |
  | `pages/Pages.tsx` | `pages` | Every page |
  | `pages/PageDetail.tsx` | `detail` | the page title |
  | `paths/Paths.tsx` | `paths` | How readers move on |
  | `when/When.tsx` | `when` | When they read |
  | `more/Sources.tsx` | `sources` | Where readers come from |
  | `more/People.tsx` | `people` | Readers and their devices |
  | `more/Search.tsx` | `search` | What they search for |
  | `speed/Speed.tsx` | `speed` | How fast it feels |
  | `more/Vercel.tsx` | `vercel` | Vercel's numbers |

  Also create these empty CSS files and import each one in `analytics.astro`'s frontmatter: `kpis/kpis.css`, `trend/trend.css`, `insights/insights.css`, `globe/globe.css`, `pages/pages.css`, `paths/paths.css`, `when/when.css`, `more/more.css`, `speed/speed.css`. From then on a lane only ever edits its own CSS file.
- [ ] **Step 6: Run `npm test`.** Expected: PASS.
- [ ] **Step 7: Look at it in the browser**, on port 4331 with `?fixture=1`:
  - The filter row, the sample banner and 14 stub panels show in order.
  - Clicking `90 days` dims the page, then undims it, and the hash reads `#days=90`. A reload keeps 90.
  - `#days=30&country=DE` shows the chip "Showing: Germany". The stubs' badges follow the 1b matrix ("Germany only" on trend and globe, "All readers" on the rest), and NarrowedPages appears. ✕ clears it and the hash loses `country`.
  - `#days=30&page=/a/&country=DE` selects the page and shows the detail stub.
  - `?fixture=empty` shows no errors. `?fixture=error` shows the error panel, and "Try again" calls again.
  - Without `?fixture`, the page reads the real API (zeros, from the in-memory store) with no errors.
  - At 375×812 there is no sideways scroll.
  - Stop the server.
- [ ] **Step 8: Build** again (as in 1a step 9). Expected: the same lines, and no fixture problem.
- [ ] **Step 9: Commit:** "Analytics: page frame, shared selection and the panel slots".

### Task 2 (Lane A): Headline numbers, trend line and insights

**Files:**
- Create:
  - `kpis/CountUp.tsx`, `kpis/motion.ts`, `kpis/motion.test.ts`;
  - `trend/Trend.tsx`, `trend/trend-math.ts`, `trend/trend-math.test.ts`.
- Replace: the stubs `kpis/Kpis.tsx`, `trend/TrendPanel.tsx` and `insights/Insights.tsx`; the empty `kpis.css`, `trend.css` and `insights.css`.
- All under `src/admin/analytics/`.

**Interfaces:**
- Consumes: Task 1 (store, ui, format, palette, scope).
- Produces, used only inside this lane:
  ```ts
  export function countAt(from: number, to: number, elapsed: number, ms?: number, reduced?: boolean): number; // ms 700, ease-out cubic, rounded
  export function CountUp(p: { value: number; format?(n: number): string }): JSX.Element;
  export type TrendPoint = { day: string; views: number; visitors?: number };
  export function niceMax(top: number): number;       // 1, 2, 5 or 10 × 10^k, at least top; 0 → 1
  export function yTicks(max: number): number[];      // [0, max/2, max], whole numbers only
  export function dateTicks(n: number, maxLabels: number): number[];
  export function linePath(values: number[], x: (i: number) => number, y: (v: number) => number): string;
  export function nearestIndex(px: number, left: number, width: number, n: number): number;
  export function zoomSlice<T extends { day: string }>(points: T[], range: [string, string] | null): T[];
  export function brushRange(days: string[], i0: number, i1: number): [string, string] | null;
  export function busiest(points: { day: string; views: number }[]): { day: string; views: number } | null;
  export function Trend(p: { points: TrendPoint[]; name: string; readers: boolean; zoom: [string, string] | null; onZoom(r: [string, string] | null): void }): JSX.Element;
  ```

- [ ] **Step 1: Write the failing tests:**
  - `countAt`:
    - `(0,100,0)` is 0;
    - `(0,100,700)` is 100;
    - `(0,100,350)` is 88;
    - `(0,100,0,700,true)` is 100;
    - `(100,40,9999)` is 40.
  - `niceMax`: 0→1, 1→1, 7→10, 10→10, 12→20, 230→500, 501→1000, 1000→1000.
  - `yTicks`: 500 → `[0,250,500]`, 5 → `[0,5]`, 1 → `[0,1]`, 20 → `[0,10,20]`.
  - `dateTicks`: `(30,6)` → `[0,5,10,15,20,25]`, `(1,6)` → `[0]`, `(0,6)` → `[]`.
  - `linePath([1,2], i=>i*10, v=>100-v)` gives `M0.0,99.0L10.0,98.0`; `[]` gives `''`.
  - `nearestIndex`: `(55,10,100,11)` → 5, `(-50,10,100,11)` → 0, `(500,10,100,11)` → 10, `n = 1` → 0.
  - `zoomSlice` keeps `[d2, d4]` inclusive (3 of 5). `null` or a range outside the points gives all of them.
  - `brushRange(days,3,1)` gives `[days[1], days[3]]`; `(days,2,2)` gives `null`.
  - `busiest`: `[{a,5},{b,9},{c,9}]` gives c (the latest of a tie); all zeros and `[]` give `null`.
- [ ] **Step 2: Run `npm test`.** Expected: FAIL. Then implement `motion.ts` and `trend-math.ts`, and run again. Expected: PASS.
- [ ] **Step 3: Build `Kpis.tsx`**, as tiles in a `.an-kpis` row.
  - **Views:** `sel ? sel.series?.views : data.views`, with `changeText` against the matching previous total. Coloured `--an-up` / `--an-down`, and always carrying its ▲ or ▼. `ScopeBadge id="views"`, and "Reading the numbers for <label>…" until the series lands.
  - **Readers:** `data.visitors`, sub "estimated", `ScopeBadge id="readers"`.
  - **Readout:** a site-wide `.readout` of visits and pages per visit, average time on a page, the share coming back, countries.
  - **Figures:** Archivo 700 at `var(--text-step-4)` with proportional figures, through `CountUp`. CountUp shows a visually hidden final value and an `aria-hidden` animated one, which stays static under reduced motion.
- [ ] **Step 4: Build `Trend.tsx` and `TrendPanel.tsx`.**
  - Size:
    - width from `useWidth`;
    - height 220 under 560px, 260 above;
    - margins L 44, R 72, T 14, B 26.
  - Axes and marks:
    - `yTicks` labels in `compact` on hairline `--an-rule` grid;
    - at most 4 date labels under 560px, otherwise 7;
    - views line 2px in `--an-series` over a 10% wash;
    - when `readers`, a second line (visitors) in `--an-context`;
    - a legend ("Views" / "Readers, estimated each day") with line keys, and direct end labels when the ends are at least 14px apart.
  - Crosshair:
    - a hairline plus an r 4 dot with a 2px `--an-panel` ring, snapped by `nearestIndex`;
    - the tooltip shows the date, then the bold views, then readers;
    - on the focusable `svg`, ←/→ move the crosshair and Esc hides it.
  - Brush:
    - pointer down, move, up with pointer capture draws a 15% `--an-series` rect;
    - `brushRange` → `onZoom`;
    - a tap without a drag only shows the crosshair;
    - the plot has `touch-action: pan-y`.
  - Zoom:
    - while zoomed, show the caption "Zoomed to <rangeLabel>. The numbers above cover the whole period." and the button "Show all <n> days";
    - zooming changes only this chart.
  - Busiest day:
    - a dot on the busiest point, with the direct label `<views> on <dayLabel>`, also given as text above the chart: "Busiest day: <dayLabel>, <views> views";
    - none when `busiest` is null; all zeros give a flat line and the note "No views counted in this period."
  - Table view: Day / Views / Readers, newest first.
  - **`TrendPanel`:**
    - Without a selection: `data.days`, name "Views", `readers: true`.
    - With one: `sel.series.days`, name `Views from <label> per day`, `readers: false`.
    - While the series loads, show the frame with "Reading the numbers for <label>…" and no line.
    - `view.zoom` and `dispatch({type:'zoom'})` are wired up.
- [ ] **Step 5: Build `Insights.tsx`.**
  - Each insight shows a tag word (Working / Fix / Idea), with an icon in `--an-good` ✓, `--an-poor` !, or `--an-link` ~. The tag word itself is in a text colour.
  - Then the title and the detail.
  - When the insight has a path, the button "Open its click map" selects that page; Lane C's detail panel scrolls itself into view.
  - With no insights: "Suggestions appear once a page has about 15 measured visits."
- [ ] **Step 6: Look at it in the browser**, on port 4332:
  - The numbers count up.
  - `#country=DE` narrows Views ("Germany only") and leaves Readers on "All readers".
  - Typing `#days=30&country=DE` then quickly `#days=30&country=FR` ends on France's views.
  - The trend:
    - hover shows the readout, and the arrow keys move it;
    - dragging across 5 days zooms, and "Show all 30 days" restores;
    - changing the period clears the zoom;
    - with a selection there is one line and no legend;
    - 365 days draws.
  - `?fixture=empty` shows zeros and a flat line with no NaN.
  - At 375px, a vertical swipe on the chart scrolls the page (or `touch-action` computes to `pan-y`).
  - Stop the server.
- [ ] **Step 7: Run `npm test`, then commit:** "Analytics: headline numbers, trend line with drag to zoom, and suggestions".

### Task 3 (Lane B): Globe, when they read, and speed

**Files:**
- Create:
  - `scripts/country-centroids.ts`;
  - under `src/admin/analytics/`:
    - `globe/centroids.json` (generated, committed), `globe/geo.ts`, `globe/geo.test.ts`;
    - `when/when.ts`, `when/when.test.ts`;
    - `speed/speed.ts`, `speed/speed.test.ts`.
- Replace: the stubs `globe/Globe.tsx`, `when/When.tsx` and `speed/Speed.tsx`, with their CSS files.

**Interfaces:**
- Consumes: Task 1; `BASE_STYLE`, `loadMaplibre`, `tintWater`, `webglOk`, `whenNear` (src/scripts/map-kit.ts, read-only).
- Produces, used only inside this lane:
  ```ts
  export type Centroids = Record<string, [number, number]>;   // alpha-2 → [lng, lat]
  export interface Dot { cc: string; kind: 'city' | 'country'; label: string; place: string; value: number; lng: number; lat: number }
  export const GLOBE: { center: [number, number]; zoom: number; cooperativeGestures: true };   // [-30, 25], 1.3
  export function siteDots(cities: City[], countries: Row[], centroids: Centroids): Dot[];
  export function pageDots(detail: Pick<PageDetail, 'countries' | 'cities'>, cities: City[], centroids: Centroids): Dot[];
  export function dotsGeoJSON(dots: Dot[], selected: string | null): GeoJSON.FeatureCollection<GeoJSON.Point>;
  export const DISPLAY_DAYS: readonly number[];   // [1,2,3,4,5,6,0]: Mon…Sun as data indexes (0 = Sunday)
  export const DAY_NAMES: readonly string[];      // ['Sun','Mon','Tue','Wed','Thu','Fri','Sat']
  export interface WhenCell { day: number; hour: number; value: number; step: 0 | 1 | 2 | 3 | 4 | 5; label: string }
  export function whenCells(hours: number[][]): WhenCell[][];      // 7 rows in DISPLAY_DAYS order × 24
  export function peakCell(hours: number[][]): WhenCell | null;    // null when all zero; ties → first in display order
  export type Metric = 'lcp' | 'inp' | 'cls';
  export function speedTotals(pages: PageRow[], path: string | null, m: Metric): { g: number; o: number; p: number; total: number };
  export function slowest(pages: PageRow[], limit?: number): { path: string; poorPct: number; measured: number }[];   // limit 10
  ```

- [ ] **Step 1: Write the centroid script.** `scripts/country-centroids.ts`:
  - reads `world-atlas/countries-50m.json` (via `createRequire(import.meta.url).resolve`), `topojson-client` (`import * as topo`), `geoCentroid` from `d3-geo` and `COUNTRY_NUMERIC` from `../src/data/trip-meta.ts`;
  - writes `{ "AF": [lng, lat], … }` to `globe/centroids.json`, rounded to 2 decimals.

  Run it with `node --experimental-strip-types scripts/country-centroids.ts`. Expected: about 236 entries, about 4.5 KB, DE ≈ `[10.36, 51.05]`. This replaces the 236 KB world atlas the old Where tab loaded in the browser.
- [ ] **Step 2: Write the failing tests:**
  - `centroids.json is sane`: at least 200 keys; DE within 1° of `[10.36, 51.05]`; every lng in −180–180 and lat in −90–90.
  - `siteDots puts the rest of a country at its middle`:
    - Berlin (DE, 30 views) with countries DE 50, FR 10 and ZZ 5 gives exactly 3 dots: Berlin 30, DE country 20 at the centroid, and FR 10.
    - ZZ has no centroid, so no dot.
    - A country whose cities add up to its total gets no country dot.
    - Empty inputs give `[]`.
  - `pageDots matches the page's cities to known coordinates`: detail cities `Berlin, DE` 4 and `Nowhere, DE` 1, with countries DE 7, give a Berlin dot (4) at Berlin's coordinates and a DE country dot (3).
  - `dotsGeoJSON marks the selected country and draws it last`: `'DE'` gives DE features `state: 'sel'` last and others `'dim'`; `null` gives all `'all'`.
  - `the globe lets the page scroll on a phone`: `GLOBE.cooperativeGestures === true`.
  - `whenCells`:
    - 7×24, and its first row has `day` 1;
    - steps use `heatStep` against the grid's top value;
    - a label reads `Tue 14:00, 23 views`, and a single view reads `Tue 14:00, 1 view`.
    - All zeros give every step 0 and `peakCell` `null`.
  - `speedTotals`:
    - sums every page when `path` is null, and only that page otherwise;
    - an unknown path gives all zeros.
  - `slowest`:
    - keeps pages with at least 3 measured and poor > 0;
    - sorts by `poorPct` descending, then measured descending.
- [ ] **Step 3: Run `npm test`.** Expected: FAIL. Then implement `geo.ts`, `when.ts` and `speed.ts`, and run again. Expected: PASS.
  - Dot labels:
    - a city reads `City, Region`, with place `countryName(cc)`;
    - a country reads `countryName(cc)`, with place `City not known`.
  - `pageDots` splits each city key at its last `', '`.
- [ ] **Step 4: Build `Globe.tsx`.**
  - **Creating the map:**
    - only once there is data, the container is near the viewport (`whenNear`) and `webglOk()`;
    - `new ml.Map({ container, style: BASE_STYLE, center, zoom, cooperativeGestures, attributionControl: { compact: true } })` with `NavigationControl({ showCompass: false })`;
    - on load: globe projection and `tintWater`.
  - **The dots layer** (`readers` source, `r-dot` circle layer):
    - radius by `sqrt(value)`, from 4 to 20px;
    - colour `--an-beam` for `sel`, else `--an-series`; opacity 0.3 for `dim`, else 0.9;
    - cities filled with a 2px `VIZ.ground` stroke; countries hollow (fill opacity 0.12, 1.5px series stroke);
    - updated with `setData`;
    - no heat layer (dropped on purpose).
  - **Hover:** the shared tooltip: bold `<n> views`, then the label, then the place.
  - **Click:** select or toggle that country.
  - **Selection:**
    - selecting a country eases to its centroid at zoom 3 (duration 0 under reduced motion);
    - clearing eases back.
  - **What the dots show:**
    - no selection, or a source: `siteDots`;
    - a page: `pageDots` from `sel.page`;
    - a country: `siteDots`, with that country selected.
  - **Without WebGL:** "This browser can't draw the globe. The list beside it has the same numbers."
  - Remove the map on unmount.
  - **Side list:**
    - by default, Countries (top 15, selectable) and Cities (top 12);
    - with a country selected, its name, a "Show all countries" button (which clears) and its cities ("No cities counted here yet.");
    - with a page selected, the page's countries (selectable).
  - **Layout:** at 900px and up, the map and the list sit side by side. The map is 52vh tall (at least 18rem) on a phone and 34rem on a computer.
- [ ] **Step 5: Build `When.tsx`.**
  - **Grid:**
    - at 560px and up, 7 day rows × 24 hour columns;
    - under 560px, transposed to 24 hour rows × 7 day columns;
    - cells have 2px gaps and 2px radius, coloured `--an-heat-N`, or `--an-empty` for 0.
  - **Keyboard:** `role="grid"` with a roving `tabIndex`. Arrow keys move; focus and hover show the tooltip with the label.
  - **Legend:** "Fewer" [5 swatches] "More", with the note "Hours are the reader's own local time."
  - **Callout:** "Busiest hour: <DAY_NAMES> <hh>:00".
  - Table view: days × 24.
  - Empty: "Counted from when this page goes live."
- [ ] **Step 6: Build `Speed.tsx`.**
  - Three metrics: Loading (LCP), Responding (INP) and Stability (CLS), each with the old description.
  - Each has a thin segmented bar: 8px, fully rounded ends, 2px gaps, in `--an-good` / `--an-warn` / `--an-poor`, with `role="img"` and an `aria-label` giving the three shares.
  - Under each bar, a `.readout` of `✓ <g>% good`, `~ <o>% needs work`, `! <p>% poor`.
  - "Slowest pages" are Bars with unit `% slow`; a pick selects the page.
  - With a page selected, `speedTotals` uses that page.
- [ ] **Step 7: Look at it in the browser**, on port 4333:
  - The globe:
    - dots render, and hovering a dot in Vietnam shows Hanoi's count;
    - clicking a dot in Germany gives the chip, flies there, turns the German dots gold and dims the rest, and lists the German cities;
    - `#page=<a fixture entry>` shows that page's dots;
    - at phone size the page scrolls past the map with one finger.
  - When: both orientations show, and hovering or using the arrow keys shows the same label.
  - Speed: the bars carry their labels.
  - `?fixture=empty` shows every empty note.
  - Stop the server.
- [ ] **Step 8: Run `npm test`, then commit:** "Analytics: globe of readers, when they read, and how fast it feels".

### Task 4 (Lane C): Pages table, a country's pages, page detail and click map

**Files:**
- Create (under `src/admin/analytics/pages/`): `Spark.tsx`, `ClickMap.tsx`, `pages-table.ts`, `pages-table.test.ts`, `clickmap.ts`, `clickmap.test.ts`.
- Replace: the stubs `Pages.tsx`, `NarrowedPages.tsx` and `PageDetail.tsx`, and `pages.css`.

**Interfaces:**
- Consumes: Task 1.
- Produces, used only inside this lane:
  ```ts
  export type SortKey = 'views' | 'time' | 'total' | 'depth' | 'left' | 'landed' | 'clicks' | 'dead';
  export interface Column { key: SortKey; label: string; title?: string; phone: boolean; value(p: PageRow): number; show(p: PageRow): string }
  export const COLUMNS: Column[];   // the 8 columns of analytics-client.ts; phone: views, time, depth
  export function sortPages(rows: PageRow[], key: SortKey, desc: boolean): PageRow[];
  export function filterPages(rows: PageRow[], q: string, titleOf: (p: string) => string): PageRow[];
  export const VIEWPORTS: { phone: 390; tablet: 820; desktop: 1280 };
  export type Device = keyof typeof VIEWPORTS;
  export const KIND_LABEL: Record<string, string>;   // copied from analytics-client.ts
  export function defaultDevice(heat: PageDetail['heat']): Device;   // most clicks; ties prefer phone, then tablet
  export function clicksNear(cells: { x: number; y: number; n: number }[], px: number, py: number, tall: boolean): number;
  export function depthBands(depth: Record<number, number>): { from: number; to: number; reached: number }[];
  ```

- [ ] **Step 1: Write the failing tests:**
  - `sortPages`:
    - by `time`, descending and ascending;
    - ties fall back to views descending, then path ascending;
    - the input array is not mutated.
  - `filterPages`:
    - matches a title regardless of case, and a path substring;
    - trims the query;
    - `''` returns every row.
  - `COLUMNS`: keys in the order above; `phone` true for exactly `views`, `time` and `depth`.
  - `defaultDevice`:
    - phone n 2 against desktop n 5 gives `desktop`;
    - all empty gives `phone`;
    - a phone/desktop tie gives `phone`.
  - `clicksNear` sums cells with `|x+0.5−px| < 1.5` and `|y+0.5−py| < (tall ? 1.5 : 3)`.
  - `depthBands({25:90,50:70,75:40,90:20,100:10})` gives `[{from:0,to:0.25,reached:90},{from:0.25,to:0.5,reached:70},{from:0.5,to:0.75,reached:40},{from:0.75,to:0.9,reached:20},{from:0.9,to:1,reached:10}]`.
- [ ] **Step 2: Run `npm test`.** Expected: FAIL. Then implement `pages-table.ts` and `clickmap.ts`, and run again. Expected: PASS.
- [ ] **Step 3: Build `Pages.tsx` and `Spark.tsx`.**
  - The old note, and a search input (`type=search`, label "Filter pages").
  - Header buttons with `aria-sort`.
  - Columns: Page (a button with the title, and its trip or path as `sub`), then Trend (`Spark` of `data.spark[path]`, empty when missing), then `COLUMNS`. Columns with `phone: false` are hidden under 900px.
  - Rows:
    - The first 50 rows, then "Show all <n> pages".
    - Clicking a row selects the page.
    - The selected row has `aria-current="true"` and a 3px `--an-beam` left rule.
  - `Spark`: 64×20, `aria-hidden`, a 2px `--an-series` polyline.
- [ ] **Step 4: Build `NarrowedPages.tsx`.**
  - Title "What readers in <label> read".
  - Bars of `data.countryPages[cc]`, with titles and trip as `sub`. A pick selects the page.
  - Note "Counted since <dayLabel(measuredSince)>."
  - Empty "Nothing counted for <label> in this period."
- [ ] **Step 5: Build `PageDetail.tsx`** (titled with the page's title).
  - Action: "Open the page", in a new tab with `rel="noopener"`.
  - Facts `dl`:
    - Views (`sel.series.views`);
    - Average time (from the row);
    - `Clicks on a phone/tablet/computer` (for the current device);
    - Dead clicks;
    - Rapid repeat clicks.
  - Sections:
    - What gets clicked: top 12 targets. A link shows `titleOf(label)`; anything else shows `label || KIND_LABEL`.
    - How far they read: Bars, unit `%`.
    - How long they stayed: Bars, unit `%`.
    - Screens: widths.
    - The page's countries and sources stay in the globe and Sources panels, which narrow to the page.
  - "Nothing counted for this page in the last <n> days." when its views are 0.
  - When the selected page changes and the panel's top is outside the viewport, call `scrollIntoView({ block: 'start', behavior })`. This serves picks made in any panel.
- [ ] **Step 6: Build `ClickMap.tsx`**, ported from `renderHeat` in analytics-client.ts.
  - Controls:
    - a device segment (Phone/Tablet/Computer), defaulting to `defaultDevice`;
    - a layer segment (Clicks / How far they read / Both).
  - The frame:
    - `<iframe sandbox="allow-same-origin" tabIndex={-1}>`, titled `Preview of <title>`;
    - scaled to the stage width.
  - Drawing:
    - the same canvas glow (`rgba(226,52,28,a)`: semantic heat on the light page preview), with the legend "Brighter red means more clicks";
    - depth bands from `depthBands`, labelled `<reached>% reached <b>% of the page`;
    - redrawn on load, then at 1.5 s and 5 s.
  - Hover: the tooltip `<n> clicks here`, using `clicksNear`.
  - When there is no heat: "No clicks counted on a <device> yet."
- [ ] **Step 7: Look at it in the browser**, on port 4334:
  - Sorting and filtering work, including on `long-title`, which wraps.
  - The sparklines show.
  - Clicking a row sets `page=` in the hash and highlights the row. The detail shows beside the table at desktop size, and below it at phone size, scrolled into view.
  - The click map:
    - the preview loads, with the red clicks and the depth bands;
    - hovering a hotspot shows a count;
    - the device and layer switches redraw.
  - `#country=DE` shows "What readers in Germany read".
  - At 375px there are 5 columns and no sideways scroll.
  - `?fixture=empty` shows the notes.
  - Stop the server.
- [ ] **Step 8: Run `npm test`, then commit:** "Analytics: pages table with sparklines, a country's pages, page detail and click map".

### Task 5 (Lane D): Paths, sources, readers and devices, search, Vercel

**Files:**
- Create (under `src/admin/analytics/`): `paths/flow.ts`, `paths/flow.test.ts`, `more/panel-data.ts`, `more/panel-data.test.ts`.
- Replace: the stubs `paths/Paths.tsx`, `more/Sources.tsx`, `more/People.tsx`, `more/Search.tsx` and `more/Vercel.tsx`; `paths.css` and `more.css`.

**Interfaces:**
- Consumes: Task 1 (including `clip` from format.ts).
- Produces, used only inside this lane:
  ```ts
  export interface FlowData { from: Row[]; to: Row[]; links: Journey[] }   // key '' = "Other pages"
  export function flowData(journeys: Journey[], focus: string | null, limit?: number): FlowData;   // limit 7
  export interface FlowNode { side: 'from' | 'to'; key: string; value: number; y: number; h: number }
  export interface FlowLink extends Journey { y0: number; y1: number; w: number }
  export function flowLayout(d: FlowData, height: number, gap?: number): { nodes: FlowNode[]; links: FlowLink[] };   // gap 6
  export function inOrder(rows: Row[], order: string[]): Row[];   // missing keys → value 0
  export const GAP_ORDER: string[];  export const GAP_NAMES: Record<string, string>;  export const VISIT_ORDER: string[];
  export function cameFromRows(d: Pick<PageDetail, 'referrers' | 'cameFrom'>, titleOf: (p: string) => string, limit?: number): BarRow[];   // limit 8
  export function vercelCompare(v: Extract<VercelResult, { status: 'ok' }>, days: { day: string; views: number }[]): { first: string; theirs: number; ours: number; apartPct: number } | null;
  ```

- [ ] **Step 1: Write the failing tests:**
  - `flowData folds the tail`:
    - 10 distinct from-pages give 7 plus `''`;
    - from totals = to totals = the sum of the journeys;
    - links folding to the same `('', '/x/')` pair merge, with their values summed.
  - `flowData with a focus keeps only journeys touching that page`.
  - `flowData([], null)` gives empty lists, and `flowLayout` of it gives `{nodes:[],links:[]}`.
  - `flowLayout`:
    - each side's node heights sum to `height − gap·(count−1)`;
    - a node's links' `w` sum to its `h` (within 0.01);
    - nodes are in value order, with Other last.
  - `inOrder([{key:'2-7',value:3}], GAP_ORDER)` gives 5 rows in order, the others at 0.
  - `cameFromRows`:
    - merges referrers (labelled with `sourceName`) and `cameFrom` (labelled `titleOf`);
    - sorts them descending and cuts at the limit.
  - `vercelCompare`:
    - counts only days on or after Vercel's first day with views;
    - `apartPct = pct(|theirs − ours|, theirs)`;
    - no counted days gives `null`.
- [ ] **Step 2: Run `npm test`.** Expected: FAIL. Then implement `flow.ts` and `panel-data.ts`, and run again. Expected: PASS.
- [ ] **Step 3: Build `Paths.tsx`.**
  - Note "From the page they were on to the page they opened next."
  - The focus is the selected page, if any.
  - **At 560px and up: an SVG Sankey.**
    - Labels sit outside 8px node bars in `--an-series`, clipped to `floor(labelWidth / 7)` characters.
    - Links are cubic bands in `--an-series` at 30%. The hovered link, and the hovered node's links, go to 75%.
    - The selected page's node is `--an-beam`.
    - The link tooltip is `<n> went from <A> to <B>`.
    - Clicking a node selects that page; Other is not clickable.
  - **Under 560px: a stepped list** of the top 12 links: "<A>", then "→ <B>", over thin Bars.
  - Table view: From / Then / Views.
  - Empty: "No steps from one page to another counted yet."
- [ ] **Step 4: Build `Sources`, `People`, `Search` and `Vercel`.**
  - **Sources:**
    - Referrers are selectable Bars labelled with `sourceName`, the picked one being the selected source.
    - Under it, "Where visits start". With a source selected this is "Where visits from <label> start", from `referrerLandings[key]`. Otherwise it is `landingPages`.
    - "Campaign links" from `utm`, with source and campaign as `label` and `sub` (no joined string).
    - With a page selected, the panel shows "Came from" as `cameFromRows(sel.page)` instead.
  - **People:**
    - a `.readout` of first visits, returning visits and pages per visit;
    - mini-lists for how long since the last visit (`inOrder` of gaps), how many visits so far, device, browser, system, time by screen (unit ` sec`), screen size, language (`langName`) and light or dark.
  - **Search:**
    - the old note, and a table of Search / Times / No results;
    - a no-results count shows a `!` icon in `--an-poor`, with the label "found nothing";
    - empty: "No searches counted yet."
  - **Vercel:**
    - Fetches `source.vercel(days)` only once the panel is near the viewport, and again on a period change after that.
    - Shows the four states with the old copy verbatim.
    - When the status is ok:
      - a `.readout` of Vercel's views, its visitors and this site on the same days, with `apartPct`;
      - the 30-day note when more days are asked for;
      - six compact Bars lists.
- [ ] **Step 5: Look at it in the browser**, on port 4335:
  - Paths: the Sankey shows at desktop size and the list at phone size, hover works, and the long title is clipped with its full text in the tooltip. `#page=<entry>` narrows the flow.
  - Clicking google.com selects it: the chip shows, the landings switch, and "All readers" appears on People and Search.
  - The 80-character host and `beth's visa` wrap at 375px.
  - The Vercel panel loads only when scrolled to.
  - `?fixture=empty` shows every empty note.
  - Stop the server.
- [ ] **Step 6: Run `npm test`, then commit:** "Analytics: where readers go next, sources, devices, search and Vercel's numbers".

### Task 6 (Lane E): Read API — daily series and sparklines

**Files:**
- Create: `src/admin/pulse.test.ts`.
- Modify: `src/admin/readers.ts`, `src/admin/pulse.ts`, `src/admin/kv.ts`, `src/admin/api/analytics.ts`.

**Interfaces:**
- Consumes:
  - `Series`, `SeriesKind`, `SeriesPoint` and `bucketSeries` (`src/admin/series.ts`);
  - `validSelection` (`src/admin/analytics/selection.ts`, in the test only).
- Produces:
  ```ts
  // readers.ts: Report gains
  pageDays: Map<string, number[]>;   // per page, views for each day of report.days (same order, length n)
  // pulse.ts
  export function seriesField(kind: string, key: string): { kind: SeriesKind; key: string; field: string } | null;
  export function seriesFrom(current: string[], previous: string[], counts: unknown[]): Pick<Series, 'days' | 'views' | 'prevViews'>;
  export function sparkFor(pageDays: Map<string, number[]>, paths: string[], maxPoints: number): Record<string, number[]>;
  export async function readSeries(kind: string, key: string, n: number, now?: Date): Promise<Series | null>;
  // Overview gains: spark: Record<string, number[]>   (top 50 pages with views > 0, at most 30 points each)
  ```
  API: `GET /api/admin/analytics?days=N&series=<kind>&key=<key>` answers with a `Series`, or 400 `{ "error": "not a series" }`. This is exactly what Task 1's `apiSource` asks for.

- [ ] **Step 1: Write the failing tests** in `pulse.test.ts`:
  - `seriesField maps each kind to its rd field`:
    - `('country','DE')` → `{ kind:'country', key:'DE', field:'c:DE' }`;
    - `('country','XX')` → field `c:XX`;
    - `('source','(direct)')` → `r:(direct)`;
    - `('source','news.ycombinator.com')` → `r:news.ycombinator.com`;
    - `('page','/K2/Day-9')` → `{ key:'/k2/day-9/', field:'p:/k2/day-9/' }`.
  - `seriesField refuses anything else`: `('country','de')`, `('country','DEU')`, `('source','<b>x</b>')`, `('source','a'.repeat(81))`, `('page','/admin/x/')`, `('page','https://x.com/')` and `('city','Hanoi')` are all `null`.
  - `the server and the page agree on what a selection is`: for 14 canonical inputs, `seriesField(k, x) !== null` exactly when `validSelection(k, x) !== null`. The inputs are country `DE` `XX` `de` `DEU`; source `(direct)` `t.co` `a b` and 81 a's; page `/k2/day-9/` `/admin/x/` `/api/x/` `//x`; city `x`.
  - `seriesFrom sums each period and keeps day order`: `seriesFrom(['2026-12-20','2026-12-21'], ['2026-12-18','2026-12-19'], ['3', null, '5', '0'])` deep-equals `{ days: [{day:'2026-12-20',views:5},{day:'2026-12-21',views:0}], views: 5, prevViews: 3 }`. Counts are the previous days first, then the current days.
  - `sparkFor returns only the asked paths, bucketed`: pageDays `{'/a/':[1,2,3,4], '/b/':[0,0,0,1]}`, paths `['/a/','/c/']` and max 2 give `{'/a/':[3,7]}`.
- [ ] **Step 2: Run `npm test`.** Expected: FAIL.
- [ ] **Step 3: Implement.**
  - `readReport` fills `pageDays` from the current days' `p:` fields, in its existing loop.
  - `seriesField` rules (`page` uses `cleanPath`):
    - country: `/^[A-Z]{2}$/` → `c:`;
    - source: `(direct)` or `/^[a-z0-9._-]{1,80}$/` → `r:`;
    - page: `cleanPath(key)` → `p:<path>`.
  - `readSeries`:
    - One `kvPipeline` of `HGET rd:<day> <field>`, previous n days then current n days.
    - `previous = daysBack(n, daysBack(n + 1, dayOf(now))[0])`, exactly as `readReport` does.
    - Returns `null` when `seriesField` does.
  - `readOverview` adds `spark: sparkFor(report.pageDays, <its pages, views > 0, first 50>, 30)`.
  - `kv.ts` `memoryRun` gets `case 'HGET': return hashes.get(k)?.get(String(args[0])) ?? null;`.
  - The API branch goes after `vercel=1` and before `path`. Add the new URL to the header comment.
- [ ] **Step 4: Run `npm test`.** Expected: PASS.
- [ ] **Step 5: Check the route.** Start a dev server on port 4336.
  - `curl "http://localhost:4336/api/admin/analytics?days=7&series=country&key=DE"` gives 200, with 7 `days`, `views` 0 and `prevViews` 0.
  - `key=de` gives 400.
  - `series=page&key=/admin/x/` gives 400.
  - `?days=7` contains `"spark":{}`.
  - Without `?fixture`, `/admin/analytics` loads with zeros and no console errors.
  - Stop the server.
- [ ] **Step 6: Commit:** "Analytics API: daily series for a country, source or page, and page sparklines".

### Task 7: Integration — retire the old script and check the whole page

Run in the main worktree after all five lanes are merged into `analytics`. This task may edit any file to fix what the lanes left at their seams.

**Files:**
- Delete: `src/admin/analytics-client.ts`.
- Modify: whatever the checks below turn up.

- [ ] **Step 1: Run `npm test`.** Expected: all pass, including `no-html.test.ts` and the Lane E agreement test.
- [ ] **Step 2: Check parity with the old page** before deleting it. Tick each of these in the new page:
  - the overview tiles (views, visitors, visits, average time, coming back, countries);
  - insights;
  - the trend with its table;
  - most read, and where they are;
  - the globe's city and hollow country dots;
  - a country's cities and what they read;
  - all 8 table columns, filtering and sorting;
  - the click map (devices, layers, depth bands, hover count, facts, targets, depth, stay);
  - referrers with their landings, landing pages, journeys, campaigns;
  - first and returning visits, pages per visit, gaps, visit counts, hours grid;
  - devices, browsers, systems, time by screen, screen size, language, light or dark;
  - the search table;
  - the three speed metrics and the slowest pages;
  - Vercel's four states, its tiles and lists, and the 30-day note.

  Dropped on purpose: the tabs, and the globe's heat layer.
- [ ] **Step 3: Delete `src/admin/analytics-client.ts`.** `git grep -n "analytics-client" -- src scripts` must find nothing.
- [ ] **Step 4: Check the whole page in the browser**, on port 4331 at phone size and at desktop size, with `?fixture=1`, `?fixture=empty` and `?fixture=error`:
  - no console errors;
  - `scrollWidth ≤ 375` at phone size;
  - every panel either draws or shows its empty note;
  - each kind of selection shows the chip and the right badges, matching the Task 1b matrix;
  - picking a page from Insights, Speed, Paths and the table opens its detail;
  - reloading with `#days=90&country=DE` restores that view;
  - focus is visible on every control;
  - under the fixture, no request goes to `/api/admin/analytics`.

  Then load the page without `?fixture`: it reads the real API (zeros, from the in-memory store) without errors.
- [ ] **Step 5: Build:** `npx astro build && npm run routes && npm run verify:build`. Expected:
  - `React reaches none of the … public pages ✓`;
  - no fixture problem;
  - `analytics island <K> KB gzip` with K ≤ 100;
  - `admin is server-only … ✓`;
  - `verify-routes … ✓`.

  If K > 100, load Globe, Paths and When with `React.lazy` in `AnalyticsApp.tsx`, rebuild, and report the number.
- [ ] **Step 6: Run `npm test`.** Expected: all pass.
- [ ] **Step 7: Commit:** "Analytics: retire the hand-built script; the React page is the only one".

---

## Shipped 22 December 2026 (main f0775f9)

**How it was built**
- A split foundation (two builders), then five parallel lanes each in its own worktree.
- Each lane got a task review. Then integration, a whole-branch review, one fix wave, and one narrow follow-up fix, each re-reviewed.
- 145 tests pass.
- The full build with photos passes: React reaches no public page, and the island is 96,034 bytes gzip against a 100,000 limit that now fails the build when exceeded.

**Rulings made during the build** (each with what it costs if wrong)
- R1: the foundation was split across two builders (1a+1d; 1b+1c). A merge conflict in the foundation would have surfaced before any lane started.
- R2: Lane E started as soon as the pure core was merged. Worst case, a rebase.
- R3: models: opus for the foundation and UI lanes, sonnet for the pure core, Lane E and task reviews, the strongest model for the final review.
- R4: lanes never merged themselves; the controller merged each.
- R5: `series.ts` and DESIGN.md §8 were assigned to the core builder, after the two dispatches each handed them to the other builder.
- R6: the four panel lanes started the moment the frame landed, with the foundation's review alongside (Andy's instruction). Review fixes were merged into each lane once.
- R7: the "series length must match" check gained a fallback at integration. Its first form caused a false alert on period changes, which the final review found and the fix wave corrected.
- R8: KPI figures use a smaller step on phones, so six- and seven-digit numbers fit at 375px.
- R9: lanes B–D were merged and integration started before their reviews returned. Their findings went to the integration builder.
- R10: the When grid uses its wide 7×24 layout only when cells are at least 24px wide (panel about 664px or wider). So at every current desktop width it is the tall layout.
- R11: the integration task's own review was folded into the whole-branch review.
- R12: one narrow fix beyond the single fix wave: a lazy panel whose chunk fails to load now stays in its own frame, with Try again or Reload.
- Shipping: Andy said "Deploy analytics as soon as it passes review".

**Deferred: left for later**
- **Network:**
  - No timeouts or aborts on fetches; a hung request leaves the page dimmed.
  - Firefox and Safari may cache a failed chunk, so "Try again" can jump straight to the Reload message after a plain Wi-Fi drop.
- **Globe:**
  - No loading note or retry while the map style loads.
  - The dots have no keyboard focus; the list beside it is the keyboard path.
- **Navigation:** Back leaves the page and does not undo a pick; the hash is written with replaceState.
- **Type checking:** there is no tsconfig or type-check step. The island was checked ad hoc with `tsc --strict` and is clean.
- **Click map:**
  - A computer-width map taller than about 13,000px draws blank on iOS (canvas limit; the old page did the same).
  - The canvas has no keyboard tooltip; the table view is the route.
- **Layout:**
  - The When grid is tall at desktop widths (R10), leaving space under Paths beside it.
  - Stretched compact panels leave holes on wide screens.
  - The globe is small in its desktop frame.
  - The trend's axis leaves a lot of headroom above a single peak.
  - Sankey labels clip early.
- **Parity with the old page:** the cities count, "Top place", "N of M visits", and "counted since" for cities are gone.
- **Under a page's badge:**
  - Speed's "Slowest pages" stays site-wide.
  - Paths can briefly mix old-period "came from" data during a period change (dimmed meanwhile).
- **Small:**
  - `compact` edge cases at 9,999.6 and ≥ 999,999,500.
  - A single-day label has no year.
  - Tooltip aria wiring.
  - No keyboard path to chart zoom.
  - Flow link bands are not focusable.
  - Two sparkline elements per phone row.
  - "Clicks on a tablet" beside "Clicks" is unexplained.
  - A render error inside a loaded lazy panel is worded "couldn't load".
- **Needs a real phone:** drag-to-zoom on the trend, scrolling past the chart and globe, the globe on a real GPU (checked only with software WebGL), and reduced motion.
- **Needs sign-in:** the page was built and checked against generated sample data. Nobody has yet seen it on the live counters.
