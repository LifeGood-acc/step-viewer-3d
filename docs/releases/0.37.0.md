# STEP Viewer 3D 0.37.0

## Changes since 0.36.3

- **Open large assemblies with a lighter first view.** The memory warning offers a quality choice and a Cancel button on the first import and when replacing an open file, including with the sidebar closed. Coarse quality is preselected for a lighter start, with CAD edges initially off. Edges can be enabled in *Appearance*. The warning estimates converter memory at Normal quality, and actual use depends on the geometry and quality.
- **Keep the current view until a replacement is ready.** A replacement takes effect after its first successful render. Cancelling or failing an import keeps the previous model, camera, selection and measurements available. A failed initial import can be retried.
- **Find and isolate parts in assemblies.** The selection shows its assembly path. Same-name siblings get distinct numbered labels, and filtered matches show their assembly context visually and in accessible names. Use *Isolate* to show the selected parts, *Show all* to restore visibility, or move keyboard focus between the 3D view and the part tree.
- **Parts lists use the original imported geometry and units.** Editing the working mesh or changing display units leaves the source used by the parts table and CSV export intact. Geometry for optional parts-list measurements is calculated on demand.
- The repository now includes a German README alongside the English README and runs automated checks in GitHub Actions.

## Permissions and source

The plugin runs as `sandboxed-ui` with zero capabilities. The corresponding source for the bundled occt-import-js 0.0.23 is attached as `occt-import-js-0.0.23-corresponding-source.tar.gz`.
