import { defineConfig } from 'astro/config';
import mdx from '@astrojs/mdx';
import react from '@astrojs/react';
import sitemap from '@astrojs/sitemap';
import tailwind from '@tailwindcss/vite';
import vercel from '@astrojs/vercel';
import cleatusAdmin from './src/admin/integration.ts';

export default defineConfig({
  site: 'https://cleatusandthewestvirginian.com',
  // Every public page is still prerendered. The adapter exists for the admin's
  // server routes; scripts/vercel-routes.ts carries vercel.json's redirects over.
  // The country outlines are read at run time by the admin's position check
  // (src/lib/country-at.ts), through a require the bundler can't follow, so they
  // are named here. scripts/verify-build.ts fails the build if they go missing.
  adapter: vercel({
    includeFiles: ['./node_modules/world-atlas/countries-50m.json', './node_modules/world-atlas/package.json'],
  }),
  // Without this, server routes see every request as https://localhost/… (Astro
  // ignores the Host header unless the domain is listed), so each same-site POST
  // looks cross-site and is refused. www never reaches the function — it 308s.
  security: { allowedDomains: [{ hostname: 'cleatusandthewestvirginian.com', protocol: 'https' }] },
  integrations: [
    mdx(),
    // React runs on /admin/analytics only; scripts/verify-build.ts fails the build if it reaches a public page.
    react({ include: ['**/src/admin/analytics/**'] }),
    // The sitemap would otherwise list the admin's server routes too.
    sitemap({ filter: (page) => !/^\/(admin|api)(\/|$)/.test(new URL(page).pathname) }),
    cleatusAdmin(),
  ],
  vite: { plugins: [tailwind()] },
  markdown: { shikiConfig: { theme: 'github-dark' } },
  build: { format: 'directory' },
});
