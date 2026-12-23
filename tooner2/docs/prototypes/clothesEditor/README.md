Clothes Editor mockup (2026-12-23). `gen.mjs` builds the mockup page from the Character Creator engine (own art):
bundle it first: `npx esbuild src/core/bodyCreator/index.ts --bundle --format=esm --platform=node --outfile=<dir>/bc.mjs`,
put gen.mjs next to bc.mjs, `node gen.mjs` -> mockup.html, screenshot with playwright (full page, width 1724).
