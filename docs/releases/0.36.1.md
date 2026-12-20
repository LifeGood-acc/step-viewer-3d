# STEP Viewer 3D 0.36.1

A small release: a new cover image for the plugin catalog, and clear names so that it can be installed together with 3D Modeler, 3D Modeler Precise and 3D Model Viewer.

## What is new

- **New cover image:** the catalog cover shows the plugin's name, icon and a one-line description above a screenshot of the sample assembly with its part tree and the colors from the file.
- The README keeps its own screenshots; the cover is only for the catalog.
- Developer tools only: `dev/make-cover.mjs` and `dev/cover-scene.mjs` make the cover again from the plugin's own files (`docs/COVER.md`); `dev/make-shots.mjs` runs them at its end and no longer writes the old unframed cover. Screenshots use the headless shell of Playwright instead of Google Chrome.
- **Clear names next to the other plugins:** the editor is called **STEP Viewer** (before "3D", the same as the editors of 3D Model Viewer) and the sidebar panel **STEP Viewer** (before "STEP"). File types and ids are unchanged.
- A new test (`test/names.test.mjs`) checks that no new-file, editor or panel title repeats one of 3D Modeler, 3D Modeler Precise or 3D Model Viewer.

## Permissions

`sandboxed-ui`, no capabilities, no network, no `eval`.
