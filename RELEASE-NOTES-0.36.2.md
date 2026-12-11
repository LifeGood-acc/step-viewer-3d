# STEP Viewer 3D 0.36.2

A small release: truncated STEP files are named, and the export size verdict is corrected.

## What is new

- **Cut-off STEP files are named:** a file that does not end with `END-ISO-10303-21;` is reported as probably incomplete (still being written or cut off) or damaged, in English and German, instead of the general "not a valid STEP file" message.
- **Export size verdict:** a copy in a binary format is said to open in a tab up to 64 MiB, a text copy (OBJ) up to 50 MiB (shared export code). The limits are taken from Orca's source, not measured in the window. STEP input stays at 50 MB because STEP is text.
- Developer tools only: `dev/browser.mjs` finds the headless shell of Playwright for all dev scripts and refuses Google Chrome and any `.app` bundle; a repo test compares every file in `editor/shared` with the shared source when it is next to the repo (skipped without it).
- Tests: the glb-compress round trip tests are no longer skipped when a sibling checkout of the 3D Model Viewer with the same three.js release is next to the repo (its glTF loader is loaded from there; nothing is copied into this repo).

## Permissions

`sandboxed-ui`, no capabilities, no network, no `eval`.
