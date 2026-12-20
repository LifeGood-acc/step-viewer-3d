# Cover image

The 1600 × 1000 cover at `docs/images/cover.png` shows a milled enclosure with four socket screws and its orange lid selected.

## Render the cover

Use Node.js 22 or later, Python 3, Playwright Chromium Headless Shell, Arial Bold, and a checkout of the public [3D Modeler Precise](https://github.com/LifeGood-acc/3d-modeler-precise) at `4598b653a25d4bd0870794d4067c691009b61e8a`. The cover uses the kernel shipped in that checkout. No package install is needed in either checkout.

```sh
npx playwright install chromium-headless-shell
PRECISE_ROOT=/path/to/3d-modeler-precise node dev/make-cover.mjs /path/to/output
```

The output directory receives `cover.png`. Omit the directory to write to `docs/images`. The same environment variable supplies the kernel when `node dev/make-shots.mjs` generates the cover after the screenshots.

1. `dev/cover/build-enclosure.mjs` builds the case from `dev/cover/milled-enclosure.json` and exports the case, lid and screws to a temporary STEP file. The lid and screws use the positions of the four counterbored holes.
2. The offline viewer harness imports the assembly at Fine quality. `dev/cover-scene.mjs` checks that all six parts loaded and selects the lid in the part tree. It renders the imported geometry under studio lighting and attaches the callout to a vertex on the lid.
3. `dev/make-cover.mjs` composes the title and callout and writes a 256-color indexed PNG. Set `COVER_KEEP` to an output directory to keep the transparent render and the composited image before palette conversion.

The checked-in image was rendered with Playwright Chromium Headless Shell build 1259 on macOS. Font rasterization, WebGL and PNG compression can vary with the platform and tool versions. To check a regenerated image against the shipped cover, run `cmp docs/images/cover.png /path/to/output/cover.png`.
