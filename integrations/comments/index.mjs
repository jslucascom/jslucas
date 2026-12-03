// Comment mode for the dev server: a Comments button in Astro's dev toolbar; click any part of the site to pin a note to it.
// Dev only — nothing is added to `astro build`.
// Notes are saved to comments/comments.json at the project root.
//
// Node caches imported modules for the life of the process, and Astro reloads its config in the
// same process. So this file stays tiny and loads the real code (server.mjs) with a fresh URL each
// time the config loads; otherwise edits to it would only apply after killing the dev server.
export default async function comments(options) {
  const { createIntegration } = await import(new URL(`./server.mjs?t=${Date.now()}`, import.meta.url).href);
  return createIntegration(options);
}
