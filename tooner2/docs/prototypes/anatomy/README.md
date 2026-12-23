Anatomy body prototype (2026-12-23, mockup for the owner). anat.mjs = the new body engine prototype (torso ring levels with muscle
bumps, 4-radius limb stations, Man / Woman bases with their own sliders, Age, Creature sliders, inner lines); sheet.mjs builds the
mockup page. Run: bundle entry.ts with esbuild to eng.mjs (it re-exports draw / params / creator / standin / geom3 from src/core/bodyCreator;
fix the absolute paths), put the three .mjs files together, `node sheet.mjs` -> mockup.html, screenshot full page at width 1744.
