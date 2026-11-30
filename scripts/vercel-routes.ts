/**
 * Runs after `astro build`: puts the 535 legacy redirects from vercel.json into
 * the routing file the Vercel adapter writes (.vercel/output/config.json).
 *
 * Once the build hands Vercel a ready-made .vercel/output, Vercel routes by
 * that file. The adapter only writes Astro's own redirects into it, so without
 * this step every old Squarespace link would quietly start to 404. The
 * conversion uses @vercel/routing-utils — the same code Vercel uses to read
 * vercel.json — so the rules behave exactly as they did before the adapter.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { getTransformedRoutes } from '@vercel/routing-utils';

const CONFIG = '.vercel/output/config.json';

const vercelJson = JSON.parse(readFileSync('vercel.json', 'utf8'));
const config = JSON.parse(readFileSync(CONFIG, 'utf8'));

/*
 * The project's own Vercel address goes to the real domain, path and query
 * kept. Old bookmarks still point there, and on that host the admin's sign-in
 * form can't work at all: it only accepts posts from the real domain (see
 * `security.allowedDomains`), so Beth got a bare "forbidden" (2026-11-29).
 * Branch and deployment preview addresses are different hosts and unaffected.
 */
const OLD_HOST = 'cleatus-wv.vercel.app';
const CANONICAL = 'https://cleatusandthewestvirginian.com';
const hostMove = { source: '/:path*', has: [{ type: 'host', value: OLD_HOST }], destination: `${CANONICAL}/:path*`, permanent: true };

const { routes: redirects, error } = getTransformedRoutes({ redirects: [hostMove, ...vercelJson.redirects] });
if (error || !redirects) throw new Error(`vercel.json redirects: ${error?.message}`);

// Idempotent: running twice must not add the rules twice.
const ours = new Set(redirects.map((r) => JSON.stringify(r)));
const routes = (config.routes as unknown[]).filter((r) => !ours.has(JSON.stringify(r)));
// Redirects are checked before the filesystem, exactly as vercel.json's were.
const at = routes.findIndex((r) => (r as { handle?: string }).handle === 'filesystem');
routes.splice(at === -1 ? 0 : at, 0, ...redirects);
config.routes = routes;

writeFileSync(CONFIG, JSON.stringify(config, null, 2));
console.log(`vercel-routes: ${redirects.length - 1} legacy redirects and the ${OLD_HOST} move added to ${CONFIG}`);
