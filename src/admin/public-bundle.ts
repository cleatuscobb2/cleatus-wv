/**
 * Pure helpers for scripts/verify-build.ts: which /_astro scripts a page loads,
 * what those scripts pull in, and whether any of it is React.
 *
 * React is only meant to run on /admin/analytics (a server-rendered route). If a
 * public page ever loads it, the build should fail rather than ship ~60 KB of
 * framework to every reader.
 */

/** Strings that survive minification in React 19's production build. */
export const REACT_MARKER = /react\.transitional\.element|react\.dev\/errors\/|__reactFiber\$|Symbol\.for\(["']react\.element["']\)/;

export function hasReact(text: string): boolean {
  return REACT_MARKER.test(text);
}

/** Names in `assets` mentioned anywhere in `text` (script tags, imports, Vite's preload maps). Unique, sorted. */
export function jsRefs(text: string, assets: ReadonlySet<string>): string[] {
  const found = new Set<string>();
  for (const m of text.matchAll(/[\w.-]+\.m?js/g)) if (assets.has(m[0])) found.add(m[0]);
  return [...found].sort();
}

/** Only the static `import … from "./x.js"`, `import "./x.js"` and `export … from "./x.js"` — what loads before the module runs. */
export function staticImports(text: string, assets: ReadonlySet<string>): string[] {
  const found = new Set<string>();
  for (const m of text.matchAll(/(?:import|export)\s*(?:[^"'();]*?from\s*)?["']\.\/([\w.-]+\.m?js)["']/g)) {
    if (assets.has(m[1])) found.add(m[1]);
  }
  return [...found].sort();
}

/** Every asset reachable from `start` through any reference, static or dynamic. Cycles are fine. */
export function closureOf(start: string[], read: (name: string) => string, assets: ReadonlySet<string>): Set<string> {
  const seen = new Set<string>();
  const todo = start.filter((n) => assets.has(n));
  while (todo.length) {
    const name = todo.pop()!;
    if (seen.has(name)) continue;
    seen.add(name);
    for (const ref of jsRefs(read(name), assets)) if (!seen.has(ref)) todo.push(ref);
  }
  return seen;
}
