/**
 * The diver-down flag as a small inline SVG, for the map's legend — the same
 * flag src/scripts/map-kit.ts draws on the maps for every dive site.
 */
export const DIVE_FLAG_SVG =
  '<svg viewBox="0 0 20 14" width="20" height="14" aria-hidden="true" focusable="false" style="vertical-align:-0.15em">' +
  '<rect x="1" y="0" width="1.4" height="14" fill="#d9dee3"/>' +
  '<clipPath id="dfc"><rect x="3" y="1" width="16" height="10"/></clipPath>' +
  '<rect x="3" y="1" width="16" height="10" fill="#d7262e"/>' +
  '<line x1="3" y1="1" x2="19" y2="11" stroke="#fff" stroke-width="3" clip-path="url(#dfc)"/>' +
  '<rect x="3" y="1" width="16" height="10" fill="none" stroke="rgba(10,14,19,.65)" stroke-width=".6"/></svg>';
