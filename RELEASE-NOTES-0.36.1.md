# STEP Viewer 3D 0.36.1

A small release with a new cover image for the plugin catalog.

## What is new

- **New cover image:** the catalog cover shows the plugin's name, icon and a one-line description above a screenshot of the sample assembly with its part tree and the colors from the file.
- The README is unchanged; it shows its own screenshots, not the cover.
- Developer tools only: `dev/make-cover.mjs` and `dev/cover-scene.mjs` make the cover again from the plugin's own files (`docs/COVER.md`); `dev/make-shots.mjs` runs them at its end and no longer writes the old unframed cover. Screenshots use the headless shell of Playwright instead of Google Chrome.

## Permissions

`sandboxed-ui`, no capabilities, no network, no `eval`.
