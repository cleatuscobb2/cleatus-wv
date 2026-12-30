/**
 * Registers the admin routes.
 *
 * The admin lives outside src/pages so Astro never picks it up on its own. Every
 * route is server-rendered (`prerender: false`), so in production it runs in the
 * Vercel function, where guard.ts checks the session on each request — nothing
 * of it is ever written out as a static file. scripts/verify-build.ts fails the
 * build if that ever stops being true.
 *
 * Under `astro dev` the same routes are the local, no-sign-in admin (mode.ts).
 */
import type { AstroIntegration } from 'astro';

export default function cleatusAdmin(): AstroIntegration {
  return {
    name: 'cleatus-admin',
    hooks: {
      'astro:config:setup': ({ command, injectRoute, logger }) => {
        const route = (pattern: string, file: string) =>
          injectRoute({ pattern, entrypoint: new URL(file, import.meta.url), prerender: false });

        route('/admin', './pages/index.astro');
        route('/admin/curate', './pages/curate.astro');
        route('/admin/verify', './pages/verify.astro');
        route('/admin/trips', './pages/trips.astro');
        route('/admin/trips/[trip]', './pages/trip.astro');
        route('/admin/trips/[trip]/reel', './pages/reel.astro');
        route('/api/admin/curate', './api/curate.ts');
        route('/api/admin/trip', './api/trip.ts');
        route('/api/admin/reel', './api/reel.ts');
        route('/admin/entries', './pages/entries.astro');
        route('/admin/entry/[trip]/[slug]', './pages/entry.astro');
        route('/api/admin/preview', './api/entry-preview.ts');
        route('/api/admin/grammar', './api/grammar.ts');
        route('/api/admin/position', './api/position.ts');
        route('/api/admin/entry', './api/entry-save.ts');
        route('/admin/new', './pages/entry.astro');
        route('/api/admin/new', './api/entry-new.ts');
        route('/api/admin/photo', './api/photo.ts');
        route('/api/admin/video', './api/video.ts');
        route('/admin/pictures', './pages/pictures.astro');
        // One editor for both, as with entries: /new is matched before [slug].
        route('/admin/pictures/new', './pages/picture.astro');
        route('/admin/pictures/[slug]', './pages/picture.astro');
        route('/api/admin/picture', './api/picture.ts');
        route('/admin/readers', './pages/readers.astro');
        route('/admin/places', './pages/places.astro');
        route('/api/admin/places', './api/places.ts');
        route('/admin/analytics', './pages/analytics.astro');
        route('/api/admin/analytics', './api/analytics.ts');
        // Public: the reader counter's beacons. Counts only; answers nothing.
        route('/api/hit', './api/hit.ts');
        route('/api/pulse', './api/pulse.ts');
        route('/admin/comments', './pages/comments.astro');
        route('/api/admin/comments', './api/comments.ts');
        // Public: readers' comments go to a pending queue, never straight onto the site.
        route('/api/comment', './api/comment.ts');
        route('/api/admin/git', './api/git.ts');
        route('/api/auth/request', './api/auth-request.ts');
        route('/api/auth/verify', './api/auth-verify.ts');
        route('/api/auth/signout', './api/auth-signout.ts');

        if (command === 'dev') {
          const hosted = process.env.ADMIN_HOSTED === '1';
          logger.info(hosted ? 'hosted admin (sign-in + GitHub) at /admin' : 'local admin at /admin (no sign-in, this laptop only)');
        }
      },
    },
  };
}
