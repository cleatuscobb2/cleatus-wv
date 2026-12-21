/**
 * The World Heritage figures for /numbers, from src/data/world-heritage.ts.
 * Pure: no content collections, so it can be read anywhere.
 */
import { WORLD_HERITAGE, LIST_SIZE, type HeritageSite } from '../data/world-heritage.ts';
import { COUNTRY_NAMES } from '../data/trip-meta.ts';

export interface HeritageCountry {
  code: string;
  name: string;
  sites: { id: number; name: string; kind: HeritageSite['kind']; year: string; href: string | null }[];
}

export interface HeritageMetrics {
  sites: number;
  listSize: number;
  /** Per cent of the whole list, rounded. */
  share: number;
  countries: number;
  cultural: number;
  natural: number;
  mixed: number;
  /** Sites with at least one entry written there. */
  written: number;
  byCountry: HeritageCountry[];
}

export function heritageMetrics(): HeritageMetrics {
  const by = new Map<string, HeritageCountry>();
  for (const s of WORLD_HERITAGE) {
    const c = by.get(s.country) ?? { code: s.country, name: COUNTRY_NAMES[s.country] ?? s.country, sites: [] };
    c.sites.push({
      id: s.id,
      name: s.name,
      kind: s.kind,
      year: s.when.slice(0, 4),
      href: s.entries[0] ? `/${s.entries[0]}/` : null,
    });
    by.set(s.country, c);
  }
  const byCountry = [...by.values()]
    .map((c) => ({ ...c, sites: c.sites.sort((a, b) => a.year.localeCompare(b.year) || a.name.localeCompare(b.name)) }))
    .sort((a, b) => b.sites.length - a.sites.length || a.name.localeCompare(b.name));
  const count = (k: HeritageSite['kind']) => WORLD_HERITAGE.filter((s) => s.kind === k).length;
  return {
    sites: WORLD_HERITAGE.length,
    listSize: LIST_SIZE,
    share: Math.round((WORLD_HERITAGE.length / LIST_SIZE) * 1000) / 10,
    countries: by.size,
    cultural: count('cultural'),
    natural: count('natural'),
    mixed: count('mixed'),
    written: WORLD_HERITAGE.filter((s) => s.entries.length > 0).length,
    byCountry,
  };
}
