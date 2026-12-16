import { defineConfig } from 'astro/config';
import comments from './integrations/comments/index.mjs';
import sitemap from '@astrojs/sitemap';

export default defineConfig({
  // Served as a GitHub Pages project site at jslucascom.github.io/jslucas/.
  // If this ever moves to a custom domain or a github.io root repo, change
  // `base` back to '/' and revert the matching hardcoded "/jslucas/" asset
  // paths in layout.astro, js-laptop-3d.astro, js-hero-heading.astro,
  // svg-logo.astro, section-intro.astro and hero-heading.js.
  site: 'https://jslucascom.github.io',
  base: '/jslucas/',
  output: 'static',
  // Dev-only comment mode (click anything to pin a note); notes go to comments/comments.json. It's a dev toolbar
  // app, so it's off while the toolbar is (below)
  // sitemap writes sitemap-index.xml (and sitemap-0.xml) from `site` + `base` on every build
  integrations: [await comments(), sitemap()],
  // Off (Jason, 2026-12-10): its audit re-downloads every image on load to check file sizes (~4.6MB), which held up
  // the laptop model, and so the preloader, when testing on a phone over Wi-Fi. Set to true for comment mode again
  devToolbar: {
    enabled: false,
  },
  // Prefetch internal pages on link hover so navigation feels instant
  prefetch: {
    prefetchAll: true,
    defaultStrategy: 'hover',
  },
  server: {
    open: true,
    // Expose dev server on the local network (test on a phone via the printed Network URL)
    host: true,
  },
  vite: {
    css: {
      // Dev only: lets DevTools show the .scss file/line for each rule instead of the page URL
      devSourcemap: true,
      preprocessorOptions: {
        scss: {
          // Use Dart Sass's modern API (silences the "legacy JS API" deprecation warning)
          api: 'modern',
          // Bootstrap 5's own SCSS source still uses constructs Dart Sass is deprecating
          // (@import, global colour/math functions, if()). These are vendored files we
          // don't maintain, so silence just those specific warnings rather than every
          // deprecation across the codebase.
          silenceDeprecations: ['import', 'global-builtin', 'color-functions', 'abs-percent', 'if-function'],
          quietDeps: true,
        },
      },
    },
  },
});
