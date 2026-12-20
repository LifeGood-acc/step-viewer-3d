// Pure helpers: strings, number formats, STEP unit detection, assembly tree, quality presets. No DOM, no three.js,
// so `orca plugin test` can run them in Node.

import { EXPORT_STRINGS } from './shared/export-strings.js'
import { TOOLS_STRINGS } from './shared/tools-strings.js'
import { SESSION_STRINGS } from './shared/session-strings.js'
import { STUDIO_STRINGS } from './shared/studio-strings.js'
import { PARTINFO_STRINGS } from './shared/partinfo-strings.js'
import { MEASURE_STRINGS } from './shared/measure-strings.js'
import { analyzeMesh } from './shared/mesh-tools.js'
import { weightGrams, unitFromFile } from './shared/weight-core.js'
import { CHROME_STRINGS } from './shared/chrome-strings.js'

// ---------- strings ----------
export const STRINGS = {
  en: {
    background: 'Background',
    bg_auto: 'like Orca',
    bg_light: 'light',
    bg_dark: 'dark',
    bg_look: 'like the look',
    surface: 'Surface',
    mesh: 'Mesh',
    tip_mesh_on: 'Surface shown. Click for the mesh (W)',
    tip_surface_on: 'Show the surface again (W)',
    reset_prefs: 'Reset all',
    edges: 'Edges',
    edges_changed: 'A tool replaced the triangles of some parts; their edges are now the sharp edges (over 30 degrees), because the faces are not known any more.',
    edges_skipped: '{n} part(s) are too large (or ran out of memory) to get edges.',
    edges_failed: 'CAD edges could not be changed: {why}',
    row_expand: 'Expand {name}',
    row_collapse: 'Collapse {name}',
    grid: 'Grid',
    axes: 'Axes',
    box: 'Box',
    over: 'Mesh over',
    backfaces: 'Backfaces',
    panel: 'Sidebar',
    tip_background: 'Next background (B)',
    tip_edges: 'CAD edges: the lines where two faces of the part meet',
    tip_grid: 'Floor grid (G)',
    tip_axes: 'X (red), Y (green), Z (blue) axes at the origin',
    tip_box: 'Bounding box',
    tip_over: 'Draws the mesh lines over the closed surface',
    tip_backfaces: 'Draw the back side of surfaces',
    tip_panel: 'Show or hide the sidebar (P)',
    quality: 'Mesh quality',
    q_coarse: 'Coarse (fast)',
    q_normal: 'Normal',
    q_fine: 'Fine (slow, large)',
    quality_hint: 'STEP holds exact surfaces. They are turned into triangles when the file is read; finer means more triangles, more time and more memory.',
    cancel: 'Cancel',
    load_anyway: 'Load anyway',
    load_quality: 'Load: {quality}',
    retry_load: 'Try again',
    load_cancelled: 'Import cancelled.',
    lightweight_start: 'Coarse quality is selected by default for a lighter first view. CAD edges start off and can be turned on under Appearance.',
    lightweight_edges: 'CAD edges are off for this first view. You can turn them on under Appearance.',
    selection_path: 'Selection: {path}',
    isolate_parts: 'Isolate',
    show_all_parts: 'Show all',
    focus_view: 'Focus 3D view',
    stats: 'Details',
    orientation: 'Orientation',
    up_is: 'Up is',
    up_y: '+Y up',
    up_z: '+Z up (CAD)',
    hint_y: 'Y-up data is shown as it is.',
    hint_z: 'CAD convention: +Z is up (turned −90° about the X axis for display).',
    parts: 'Parts',
    parts_visible: '{v} / {n} visible',
    all: 'All',
    none: 'None',
    invert: 'Invert',
    color_by_part: 'Color by part',
    tip_color_by_part: 'Give every part its own color',
    tip_tint_shading: 'Colors per part show in the Original look only',
    studio_unlit: 'This look is not lit: studio lights change nothing here',
    studio_points_no_shadow: 'Points and splats cast no shadow',
    tip_needs_selection: 'Select a part first',
    parts_hint: 'Click a part in the view to select it. Double-click a row to show only that part. Indented rows belong to the assembly above.',
    parts_more: '… and {n} more (list limited to {max}; the buttons beside the list apply to all parts).',
    visible_label: 'Visible: {name}',
    part_n: 'Part {n}',
    s_size: 'File size',
    s_parts: 'Parts',
    s_faces: 'Faces (B-rep)',
    s_triangles: 'Triangles',
    s_extent: 'Size X × Y × Z',
    s_height: 'Height range',
    s_grid: 'Grid step',
    s_unit: 'Unit',
    s_read: 'Read time',
    s_memory: 'Converter memory',
    s_quality: 'Mesh quality',
    unit_file: '{name} (from file)',
    unit_converted: '{name} (file unit {orig} converted)',
    unit_default: '{name} (file unit not found)',
    u_millimeter: 'millimeters',
    u_centimeter: 'centimeters',
    u_meter: 'meters',
    u_inch: 'inches',
    u_foot: 'feet',
    u_micron: 'micrometers',
    u_kilometer: 'kilometers',
    preset: 'View',
    pv_all: 'Show all (R)',
    pv_hero: 'Hero',
    pv_iso: 'Isometric',
    pv_front: 'Front',
    pv_back: 'Back',
    pv_left: 'Left',
    pv_right: 'Right',
    pv_top: 'Top',
    pv_bottom: 'Bottom',
    tip_preset: 'Pick a view (keys 1 to 8, R shows all)',
    measure: 'Measure',
    tip_measure: 'Measure the distance between two points on the surface (M)',
    measure_hint: 'Click two points on the surface. Click again to start over, Esc to leave.',
    m_distance: 'Distance',
    m_delta: 'Along X, Y, Z',
    save_image: 'Save image',
    tip_save_image: 'Save the current view as a PNG file',
    save_failed: 'The image could not be saved here.',
    bom_csv: 'Save parts list (CSV)',
    bom_csv_tip: 'Save the parts as CSV: path, name, quantity',
    bom_col_path: 'Assembly path',
    bom_col_name: 'Part name',
    bom_col_count: 'Quantity',
    bom_saved: 'Parts list saved ({n} lines).',
    bom_failed: 'The parts list could not be saved here.',
    bom_x_tip: 'Extra columns: size, volume, mass',
    bom_x_none: 'Columns: path, name, quantity',
    bom_x_size: 'Add size and volume',
    bom_x_mass: 'Add size, volume and mass: ',
    bom_col_length: 'Length',
    bom_col_width: 'Width',
    bom_col_height: 'Height',
    bom_col_volume: 'Volume',
    bom_col_mass: 'Mass',
    bom_col_approx: 'mesh approximation',
    bom_col_assumed: 'unit assumed',
    section_title: 'Section',
    sec_off: 'Off',
    sec_axis: 'Cut along',
    sec_pos: 'Position',
    sec_flip: 'Flip side',
    shading_title: 'Appearance',
    shading: 'Shading',
    sh_original: 'Original',
    sh_solid: 'Solid gray',
    sh_normals: 'Normals',
    sh_xray: 'X-ray',
    sh_matcap: 'Matcap',
    sh_flat: 'Flat',
    sh_vertex: 'Vertex colors',
    opacity: 'Opacity',
    filter: 'Filter parts',
    filter_ph: 'Filter by name',
    filter_none: 'No part matches.',
    gl_lost: 'The graphics context was lost (for example after a GPU reset). The view returns when the system restores it.',
    gl_unavailable: 'WebGL is not available here, so 3D models cannot be drawn.',
    canvas_label: '3D view. Arrow keys move the view, plus and minus zoom, R resets. Enter moves focus to the part tree when available.',
    drop_title: 'Drop a STEP file here',
    drop_title_replace: 'Drop to open this file',
    drop_formats: 'Supported: {list}',
    drop_hint: 'You can drag a file in from Finder or any folder, one after another: each one replaces the view.',
    pick_file: 'Choose file…',
    open_file: 'Open another file…',
    tip_open_file: 'Open a file from anywhere (or drop it onto the view)',
    unsupported_file: 'The format .{ext} is not supported here. Supported: {list}.',
    unsupported_other: '.{ext} files open in the companion plugin 3D Model Viewer (GLB, PLY, OBJ, STL, 3MF). Install it and open the file there.',
    drop_more: '{n} more file(s) were ignored: drop files one at a time.',
    drop_nothing: 'Nothing to open: the drop contained no files.',
    too_big: 'This STEP file is {size}. The converter needs roughly 40 times that in memory and WebAssembly stops at 4 GB, so files above about {max} cannot be read.',
    read_failed: 'The file could not be read: {why}',
    s_name: 'File',
    loading: 'Loading {type} ({size}) …',
    toolbar_label: 'Toolbar',
    side_title: 'Sidebar',
    side_close: 'Close sidebar',
    side_empty: 'Open a file to see its details and settings here.',
    more: 'More ▾',
    more_tip: 'More: open a folder, reset everything',
    resizer_label: 'Resize the sidebar (arrow keys; double-click resets)',
    waiting: 'Waiting for the file …',
    starting: 'Starting the converter …',
    reading: 'Reading the STEP file … {s} s',
    reading_hint: 'The converter cannot report how far it is. Large or detailed files take a while and a lot of memory. Cancel stops it at once.',
    building: 'Building the view …',
    cancelled: 'Import cancelled. Choose Try again or open another file.',
    empty: 'The file is empty (0 bytes). It may still be written, or the writer stopped early.',
    not_step: 'This does not look like a STEP file (it should start with ISO-10303-21).',
    cannot_read: 'This STEP file ({size}) cannot be read: {why}',
    unexpected_error: 'Something went wrong: {why}',
    converter_failed: 'The converter could not read it (not a valid STEP file, or an unsupported schema).',
    step_incomplete_warn: 'The file does not end with END-ISO-10303-21: it is probably incomplete (still being written or cut off). What is shown may be missing parts.',
    step_incomplete: 'This STEP file ({size}) could not be read; it is probably incomplete (still being written or cut off) or damaged: it does not end with END-ISO-10303-21.',
    no_shapes: 'The STEP file was read, but it contains no solid or surface shapes to show.',
    bad_coords: 'The model has no valid coordinates (empty or not finite).',
    worker_failed: 'The converter stopped unexpectedly (probably out of memory). Try Coarse quality, or a smaller file.',
    no_worker: 'The background converter could not start. Open the file again to retry.',
    memory_warn: 'File: {size}. The converter may use about {gb} GB at Normal quality. The estimate uses file size and two reference files. Actual use depends on the geometry and quality. The view and any open model use additional memory.',
    memory_warn_fine: 'Fine quality can use more memory than this estimate.',
    warn_big_mesh: 'Large mesh ({n} triangles): orbiting may stutter. Keep the mesh off.'
  },
  de: {
    background: 'Hintergrund',
    bg_auto: 'wie Orca',
    bg_light: 'hell',
    bg_dark: 'dunkel',
    bg_look: 'wie der Look',
    surface: 'Fläche',
    mesh: 'Mesh',
    tip_mesh_on: 'Fläche wird gezeigt. Klick: Mesh (W)',
    tip_surface_on: 'Wieder die Fläche zeigen (W)',
    reset_prefs: 'Alles zurücksetzen',
    edges: 'Kanten',
    edges_changed: 'Ein Werkzeug hat die Dreiecke einiger Teile ersetzt; deren Kanten sind jetzt die scharfen Kanten (über 30 Grad), weil die Flächen nicht mehr bekannt sind.',
    edges_skipped: '{n} Teil(e) sind zu groß (oder der Speicher reichte nicht), um Kanten zu bekommen.',
    edges_failed: 'Die CAD-Kanten konnten nicht geändert werden: {why}',
    row_expand: '{name} aufklappen',
    row_collapse: '{name} zuklappen',
    grid: 'Raster',
    axes: 'Achsen',
    box: 'Box',
    over: 'Netz drüber',
    backfaces: 'Rückseiten',
    panel: 'Seitenleiste',
    tip_background: 'Nächster Hintergrund (B)',
    tip_edges: 'CAD-Kanten: wo zwei Flächen zusammentreffen',
    tip_grid: 'Bodenraster (G)',
    tip_axes: 'Achsen X (rot), Y (grün), Z (blau) am Ursprung',
    tip_box: 'Umgebungsbox',
    tip_over: 'Zeichnet die Netzlinien über die geschlossene Fläche',
    tip_backfaces: 'Rückseiten der Flächen zeichnen',
    tip_panel: 'Seitenleiste ein- oder ausblenden (P)',
    quality: 'Netzqualität',
    q_coarse: 'Grob (schnell)',
    q_normal: 'Normal',
    q_fine: 'Fein (langsam, groß)',
    quality_hint: 'STEP enthält exakte Flächen. Beim Einlesen werden sie in Dreiecke zerlegt; feiner heißt mehr Dreiecke, mehr Zeit und mehr Speicher.',
    cancel: 'Abbrechen',
    load_anyway: 'Trotzdem laden',
    load_quality: 'Laden: {quality}',
    retry_load: 'Erneut versuchen',
    load_cancelled: 'Import abgebrochen.',
    lightweight_start: 'Für eine leichte Erstansicht ist „Grob“ vorausgewählt. Die CAD-Kanten sind zunächst aus und lassen sich unter „Darstellung“ einschalten.',
    lightweight_edges: 'Die CAD-Kanten sind für diese Erstansicht ausgeschaltet. Unter „Darstellung“ kannst du sie einschalten.',
    selection_path: 'Auswahl: {path}',
    isolate_parts: 'Isolieren',
    show_all_parts: 'Alle anzeigen',
    focus_view: '3D-Ansicht fokussieren',
    stats: 'Kennzahlen',
    orientation: 'Ausrichtung',
    up_is: 'Oben ist',
    up_y: '+Y oben',
    up_z: '+Z oben (CAD)',
    hint_y: 'Y-oben-Daten werden unverändert gezeigt.',
    hint_z: 'CAD-Konvention: +Z ist oben (zur Anzeige um −90° um die X-Achse gedreht).',
    parts: 'Teile',
    parts_visible: '{v} / {n} sichtbar',
    all: 'Alle',
    none: 'Keine',
    invert: 'Umkehren',
    color_by_part: 'Farbe je Teil',
    tip_color_by_part: 'Jedes Teil in einer eigenen Farbe',
    tip_tint_shading: 'Farbe je Teil gibt es nur im Look Original',
    studio_unlit: 'Dieser Look ist unbeleuchtet: Studio-Lichter ändern hier nichts',
    studio_points_no_shadow: 'Punkte und Splats werfen keinen Schatten',
    tip_needs_selection: 'Wähle zuerst ein Teil',
    parts_hint: 'Klick ins Bild wählt ein Teil. Doppelklick auf eine Zeile zeigt nur dieses Teil. Eingerückte Zeilen gehören zur Baugruppe darüber.',
    parts_more: '… und {n} weitere (Liste auf {max} begrenzt; die Knöpfe neben der Liste gelten für alle Teile).',
    visible_label: 'Sichtbar: {name}',
    part_n: 'Teil {n}',
    s_size: 'Dateigröße',
    s_parts: 'Teile',
    s_faces: 'Flächen (B-Rep)',
    s_triangles: 'Dreiecke',
    s_extent: 'Ausdehnung X × Y × Z',
    s_height: 'Höhenbereich',
    s_grid: 'Rasterweite',
    s_unit: 'Einheit',
    s_read: 'Lesezeit',
    s_memory: 'Speicher des Konverters',
    s_quality: 'Netzqualität',
    unit_file: '{name} (laut Datei)',
    unit_converted: '{name} (Dateieinheit {orig} umgerechnet)',
    unit_default: '{name} (Dateieinheit nicht gefunden)',
    u_millimeter: 'Millimeter',
    u_centimeter: 'Zentimeter',
    u_meter: 'Meter',
    u_inch: 'Zoll',
    u_foot: 'Fuß',
    u_micron: 'Mikrometer',
    u_kilometer: 'Kilometer',
    preset: 'Blick',
    pv_all: 'Alles zeigen (R)',
    pv_hero: 'Hero',
    pv_iso: 'Isometrisch',
    pv_front: 'Vorne',
    pv_back: 'Hinten',
    pv_left: 'Links',
    pv_right: 'Rechts',
    pv_top: 'Oben',
    pv_bottom: 'Unten',
    tip_preset: 'Blick wählen (Tasten 1 bis 8, R zeigt alles)',
    measure: 'Messen',
    tip_measure: 'Abstand zwischen zwei Punkten auf der Oberfläche messen (M)',
    measure_hint: 'Zwei Punkte auf der Oberfläche anklicken. Erneut klicken beginnt neu, Esc beendet.',
    m_distance: 'Abstand',
    m_delta: 'Entlang X, Y, Z',
    save_image: 'Bild speichern',
    tip_save_image: 'Die aktuelle Ansicht als PNG-Datei speichern',
    save_failed: 'Das Bild konnte hier nicht gespeichert werden.',
    bom_csv: 'Stückliste speichern (CSV)',
    bom_csv_tip: 'Teile als CSV: Pfad, Name, Anzahl',
    bom_col_path: 'Baugruppenpfad',
    bom_col_name: 'Teilname',
    bom_col_count: 'Anzahl',
    bom_saved: 'Stückliste gespeichert ({n} Zeilen).',
    bom_failed: 'Die Stückliste konnte hier nicht gespeichert werden.',
    bom_x_tip: 'Zusatzspalten: Größe, Volumen, Masse',
    bom_x_none: 'Spalten: Pfad, Name, Anzahl',
    bom_x_size: 'Größe und Volumen ergänzen',
    bom_x_mass: 'Größe, Volumen und Masse ergänzen: ',
    bom_col_length: 'Länge',
    bom_col_width: 'Breite',
    bom_col_height: 'Höhe',
    bom_col_volume: 'Volumen',
    bom_col_mass: 'Masse',
    bom_col_approx: 'Netz-Näherung',
    bom_col_assumed: 'Einheit angenommen',
    section_title: 'Schnitt',
    sec_off: 'Aus',
    sec_axis: 'Schnitt entlang',
    sec_pos: 'Lage',
    sec_flip: 'Seite wechseln',
    shading_title: 'Darstellung',
    shading: 'Schattierung',
    sh_original: 'Original',
    sh_solid: 'Einfarbig grau',
    sh_normals: 'Normalen',
    sh_xray: 'Röntgen',
    sh_matcap: 'Matcap',
    sh_flat: 'Facettiert',
    sh_vertex: 'Vertexfarben',
    opacity: 'Deckkraft',
    filter: 'Teile filtern',
    filter_ph: 'Nach Name filtern',
    filter_none: 'Kein Teil passt.',
    gl_lost: 'Der Grafikkontext ging verloren (z. B. nach einem GPU-Reset). Die Ansicht kommt zurück, sobald das System ihn wiederherstellt.',
    gl_unavailable: 'WebGL ist hier nicht verfügbar, 3D-Modelle können nicht gezeichnet werden.',
    canvas_label: '3D-Ansicht. Pfeiltasten verschieben die Ansicht, Plus und Minus zoomen, R setzt sie zurück. Die Eingabetaste bringt den Fokus in den Bauteilbaum, wenn er verfügbar ist.',
    drop_title: 'Eine STEP-Datei hier ablegen',
    drop_title_replace: 'Zum Öffnen dieser Datei ablegen',
    drop_formats: 'Unterstützt: {list}',
    drop_hint: 'Dateien lassen sich aus dem Finder oder jedem Ordner hereinziehen, auch nacheinander: jede ersetzt die Ansicht.',
    pick_file: 'Datei wählen …',
    open_file: 'Andere Datei öffnen …',
    tip_open_file: 'Eine Datei von überall öffnen (oder auf die Ansicht ziehen)',
    unsupported_file: 'Das Format .{ext} wird hier nicht unterstützt. Unterstützt: {list}.',
    unsupported_other: '.{ext}-Dateien öffnen im Begleit-Plugin 3D Model Viewer (GLB, PLY, OBJ, STL, 3MF). Installieren und die Datei dort öffnen.',
    drop_more: '{n} weitere Datei(en) wurden ignoriert: Dateien einzeln ablegen.',
    drop_nothing: 'Nichts zu öffnen: Das Abgelegte enthielt keine Dateien.',
    too_big: 'Diese STEP-Datei ist {size} groß. Der Konverter braucht etwa das 40-Fache an Speicher und WebAssembly endet bei 4 GB; Dateien über etwa {max} lassen sich nicht lesen.',
    read_failed: 'Die Datei konnte nicht gelesen werden: {why}',
    s_name: 'Datei',
    loading: 'Lade {type} ({size}) …',
    toolbar_label: 'Werkzeugleiste',
    side_title: 'Seitenleiste',
    side_close: 'Seitenleiste schließen',
    side_empty: 'Eine Datei öffnen, um hier Kennzahlen und Einstellungen zu sehen.',
    more: 'Mehr ▾',
    more_tip: 'Mehr: Ordner öffnen, alles zurücksetzen',
    resizer_label: 'Seitenleiste verbreitern (Pfeiltasten; Doppelklick: zurück)',
    waiting: 'Warte auf die Datei …',
    starting: 'Starte den Konverter …',
    reading: 'Lese die STEP-Datei … {s} s',
    reading_hint: 'Der Konverter kann keinen Fortschritt melden. Große oder detailreiche Dateien brauchen Zeit und viel Speicher. „Abbrechen“ stoppt sofort.',
    building: 'Baue die Ansicht …',
    cancelled: 'Import abgebrochen. Wähle „Erneut versuchen“ oder öffne eine andere Datei.',
    empty: 'Die Datei ist leer (0 Byte). Sie wird vielleicht noch geschrieben, oder das Schreiben brach ab.',
    not_step: 'Das sieht nicht nach einer STEP-Datei aus (sie sollte mit ISO-10303-21 beginnen).',
    cannot_read: 'Diese STEP-Datei ({size}) lässt sich nicht lesen: {why}',
    unexpected_error: 'Etwas ist schiefgegangen: {why}',
    converter_failed: 'Der Konverter konnte sie nicht lesen (keine gültige STEP-Datei oder ein nicht unterstütztes Schema).',
    step_incomplete_warn: 'Die Datei endet nicht mit END-ISO-10303-21: Sie ist wahrscheinlich unvollständig (noch im Schreiben oder abgeschnitten). Es können Teile fehlen.',
    step_incomplete: 'Diese STEP-Datei ({size}) ließ sich nicht lesen; sie ist wahrscheinlich unvollständig (noch im Schreiben oder abgeschnitten) oder beschädigt: Sie endet nicht mit END-ISO-10303-21.',
    no_shapes: 'Die STEP-Datei wurde gelesen, enthält aber keine Körper oder Flächen zum Anzeigen.',
    bad_coords: 'Das Modell hat keine gültigen Koordinaten (leer oder nicht endlich).',
    worker_failed: 'Der Konverter ist unerwartet abgebrochen (vermutlich zu wenig Speicher). Es mit „Grob“ oder einer kleineren Datei versuchen.',
    no_worker: 'Der Konverter konnte im Hintergrund nicht starten. Öffne die Datei erneut, um es noch einmal zu versuchen.',
    memory_warn: 'Datei: {size}. Bei „Normal“ kann der Konverter etwa {gb} GB brauchen. Die Schätzung beruht auf Dateigröße und zwei Referenzdateien. Der tatsächliche Bedarf hängt von Geometrie und Qualität ab. Die Ansicht und ein bereits geöffnetes Modell brauchen zusätzlichen Speicher.',
    memory_warn_fine: '„Fein“ kann mehr Speicher brauchen als geschätzt.',
    warn_big_mesh: 'Großes Netz ({n} Dreiecke): Drehen kann ruckeln. Das Mesh aus lassen.'
  }
}
Object.assign(STRINGS.en, EXPORT_STRINGS.en) // the export section is shared with the model viewer
Object.assign(STRINGS.de, EXPORT_STRINGS.de)
Object.assign(STRINGS.en, TOOLS_STRINGS.en) // the Edit tab is shared with the other viewer
Object.assign(STRINGS.de, TOOLS_STRINGS.de)
Object.assign(STRINGS.en, SESSION_STRINGS.en) // the kept-file note is shared with the other viewer
Object.assign(STRINGS.de, SESSION_STRINGS.de)
Object.assign(STRINGS.en, STUDIO_STRINGS.en) // the Studio section is shared with the other viewer
Object.assign(STRINGS.de, STUDIO_STRINGS.de)
Object.assign(STRINGS.en, PARTINFO_STRINGS.en) // the part card and measuring parts are shared with the other viewer
Object.assign(STRINGS.de, PARTINFO_STRINGS.de)
Object.assign(STRINGS.en, MEASURE_STRINGS.en) // Measure+ (list, chain, tab) is shared with the other viewer
Object.assign(STRINGS.de, MEASURE_STRINGS.de)
Object.assign(STRINGS.en, CHROME_STRINGS.en) // the toolbar, tabs and measuring bar are shared with the other viewer
Object.assign(STRINGS.de, CHROME_STRINGS.de)

export function pickLocale(tag) {
  return /^de(\b|-|_)/i.test(String(tag || '')) ? 'de' : 'en'
}

/** t(key, vars): the key in the locale, else English, else the key itself. */
export function makeT(locale) {
  const table = STRINGS[locale] || STRINGS.en
  return (key, vars) =>
    String(table[key] ?? STRINGS.en[key] ?? key).replace(/\{(\w+)\}/g, (_, n) => (vars && vars[n] !== undefined ? String(vars[n]) : ''))
}

// ---------- number formats ----------
const SMALLER = { m: ['cm', 100], cm: ['mm', 10], in: ['mm', 25.4], ft: ['in', 12] } // the next smaller unit and how many of it make one
function volumeText(v, u, power, tag) {
  const sig = (x) => {
    const a = Math.abs(x)
    if (!(a >= 1e-9)) return '0'
    const d = a >= 100 ? 0 : Math.min(9, Math.max(0, 2 - Math.floor(Math.log10(a))))
    return Number(x.toFixed(d)).toLocaleString(tag, { maximumFractionDigits: d })
  }
  const small = SMALLER[u]
  if (small && Math.abs(v) > 0 && Math.abs(v) < (power === 3 ? 0.01 : 0.001)) return `${sig(v * small[1] ** power)} ${small[0]}${power === 3 ? '³' : '²'}`
  return `${sig(v)} ${u}${power === 3 ? '³' : '²'}`
}

export function makeFormat(locale) {
  const tag = locale === 'de' ? 'de-DE' : 'en-US'
  const nf = new Intl.NumberFormat(tag)
  return {
    int: (n) => nf.format(Math.round(n)),
    mb: (b) => (b < 1e6 ? (b / 1e3).toLocaleString(tag, { maximumFractionDigits: 1 }) + ' KB' : (b / 1e6).toLocaleString(tag, { maximumFractionDigits: 2 }) + ' MB'),
    // three significant digits (never fewer than the whole part), so 0.045 m stays 0.045 and 1.2e-4 stays 0.00012; noise below a micro-unit is zero
    len: (v) => {
      const a = Math.abs(v)
      if (Number.isNaN(v)) return '–' // not a number: say so, not 0
      if (!(a >= 1e-6)) return '0'
      const digits = a >= 100 ? 0 : Math.min(9, Math.max(0, 2 - Math.floor(Math.log10(a))))
      const r = Number(v.toFixed(digits))
      return (r === 0 ? 0 : r).toLocaleString(tag, { maximumFractionDigits: digits })
    },
    // a volume or an area in the model's unit; a small one in the next smaller unit (0.00012 m3 is 120 cm3)
    vol: (v, u) => volumeText(v, u, 3, tag),
    area: (v, u) => volumeText(v, u, 2, tag),
    dur: (ms) => (ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toLocaleString(tag, { maximumFractionDigits: 1 })} s`),
    dec: (v, d = 1) => v.toLocaleString(tag, { maximumFractionDigits: d })
  }
}

/** A round grid step (1, 2, 5 x 10^n) giving roughly a dozen cells across `extent`. */
export function niceStep(extent) {
  const raw = Math.max(extent, 1e-9) / 12
  const p = Math.pow(10, Math.floor(Math.log10(raw)))
  const f = raw / p
  return (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * p
}

/** Hue (0..1) of part i: golden-angle steps keep neighbours apart. */
export function partHue(i) {
  return ((i * 137.508) % 360) / 360
}

// ---------- quality ----------
/** Deflections handed to the converter. linearDeflection is a ratio of the average bounding box. */
export const QUALITY = {
  coarse: { linearDeflection: 0.004, angularDeflection: 0.8 },
  normal: { linearDeflection: 0.001, angularDeflection: 0.5 },
  fine: { linearDeflection: 0.00025, angularDeflection: 0.25 }
}

export function converterParams(quality, linearUnit) {
  const q = QUALITY[quality] || QUALITY.normal
  return { linearUnit, linearDeflectionType: 'bounding_box_ratio', linearDeflection: q.linearDeflection, angularDeflection: q.angularDeflection }
}

/** Measured at Normal quality (converter heap): 0.5 GB for a 4.3 MB file, 1.5 GB for a 34.6 MB file. A line through
 *  those points, 0.3 GB + 40 times the file size, is the rough warning figure, not a promise (it depends on the content). */
export const MEMORY_BASE_GB = 0.3
export const MEMORY_FACTOR = 40
export const WARN_BYTES = 15e6
export function memoryEstimateGB(bytes) {
  return MEMORY_BASE_GB + (bytes * MEMORY_FACTOR) / 1e9
}

// ---------- STEP file ----------
export function looksLikeStep(bytes) {
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, Math.min(bytes.length, 512)))
  return /^\s*ISO-10303-21/.test(head)
}

/** A complete STEP file ends with END-ISO-10303-21; (trailing blank lines are fine). A file that does not is cut off. */
export function stepIsComplete(bytes) {
  const tail = new TextDecoder('latin1').decode(bytes.subarray(Math.max(0, bytes.length - 2048)))
  return /END-ISO-10303-21\s*;/.test(tail)
}

const SI_PREFIX = { MILLI: 'millimeter', CENTI: 'centimeter', MICRO: 'micron', KILO: 'kilometer' }
/** The converter can output these; others are converted to millimeters. */
export const OUTPUT_UNITS = { millimeter: 'mm', centimeter: 'cm', meter: 'm', inch: 'in', foot: 'ft' }

/** Finds the file's length unit: SI_UNIT(.MILLI.,.METRE.) or CONVERSION_BASED_UNIT('INCH', ...).
 *  Returns { name, found } with name one of millimeter, centimeter, meter, inch, foot, micron, kilometer. */
export function detectStepUnit(bytes) {
  const text = new TextDecoder('latin1').decode(bytes)
  const re = /LENGTH_UNIT\s*\(\s*\)/g
  let m
  let si = null
  while ((m = re.exec(text))) {
    const start = text.lastIndexOf(';', m.index) + 1
    const end = text.indexOf(';', m.index)
    const stmt = text.slice(start, end < 0 ? undefined : end)
    // an explicit conversion-based unit (inch, foot) is the file's unit; the SI unit it is defined from may come first
    const cb = /CONVERSION_BASED_UNIT\s*\(\s*'([^']*)'/i.exec(stmt)
    if (cb) {
      const n = cb[1].toLowerCase()
      if (n.startsWith('inch')) return { name: 'inch', found: true }
      if (n.startsWith('foot') || n.startsWith('feet')) return { name: 'foot', found: true }
    }
    const siMatch = /SI_UNIT\s*\(\s*(?:\.(\w+)\.|\$)?\s*,\s*\.METRE\.\s*\)/i.exec(stmt)
    if (siMatch && !si) si = { name: siMatch[1] ? SI_PREFIX[siMatch[1].toUpperCase()] || 'millimeter' : 'meter', found: true }
  }
  return si || { name: 'millimeter', found: false }
}

/** What the converter is asked for and how the unit is described afterwards. */
export function planUnit(detected) {
  const out = detected.name in OUTPUT_UNITS ? detected.name : 'millimeter'
  const mode = !detected.found ? 'default' : out === detected.name ? 'file' : 'converted'
  return { linearUnit: out, short: OUTPUT_UNITS[out], mode, fileUnit: detected.name }
}

// ---------- assembly tree ----------
/** Turns the converter's node tree into list rows. A node with children (or several meshes) is an assembly row, its
 *  children and meshes are the rows below it, indented. A nameless wrapper node is skipped.
 *  rows: [{ depth, name, src: 'file' | 'ui' (who named it), meshes: number[] (all meshes below), group: boolean }]. `meshNames[i]` names mesh i. */
export function buildRows(root, meshNames, partName) {
  const meshCount = meshNames.length
  const named = (s) => !!(s && String(s).trim())
  const prep = (n) => {
    const kids = (n.children || []).map(prep)
    const own = Array.isArray(n.meshes) ? n.meshes.filter((i) => Number.isInteger(i) && i >= 0 && i < meshCount) : []
    return { node: n, own, kids, all: [...own, ...kids.flatMap((k) => k.all)] }
  }
  const rows = []
  let counter = 0
  // a name the file gives is the file's (src 'file'); a "Part 3" the viewer makes up is its own (src 'ui'): the list says which, so that the honesty check can tell them apart
  const lab = (s) => (named(s) ? { name: String(s).trim(), src: 'file' } : { name: partName(++counter), src: 'ui' })
  const emit = (c, depth) => {
    if (c.all.length === 0) return
    if (!named(c.node.name) && c.own.length === 0 && c.kids.length > 0) {
      for (const k of c.kids) emit(k, depth) // nameless wrapper: its children take its place
      return
    }
    const hasKids = c.kids.some((k) => k.all.length > 0)
    const group = hasKids || c.own.length > 1
    if (c.own.length === 1 && !hasKids) {
      rows.push({ depth, ...(named(c.node.name) ? lab(c.node.name) : lab(meshNames[c.own[0]])), meshes: c.own.slice(), group: false })
      return
    }
    rows.push({ depth, ...lab(c.node.name), meshes: c.all, group })
    if (c.own.length > 1 || (c.own.length === 1 && hasKids)) for (const i of c.own) rows.push({ depth: depth + 1, ...lab(meshNames[i]), meshes: [i], group: false })
    for (const k of c.kids) emit(k, depth + 1)
  }
  emit(prep(root || {}), 0)
  const seen = new Set(rows.flatMap((r) => r.meshes))
  for (let i = 0; i < meshCount; i++) if (!seen.has(i)) rows.push({ depth: 0, ...lab(meshNames[i]), meshes: [i], group: false })
  return rows
}

/** Labels for the complete tree, with stable suffixes for repeated names under the same parent. */
export function labelSiblingRows(rows) {
  const parents = []
  const siblings = new Map()
  rows.forEach((row, i) => {
    const parent = row.depth === 0 ? -1 : parents[row.depth - 1]
    parents[row.depth] = i
    if (!siblings.has(parent)) siblings.set(parent, [])
    siblings.get(parent).push(i)
  })

  const labeled = rows.slice()
  for (const indices of siblings.values()) {
    const counts = new Map()
    for (const i of indices) {
      const { name } = rows[i]
      counts.set(name, (counts.get(name) ?? 0) + 1)
    }
    const used = new Set(counts.keys())
    // Reserve all original names, including any that already end in a numeric suffix.
    const numbers = new Map()
    for (const i of indices) {
      const row = rows[i]
      if (counts.get(row.name) === 1) continue
      let n = numbers.get(row.name) ?? 0
      let name
      do {
        name = `${row.name} (${++n})`
      } while (used.has(name))
      numbers.set(row.name, n)
      used.add(name)
      labeled[i] = { ...row, name, occurrence: n, src: 'derived' }
    }
  }
  return labeled
}

// ---------- parts list (CSV) ----------
// The converter (occt-import-js) gives no STEP product id and no instance id: every placed part is its own mesh, already moved to its
// place. So "the same part" is decided from what is stable across placements: the part's own name, the number of B-rep faces,
// triangles and vertices, and two sums that do not change when a part is moved, turned or mirrored (the surface area and the sum of the
// squared edge lengths). The display name alone never decides. The assembly path is part of the key: the same part in two assemblies
// is two lines.
export const BOM_PATH_SEP = ' / '
const BOM_TOLERANCE = 1e-4 // relative; float32 positions of a turned part differ in the 6th digit

/** Placement-independent numbers of one mesh: { tris, verts, area, edge2 }. Plain loops over the converter's arrays. */
export function meshSignature(position, index) {
  const tris = Math.floor(index.length / 3)
  let area = 0
  let edge2 = 0
  for (let k = 0; k < tris; k++) {
    const a = index[3 * k] * 3
    const b = index[3 * k + 1] * 3
    const c = index[3 * k + 2] * 3
    const ux = position[b] - position[a]
    const uy = position[b + 1] - position[a + 1]
    const uz = position[b + 2] - position[a + 2]
    const vx = position[c] - position[a]
    const vy = position[c + 1] - position[a + 1]
    const vz = position[c + 2] - position[a + 2]
    const cx = uy * vz - uz * vy
    const cy = uz * vx - ux * vz
    const cz = ux * vy - uy * vx
    area += 0.5 * Math.hypot(cx, cy, cz)
    const wx = vx - ux
    const wy = vy - uy
    const wz = vz - uz
    edge2 += ux * ux + uy * uy + uz * uz + vx * vx + vy * vy + vz * vz + wx * wx + wy * wy + wz * wz
  }
  return { tris, verts: Math.floor(position.length / 3), area, edge2 }
}

// ---------- size and volume of one part (for the optional parts list columns) ----------
const MEASURE_TRIANGLE_BUDGET = 3e6 // above this many triangles in one part the volume is not computed (the cell stays empty), the size still is

// Size of a part that does not depend on how it is placed: the three edges of the smallest box that fits round it, longest first, or null.
// The box is tried in a few frames taken from the part itself (its principal axes, and the directions of its biggest flat faces with the
// in-plane axes of the points); the smallest volume wins. For a box, a plate, a cylinder or a bolt that is the true box; a free-form part gets
// a box that is close but not guaranteed to be the smallest. Moved, turned or mirrored copies of a part give the same three numbers.
export function meshExtent(position, index) {
  const tris = Math.floor(index.length / 3)
  if (!tris) return null
  const used = new Uint8Array(Math.floor(position.length / 3))
  const norm = [] // clusters of equal face directions: { n: [x,y,z], area }
  for (let k = 0; k < tris; k++) {
    const ia = index[3 * k], ib = index[3 * k + 1], ic = index[3 * k + 2]
    used[ia] = used[ib] = used[ic] = 1
    const a = ia * 3, b = ib * 3, c = ic * 3
    const ux = position[b] - position[a], uy = position[b + 1] - position[a + 1], uz = position[b + 2] - position[a + 2]
    const vx = position[c] - position[a], vy = position[c + 1] - position[a + 1], vz = position[c + 2] - position[a + 2]
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx
    const len = Math.hypot(nx, ny, nz)
    if (!(len > 0)) continue
    nx /= len; ny /= len; nz /= len
    let hit = null
    for (const cl of norm) {
      const d = cl.n[0] * nx + cl.n[1] * ny + cl.n[2] * nz
      if (Math.abs(d) > 0.99999) { hit = cl; break }
    }
    if (hit) hit.area += len / 2
    else if (norm.length < 256) norm.push({ n: [nx, ny, nz], area: len / 2 })
  }
  const pts = []
  for (let i = 0; i < used.length; i++) if (used[i]) pts.push(position[3 * i], position[3 * i + 1], position[3 * i + 2])
  const count = pts.length / 3
  if (!count) return null
  const dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2]
  const cross = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]]
  const unit = (v) => { const l = Math.hypot(v[0], v[1], v[2]); return l > 0 ? [v[0] / l, v[1] / l, v[2] / l] : null }
  const frames = []
  // principal axes of the points (Jacobi on the covariance)
  let mx = 0, my = 0, mz = 0
  for (let i = 0; i < count; i++) { mx += pts[3 * i]; my += pts[3 * i + 1]; mz += pts[3 * i + 2] }
  mx /= count; my /= count; mz /= count
  const C = [[0, 0, 0], [0, 0, 0], [0, 0, 0]]
  for (let i = 0; i < count; i++) {
    const d = [pts[3 * i] - mx, pts[3 * i + 1] - my, pts[3 * i + 2] - mz]
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) C[r][c] += d[r] * d[c]
  }
  const V = [[1, 0, 0], [0, 1, 0], [0, 0, 1]]
  for (let sweep = 0; sweep < 30; sweep++) {
    let off = 0
    for (let p = 0; p < 2; p++) for (let q = p + 1; q < 3; q++) {
      off += Math.abs(C[p][q])
      if (Math.abs(C[p][q]) < 1e-30) continue
      const th = (C[q][q] - C[p][p]) / (2 * C[p][q])
      const t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1))
      const c = 1 / Math.sqrt(t * t + 1), sn = t * c
      for (let k = 0; k < 3; k++) { const a = C[k][p], b = C[k][q]; C[k][p] = c * a - sn * b; C[k][q] = sn * a + c * b }
      for (let k = 0; k < 3; k++) { const a = C[p][k], b = C[q][k]; C[p][k] = c * a - sn * b; C[q][k] = sn * a + c * b }
      for (let k = 0; k < 3; k++) { const a = V[k][p], b = V[k][q]; V[k][p] = c * a - sn * b; V[k][q] = sn * a + c * b }
    }
    if (off < 1e-24) break
  }
  frames.push([[V[0][0], V[1][0], V[2][0]], [V[0][1], V[1][1], V[2][1]], [V[0][2], V[1][2], V[2][2]]])
  const top = norm.sort((a, b) => b.area - a.area).slice(0, 6).map((c) => c.n)
  const planeAxes = (n) => { // the in-plane principal axes of the points seen along n
    const h = Math.abs(n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]
    const u = unit(cross(n, h)), w = cross(n, u)
    let sxx = 0, syy = 0, sxy = 0
    for (let i = 0; i < count; i++) {
      const p = [pts[3 * i] - mx, pts[3 * i + 1] - my, pts[3 * i + 2] - mz]
      const x = dot(p, u), y = dot(p, w)
      sxx += x * x; syy += y * y; sxy += x * y
    }
    const a = 0.5 * Math.atan2(2 * sxy, sxx - syy)
    const ca = Math.cos(a), sa = Math.sin(a)
    const e1 = [u[0] * ca + w[0] * sa, u[1] * ca + w[1] * sa, u[2] * ca + w[2] * sa]
    return [n, e1, cross(n, e1)]
  }
  for (const n of top) frames.push(planeAxes(n))
  for (let i = 0; i < top.length; i++) for (let j = i + 1; j < top.length; j++) {
    if (Math.abs(dot(top[i], top[j])) > 0.01) continue
    const v = unit(cross(top[i], top[j]))
    if (v) frames.push([top[i], v, cross(top[i], v)])
  }
  let best = null
  for (const f of frames) {
    const ext = f.map((ax) => {
      let lo = Infinity, hi = -Infinity
      for (let i = 0; i < count; i++) {
        const d = pts[3 * i] * ax[0] + pts[3 * i + 1] * ax[1] + pts[3 * i + 2] * ax[2]
        if (d < lo) lo = d
        if (d > hi) hi = d
      }
      return hi - lo
    })
    const vol = ext[0] * ext[1] * ext[2]
    if (!best || vol < best.vol * (1 - 1e-9)) best = { vol, ext }
  }
  return best.ext.sort((a, b) => b - a)
}

// { ext: [longest, middle, shortest] | null, volume: enclosed volume of the mesh in model units cubed | null (open mesh, too big, or none) }
export function meshMeasures(position, index) {
  let volume = null
  try {
    if (Math.floor(index.length / 3) <= MEASURE_TRIANGLE_BUDGET) {
      const a = analyzeMesh(position, index)
      if (a && a.watertight && typeof a.volume === 'number' && Number.isFinite(a.volume)) volume = Math.abs(a.volume)
    }
  } catch {
    volume = null
  }
  return { ext: meshExtent(position, index), volume }
}

// The parts-list entry reads and caches geometry on demand.
export function createBomMesh(m) {
  return {
    name: m.name,
    faces: m.faces.length,
    get sig() { return (this.signature ??= meshSignature(m.position, m.index)) },
    get measures() { return (this.dimensions ??= meshMeasures(m.position, m.index)) },
    get ext() {
      if (this.extent === undefined) this.extent = meshExtent(m.position, m.index)
      return this.extent
    }
  }
}

const near = (a, b) => Math.abs(a - b) <= BOM_TOLERANCE * Math.max(Math.abs(a), Math.abs(b), 1e-12)

/** The parts list from the list rows (buildRows) and one description per mesh: [{ name (the mesh's own name), faces, sig (meshSignature) }].
 *  Returns [{ path, name, count }] in the order of the tree. A group row is an assembly (it adds to the path), every other row is one placed part. */
export function buildBom(rows, meshes, withMeasures = false, withIndices = false) { // withIndices: each line also carries `meshes`, the mesh index of every placed copy (the parts table selects them)
  const lines = []
  const buckets = new Map() // discrete key -> lines with that key (compared by the two sums)
  let path = [] // names of the open assemblies, by depth
  for (const r of rows) {
    path = path.slice(0, r.depth)
    if (r.group) {
      path.push(r.name)
      continue
    }
    const m = meshes[r.meshes[0]] || { name: '', faces: 0, sig: { tris: 0, verts: 0, area: 0, edge2: 0 } }
    const sig = m.sig
    const pathText = path.join(BOM_PATH_SEP)
    const key = JSON.stringify([pathText, String(m.name || ''), m.faces, sig.tris, sig.verts])
    let list = buckets.get(key)
    if (!list) buckets.set(key, (list = []))
    const hit = list.find((l) => near(l.area, sig.area) && near(l.edge2, sig.edge2))
    if (hit) {
      hit.count++
      hit.meshIdx.push(r.meshes[0])
      continue
    }
    const line = { path: pathText, name: String(m.name || '').trim() || r.name, count: 1, meshIdx: [r.meshes[0]], area: sig.area, edge2: sig.edge2, measures: withMeasures ? m.measures || null : null }
    list.push(line)
    lines.push(line)
  }
  // size and volume are those of the FIRST placed copy of the part (equal parts have equal size and volume within the tolerance above)
  const ix = (l) => (withIndices ? { meshes: l.meshIdx } : {})
  if (withMeasures) return lines.map((l) => ({ path: l.path, name: l.name, count: l.count, ext: l.measures ? l.measures.ext : null, volume: l.measures ? l.measures.volume : null, ...ix(l) }))
  return lines.map((l) => ({ path: l.path, name: l.name, count: l.count, ...ix(l) }))
}

/** One CSV field. Text that a spreadsheet would read as a formula (it begins, after blanks, with = + - @, or begins with a tab or a line break)
 *  gets a leading apostrophe, so it stays text. Then the usual CSV rules: a field with the separator, a comma, a semicolon, a tab, a quote or a
 *  line break is put in quotes, and a quote inside is doubled. */
export function csvField(value, sep = ',') {
  let s = String(value ?? '')
  if (/^[\t\r\n]/.test(s) || /^[\s ]*[=+\-@]/.test(s)) s = `'${s}`
  return /["\r\n,;\t]/.test(s) || s.includes(sep) ? `"${s.replace(/"/g, '""')}"` : s
}

/** The separator for a language: a semicolon where the decimal mark is a comma (German Excel opens it right), else a comma. Only , ; and a tab are allowed. */
export const csvSeparator = (locale) => (locale === 'de' ? ';' : ',')
const CSV_SEPARATORS = [',', ';', '\t']

/** The CSV text (RFC 4180 style: CRLF line ends, a header line, the last line ends too). header: [path, name, count] column titles. */
export function bomCsv(lines, header, sep = ',') {
  const d = CSV_SEPARATORS.includes(sep) ? sep : ','
  const row = (cells) => cells.map((c) => csvField(c, d)).join(d) + '\r\n'
  return row(header) + lines.map((l) => row([l.path, l.name, String(l.count), ...(l.extra || [])])).join('')
}

// A number for a CSV cell: at most 6 significant digits, no exponent, a decimal comma when `comma` (the German interface) else a point.
export function csvNumber(v, comma = false) {
  if (typeof v !== 'number' || !Number.isFinite(v)) return ''
  const s = String(Number(v.toPrecision(6)))
  const plain = /e/i.test(s) ? Number(s).toFixed(12).replace(/0+$/, '').replace(/\.$/, '') : s
  return comma ? plain.replace('.', ',') : plain
}

// The optional columns after quantity: three edges of the smallest box round the part (longest first), the enclosed volume, and, only when a
// density was chosen AND the unit comes from the file AND the mesh is closed, the mass in grams. Returns { header: [titles], lines: [{ ..., extra: [cells] }] }.
// An empty cell means "not available" (open mesh: no volume, no mass; unit not from the file: no mass), never 0.
// labels = { length, width, height, volume, mass, approx, assumed } (text of the interface language).
// ctx = { unit: 'mm' etc., mode: planUnit mode, density: key | null, comma: boolean }.
export function bomExtraColumns(lines, labels, ctx) {
  const u = ctx.unit || ''
  const fromFile = unitFromFile(ctx.mode)
  const unitText = fromFile ? u : `${u}, ${labels.assumed}`
  const withMass = !!ctx.density
  const header = [`${labels.length} (${unitText})`, `${labels.width} (${unitText})`, `${labels.height} (${unitText})`, `${labels.volume} (${u}³, ${labels.approx}${fromFile ? '' : ', ' + labels.assumed})`]
  if (withMass) header.push(`${labels.mass} (g, ${labels.approx})`)
  const out = lines.map((l) => {
    const ext = l.ext || [null, null, null]
    const cells = [csvNumber(ext[0], ctx.comma), csvNumber(ext[1], ctx.comma), csvNumber(ext[2], ctx.comma), csvNumber(l.volume ?? NaN, ctx.comma)]
    if (withMass) {
      const g = l.volume == null ? null : weightGrams({ volume: l.volume, unit: ctx.unit, mode: ctx.mode, density: ctx.density })
      cells.push(g == null ? '' : csvNumber(g, ctx.comma))
    }
    return { path: l.path, name: l.name, count: l.count, extra: cells }
  })
  return { header, lines: out }
}

/** The bytes to save: UTF-8 with a byte order mark, so that Excel reads umlauts right. */
export function csvBytes(text) {
  const body = new TextEncoder().encode(text)
  const out = new Uint8Array(3 + body.length)
  out.set([0xef, 0xbb, 0xbf], 0)
  out.set(body, 3)
  return out
}

/** "<file name without folder and extension>-parts-list.csv" (no odd characters), or "parts-list.csv". */
export function bomFileName(sourceName) {
  const stem = String(sourceName || '')
    .replace(/^.*[\\/]/, '')
    .replace(/\.[^.]*$/, '')
    .replace(/[^\p{L}\p{N} _.()-]+/gu, '_')
    .trim()
  return stem ? `${stem}-parts-list.csv` : 'parts-list.csv'
}

// ---------- views ----------
export const PRESETS = ['iso', 'front', 'back', 'left', 'right', 'top', 'bottom', 'hero']
const PRESET_DIR = { iso: [0.7, 0.55, 0.9], front: [0, 0, 1], back: [0, 0, -1], left: [-1, 0, 0], right: [1, 0, 0], top: [0, 1, 0.0001], bottom: [0, -1, 0.0001], hero: [0.45, 0.16, 1] }
/** Unit direction from the model towards the camera, in view space (+Y is up, front looks along -Z). */
/** How much of the fitting distance a view keeps: the hero shot stands a little closer. */
export const presetScale = (name) => (name === 'hero' ? 0.82 : 1)

export function presetDirection(name) {
  const d = PRESET_DIR[name] || PRESET_DIR.iso
  const l = Math.hypot(...d)
  return d.map((v) => v / l)
}

/** Totals over the parts of a model: triangles, vertices (of meshes and lines), points and B-rep faces (STEP). */
export function summarizeParts(parts) {
  let tris = 0
  let verts = 0
  let pts = 0
  let faces = 0
  for (const p of parts) {
    tris += p.tris || 0
    faces += p.faces || 0
    if (p.kind === 'points') pts += p.verts || 0
    else verts += p.verts || 0
  }
  return { tris, verts, pts, faces }
}

/** How far the camera must be from the center of a sphere of `radius` for all of it to be seen: in the narrower of the vertical and the horizontal field of view
 *  (a tall, narrow view is the narrow one), with a margin. */
export function fitDistance(radius, fovDeg, aspect, margin = 1.08) {
  const v = (fovDeg * Math.PI) / 180
  const h = 2 * Math.atan(Math.tan(v / 2) * Math.max(aspect, 0.05))
  return (radius * margin) / Math.sin(Math.min(v, h) / 2)
}

/** The clipping plane for an axis ('x' | 'y' | 'z', in view space), a position 0..1 across the box and a side.
 *  Points with normal . p + constant < 0 are cut away. Returns { normal, constant }. */
export function clipPlane(axis, t, min, max, flip) {
  const i = { x: 0, y: 1, z: 2 }[axis]
  if (i === undefined) return null
  const pos = min[i] + (max[i] - min[i]) * Math.min(1, Math.max(0, t))
  const n = [0, 0, 0]
  n[i] = flip ? -1 : 1
  return { normal: n, constant: flip ? pos : -pos }
}

/** Distance between two points and the parts along the file's own axes (the same vectors, turned back by the model rotation). */
export function measureInfo(a, b) {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
  return { distance: Math.hypot(...d), delta: d }
}

/** Which view-space axis a file axis ends up on after the "up is" rotation, and whether it points the same way.
 *  up 'y': none; '-y': x stays, y and z reverse; 'z': y -> z (file z becomes view y, file y becomes view -z). */
export function fileAxisToView(axis, up) {
  if (up === 'z') return { x: { axis: 'x', sign: 1 }, y: { axis: 'z', sign: -1 }, z: { axis: 'y', sign: 1 } }[axis] || null
  if (up === '-y') return { x: { axis: 'x', sign: 1 }, y: { axis: 'y', sign: -1 }, z: { axis: 'z', sign: -1 } }[axis] || null
  return { x: { axis: 'x', sign: 1 }, y: { axis: 'y', sign: 1 }, z: { axis: 'z', sign: 1 } }[axis] || null
}


// ---------- opening files by drop or picker ----------
export const SUPPORTED_EXT = ['step', 'stp']
/** Measured: the converter held about 43 times the file size (1.5 GB for 34.6 MB) and WebAssembly memory ends at 4 GB. */
export const HARD_MAX_BYTES = 90e6

export function extOf(name) {
  const m = /\.([A-Za-z0-9]+)$/.exec(String(name || ''))
  return m ? m[1].toLowerCase() : ''
}

/** From a drop or a picker: the first file with a supported extension; `ignored` counts the other files. */
export function pickFile(files, supported) {
  const list = Array.from(files || [])
  const ok = list.filter((f) => supported.includes(extOf(f.name)))
  return { file: ok[0] || null, ignored: Math.max(0, list.length - (ok[0] ? 1 : 0)), unsupported: list.filter((f) => !supported.includes(extOf(f.name))).map((f) => f.name) }
}

/** The start file Orca opens for "new STEP viewer" (a tiny text file): first line is the marker. */
export function isStartText(text) {
  return /^\uFEFF?\s*stepview-start\b/.test(String(text).slice(0, 64))
}

/** One line of state that an agent can read with `orca plugin logs`: what is on screen. */
export function stateLine(plugin, info) {
  return `${plugin}-state ${JSON.stringify(info)}`
}
