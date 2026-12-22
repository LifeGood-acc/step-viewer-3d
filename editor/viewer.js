// STEP Viewer 3D: a read-only viewer for STEP (.step, .stp) files.
// The STEP file is read by occt-import-js (OpenCascade as WebAssembly, LGPL-2.1) in a background worker and drawn with
// three.js 0.187.0 (MIT). Everything is bundled in ./vendor; nothing is loaded from the network.
// Orca never gives an editor a file path, so the file arrives as bytes through orca.document.
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { initShell, installErrorGuard } from './shared/shell.js'
import { initStudioUi } from './shared/studio-ui.js'
import { keyAction } from './shared/keymap.js'
import { askConfirm, confirmOpen } from './shared/confirm-dialog.js'
import { createBackground } from './shared/background-three.js'
import { buildChrome } from './shared/chrome-layout.js'
import { controlsState } from './shared/controls-core.js'
import { migratePrefs, isNewerPrefs, bgModeOf, bgColorOf, nextBgMode, withBg, defaultState, resetPrefs } from './shared/prefs-core.js'
import { createSelectionBox } from './shared/selection-three.js'
import { initPartCard } from './shared/part-card.js'
import { unitFromFile, DENSITIES, densityOf } from './shared/weight-core.js'
import { createOverlapCard } from './shared/overlap-ui.js'
import { createExplode } from './shared/explode-three.js'
import { createPartTree } from './shared/part-tree-ui.js'
import { ancestors } from './shared/part-tree-core.js'
import { createBomTable, createSmallFilter } from './shared/part-bom-ui.js'
import { sizesFromLines } from './shared/part-bom-core.js'
import { PLUGIN_VERSION } from './version.js'
import * as S from './shared/tools-scene.js'
import { dragReducer, planOpen } from './shared/core.js'
import { suggestName, triangleCount, write3MF, writeGLB, writeOBJ, writePLY, writeSTL } from './shared/export.js'
import { collectParts as collectExportParts, renderPng } from './shared/export-three.js'
import { initExportUi } from './shared/export-ui.js'
import { runTask } from './shared/tools-run.js'
import { initToolsUi } from './shared/tools-ui.js'
import { brepEdges } from './edges.js'
import { createShading } from './shared/shading.js'
import { createMeasure } from './shared/measure-three.js'
import { createMeshOverlay } from './shared/mesh-overlay.js'
import { installMeasureInteraction } from './shared/measure-wire.js'
import { copyText, detailsText } from './shared/details.js'
import { createSessionStore, KEEP_MAX_BYTES } from './shared/session-store.js'
import { UNIT_METERS } from './shared/tools-scene.js'
import { fitDistance, summarizeParts, buildRows, labelSiblingRows, buildBom, createBomMesh, bomExtraColumns, bomCsv, bomFileName, csvBytes, csvSeparator, clipPlane, converterParams, detectStepUnit, extOf, fileAxisToView, HARD_MAX_BYTES, isStartText, pickFile, stateLine, SUPPORTED_EXT, looksLikeStep, stepIsComplete, makeFormat, makeT, measureInfo, memoryEstimateGB, niceStep, partHue, pickLocale, planUnit, presetDirection, presetScale, WARN_BYTES } from './lib.js'

const $ = (id) => document.getElementById(id)
const CONVERTER_FAILED = 'converter_failed' // the code the worker sends; the page says it in the person's language
const locale = pickLocale(orca.locale || navigator.language)
const t = makeT(locale)
let extentText = '' // the size of the whole model as one line, for "Copy details" (the card shows it as three numbers)
const F = makeFormat(locale)
document.documentElement.lang = locale
for (const el of document.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n)
for (const el of document.querySelectorAll('[data-i18n-title]')) el.title = t(el.dataset.i18nTitle)
for (const el of document.querySelectorAll('[data-i18n-aria]')) el.setAttribute('aria-label', t(el.dataset.i18nAria))
for (const el of document.querySelectorAll('[data-i18n-ph]')) el.placeholder = t(el.dataset.i18nPh)

// Lets tests and tooling see what the viewer is doing without reading the DOM text.
function setStateAttr(v) {
  document.documentElement.dataset.state = v
  if (document.body) document.body.dataset.state = v
}
setStateAttr('waiting')

// Remembered choices (best effort: storage can be unavailable in a frame)
const PREF_KEY = 'step-viewer-3d.v2'
let prefs = {}
try {
  prefs = JSON.parse(localStorage.getItem(PREF_KEY) || '{}') || {}
} catch {}
const newerPrefs = isNewerPrefs(prefs)
prefs = migratePrefs(prefs) // one version field, one background model (an older record keeps its keys)
if (!newerPrefs) savePrefs() // stored at once, so the record on disk has its version (a newer record is not touched)
function savePrefs() {
  if (newerPrefs) return // written by a newer version: not overwritten
  try {
    localStorage.setItem(PREF_KEY, JSON.stringify(prefs))
  } catch {}
}

const WARN_TRIS = 1_500_000
const DEFAULT_COLOR = 0xb9c0cb
const preferredQuality = () => ['coarse', 'normal', 'fine'].includes(prefs.quality) ? prefs.quality : 'normal'

const state = {
  up: prefs.up || 'z',
  quality: preferredQuality(),
  wire: false,
  edges: true, // the CAD edges are on by default (the concept's standard); a file's remembered view keeps its own choice
  grid: true,
  axes: true,
  box: false,
  over: false, // the mesh lines over the surface (Appearance > Advanced)
  back: true,
  tint: false,
  shading: 'original',
  opacity: 1,
  clip: { axis: '', t: 0.5, flip: false },
  measure: false
}
$('quality').value = state.quality
$('up').value = state.up

// ---------- renderer / scene ----------
const canvas = $('gl')
let renderer
let surfaceListeners
let failedRenderer = null
let changingRenderer = false
function createRenderer() {
  const surface = document.createElement('canvas')
  surface.className = 'step-render-surface'
  surface.setAttribute('aria-hidden', 'true')
  const next = new THREE.WebGLRenderer({ canvas: surface, antialias: true, alpha: true, powerPreference: 'high-performance' })
  next.localClippingEnabled = true
  next.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  const render = next.render
  next.render = function (...args) {
    if (renderer !== next || failedRenderer === next) throw new Error(t('gl_unavailable'))
    try {
      return render.apply(next, args)
    } catch (e) {
      // Three can leave both private render stacks populated when a callback throws.
      failedRenderer = next
      queueMicrotask(() => {
        if (renderer === next && failedRenderer === next) recoverRenderSurface()
      })
      throw e
    }
  }
  return next
}
try {
  renderer = createRenderer()
} catch (e) {
  setStateAttr('error')
  setMsg(t('gl_unavailable'), true)
  throw new Error('WebGL is not available') // nothing can be drawn; the message above is what the person sees
}
const scene = new THREE.Scene()
const camera = new THREE.PerspectiveCamera(50, 1, 0.01, 1000)
camera.up.set(0, 1, 0)
scene.add(camera)
let studioUiRef = null // the studio ui, once it exists (the background asks it for the look's own)
const bgModel = createBackground({ scene, canvas, studio: () => studioUiRef, themeDark: () => document.documentElement.classList.contains('dark') })
bgModel.set(bgModeOf(prefs), bgColorOf(prefs)) // one model for both viewers: look, orca, light, dark, white, gradient, transparent, custom (own colour)
const hemisphere = new THREE.HemisphereLight(0xffffff, 0x8a8a8a, 1.6)
scene.add(hemisphere)
const headlight = new THREE.DirectionalLight(0xffffff, 1.8)
headlight.position.set(0.3, 0.6, 1)
headlight.target.position.set(0, 0, -1)
camera.add(headlight, headlight.target)

const controls = new OrbitControls(camera, canvas)
controls.screenSpacePanning = true
controls.zoomToCursor = true
controls.enableDamping = false
canvas.tabIndex = 0
canvas.setAttribute('role', 'img')
canvas.setAttribute('aria-label', t('canvas_label'))
controls.listenToKeyEvents(canvas) // arrow keys pan when the view has focus

const spinRoot = new THREE.Group() // the studio's turntable turns this (it holds the model's root)
spinRoot.name = 'spin'
scene.add(spinRoot)
const modelRoot = new THREE.Group()
spinRoot.add(modelRoot)
let studioUi = null
let lastPreset = null // the look chosen last (not counting edits)
let syncLooks = null // marks the chosen look tile
const helpers = new THREE.Group()
scene.add(helpers)
// "Mesh over the surface": a line object per mesh, in the helpers (not in the model: exports and part numbers never see it)
const meshOver = createMeshOverlay({ THREE, parent: helpers, getMeshes: () => (renderCandidate?.newParts ?? parts).flatMap((p) => { const r = []; if (p.obj) p.obj.traverse((o) => o.isMesh && r.push(o)); return r }) })
meshOver.install(scene)
if (typeof window.__mv3dHook === 'function') window.__mv3dHook({ get renderer() { return renderer }, scene, camera, controls, get partCard() { return partCard }, get parts() { return parts }, get rows() { return rows }, get measure() { return measure }, get helpers() { return helpers }, get modelRoot() { return modelRoot }, get chrome() { return chrome }, get state() { return state }, get exportCtx() { return exportCtx }, get smallFilter() { return smallFilter }, viewFrame: () => viewFrame() }) // test tooling only

// A lost WebGL context (GPU reset, too many contexts) is recoverable: three.js re-uploads what it needs after restore.
let glLost = false
let contextLosses = 0
const contextUnavailable = () => !renderer || glLost || renderer.getContext().isContextLost()
function onContextLost(e) {
  e.preventDefault()
  glLost = true
  contextLosses++
  if (renderCandidate) return // the import reports the failure after it has restored the old scene
  setMsg(t('gl_lost'), true)
}
function onContextRestored() {
  glLost = false
  if (studioUi) studioUi.refresh()
  if (document.documentElement.dataset.state === 'context-lost') {
    setStateAttr(model ? 'ok' : incoming.source === 'editor' ? 'error' : 'start')
  }
  if (!job && !pendingFrame && !$('msg').classList.contains('hide') && $('msg-text').textContent === t('gl_lost')) {
    // only take our own message down; a load error or the memory gate that came since stays
    if (model) hideMsg()
    else setMsg(t('waiting'))
  }
  requestRender()
}
function mountRenderer() {
  const surface = renderer.domElement
  surfaceListeners = new AbortController()
  surface.addEventListener('webglcontextlost', onContextLost, { signal: surfaceListeners.signal })
  surface.addEventListener('webglcontextrestored', onContextRestored, { signal: surfaceListeners.signal })
  canvas.after(surface)
}
mountRenderer()

function retireRenderer() {
  const retired = renderer
  if (!retired) return
  surfaceListeners?.abort()
  // Release per-material renderer listeners while retaining the CPU-side materials for the replacement.
  const liveMaterials = new Set([...allMaterials, edgeMat])
  scene.traverse((object) => {
    for (const material of [].concat(object.material || [])) liveMaterials.add(material)
  })
  renderer = null
  failedRenderer = null
  retired.domElement.remove()
  try {
    for (const material of liveMaterials) material?.dispose()
  } finally {
    try { retired.dispose() } finally { retired.forceContextLoss() }
  }
}

function recoverRenderSurface() {
  changingRenderer = true
  try {
    const spinPose = spinRoot.matrix.clone()
    removeStudio()
    retireRenderer()
    renderer = createRenderer()
    glLost = false
    mountRenderer()
    initializeStudio()
    // Keep the pose of the last turntable frame. The old animation owns the retired renderer.
    if (!spinRoot.matrixAutoUpdate) {
      spinRoot.matrix.copy(spinPose)
      spinRoot.matrixWorldNeedsUpdate = true
    }
    resize()
    renderer.render(scene, camera)
    return true
  } catch {
    removeStudio()
    retireRenderer()
    setMsg(t('gl_unavailable'), true)
    return false
  } finally {
    changingRenderer = false
  }
}
// Free GPU memory and stop the converter when the tab closes or the editor is replaced.
window.addEventListener('pagehide', () => {
  removeStudio()
  stopJob()
  dropWorker(warm)
  disposeModel()
  clearHelpers()
  for (const material of shading.shared) material.dispose()
  edgeMat?.dispose()
  retireRenderer()
})

let wantRender = false
let pendingFrame = null
let renderCandidate = null
function requestRender() {
  if (changingRenderer || wantRender || (contextUnavailable() && !pendingFrame)) return
  wantRender = true
  requestAnimationFrame(() => {
    wantRender = false
    if (pendingFrame) {
      const frame = pendingFrame
      pendingFrame = null
      finishImport(frame)
    } else if (!contextUnavailable()) {
      try {
        renderer.render(scene, camera)
      } catch {
        recoverRenderSurface()
      }
    }
    viewFrame()
  })
}
/** After a drawn frame: the cube, the scale bar, the zoom and the status bar follow the camera (shared/view-info.js; the numbers come from the camera and the mesh). */
function viewFrame() {
  if (!chrome || !model) return
  chrome.view.frame({ matrix: camera.matrixWorld.elements, distance: camera.position.distanceTo(controls.target), fov: camera.fov, viewH, fit: fitDistance(diag / 2, camera.fov, camera.aspect), grid: { on: !!gridObj && state.grid, step: gridStep } })
}
controls.addEventListener('change', requestRender)
// The view is the #stage element: its size follows the window, the side panel and the toolbar (layout in shared/shell.js).
let viewH = 1 // the height of the view in pixels (read when the view changes size, not at every frame)
function resize() {
  const s = $('stage')
  const w = Math.max(1, s.clientWidth)
  const h = Math.max(1, s.clientHeight)
  viewH = h
  renderer?.setSize(w, h, false)
  camera.aspect = w / h
  camera.updateProjectionMatrix()
  requestRender()
}
// Controls that need a model are disabled (not hidden) until one is shown, so the toolbar does not jump when a file loads.
function setHasModel(has) {
  document.body.classList.toggle('has-model', has)
  for (const el of document.querySelectorAll('[data-needs-model]')) el.disabled = !has
}

// ---------- model state ----------
let model = null
let parts = [] // one per converter mesh: { obj, tris, verts, faces, name, orig, tint, visible }
let rows = [] // list rows from the assembly tree
let labeledRows = [] // same row indices and meshes, with distinct display names for siblings
let partRows = [] // mesh index -> leaf row, independent of names and folding
let bomMeshes = [] // per mesh: own name, B-rep faces, placement-independent numbers (for the parts list)
const size = new THREE.Vector3()
const center = new THREE.Vector3()
let diag = 1
let boundsBox = new THREE.Box3()
let allMaterials = new Set()
let previewWithoutEdges = false
const edgesEnabled = () => state.edges && !previewWithoutEdges
let unitInfo = { short: 'mm', label: '' }
let bomUnit = null // the unit of the converter's unedited mesh, not the working copy
let bomDiag = 1 // the extent filter compares the original parts with the original model
let chrome = null // the toolbar and tabs (chrome-layout.js)
let multiSelect = false // "Select several": every click adds a part (no key needed)
let selectedRow = -1 // the list row chosen last (the main one), -1: none
const selRows = new Set() // every selected row (a node of the tree stands for all the meshes below it)
let partCard = null
let overlapCard = null
const selFrame = createSelectionBox(helpers, getComputedStyle(document.documentElement).getPropertyValue('--plugin').trim())
let firstFrame = true
let lastStats = null
const shading = createShading()
const solidMat = shading.solid
const normalMat = shading.normals
const clipPlane3 = new THREE.Plane()

function setMsg(text, isErr = false) {
  if (isErr) setStateAttr('error')
  $('msg-text').textContent = text
  $('msg').className = 'msg' + (isErr ? ' err' : '')
}
const hideMsg = () => {
  $('msg').className = 'msg hide'
  setStateAttr('ok')
}

function disposeModel() {
  overlapCard?.invalidate() // the overlaps were of the parts that go away
  explode.forget() // the parts of the next file are in place
  if (chrome) chrome.resetMulti() // "Select several" is off again for the next file
  measure.clearAll() // the measurements belong to the file
  if (!model) return
  modelRoot.remove(model)
  model.traverse((o) => o.geometry && o.geometry.dispose())
  for (const m of allMaterials) {
    if (shading.shared.includes(m)) continue
    shading.flatSet.delete(m)
    m.dispose()
  }
  allMaterials = new Set()
  parts = []
  rows = []
  labeledRows = []
  partRows = []
  bomMeshes = []
  bomUnit = null
  bomDiag = 1
  bomLines = null
  extGen++
  if (chrome) {
    chrome.files.update(null)
    chrome.dims.update(null)
    extentText = ''
    chrome.view.setModel(null)
  }
  model = null
  selectedRow = -1
  selRows.clear()
  selFrame.set(null)
  refreshPartCard() // no card without a model
  updateControls()
}

const PLUGIN_NAME = 'step-viewer-3d'
// What is being opened: set before acceptBytes; the record in `current` carries it on. 'editor' = Orca opened the file;
// 'drop', 'picker', 'paste' = the user did. Orca gives editors no file name, so only those have one.
let incoming = { name: '', source: 'editor' }
let displayed = null // the record whose model is on screen, even during another import
let pendingIgnored = 0 // "n more files were ignored", shown once the new model is up

function reject(text) {
  pendingIgnored = 0
  showBusy(false)
  hideImportGate()
  current = displayed
  if (model) {
    setQuality(lastStats.quality)
    console.error(`${PLUGIN_NAME}: ${text.split('\n')[0]}`)
    if (incoming.source === 'editor') {
      setMsg(text, true)
      $('msg').classList.add('retained')
    } else showStart(text, true)
    setStateAttr('ok')
    return
  }
  fail(text)
}
function fail(text) {
  disposeModel()
  setHasModel(false)
  $('busy').hidden = true
  $('stats-sec').hidden = true
  $('sec-sec').hidden = true
  $('part-sec').hidden = true
  setMsg(text, true)
  if (incoming.source !== 'editor') showStart(text, true) // a dropped or picked file that fails with nothing on screen: the drop page says why and takes the next file
  console.error(`${PLUGIN_NAME}: ${text.split('\n')[0]}`)
  requestRender()
}

// ---------- reading a file ----------
let current = null // { bytes: Uint8Array, seq }
let job = null // { worker | null, timer, seq }
let loadSeq = 0

// One converter worker is warmed up when the editor opens, so loading the WebAssembly overlaps with the file's arrival.
// A worker serves one read and is then dropped: the converter's memory only grows, so a fresh worker frees it all.
let warm = null // { worker, ready: boolean } or null
function spawnWorker() {
  try {
    const w = new Worker('./step-worker.js')
    const rec = { worker: w, ready: false, failed: false }
    w.onmessage = (ev) => {
      if (ev.data.type === 'ready') rec.ready = true
      else if (ev.data.type === 'error' && !rec.ready && !rec.reading) {
        rec.failed = true // the converter could not start in this worker: the page fallback gets a try
        if (job && job.worker === w) job.onFail()
      } else if (job && job.worker === w) {
        if (ev.data.type === 'reading') rec.reading = true
        job.onMsg(ev.data)
      }
    }
    w.onerror = (ev) => {
      if (ev.preventDefault) ev.preventDefault()
      rec.failed = true
      if (job && job.worker === w) job.onFail()
    }
    w.postMessage({ type: 'init' })
    return rec
  } catch {
    return null
  }
}
function takeWorker() {
  if (warm && warm.failed) dropWorker(warm)
  const rec = warm && !warm.failed ? warm : spawnWorker()
  warm = null
  return rec
}
function dropWorker(rec) {
  if (rec && rec.worker) rec.worker.terminate()
}
warm = typeof orca.document === 'object' && orca.document ? spawnWorker() : null // a panel has no file coming: start the worker when one is chosen

function stopJob() {
  if (pendingFrame) {
    pendingFrame.prepared.release()
    pendingFrame = null
  }
  if (!job) return
  clearInterval(job.timer)
  dropWorker(job.rec)
  job = null
}

function showBusy(on) {
  $('busy').hidden = !on
  if (on) $('msg').className = 'msg hide' // not hideMsg(): that would report state "ok" while the converter runs
}

function setQuality(quality) {
  state.quality = quality
  $('quality').value = quality
}

function startRead() {
  if (!current) return
  stopJob()
  const fromGate = !$('gate').hidden && $('quality-sec').contains(document.activeElement)
  setStateAttr('loading')
  hideImportGate()
  if (!model) hideStart()
  current.confirmed = true
  if (state.quality === 'fine') current.fineConfirmed = true
  const seq = current.seq
  const bytes = current.bytes
  const rec0 = current
  incoming = rec0
  const t0 = performance.now()
  const unit = planUnit(detectStepUnit(bytes))
  const qualityAtStart = state.quality
  const params = converterParams(qualityAtStart, unit.linearUnit)
  const rec = takeWorker()
  if (!rec) return reject(t('no_worker'))
  const me = { rec, worker: rec ? rec.worker : null, timer: 0, seq, onMsg: null, onFail: null }
  job = me
  showBusy(true)
  if (fromGate) $('b-cancel').focus({ preventScroll: true })
  $('busy-text').textContent = t('starting')
  $('busy-hint').textContent = t('reading_hint')
  me.timer = setInterval(() => {
    if (job === me) $('busy-text').textContent = t('reading', { s: ((performance.now() - t0) / 1000).toFixed(0) })
  }, 500)
  const onDone = (msg) => {
    if (job !== me) return
    const restoreFocus = document.activeElement === $('b-cancel')
    stopJob()
    if (msg.type === 'error' && rec0.incomplete) return reject(t('step_incomplete', { size: F.mb(bytes.byteLength) }))
    if (msg.type === 'error') return reject(t('cannot_read', { size: F.mb(bytes.byteLength), why: msg.message === CONVERTER_FAILED ? t('converter_failed') : msg.message }))
    if (!msg.meshes.length) return reject(t('no_shapes'))
    let prepared
    try {
      prepared = prepareModel(msg, rec0)
    } catch (e) {
      return reject(t('unexpected_error', { why: String(e?.message || e).slice(0, 300) }))
    }
    pendingFrame = { prepared, msg, unit, rec: rec0, quality: qualityAtStart, readStartedAt: t0, restoreFocus }
    $('busy-text').textContent = t('building')
    $('busy-hint').textContent = ''
    setStateAttr('rendering')
    requestRender()
  }
  let started = false
  me.onMsg = (m) => {
    if (m.type === 'reading') {
      started = true
      $('busy-text').textContent = t('reading', { s: ((performance.now() - t0) / 1000).toFixed(0) })
    } else onDone(m)
  }
  me.onFail = () => {
    if (job !== me) return
    stopJob()
    reject(t(started ? 'worker_failed' : 'no_worker'))
  }
  if (rec.failed) return me.onFail()
  try {
    const copy = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) // ours stays for a re-read
    rec.worker.postMessage({ type: 'read', buffer: copy, params }, [copy])
  } catch {
    stopJob()
    reject(t('worker_failed'))
  }
}

// ---------- building the view ----------
function srgb(c) {
  return new THREE.Color().setRGB(c[0], c[1], c[2], THREE.SRGBColorSpace)
}

function makePart(m, own) {
  const geo = own(new THREE.BufferGeometry())
  geo.setAttribute('position', new THREE.BufferAttribute(m.position, 3))
  geo.setIndex(new THREE.BufferAttribute(m.index, 1))
  if (m.normal && m.normal.length === m.position.length) geo.setAttribute('normal', new THREE.BufferAttribute(m.normal, 3))
  else geo.computeVertexNormals()
  const base = m.color ? srgb(m.color) : new THREE.Color(DEFAULT_COLOR)
  const colored = m.faces.some((f) => f.color)
  if (colored) {
    // faces can carry their own colors: paint the vertices of each colored face's triangles
    const col = new Float32Array(m.position.length)
    for (let v = 0; v < m.position.length / 3; v++) col.set([base.r, base.g, base.b], v * 3)
    for (const f of m.faces) {
      if (!f.color) continue
      const c = srgb(f.color)
      for (let tri = f.first; tri <= f.last; tri++) {
        for (let k = 0; k < 3; k++) {
          const v = m.index[tri * 3 + k]
          col[v * 3] = c.r
          col[v * 3 + 1] = c.g
          col[v * 3 + 2] = c.b
        }
      }
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3))
  }
  const mat = own(new THREE.MeshStandardMaterial({ color: colored ? 0xffffff : base, vertexColors: colored, roughness: 0.55, metalness: 0.15 }))
  if (!m.color && !colored) mat.userData.generic = true // the viewer's gray is not data of the model (exports leave it out)
  const mesh = new THREE.Mesh(geo, mat)
  mesh.name = m.name
  const part = { obj: mesh, kind: 'mesh', name: m.name, tris: m.index.length / 3, verts: m.position.length / 3, faces: m.faces.length, ranges: m.faces, orig: mat, tint: null, visible: true, base }
  part.rangesSig = geoSig(geo)
  part.rangesOrig = part.ranges
  geo.computeBoundingBox()
  return part
}

// Prepare every model-owned resource off scene. On failure the live model and its UI have not been touched.
function prepareModel(msg, rec) {
  const startedAt = performance.now()
  const owned = new Set()
  const own = (resource) => {
    owned.add(resource)
    return resource
  }
  const release = () => {
    for (const resource of owned) {
      shading.flatSet.delete(resource)
      resource.dispose()
    }
    owned.clear()
  }
  try {
    const group = new THREE.Group()
    const newParts = msg.meshes.map((m) => makePart(m, own))
    const fileBounds = new THREE.Box3()
    for (const p of newParts) {
      group.add(p.obj)
      fileBounds.union(p.obj.geometry.boundingBox)
    }
    if (fileBounds.isEmpty() || ![...fileBounds.min.toArray(), ...fileBounds.max.toArray()].every(Number.isFinite)) throw new Error(t('bad_coords'))
    const newRows = buildRows(msg.root, msg.meshes.map((m) => m.name), (n) => t('part_n', { n }))
    const newLabeledRows = labelSiblingRows(newRows)
    const newPartRows = []
    newRows.forEach((row, i) => {
      if (!row.group) newPartRows[row.meshes[0]] ??= i
    })
    const newBom = msg.meshes.map(createBomMesh)
    const sameDocument = rec.source === 'editor' && displayed?.source === 'editor'
    const keepCamera = !firstFrame && (rec === displayed || sameDocument)
    const lightweight = rec !== displayed && !sameDocument && (rec.large || summarizeParts(newParts).tris > WARN_TRIS)
    const restoredView = rec.source === 'restore' ? pendingView : null
    const up = ['y', 'z'].includes(restoredView?.up) ? restoredView.up : state.up
    const nextBox = up === 'z' ? fileBounds.clone().applyMatrix4(new THREE.Matrix4().makeRotationX(-Math.PI / 2)) : fileBounds.clone()
    const decorations = makeHelpers(nextBox, own)
    const newMaterials = new Set([...shading.shared, ...newParts.map((p) => p.orig)])
    return { group, newParts, newRows, newLabeledRows, newPartRows, newBom, newMaterials, decorations, nextBox, fileBounds, lightweight, keepCamera, restoredView, up, own, release, buildMs: performance.now() - startedAt }
  } catch (e) {
    release()
    throw e
  }
}

// Draw with the real renderer and camera, leaving the published model and its UI intact.
// The temporary scene changes are unwound even when WebGL refuses the draw.
function renderImport(next) {
  const lossCount = contextLosses
  if (contextUnavailable()) return null
  const oldCamera = { pos: camera.position.clone(), rotation: camera.quaternion.clone(), near: camera.near, far: camera.far }
  const oldObjects = [modelRoot, gridObj, axesObj, boxObj, selFrame.object].filter(Boolean).map((obj) => [obj, obj.visible])
  const { grid, axes, box } = next.decorations
  const options = { ...state, ...viewOptions(next.restoredView), up: next.up }
  const showEdges = options.edges && !next.lightweight
  next.edgePreference = options.edges
  next.lineMat = edgeMat
  next.skipped = 0
  // User input can change the preference after conversion and before this animation frame.
  // Use the options for this frame for both the actual materials and the CAD lines.
  const startedAt = performance.now()
  const register = (m) => {
    next.own(m)
    next.newMaterials.add(m)
  }
  next.newParts.forEach((p, i) => { p.obj.material = materialFor(p, i, options, register) })
  if (showEdges) {
    next.lineMat ??= next.own(new THREE.LineBasicMaterial({ color: edgeColor() }))
    const preparedEdges = prepareEdges(next.newParts, next.lineMat, next.own)
    attachEdges(preparedEdges.entries)
    next.skipped = preparedEdges.skipped
  }
  next.buildMs += performance.now() - startedAt
  const plane = new THREE.Plane()
  setClipPlane(plane, options, next.nextBox)
  const boundsSize = next.nextBox.getSize(new THREE.Vector3())
  const diagonal = Math.max(boundsSize.length(), 1e-6)
  const restored = cameraPose(next.restoredView)
  const target = restored ? new THREE.Vector3().fromArray(restored.target) : next.nextBox.getCenter(new THREE.Vector3())

  renderCandidate = next
  try {
    for (const [obj] of oldObjects) obj.visible = false
    next.group.rotation.x = next.up === 'z' ? -Math.PI / 2 : 0
    grid.visible = options.grid
    axes.visible = options.axes
    box.visible = options.box
    grid.material.color.set(effectiveDark() ? 0x6b7078 : 0x8b9098)
    scene.add(next.group, grid, axes, box)
    setCameraRange(diagonal)
    if (restored) camera.position.fromArray(restored.pos)
    else if (!next.keepCamera) camera.position.copy(target).addScaledVector(new THREE.Vector3(...presetDirection('iso')), fitDistance(diagonal / 2, camera.fov, camera.aspect) * presetScale('iso'))
    if (restored || !next.keepCamera) camera.lookAt(target)
    setSceneMaterialFlags(next.newMaterials, next.lineMat, options, plane, showEdges)
    setMeshOverlay(options, plane)
    if (studioUi) studioUi.refresh()
    if (contextUnavailable() || contextLosses !== lossCount) return null
    renderer.render(scene, camera)
    return contextUnavailable() || contextLosses !== lossCount ? null : performance.now()
  } finally {
    scene.remove(next.group, grid, axes, box)
    next.group.rotation.x = 0
    for (const [obj, visible] of oldObjects) obj.visible = visible
    camera.position.copy(oldCamera.pos)
    camera.quaternion.copy(oldCamera.rotation)
    camera.near = oldCamera.near
    camera.far = oldCamera.far
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    renderCandidate = null
    setSceneMaterialFlags(allMaterials, edgeMat, state, clipPlane3, edgesEnabled())
    setMeshOverlay(state, clipPlane3)
    if (studioUi && !failedRenderer && !contextUnavailable()) studioUi.refresh()
  }
}

function finishImport(frame) {
  const { prepared } = frame
  if (!renderer && !recoverRenderSurface()) {
    prepared.release()
    return reject(t('gl_unavailable'))
  }
  const lossCount = contextLosses
  let completedAt
  try {
    completedAt = renderImport(prepared)
  } catch (e) {
    return rejectFrame(prepared, t(contextUnavailable() || contextLosses !== lossCount ? 'gl_lost' : 'unexpected_error', { why: String(e?.message || e).slice(0, 300) }))
  }
  if (completedAt === null || contextUnavailable() || contextLosses !== lossCount) return rejectFrame(prepared, t('gl_lost'))
  commitModel(frame, completedAt)
}

function rejectFrame(prepared, message) {
  prepared.release()
  reject(message)
  if (failedRenderer) {
    if (!recoverRenderSurface()) reject(t('gl_unavailable'))
    return
  }
  if (!contextUnavailable()) {
    // A render can fail after modifying the drawing buffer. Redraw the retained scene before returning to the browser.
    try {
      renderer.shadowMap.needsUpdate = true
      renderer.render(scene, camera)
    } catch {
      if (!recoverRenderSurface()) reject(t('gl_unavailable'))
    }
  }
  if (contextUnavailable()) setStateAttr('context-lost')
}

function commitModel({ prepared: next, msg, unit, rec, quality, readStartedAt, restoreFocus }, completedAt) {
  const fileReadMs = rec === displayed ? 0 : rec.fileReadMs
  if (studioUi) studioUi.studio.spin.stop()
  spinRoot.matrix.identity()
  spinRoot.matrixWorldNeedsUpdate = true
  disposeModel()
  model = next.group
  modelRoot.add(model)
  displayed = rec
  lastStats = { quality, readMs: msg.ms, buildMs: next.buildMs, firstViewMs: fileReadMs + completedAt - readStartedAt, wasmMB: msg.wasmMB, fileBytes: rec.bytes.byteLength, name: rec.name, source: rec.source, incomplete: rec.incomplete }
  parts = next.newParts
  rows = next.newRows
  labeledRows = next.newLabeledRows
  partRows = next.newPartRows
  bomMeshes = next.newBom
  allMaterials = next.newMaterials
  edgeMat = next.lineMat
  previewWithoutEdges = next.lightweight
  unitInfo = unit
  bomUnit = { ...unit }
  state.up = next.up
  $('up').value = state.up
  applyUp()
  boundsBox = next.nextBox
  updateBoundsNumbers()
  next.fileBounds.getSize(fileSize)
  bomDiag = diag
  tree.reset()
  if (next.restoredView) applyViewOptions(next.restoredView)
  state.edges = next.edgePreference
  installHelpers(next.decorations)
  const restoredCamera = next.restoredView && restoreViewCamera(next.restoredView)
  if (!restoredCamera && !next.keepCamera) resetView()
  firstFrame = false
  $('b-edges').setAttribute('aria-pressed', String(edgesEnabled()))
  updateClip()
  checkInfo = null
  buildStats()
  buildRowList()
  bomModelChanged()
  $('stats-sec').hidden = false
  $('sec-sec').hidden = false
  showBusy(false)
  hideStart()
  hideMsg()
  if (restoreFocus) canvas.focus({ preventScroll: true })
  if (toolsUi) toolsUi.modelChanged()
  refreshPartCard(true)
  invalidateExport()
  if (next.restoredView) {
    pendingView = null
    flash(t('keep_restored', { name: rec.name }))
  } else if (rec.source !== 'editor' && rec.source !== 'restore' && rec.name) {
    rememberFile(rec.name, rec.bytes.byteOffset === 0 && rec.bytes.byteLength === rec.bytes.buffer.byteLength ? rec.bytes.buffer : rec.bytes.slice().buffer)
  }
  if (pendingIgnored > 0) {
    flash(t('drop_more', { n: pendingIgnored }))
    pendingIgnored = 0
  } else if (next.lightweight && state.edges) flash(t('lightweight_edges'))
  else if (next.skipped) flash(t('edges_skipped', { n: next.skipped }))
  logState()
  requestRender()
}

// ---------- orientation, bounds, helpers ----------
function applyUp() {
  modelRoot.rotation.set(0, 0, 0)
  if (state.up === 'z') modelRoot.rotation.x = -Math.PI / 2
  modelRoot.updateMatrixWorld(true)
  $('up-hint').textContent = t(state.up === 'z' ? 'hint_z' : 'hint_y')
}

const fileSize = new THREE.Vector3()
function fitBounds() {
  if (studioUi) studioUi.studio.spin.stop() // bounds are measured with the model standing still
  modelRoot.updateMatrixWorld(true)
  boundsBox = new THREE.Box3()
  for (const p of parts) {
    p.obj.updateWorldMatrix(true, false)
    if (!p.obj.geometry.boundingBox) p.obj.geometry.computeBoundingBox()
    boundsBox.union(p.obj.geometry.boundingBox.clone().applyMatrix4(p.obj.matrixWorld))
  }
  updateBoundsNumbers()
  const inv = modelRoot.matrixWorld.clone().invert()
  const fb = new THREE.Box3()
  for (const p of parts) fb.union(p.obj.geometry.boundingBox.clone().applyMatrix4(inv.clone().multiply(p.obj.matrixWorld)))
  fb.getSize(fileSize)
}
function updateBoundsNumbers() {
  boundsBox.getSize(size)
  boundsBox.getCenter(center)
  diag = Math.max(size.length(), 1e-6)
}

let gridObj = null
let axesObj = null
let boxObj = null
let gridStep = 1
function clearHelpers() {
  for (const o of [gridObj, axesObj, boxObj]) {
    if (o) {
      helpers.remove(o)
      o.geometry?.dispose()
      o.material?.dispose()
    }
  }
  gridObj = axesObj = boxObj = null
}
function makeHelpers(bounds, own = (resource) => resource) {
  const dimensions = bounds.getSize(new THREE.Vector3())
  const middle = bounds.getCenter(new THREE.Vector3())
  const diagonal = Math.max(dimensions.length(), 1e-6)
  const horiz = Math.max(dimensions.x, dimensions.z, diagonal * 0.1)
  const step = niceStep(horiz * 1.5)
  const cells = Math.min(200, Math.max(4, Math.ceil((horiz * 1.6) / step / 2) * 2))
  const grid = new THREE.GridHelper(cells * step, cells, 0x888888, 0x888888)
  own(grid.geometry)
  own(grid.material)
  grid.position.set(middle.x, bounds.min.y, middle.z)
  grid.material.transparent = true
  grid.material.opacity = 0.35
  const axes = new THREE.AxesHelper(diagonal * 0.12)
  own(axes.geometry)
  own(axes.material)
  axes.material.depthTest = false
  axes.renderOrder = 10
  const box = new THREE.Box3Helper(bounds, 0xe0a030)
  own(box.geometry)
  own(box.material)
  return { grid, axes, box, step }
}
function buildHelpers() {
  installHelpers(makeHelpers(boundsBox))
}
function installHelpers(next) {
  clearHelpers()
  gridObj = next.grid
  axesObj = next.axes
  boxObj = next.box
  gridStep = next.step
  helpers.add(gridObj, axesObj, boxObj)
  applyHelperFlags()
  setCameraRange(diag)
  controls.maxDistance = camera.far * 0.8
  controls.minDistance = diag / 2000
  if (studioUi) studioUi.refresh() // floor level, lights and shadows follow the model
}
function setCameraRange(diagonal) {
  camera.near = Math.max(diagonal / 4000, 1e-6)
  camera.far = diagonal * 40
  camera.updateProjectionMatrix()
}

// ---------- edges ----------
// CAD edges (where two B-rep faces meet), made from the converter's face ranges the first time they are asked for.
let edgeMat = null
const edgeColor = () => (effectiveDark() ? 0xe6e9ef : 0x15181d)
const EDGES_MAX_TRIANGLES = 6_000_000 // above this a part gets no edges: the work and its memory would freeze the page
const geoSig = (geo) => {
  const pos = geo.getAttribute('position')
  return `${geo.uuid}:${pos.count}:${pos.version}:${geo.index ? geo.index.count : 0}`
}
// the face ranges are only good for the triangles they were made with
function rangesOf(p) {
  // good while the triangles are the ones they were made for (also again after "Back to the file")
  return p.rangesOrig && p.rangesSig === geoSig(p.obj.geometry) ? p.rangesOrig : null
}
function prepareEdges(targetParts, material, own) {
  const entries = []
  let skipped = 0
  for (const part of targetParts) {
    if (part.edgeObj !== undefined) continue
    const geo = part.obj.geometry
    const entry = { part, sig: geoSig(geo), previousSig: part.edgeSig, lines: null }
    entries.push(entry)
    if (!geo.index || geo.index.count / 3 > EDGES_MAX_TRIANGLES) {
      skipped++
      continue
    }
    const ranges = rangesOf(part)
    const seg = ranges?.length ? brepEdges(geo.getAttribute('position').array, geo.index.array, ranges) : angleEdges(geo)
    if (!seg.length) continue
    const g = new THREE.BufferGeometry()
    own(g)
    g.setAttribute('position', new THREE.BufferAttribute(seg, 3))
    entry.lines = new THREE.LineSegments(g, material)
    entry.lines.renderOrder = 1
  }
  return { entries, skipped }
}
function attachEdges(entries) {
  for (const { part, sig, lines } of entries) {
    if (lines) part.obj.add(lines)
    part.edgeObj = lines
    part.edgeSig = sig
  }
}
// Edges from the angle between triangles (30 degrees), for a part whose B-rep faces are no longer known.
function angleEdges(geo) {
  const e = new THREE.EdgesGeometry(geo, 30)
  try {
    return e.getAttribute('position').array
  } finally {
    e.dispose()
  }
}
function syncEdges() {
  for (const p of parts) if (p.edgeObj) p.edgeObj.visible = edgesEnabled()
  if (edgeMat) edgeMat.color.set(edgeColor())
  $('b-edges').setAttribute('aria-pressed', String(edgesEnabled()))
  applyMaterialFlags()
}
function applyEdges(preference = state.edges, suppressed = previewWithoutEdges) {
  const previous = { material: edgeMat, preference: state.edges, suppressed: previewWithoutEdges }
  const resources = []
  let entries = []
  let skipped = 0
  try {
    let material = edgeMat
    if (model && preference && !suppressed) {
      if (!material) {
        material = new THREE.LineBasicMaterial({ color: edgeColor() })
        resources.push(material)
      }
      const prepared = prepareEdges(parts, material, (g) => resources.push(g))
      entries = prepared.entries
      skipped = prepared.skipped
      attachEdges(entries)
    }
    edgeMat = material
    state.edges = preference
    previewWithoutEdges = suppressed
    syncEdges()
  } catch (e) {
    for (const { part, previousSig, lines } of entries) {
      if (lines) part.obj.remove(lines)
      part.edgeObj = undefined
      part.edgeSig = previousSig
    }
    for (const resource of resources) resource.dispose()
    edgeMat = previous.material
    state.edges = previous.preference
    previewWithoutEdges = previous.suppressed
    syncEdges()
    flash(t('edges_failed', { why: String(e?.message || e).slice(0, 300) }))
    return false
  }
  if (skipped) flash(t('edges_skipped', { n: skipped }))
  return true
}
// After a tool: edges of a part whose shape was not touched (a move, a scale, a unit: the lines are children of the part and follow) stay;
// edges of a part whose triangles were replaced are made again, from the angle between triangles because its faces are not known any more.
function refreshEdges() {
  let changed = 0
  for (const p of parts) {
    if (p.edgeObj === undefined) continue
    if (p.edgeSig === geoSig(p.obj.geometry)) continue
    if (p.edgeObj) {
      p.obj.remove(p.edgeObj)
      p.edgeObj.geometry.dispose()
    }
    p.edgeObj = undefined
    changed++
  }
  if (changed && edgesEnabled()) {
    if (applyEdges()) flash(t('edges_changed'))
  } else if (changed) applyEdges()
}

function applyHelperFlags() {
  if (gridObj) gridObj.visible = state.grid
  if (axesObj) axesObj.visible = state.axes
  if (boxObj) boxObj.visible = state.box
  // a background the person chose with the button (light, dark) stands before the studio look's; "like Orca" leaves it to the look
  bgModel.apply()
  if (gridObj) gridObj.material.color.set(effectiveDark() ? 0x6b7078 : 0x8b9098)
  if (edgeMat) edgeMat.color.set(edgeColor())
  $('b-grid').setAttribute('aria-pressed', String(state.grid))
  $('b-axes').setAttribute('aria-pressed', String(state.axes))
  $('b-box').setAttribute('aria-pressed', String(state.box))
}

/** "Default" in the Appearance menu: the looks and helpers go back to the standard values (not the view, not the studio, not the section). */
function resetAppearance() {
  if (!model) return
  const d = defaultState()
  state.tex = d.tex
  state.tint = d.tint
  $('l-color').setAttribute('aria-pressed', 'false')
  applyView({ grid: d.grid, axes: d.axes, box: d.box, over: d.over, back: d.back, shading: d.shading, opacity: d.opacity, edges: d.edges })
  applyTint()
  applyMaterialFlags()
  if (chrome) chrome.syncLook()
}

function resetView() {
  applyPreset('iso') // the start view: everything, seen from the corner
}

// ---------- details ----------
let checkInfo = null // watertight, volume and surface from the mesh check (looked up in the background after a load, or by "Check mesh")
function checkRows() {
  if (!checkInfo) return []
  const u = unitInfo.short
  const rows = [[t('row_watertight'), checkInfo.watertight ? t('yes') : t('no')]]
  if (checkInfo.watertight && checkInfo.volume != null) rows.push([t('row_volume'), F.vol(checkInfo.volume, u)])
  if (checkInfo.area) rows.push([t('row_area'), F.area(checkInfo.area, u)])
  if (checkInfo.inverted) rows.push([t('row_normals'), t('val_inward')])
  return rows
}
/** Where a row of the Info card comes from: the file says it, the viewer's own setting, or it is worked out from the mesh (the default). */
function statSource(label) {
  const FILE = [t('s_name'), t('s_parts'), t('s_faces'), t('s_size')] // what the file itself says
  const DERIVED = [t('s_extent'), t('s_triangles'), t('s_height'), t('s_grid'), t('row_watertight'), t('row_volume'), t('row_area'), t('row_normals'), t('s_read'), t('s_memory')] // worked out from the mesh or measured while loading
  const UI = [t('s_unit'), t('s_quality')] // a setting or a name of the viewer, no quantity of the file
  if (FILE.includes(label)) return 'file'
  if (DERIVED.includes(label)) return 'derived'
  if (UI.includes(label)) return 'ui'
  console.error(`info card: no origin declared for the row "${label}"`) // a new row must be added to one of the three lists; there is no default
  return 'ui'
}
/** The card Files (one row): what the file says (name, format, size, the unit when it names one) and the mesh quality, a setting of the viewer. */
function updateFilesCard() {
  if (!chrome) return
  if (!model || !lastStats) return chrome.files.update(null)
  const format = (extOf(lastStats.name || '') || 'step').toUpperCase()
  chrome.files.update({
    name: lastStats.name || format,
    nameSrc: lastStats.name ? 'file' : 'ui',
    format,
    size: F.mb(lastStats.fileBytes),
    unit: unitInfo.short,
    unitSrc: unitFromFile(unitInfo.mode) ? 'file' : 'assumed',
    quality: t('q_' + lastStats.quality)
  })
}
function buildStats() {
  const { tris, faces } = summarizeParts(parts)
  const u = unitInfo.short
  const unitName = t('u_' + unitInfo.linearUnit)
  const unitLabel =
    unitInfo.mode === 'file'
      ? t('unit_file', { name: unitName })
      : unitInfo.mode === 'tool'
        ? unitInfo.toolLabel
      : unitInfo.mode === 'converted'
        ? t('unit_converted', { name: unitName, orig: t('u_' + unitInfo.fileUnit) })
        : t('unit_default', { name: unitName })
  const rowsOut = [
    ...(lastStats.name ? [[t('s_name'), lastStats.name]] : []),
    [t('s_extent'), `${F.len(fileSize.x)} × ${F.len(fileSize.y)} × ${F.len(fileSize.z)} ${u}`],
    [t('s_parts'), F.int(parts.length)],
    [t('s_faces'), F.int(faces)],
    [t('s_triangles'), F.int(tris)],
    [t('s_height'), `${F.len(boundsBox.min.y)} … ${F.len(boundsBox.max.y)} ${u}`],
    ...checkRows(),
    [t('s_grid'), `${F.len(gridStep)} ${u}`],
    [t('s_unit'), unitLabel], // one level down: the unit is set in the Info tab's own row
    [t('s_quality'), t('q_' + lastStats.quality)],
    [t('s_size'), F.mb(lastStats.fileBytes)],
    [t('s_read'), F.dur(lastStats.readMs)]
  ]
  if (lastStats.wasmMB) rowsOut.push([t('s_memory'), `${F.int(lastStats.wasmMB)} MB`])
  const dl = $('stats')
  dl.replaceChildren()
  $('stats-more').replaceChildren()
  const advanced = new Set([t('s_read'), t('s_memory'), t('s_height'), t('s_unit')]) // read time, converter memory, height range, the unit's name (the unit itself is set in its own row): one level down
  extentText = rowsOut.find((r) => r[0] === t('s_extent'))[1]
  if (chrome) chrome.dims.update({ x: F.len(fileSize.x), y: F.len(fileSize.y), z: F.len(fileSize.z), unit: u, unitSrc: unitFromFile(unitInfo.mode) ? 'file' : 'assumed' }) // the size is the row X, Y, Z at the top of the card, not a line of the list
  for (const [k, v] of rowsOut) {
    if (k === t('s_extent')) continue
    const dt = document.createElement('dt')
    dt.textContent = k
    const dd = document.createElement('dd')
    dd.textContent = v
    dd.title = v // the full value for anything the panel has to cut
    dd.dataset.src = statSource(k) // where the number comes from (cards.js): the Info card is part of the honesty check
    if (k === t('s_name')) dd.className = 'ell' // a file name stays on one line with an ellipsis
    ;(advanced.has(k) ? $('stats-more') : dl).append(dt, dd)
  }
  $('stats-adv').hidden = $('stats-more').children.length === 0
  const warn = []
  if (tris > WARN_TRIS) warn.push(t('warn_big_mesh', { n: F.int(tris) }))
  if (lastStats && lastStats.incomplete) warn.push(t('step_incomplete_warn'))
  const w = $('warn')
  w.hidden = warn.length === 0
  w.replaceChildren(...warn.map((text) => Object.assign(document.createElement('div'), { textContent: text })))
  setHasModel(true)
  updateFilesCard()
  if (chrome) chrome.view.setModel({ tris, points: 0, parts: parts.length, partsSrc: 'file', unit: unitInfo.short, unitSrc: unitFromFile(unitInfo.mode) ? 'file' : 'assumed' })
}

// ---------- material flags ----------
function syncMeshOver() {
  setMeshOverlay(state, clipPlane3)
  $('b-over').setAttribute('aria-pressed', String(state.over))
  requestRender()
}
function setMeshOverlay(options, plane) {
  meshOver.setClip(options.clip.axis ? [plane] : null)
  meshOver.setSuppressed(options.wire)
  meshOver.setOpacity(options.opacity)
  meshOver.set(options.over)
}
function setSceneMaterialFlags(materials, lineMaterial, state, plane, cadEdges) {
  const clipping = state.clip.axis ? [plane] : null
  for (const m of materials) {
    m.wireframe = state.wire
    const side = m.userData.keepSide ? m.side : state.back ? THREE.DoubleSide : THREE.FrontSide
    if (m.side !== side) {
      m.side = side
      m.needsUpdate = true // only a changed side needs a new shader; sliders must stay cheap
    }
    const x = m === shading.xray // the X-ray material is see-through by itself
    m.transparent = x || state.opacity < 1
    m.opacity = x ? 0.28 * state.opacity : state.opacity
    m.depthWrite = x ? false : state.opacity >= 1
    m.clippingPlanes = clipping
    // with the edges on, the surfaces sit a little behind them, so the lines are not eaten by the faces they lie on
    m.polygonOffset = cadEdges || state.over
    m.polygonOffsetFactor = 1
    m.polygonOffsetUnits = 1
  }
  if (lineMaterial) lineMaterial.clippingPlanes = clipping
}
function applyMaterialFlags() {
  setSceneMaterialFlags(allMaterials, edgeMat, state, clipPlane3, edgesEnabled())
  syncMeshOver()
  $('b-wire').setAttribute('aria-pressed', String(state.wire))
  const wireLabel = t(state.wire ? 'mesh' : 'surface') // one button: its label is the state, its tooltip names what a click does
  if ($('b-wire').textContent !== wireLabel) {
    $('b-wire').textContent = wireLabel
    shell.layout() // the label changed length (not on every slider tick)
  }
  $('b-wire').title = t(state.wire ? 'tip_surface_on' : 'tip_mesh_on')
  $('b-back').setAttribute('aria-pressed', String(state.back))
  updateControls()
  requestRender()
}
/** Which control works, from the one table in controls-core.js. */
function updateControls() {
  const c = controlsState({ kind: model ? 'mesh' : 'none', partCount: parts.length, step: true, shading: state.shading, selection: selRows.size })
  if (chrome) chrome.setFileKind(model ? 'mesh' : 'none')
  if (chrome) chrome.update(c, { hasModel: !!model, kind: model ? 'mesh' : 'none', studioActive: !!(studioUi && studioUi.isActive()), selectedName: labeledRows[selectedRow]?.name ?? null })
  refreshSelectionActions()
  syncMeasureBar()
  const tint = $('l-color')
  tint.disabled = !c.tint.enabled && c.tint.visible
  tint.title = c.tint.reason ? t(c.tint.reason) : t('tip_color_by_part')
}

// ---------- parts list ----------
function materialFor(p, i, { shading: shade, tint } = state, register = (m) => allMaterials.add(m)) {
  const sh = shading.forPart(shade, p, register)
  if (sh) return sh
  if (!tint) return p.orig
  if (!p.tint) {
    p.tint = p.orig.clone()
    register(p.tint)
    p.tint.vertexColors = false
    p.tint.color.setHSL(partHue(i), 0.62, 0.55, THREE.SRGBColorSpace)
  }
  return p.tint
}

function applyMaterials() {
  parts.forEach((p, i) => {
    p.obj.material = materialFor(p, i)
  })
  applyMaterialFlags()
  buildRowList()
}
function applyTint() {
  applyMaterials()
}

function rowSwatch(r) {
  const p = parts[r.meshes[0]]
  const c = state.tint && p.tint ? p.tint.color : p.base
  return '#' + c.getHexString(THREE.SRGBColorSpace)
}

// the part tree (part-tree-ui.js, the same in both viewers): rows with a tick, a fold button, filter and arrow keys; the selection stays in `selRows` below
const tree = createPartTree({
  t,
  fmt: F.int,
  host: $('parts'),
  filter: $('filter'),
  count: $('part-count'),
  note: () => $('parts-note'),
  getRows: () => labeledRows,
  getPart: (k) => treeView(parts[k]),
  swatch: rowSwatch,
  searchText: (r) => r.name,
  nameSrc: (r) => r.src || 'file',
  selected: () => new Set(selectedIndices()),
  onVisible: (i, on) => {
    setVisible(rows[i].meshes, on)
    if (smallFilter) smallFilter.paint() // a tick can show a part the size filter hid: the note counts again
    requestRender() // the view draws only on request
  },
  onSelect: (i, mode) => selectRow(i, false, mode),
  onIsolate: (i) => {
    selectRow(i, false, 'ensure')
    isolateSelected(false)
  },
  isMulti: () => multiSelect
})

// The shared tree rebuilds its rows after a filter change. Format the STEP-only labels on each rebuild.
const treeHost = $('parts')
new MutationObserver(() => {
  const filtering = $('filter').value.trim() !== ''
  for (const item of treeHost.children) {
    const i = Number(item.dataset.i)
    const row = labeledRows[i]
    if (!row) continue
    const parent = filtering ? labeledRows[ancestors(labeledRows, i)[0]] : null
    if (!row.occurrence && !parent) continue
    const name = item.querySelector('.nm')
    if (!name) continue
    const label = document.createElement('span')
    label.className = 'step-part-label'
    const base = document.createElement('span')
    base.className = 'step-part-name'
    base.textContent = rows[i].name
    label.append(base)
    if (row.occurrence) {
      const number = document.createElement('span')
      number.className = 'step-part-number'
      number.textContent = ` (${row.occurrence})`
      label.append(number)
    }
    name.replaceChildren(label)
    if (parent) {
      label.id = `${name.id}-label`
      const context = document.createElement('span')
      context.id = `${name.id}-parent`
      context.className = 'step-part-context'
      context.textContent = parent.name
      context.dataset.src = parent.src
      name.append(context)
      item.setAttribute('aria-labelledby', `${label.id} ${context.id}`)
      const checkbox = item.querySelector('input[type="checkbox"]')
      checkbox?.setAttribute('aria-label', t('visible_label', { name: `${row.name} ${parent.name}` }))
    }
  }
}).observe(treeHost, { childList: true })

// ---- the parts table and the small-parts filter (G-S1; part-bom-ui.js, the same in both viewers) ----
let bomLines = null // buildBom with the part indices of every line, made once per model; `ext` is worked out in idle slices
let extGen = 0
let bomUi = null
let smallFilter = null
function bomLinesNow() {
  if (!bomLines) bomLines = buildBom(rows, bomMeshes, false, true).map((l) => ({ ...l, ext: undefined }))
  return bomLines
}
const bomOpen = () => !!$('bom-card') && $('bom-card').open
function startExtents() { // the size of every line, a few milliseconds at a time (G-S1 spike, Node: 83 ms for 262 synthetic parts of about 1,900 triangles; real parts estimated)
  const gen = ++extGen
  let mesh = 0
  let at = 0
  const slice = () => {
    if (gen !== extGen) return
    const t0 = performance.now()
    // Let the first frame draw before grouping by the mesh signatures.
    while (mesh < bomMeshes.length && performance.now() - t0 < 8) void bomMeshes[mesh++].sig
    if (mesh < bomMeshes.length) return void setTimeout(slice, 0)
    const lines = bomLinesNow()
    while (at < lines.length && performance.now() - t0 < 8) {
      const l = lines[at++]
      l.ext = bomMeshes[l.meshes[0]].ext || null
    }
    if (at < lines.length) return void setTimeout(slice, 0)
    if (smallFilter) smallFilter.refresh()
    if (bomUi && bomOpen()) bomUi.render()
  }
  requestAnimationFrame(() => setTimeout(slice, 0))
}
function bomModelChanged() {
  bomLines = null
  if (!bomUi) return
  bomUi.reset()
  smallFilter.reset()
  if (!parts.length) return
  startExtents()
  // An open table must not show rows of the previous model while the sizes load.
  $('bom-card').open = false
}
// A click in the table: select every part of the line(s). The selection stays row based (selRows), so a line becomes the rows of its parts.
function selectFromTable(list, mode) {
  const target = [...new Set(list.map((k) => partRows[k]).filter((i) => i !== undefined))]
  if (!target.length) return
  if (mode === 'toggle') {
    const all = target.every((i) => selRows.has(i))
    for (const i of target) {
      if (all) selRows.delete(i)
      else selRows.add(i)
    }
  } else {
    selRows.clear()
    for (const i of target) selRows.add(i)
  }
  selectedRow = selRows.size ? [...selRows][selRows.size - 1] : -1
  syncSelection(true)
}
function initBomUi() {
  if (!$('bom-host') || !$('small-host')) return
  const sizeText = (l) => (l.ext ? `${F.len(l.ext[0])} ${bomUnit.short}${unitFromFile(bomUnit.mode) ? '' : '*'}` : '')
  bomUi = createBomTable({ t, fmt: F.int, host: $('bom-host'), getLines: () => (model ? bomLinesNow() : []), sizeText, selected: () => new Set(selectedIndices()), onSelect: selectFromTable })
  smallFilter = createSmallFilter({
    t,
    fmt: F.dec,
    host: $('small-host'),
    sizes: () => (model ? sizesFromLines(bomLinesNow(), parts.length) : []),
    diagonal: () => bomDiag,
    limitText: (v) => `${F.len(v)} ${bomUnit?.short || ''}`,
    hiddenNow: () => parts.reduce((a, p) => a + (p.sizeHidden ? 1 : 0), 0),
    apply: (hidden) => {
      parts.forEach((p, k) => {
        p.sizeHidden = hidden.has(k)
        p.obj.visible = shownPart(p)
      })
      tree.updateVisibility()
      requestRender()
    }
  })
  $('bom-card').addEventListener('toggle', () => {
    if (bomOpen() && model) bomUi.render()
  })
}

function buildRowList() {
  updateControls()
  $('part-sec').hidden = parts.length < 2
  const partsOpt = $('measure-mode').querySelector('option[value="parts"]')
  partsOpt.hidden = parts.length < 2
  if (parts.length < 2 && state.measureMode === 'parts') {
    state.measureMode = 'distance'
    $('measure-mode').value = 'distance'
  }
  if (parts.length < 2) return
  tree.render()
}

// What the person sees: their own tick AND not hidden by the size filter (`sizeHidden` is separate, so the export keeps what `visible` says).
const shownPart = (p) => p.visible && !p.sizeHidden
// The tree draws the effective state (a part hidden by size is dimmed and unticked like any hidden part).
function treeView(p) {
  return (p._tv ??= { get visible() { return shownPart(p) }, get tris() { return p.tris }, get verts() { return p.verts }, get kind() { return p.kind } })
}
function setVisible(indices, v, notify = true) {
  for (const i of indices) {
    parts[i].visible = v
    if (v) parts[i].sizeHidden = false // an explicit "show" wins over the size filter
    parts[i].obj.visible = shownPart(parts[i])
  }
  if (notify) invalidateExport()
}
function setAllVisible(fn) {
  parts.forEach((p, i) => setVisible([i], fn(p, i), false))
  if (smallFilter) smallFilter.paint()
  invalidateExport() // once, not per part
  tree.updateVisibility()
  requestRender()
}

function showAllParts() {
  if (smallFilter) smallFilter.reset() // "show all" also switches the size filter off
  setAllVisible(() => true)
}
$('l-all').onclick = showAllParts
$('l-none').onclick = () => setAllVisible(() => false)
$('l-inv').onclick = () => setAllVisible((p) => !p.visible)
$('l-color').onclick = () => {
  state.tint = !state.tint
  $('l-color').setAttribute('aria-pressed', String(state.tint))
  applyTint()
}

/**
 * Select rows of the tree. mode 'replace': this row only (the same row again clears); 'toggle': add it or take it out (Ctrl or Cmd click);
 * 'range': from the main row to this one (Shift click in the list). i = -1 clears. A node selects all the meshes below it.
 */
function selectRow(i, scroll, mode = 'replace') {
  if (i < 0 || !rows[i]) {
    selRows.clear()
    selectedRow = -1
  } else if (mode === 'toggle') {
    if (selRows.has(i)) {
      selRows.delete(i)
      if (selectedRow === i) selectedRow = selRows.size ? [...selRows][selRows.size - 1] : -1
    } else {
      selRows.add(i)
      selectedRow = i
    }
  } else if (mode === 'range' && selectedRow >= 0) {
    for (let k = Math.min(selectedRow, i); k <= Math.max(selectedRow, i); k++) selRows.add(k)
  } else if (mode === 'replace' && selRows.size === 1 && selRows.has(i) && !scroll) {
    selRows.clear() // the only selected row again: gone
    selectedRow = -1
  } else {
    selRows.clear()
    selRows.add(i)
    selectedRow = i
  }
  syncSelection(scroll)
}
/** The mesh indices (into `parts`) of everything selected. */
function selectedIndices() {
  const set = new Set()
  for (const r of selRows) if (rows[r]) for (const k of rows[r].meshes) set.add(k)
  return [...set].sort((a, b) => a - b)
}
function partCardRow(indices) {
  if (selRows.size === 1) return labeledRows[selectedRow]
  if (indices.length === 1) return labeledRows[partRows[indices[0]]]
}

function refreshPartCard(invalidate = false) {
  if (!partCard) return
  if (invalidate) partCard.invalidate()
  else partCard.update()
  if (partCard.el.hidden) return
  const name = partCard.el.querySelector('.pc-name')
  const row = partCardRow(selectedIndices())
  // The shared card receives text. Carry the tree's source through to the rendered name.
  if (name && row?.src) name.dataset.src = row.src
}

function selectionBox3() {
  const b = new THREE.Box3()
  for (const k of selectedIndices()) {
    const p = parts[k]
    p.obj.updateWorldMatrix(true, false)
    if (!p.obj.geometry.boundingBox) p.obj.geometry.computeBoundingBox()
    b.union(p.obj.geometry.boundingBox.clone().applyMatrix4(p.obj.matrixWorld))
  }
  return b
}
function syncSelection(scroll) {
  for (const r of [...selRows]) if (!rows[r]) selRows.delete(r)
  if (selectedRow >= 0 && !selRows.has(selectedRow)) selectedRow = selRows.size ? [...selRows][selRows.size - 1] : -1
  selFrame.set(selRows.size ? selectionBox3() : null) // a dashed box in the viewer accent around everything selected
  tree.updateSelection()
  if (bomUi) bomUi.updateSelection()
  if (scroll && selectedRow >= 0) tree.reveal(selectedRow) // a row inside a folded group is shown by unfolding the groups above it
  refreshPartCard()
  updateControls() // the info tab names the selection
  requestRender()
}
// F: fit the view to the selection, or to everything; I: show only the selected parts (Shift+I: all again)
function fitView() {
  if (!model) return
  if (!selRows.size) return resetView()
  modelRoot.updateMatrixWorld(true)
  const box = selectionBox3()
  const c = box.getCenter(new THREE.Vector3())
  const d = Math.max(box.getSize(new THREE.Vector3()).length(), diag * 0.02) * 1.3
  const dir = camera.position.clone().sub(controls.target).normalize()
  controls.target.copy(c)
  camera.position.copy(c).addScaledVector(dir, d)
  controls.update()
  requestRender()
}
function isolateSelected(all) {
  if (!parts.length) return
  if (all) return showAllParts()
  if (!selRows.size) return
  const keep = new Set(selectedIndices())
  setAllVisible((_, i) => keep.has(i))
}

function refreshSelectionActions() {
  const row = labeledRows[selectedRow]
  $('b-isolate-selection').disabled = !row
  $('b-focus-view').disabled = !row
  $('selection-path').hidden = !row
  $('selection-path').textContent = row
    ? t('selection_path', { path: [...ancestors(labeledRows, selectedRow).reverse(), selectedRow].map((i) => labeledRows[i].name).join(' › ') })
    : ''
}

function focusSelectedTreeRow() {
  shell.setPanelOpen(true, false)
  chrome.selectTabOf('parts')
  if (selectedRow < 0) {
    $('parts').querySelector('.part[tabindex="0"]')?.focus()
    return
  }
  tree.reveal(selectedRow)
  if (!$('parts').querySelector(`[data-i="${selectedRow}"]`) && $('filter').value) {
    $('filter').value = ''
    tree.render()
    tree.reveal(selectedRow)
  }
  tree.focusRow(selectedRow)
}
canvas.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || parts.length < 2) return
  e.preventDefault()
  focusSelectedTreeRow()
})

// A click in the view picks the most specific list row that contains the mesh under the cursor.
const ray = new THREE.Raycaster()
// A ray ignores clipping planes: skip hits on the cut-away side so measuring and picking only see what is drawn.
function pickHit(objs) {
  const hits = ray.intersectObjects(objs, false)
  return state.clip.axis ? hits.find((h) => clipPlane3.distanceToPoint(h.point) >= 0) : hits[0]
}
let down = null
canvas.addEventListener('pointerdown', (e) => {
  down = { x: e.clientX, y: e.clientY, t: performance.now() }
})
canvas.addEventListener('pointerup', (e) => {
  if (!down || !model) return
  const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y)
  const quick = performance.now() - down.t < 500
  down = null
  if (moved > 4 || !quick || e.button !== 0) return
  if (!state.measure && parts.length < 2) return
  const r = canvas.getBoundingClientRect()
  ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -(((e.clientY - r.top) / r.height) * 2 - 1)), camera)
  const hit = pickHit(parts.filter((p) => shownPart(p)).map((p) => p.obj))
  if (state.measure) {
    if (hit) measure.add(hit)
    return
  }
  if (!hit) return multiSelect ? undefined : selectRow(-1, false) // a click on nothing does not clear while choosing several
  const k = parts.findIndex((p) => p.obj === hit.object)
  selectRow(partRows[k] ?? -1, true, e.metaKey || e.ctrlKey || e.shiftKey || multiSelect ? 'toggle' : 'replace')
})

// ---------- section plane ----------
function updateClip() {
  const c = state.clip
  $('sec-pos').disabled = !c.axis
  $('sec-flip').disabled = !c.axis
  if (model) setClipPlane(clipPlane3, state, boundsBox)
  applyMaterialFlags()
}
function setClipPlane(plane, { clip, up }, bounds) {
  if (!clip.axis) return
  const m = fileAxisToView(clip.axis, up)
  const tt = m.sign < 0 ? 1 - clip.t : clip.t
  const pl = clipPlane(m.axis, tt, bounds.min.toArray(), bounds.max.toArray(), m.sign < 0 ? !clip.flip : clip.flip)
  plane.normal.fromArray(pl.normal)
  plane.constant = pl.constant
}
$('sec-axis').onchange = (e) => {
  state.clip.axis = e.target.value
  updateClip()
}
$('sec-pos').oninput = (e) => {
  state.clip.t = Number(e.target.value) / 100
  updateClip()
}
$('sec-flip').onchange = (e) => {
  state.clip.flip = e.target.checked
  updateClip()
}

// ---------- appearance ----------
$('shading').onchange = (e) => {
  state.shading = e.target.value
  applyMaterials()
  updateControls()
  scheduleViewSave()
}
$('opacity').oninput = (e) => {
  state.opacity = Number(e.target.value) / 100
  $('opacity-out').textContent = e.target.value
  applyMaterialFlags()
}

// ---------- measuring ----------
// The tool itself (markers, lines, the modes) is shared/measure-three.js; here: where its text goes and what clears it.
state.measureMode = 'distance'
function showMeasureText(lines, isHint = true) {
  const out = $('measure-out')
  out.hidden = false
  out.className = isHint && lines.length <= 2 ? 'chip hint' : 'chip'
  out.replaceChildren(...lines.map((text) => Object.assign(document.createElement('div'), { textContent: text })))
}
let measureTab = null
const measure = createMeasure({
  t,
  locale,
  modelRoot,
  camera,
  canvas,
  stage: $('stage'),
  onChange: () => {
    if (measureTab) measureTab.render()
    syncMeasureBar()
  },
  getDiag: () => diag,
  unitShort: () => unitInfo.short,
  fmtLen: F.len,
  // the CAD edges of the part that was hit (where two B-rep faces meet), made without showing them
  edgeSegments: (obj) => {
    const p = parts.find((q) => q.obj === obj)
    if (!p) return null
    if (p.edgeObj) return p.edgeObj.geometry.getAttribute('position').array
    const geo = obj.geometry
    if (p.measureEdges === undefined || p.measureSig !== geoSig(geo)) {
      p.measureSig = geoSig(geo)
      try {
        p.measureEdges = rangesOf(p) && rangesOf(p).length && geo.index && geo.index.count / 3 <= EDGES_MAX_TRIANGLES ? brepEdges(geo.getAttribute('position').array, geo.index.array, rangesOf(p)) : null
      } catch {
        p.measureEdges = null
      }
    }
    return p.measureEdges
  },
  showText: showMeasureText,
  // mode "parts": the middle of a part's box, and the smallest distance between two parts (a worker)
  partCentre: (o) => {
    const b = new THREE.Box3().setFromObject(o)
    return b.getCenter(new THREE.Vector3())
  },
  partsDistance: (a, b) => {
    const pa = parts.find((p) => p.obj === a)
    const pb = parts.find((p) => p.obj === b)
    return pa && pb ? S.partDistance(toolsAdapter, pa, pb) : Promise.resolve(null)
  },
  hide: () => {
    $('measure-out').hidden = true
  },
  requestRender: () => renderer && requestRender(),
  getMode: () => state.measureMode,
  isOn: () => state.measure
})
// Explode (Parts tab): the parts are pulled apart in the view only
const explode = createExplode({
  slider: $('explode'),
  modelRoot,
  getModel: () => model,
  getParts: () => parts,
  onMoved: (f) => {
    // the measurements were taken on the parts where they were: while the parts are pulled apart they are hidden, not wrong
    if (f > 0) measure.cancelDraft()
    measure.setSuspended(f > 0)
    if (f > 0) overlapCard?.clearMark()
    if (selRows.size) selFrame.set(selectionBox3()) // the frame follows the moved parts
    refreshPartCard(true) // the card is drawn again; its numbers stay those of the assembly
    if (studioUi) studioUi.studio.dirty() // the shadow is drawn again
    requestRender()
  }
})
/** The unfinished measurement is dropped; the finished ones stay (they are in the Measure tab). */
function clearMeasure() {
  measure.cancelDraft()
}
/** A chain with two or more points is kept as it is when measuring ends or the way to measure changes; anything else unfinished is dropped. */
function endDraft() {
  const d = measure.draft()
  if (d && d.kind === 'chain' && d.count >= 2) measure.finishChain(false)
  else clearMeasure()
}
function syncMeasureBar() {
  const d = measure.draft()
  if (chrome) chrome.measureBar.sync({ on: state.measure, mode: state.measureMode, partsOk: parts.length >= 2, chainCount: d && d.kind === 'chain' ? d.count : 0 })
}
function setMeasure(on) {
  if (!on) endDraft()
  state.measure = on
  syncMeasureBar()
  $('b-measure').setAttribute('aria-pressed', String(on))
  canvas.style.cursor = on ? 'crosshair' : ''
  clearMeasure()
}
$('b-measure').onclick = () => setMeasure(!state.measure)
$('measure-mode').onchange = (e) => {
  if (state.measure) endDraft()
  state.measureMode = e.target.value
  if (state.measure) clearMeasure()
  else setMeasure(true) // choosing a way to measure starts measuring
  syncMeasureBar()
}

// ---------- export a copy ----------
// The section of the side panel is shared with the model viewer (shared/export-ui.js, set up below); this file says how this viewer's
// parts become files. The original STEP file is never touched.
function flash(text) {
  setMsg(text)
  setTimeout(() => {
    if (model && document.documentElement.dataset.state === 'ok' && $('msg-text').textContent === text) hideMsg()
  }, 3500)
}
async function saveBytes(name, mime, bytes) {
  const data = bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength ? bytes.buffer : bytes.slice().buffer
  return orca.host.call('files.saveAs', { suggestedName: name, mimeType: mime, data })
}
let exportUi = null
let toolsUi = null
const invalidateExport = () => {
  if (exportUi) exportUi.invalidate()
  if (studioUi) studioUi.studio.dirty() // parts shown or hidden: the shadow is drawn again
}
function exportCounts(only) {
  let tris = 0
  let verts = 0
  for (const p of parts) {
    if (only && !p.visible) continue
    tris += p.tris
    verts += p.verts
  }
  return { tris, verts, points: 0, textured: 0, pointParts: 0 }
}
async function buildMeshCopy(fmt, { only, target, scale = 1 }) {
  const { parts: ps } = collectExportParts(parts, modelRoot, { visibleOnly: only, fileUp: state.up, target, withNormals: fmt === 'glb', scale })
  if (!ps.some((p) => triangleCount(p) > 0)) throw new Error('none')
  if (fmt === 'glb') return writeGLB(ps)
  if (fmt === 'stl') return writeSTL(ps)
  if (fmt === 'obj') return writeOBJ(ps)
  if (fmt === 'ply') return writePLY(ps)
  return write3MF(ps, { unit: unitInfo.short })
}
// "GLB, compressed": the plain GLB is written from the parts' arrays and compressed in a worker.
async function buildCompressedCopy({ only, target, scale = 1, opts, onProgress, setCancel, isCancelled }) {
  const { parts: ps } = collectExportParts(parts, modelRoot, { visibleOnly: only, fileUp: state.up, target, withNormals: true, scale })
  const transfer = []
  for (const p of ps) for (const k of ['positions', 'indices', 'normals', 'colors']) if (p[k]) transfer.push(p[k].buffer)
  if (isCancelled()) throw new Error('cancelled')
  const task = runTask('compress', { parts: ps, opts }, { transfer, onProgress })
  setCancel(() => task.cancel())
  return task.promise
}
// "Copy details": the rows of the Details section as text.
$('b-copy-details').onclick = () => {
  const rows = [...document.querySelectorAll('#stats dt')].map((dt) => [dt.textContent, dt.nextElementSibling ? dt.nextElementSibling.textContent : ''])
  if (extentText) rows.splice(rows.findIndex((r) => r[0] === t('s_name')) + 1, 0, [t('s_extent'), extentText]) // after the name (as the list was), the card shows the three numbers on top
  flash(copyText(detailsText(`${PLUGIN_NAME} ${t('stats')}`, rows)) ? t('copied') : t('copy_failed'))
}
// "Save parts list (CSV)": assembly path, part name and quantity, equal parts counted together (see buildBom in lib.js). Orca's Save dialog asks where.
{ // the choice of extra columns: none (the old file), size and volume, or size, volume and mass with a guide density (nothing is assumed unless you pick it)
  const sel = $('b-bom-extra')
  sel.dataset.src = 'estimate' // the guide densities in the entries are estimates (honesty rule R1), like the density list of the part card;
  sel.dataset.pick = '1' // the choice itself is not an estimate, the mass in the saved file is (R2)
  const add = (value, text) => { const o = document.createElement('option'); o.value = value; o.textContent = text; sel.append(o) }
  add('', t('bom_x_none'))
  add('size', t('bom_x_size'))
  for (const d of DENSITIES) add(d.k, `${t('bom_x_mass')}${t('pc_dens_' + d.k)} (${d.v} g/cm³)`)
}
$('b-bom-csv').onclick = async () => {
  if (!model) return
  try {
    const choice = $('b-bom-extra').value // '' = the three columns of before, 'size' = + size and volume, else a density key = + mass
    const header = [t('bom_col_path'), t('bom_col_name'), t('bom_col_count')]
    let lines = buildBom(rows, bomMeshes, choice !== '')
    if (choice !== '') {
      const labels = { length: t('bom_col_length'), width: t('bom_col_width'), height: t('bom_col_height'), volume: t('bom_col_volume'), mass: t('bom_col_mass'), approx: t('bom_col_approx'), assumed: t('bom_col_assumed') }
      const x = bomExtraColumns(lines, labels, { unit: bomUnit.short, mode: bomUnit.mode, density: choice === 'size' ? null : densityOf(choice), comma: locale === 'de' })
      header.push(...x.header)
      lines = x.lines
    }
    const text = bomCsv(lines, header, csvSeparator(locale))
    const r = await saveBytes(bomFileName(lastStats && lastStats.name), 'text/csv', csvBytes(text))
    if (r && r.status === 'saved') flash(t('bom_saved', { n: lines.length }))
  } catch {
    flash(t('bom_failed'))
  }
}
// The quick path: the current view as a PNG, as it is shown (with the background), saved straight away.
$('b-shot').onclick = async () => {
  if (!model || contextUnavailable()) return
  try {
    const r = await renderPng({ renderer, scene, camera, canvas: renderer.domElement, helpers, size: 0, transparent: false, overlay: measure })
    await saveBytes(suggestName(lastStats && lastStats.name, 'png'), 'image/png', r.bytes)
  } catch {
    flash(t('save_failed'))
  }
}

// ---------- preset views ----------
function applyPreset(name) {
  if (!model) return
  // every view fits the whole model (distance from the size, target in the middle), so it works from wherever the camera is
  const d = fitDistance(diag / 2, camera.fov, camera.aspect) * presetScale(name)
  camera.position.copy(center).addScaledVector(new THREE.Vector3(...presetDirection(name)), d)
  controls.target.copy(center)
  controls.update()
  requestRender()
}
/** The cube's edges and corners: the same fit as a preset view, looking from the given direction (a vector from the model towards the camera). */
function lookFrom(dir) {
  if (!model) return
  const d = fitDistance(diag / 2, camera.fov, camera.aspect)
  camera.position.copy(center).addScaledVector(new THREE.Vector3(...dir).normalize(), d)
  controls.target.copy(center)
  controls.update()
  requestRender()
}
$('preset').onchange = (e) => {
  if (e.target.value === 'all') resetView()
  else applyPreset(e.target.value)
  e.target.value = ''
}
// ---------- toolbar ----------
const toggle = (key, after) => {
  state[key] = !state[key]
  after()
  scheduleViewSave()
}
const redrawHelpers = () => {
  applyHelperFlags()
  requestRender()
}
// Background: one mode (look, orca, light, dark, white, gradient, transparent), remembered; it works in every look and shading.
function themeDark() {
  return document.documentElement.classList.contains('dark')
}
function effectiveDark() {
  return bgModel.dark()
}
function refreshBg() {
  const label = `${t('background')}: ${t('ch_bg_' + bgModel.mode)}`
  $('b-bg').textContent = label
  $('b-bg').setAttribute('aria-label', label)
  applyHelperFlags()
  if (chrome) chrome.syncBackground(bgModel.mode, !!(studioUi && studioUi.isActive()), bgModel.color)
  requestRender()
  shell.layout() // the label changed length
}
function setBackground(mode, color) {
  bgModel.set(mode, color)
  prefs = withBg(prefs, mode, bgModel.color)
  savePrefs()
  refreshBg()
}
/** Key B: the next background, named (the list in the Studio menu shows and sets the same mode). */
function cycleBackground() {
  const next = nextBgMode(bgModel.mode)
  setBackground(next)
  flash(t('ch_bg_now', { name: t('ch_bg_' + next) }))
}
$('b-bg').onclick = cycleBackground
$('b-resetprefs').onclick = () => {
  shell.reset()
  prefs = resetPrefs()
  savePrefs()
  bgModel.set('look')
  if (studioUi) {
    studioUi.reset()
    lastPreset = studioUi.studio.state.preset
    if (syncLooks) syncLooks()
  }
  // the switches too (they are not stored, but "reset all" means all): back to the standard values, the view of the file again
  const d = defaultState()
  state.tint = d.tint
  $('l-color').setAttribute('aria-pressed', 'false')
  state.quality = 'normal'
  $('quality').value = 'normal'
  if (model) {
    explode.collapse()
    state.clip.axis = ''
    $('sec-axis').value = ''
    updateClip()
    clearMeasure()
    selectRow(-1, false)
    applyView({ wire: d.wire, edges: d.edges, grid: d.grid, axes: d.axes, box: d.box, over: d.over, back: d.back, shading: d.shading, opacity: d.opacity })
    applyTint()
    resetView()
    scheduleViewSave() // the remembered view is overwritten with the standard one
  } else Object.assign(state, { wire: d.wire, edges: d.edges, grid: d.grid, axes: d.axes, box: d.box, over: d.over, back: d.back, shading: d.shading, opacity: d.opacity })
  refreshBg()
}
$('b-wire').onclick = () => toggle('wire', applyMaterialFlags)
$('b-edges').onclick = () => {
  if (applyEdges(!edgesEnabled(), false)) scheduleViewSave()
}
$('b-back').onclick = () => toggle('back', applyMaterialFlags)
$('b-grid').onclick = () => toggle('grid', redrawHelpers)
$('b-axes').onclick = () => toggle('axes', redrawHelpers)
$('b-box').onclick = () => toggle('box', redrawHelpers)
$('b-over').onclick = () => toggle('over', applyMaterialFlags)
$('up').onchange = (e) => {
  explode.collapse() // its base positions are in the old orientation
  state.up = e.target.value
  prefs.up = state.up
  savePrefs()
  if (!model) return
  applyUp()
  fitBounds()
  buildHelpers()
  resetView()
  updateClip()
  clearMeasure()
  buildStats()
  invalidateExport()
}
$('quality').onchange = (e) => {
  setQuality(e.target.value)
  prefs.quality = state.quality
  savePrefs()
  if (current) gateOrRead()
}
function cancelRead() {
  loadSeq++ // also ignores a pending File.arrayBuffer() result
  stopJob()
  showBusy(false)
  hideImportGate()
  pendingIgnored = 0
  if (model) {
    current = displayed
    setQuality(lastStats.quality)
    hideMsg()
    flash(t('load_cancelled'))
    canvas.focus({ preventScroll: true })
    return
  }
  if (!current) return showStart(t('load_cancelled'))
  $('msg').className = 'msg hide'
  setStateAttr('cancelled')
  $('gate-text').textContent = t('cancelled')
  $('b-go').textContent = t('retry_load')
  $('b-gate-cancel').hidden = true
  showImportGate('b-go')
}
$('b-cancel').onclick = cancelRead
$('b-gate-cancel').onclick = cancelRead
$('b-go').onclick = () => {
  if (!current) return
  if ($('b-gate-cancel').hidden) gateOrRead()
  else startRead()
}
// What each key does (the keys themselves are the table in shared/keymap.js; an action this viewer does not have is not listed)
const zoomBy = (k) => {
  if (!model) return
  camera.position.lerp(controls.target, k)
  controls.update()
  requestRender()
}
const click = (id) => {
  const b = $(id)
  if (b && !b.hidden && !b.disabled) b.click()
}
const KEY_ACTIONS = {
  zoom_in: () => zoomBy(0.18),
  zoom_out: () => zoomBy(-0.18),
  view_iso: () => applyPreset('iso'),
  view_front: () => applyPreset('front'),
  view_back: () => applyPreset('back'),
  view_left: () => applyPreset('left'),
  view_right: () => applyPreset('right'),
  view_top: () => applyPreset('top'),
  view_bottom: () => applyPreset('bottom'),
  view_hero: () => applyPreset('hero'),
  view_all: () => resetView(),
  measure: () => click('b-measure'),
  studio: () => {
    if (!model) return
    studioUi.toggle()
    if (studioUi.isActive()) chrome.popovers.open('studio')
    else chrome.popovers.close(false)
  },
  export: () => {
    click('b-export')
    // the section puts the focus on its format list (for a click on the toolbar button); after the key E the other shortcuts must keep working
    if (document.activeElement && document.activeElement.tagName === 'SELECT') document.activeElement.blur()
  },
  escape: () => {
    if (shell.closePopover()) return // an open popover (More) closes first
    if (chrome.closeExport()) return // then the export dialog
    if (chrome.closeKeys()) return // and the list of shortcuts
    if ((!$('gate').hidden && !$('b-gate-cancel').hidden) || !$('busy').hidden) cancelRead()
    else if (!$('drop').hidden && model) {
      hideStart()
      canvas.focus({ preventScroll: true })
    }
    else if ($('msg').classList.contains('retained')) hideMsg()
    else if (state.measure) setMeasure(false)
    else if (selRows.size) selectRow(-1, false)
  },
  fit_selected: () => fitView(),
  isolate: (a) => isolateSelected(a.shift),
  mesh: () => click('b-wire'),
  grid: () => click('b-grid'),
  background: () => cycleBackground(),
  panel: () => click('b-panel')
}
window.addEventListener('keydown', (e) => {
  if (confirmOpen()) return // a question is open: its own keys only
  const a = keyAction(e)
  if (a && KEY_ACTIONS[a.action]) KEY_ACTIONS[a.action](a)
})
orca.on('theme', () => {
  refreshBg()
  chrome.view.redraw() // the cube's colours are the theme's
}) // also while another background is on: the swatch of Orca in the Studio menu shows the colour of the theme

// ---------- close the model ----------
// Back to the start page: the scene is emptied, the kept "last file" is forgotten. Always asked first, with a dialog the page draws itself
// (window.confirm may be blocked in a sandboxed frame); the text says more when something would be lost. Escape cancels, the focus starts on
// "Cancel". In an editor tab the file of the tab is not touched: the start page then takes another file.
function hasUnexportedChanges() {
  return !!((toolsUi && toolsUi.hasChanges()) || state.clip.axis || measure.count() > 0 || explode.factor() > 0)
}
async function closeModel() {
  loadSeq++ // a file that is still being read is dropped
  stopJob()
  current = null
  displayed = null
  pendingIgnored = 0
  lastStats = null
  tree.reset()
  if (studioUi) studioUi.studio.spin.stop()
  disposeModel()
  setHasModel(false)
  $('busy').hidden = true
  hideImportGate()
  for (const id of ['stats-sec', 'sec-sec', 'part-sec']) $(id).hidden = true
  checkInfo = null
  state.clip.axis = ''
  $('sec-axis').value = '' // the section goes with the model
  clearHelpers()
  if (toolsUi) toolsUi.modelChanged()
  invalidateExport()
  firstFrame = true // the next model is fitted, not shown from the camera of this one
  showStart()
  requestRender()
  try {
    await sessionStore.forget()
  } catch {
    // the start page is up all the same
  }
  keptMeta = null
  keptNote = ''
  refreshKeep()
}
$('b-close').onclick = async () => {
  if (!model) return
  const asked = loadSeq // what is on screen when the question is asked
  const ok = await askConfirm({ title: t('close_title'), text: t(hasUnexportedChanges() ? 'close_text_changes' : 'close_text_plain') + (measure.store.count() ? ` ${t('close_text_measures', { n: measure.store.count() })}` : ''), confirmLabel: t('close_confirm'), cancelLabel: t('close_cancel') })
  if (ok && model && asked === loadSeq) await closeModel() // not a model that came while the question was open
}

// ---------- document ----------
let importGatePanel = null
const importGateVisibility = new MutationObserver(() => {
  const section = $('quality-sec')
  if (!importGatePanel || (shell.isPanelOpen() && !$('tp-info').hidden && section.open)) return
  showImportGatePanel()
  $('b-gate-cancel').focus()
})

function showImportGatePanel() {
  if (!shell.isPanelOpen()) shell.setPanelOpen(true, false)
  if (chrome.tabs.current() !== 'info') chrome.tabs.select('info', false)
  if (!$('quality-sec').open) $('quality-sec').open = true
}

function hideImportGate() {
  $('gate').hidden = true
  if (importGatePanel) {
    importGateVisibility.disconnect()
    const { open, tab } = importGatePanel
    importGatePanel = null
    if (tab && tab !== chrome.tabs.current()) chrome.tabs.select(tab, false)
    if (open !== shell.isPanelOpen()) shell.setPanelOpen(open, false)
  }
  const section = $('quality-sec')
  if (section.parentNode !== qualityHome.parentNode) qualityHome.after(section)
}

function showImportGate(focusId) {
  const section = $('quality-sec')
  const wasHidden = $('gate').hidden
  $('gate').hidden = false
  if (model) {
    if (!importGatePanel) {
      importGatePanel = { open: shell.isPanelOpen(), tab: chrome.tabs.current() }
      importGateVisibility.observe($('main'), { attributes: true, attributeFilter: ['class'] })
      importGateVisibility.observe($('tp-info'), { attributes: true, attributeFilter: ['hidden'] })
      importGateVisibility.observe(section, { attributes: true, attributeFilter: ['open'] })
    }
    showImportGatePanel()
  } else {
    // The Info tab is unavailable until a model has loaded. Keep the same controls in the start card.
    const note = $('drop-note')
    if (section.parentNode !== note.parentNode) note.after(section)
    $('drop').hidden = false
    section.open = true
  }
  if (wasHidden || document.activeElement !== $('quality')) $(focusId).focus()
}

// Big files: warn before reading, because the converter needs roughly 40 times the file size in memory (measured).
function gateOrRead() {
  const bytes = current.bytes.byteLength
  const needBig = bytes > WARN_BYTES && !current.confirmed
  const needFine = state.quality === 'fine' && bytes > WARN_BYTES / 4 && !current.fineConfirmed
  if (needBig || needFine) {
    stopJob()
    showBusy(false)
    $('msg').className = 'msg hide'
    setStateAttr('awaiting-confirmation')
    const gb = memoryEstimateGB(bytes)
    const notes = [t('memory_warn', { size: F.mb(bytes), gb: F.dec(gb, 1) })]
    if (needBig) notes.push(t('lightweight_start'))
    if (state.quality === 'fine') notes.push(t('memory_warn_fine'))
    $('gate-text').textContent = notes.join(' ')
    $('b-go').textContent = t('load_quality', { quality: t('q_' + state.quality) })
    $('b-gate-cancel').hidden = false
    showImportGate('b-gate-cancel')
    return
  }
  startRead()
}

// ---------- the last dropped file comes back ----------
// Orca builds a panel's frame anew when the panel is shown again (right sidebar closed and opened, another panel in front), so the file
// the person dropped or chose is kept in this frame's IndexedDB (nothing leaves the computer) and restored when the frame starts without a
// document, together with the camera and the display switches. One file at a time; the next one replaces it; "Forget it" deletes it.
console.warn(`${PLUGIN_NAME}-boot ${JSON.stringify({ surface: typeof orca.document === 'object' && orca.document ? 'editor' : 'panel' })}`) // frame starts, readable in `orca plugin logs`
const sessionStore = createSessionStore()
let keptMeta = null
let keptNote = ''
let pendingView = null
function refreshKeep() {
  const text = keptMeta ? t('keep_note', { name: keptMeta.name, size: F.mb(keptMeta.size) }) : keptNote
  $('keep-row').hidden = !text
  $('keep-text').textContent = text
}
sessionStore.info().then((i) => {
  if (i) keptMeta = i.meta
  refreshKeep()
})
async function rememberFile(name, bytes) {
  keptNote = ''
  const kept = await sessionStore.keep(name, bytes, 'step')
  if (kept && !model) {
    await sessionStore.forget() // the model was closed while this was being written: it must not come back
    return
  }
  if (kept) keptMeta = { name, size: bytes.byteLength }
  else {
    keptMeta = null
    if (bytes.byteLength > KEEP_MAX_BYTES) {
      keptNote = t('keep_too_big', { size: F.mb(bytes.byteLength) })
      sessionStore.forget() // what was kept is not what is on screen any more
    }
  }
  refreshKeep()
}
let viewTimer = 0
function viewState() {
  return { pos: camera.position.toArray(), target: controls.target.toArray(), up: state.up, wire: state.wire, edges: state.edges, grid: state.grid, axes: state.axes, box: state.box, over: state.over, back: state.back, shading: state.shading, opacity: state.opacity }
}
function scheduleViewSave() {
  if (!keptMeta) return
  clearTimeout(viewTimer)
  viewTimer = setTimeout(() => keptMeta && model && sessionStore.keepView(viewState()), 600)
}
const viewShading = (v) => ['original', 'solid', 'normals', 'xray', 'matcap', 'flat', 'vertex'].includes(v?.shading) ? v.shading : null
function viewOptions(v) {
  const options = {}
  if (!v) return options
  for (const k of ['wire', 'edges', 'grid', 'axes', 'box', 'over', 'back']) {
    if (typeof v[k] === 'boolean') options[k] = v[k]
  }
  const shade = viewShading(v)
  if (shade) options.shading = shade
  if (Number.isFinite(v.opacity)) options.opacity = Math.min(1, Math.max(0.1, v.opacity))
  return options
}
function applyViewOptions(v, withEdges = true) {
  const { edges, ...options } = viewOptions(v)
  Object.assign(state, options)
  if (withEdges && typeof edges === 'boolean') state.edges = edges
  $('shading').value = state.shading
  $('opacity').value = String(Math.round(state.opacity * 100))
  $('opacity-out').textContent = $('opacity').value
}
function cameraPose(v) {
  const coord = (value) => Array.isArray(value) && value.length === 3 && value.every(Number.isFinite)
  return coord(v?.pos) && coord(v?.target) ? v : null
}
function restoreViewCamera(v) {
  if (!cameraPose(v)) return false
  camera.position.fromArray(v.pos)
  controls.target.fromArray(v.target)
  controls.update()
  return true
}
function applyView(v) {
  if (!v || !model) return
  if (['y', 'z'].includes(v.up) && v.up !== state.up) {
    state.up = v.up
    $('up').value = v.up
    applyUp()
    fitBounds()
    buildHelpers()
    updateClip()
  }
  applyViewOptions(v, false)
  applyMaterials()
  if (typeof v.edges === 'boolean') applyEdges(v.edges, false)
  else applyEdges()
  applyHelperFlags()
  restoreViewCamera(v)
  requestRender()
}
let restoreTried = false
// The start page, or, when this frame has no document and a file was kept, that file.
async function startOrRestore() {
  if (restoreTried || model) return model ? undefined : showStart()
  restoreTried = true
  const rec = await sessionStore.load()
  if (!rec || model || incoming.source !== 'editor') {
    if (!model) showStart()
    return
  }
  pendingView = rec.view
  hideStart()
  acceptBytes(new Uint8Array(rec.bytes), { name: rec.meta.name, source: 'restore' }) // the same way a dropped file goes (the memory question included)
}
controls.addEventListener('end', scheduleViewSave)
window.addEventListener('pagehide', () => keptMeta && model && sessionStore.keepView(viewState()))
document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && keptMeta && model && sessionStore.keepView(viewState()))

function onDocument(d) {
  const c = d.content
  incoming = { name: '', source: 'editor' }
  $('b-close').hidden = !(c.kind === 'text' && isStartText(c.text)) // not in the editor tab of a project file (the tab is the file)
  // STEP is a text format: Orca hands text files to an editor as text (a "bytes" editor is not shown for them).
  if (c.kind === 'text' && isStartText(c.text)) {
    loadSeq++
    stopJob()
    showBusy(false)
    hideImportGate()
    return startOrRestore() // the start file ("new STEP viewer"): an empty page that takes dropped files
  }
  const bytes = c.kind === 'text' ? new TextEncoder().encode(c.text) : c.kind === 'bytes' ? new Uint8Array(c.bytes) : null
  acceptBytes(bytes, incoming)
}

// Both Orca's document and a dropped or picked file end here. `inc` says who opened it.
function acceptBytes(bytes, inc, seqArg, fileReadMs = 0) {
  const seq = seqArg ?? ++loadSeq
  incoming = inc
  stopJob()
  showBusy(false)
  hideImportGate()
  if (!bytes) return reject(t('not_step'))
  if (bytes.byteLength === 0) return reject(t('empty'))
  if (!looksLikeStep(bytes)) return reject(t('not_step'))
  if (bytes.byteLength > HARD_MAX_BYTES) return reject(t('too_big', { size: F.mb(bytes.byteLength), max: F.mb(HARD_MAX_BYTES) }))
  const large = bytes.byteLength > WARN_BYTES
  current = { bytes, seq, name: inc.name, source: inc.source, large, fileReadMs, confirmed: false, fineConfirmed: false, incomplete: !stepIsComplete(bytes) }
  const liveEditor = inc.source === 'editor' && displayed?.source === 'editor'
  setQuality(liveEditor ? lastStats.quality : large ? 'coarse' : preferredQuality())
  gateOrRead()
}

// ---------- start page, drop and file picker ----------
// A file dropped or picked arrives through the browser File API, so Orca's 50 MB limit for files it hands to an editor does not apply.
const FORMAT_LIST = SUPPORTED_EXT.map((e) => '.' + e).join(' ')
let dragDepth = 0
let dropWasShown = false

// The start page doubles as the drop target and as the place where a rejected file's reason is shown. With a model on screen it is a
// message over the view only (the toolbar and the panel stay usable): a click beside the card or Esc closes it.
function showStart(note, isErr) {
  $('msg').className = 'msg hide'
  $('drop').hidden = false
  $('drop').classList.remove('over')
  $('drop-title').textContent = t('drop_title')
  $('drop-formats').textContent = t('drop_formats', { list: FORMAT_LIST })
  const n = $('drop-note')
  n.hidden = !note
  n.className = isErr ? 'drop-note' : 'drop-note info'
  n.textContent = note || ''
  if (!model) setStateAttr('start')
  $('b-pick').focus({ preventScroll: true })
}
function hideStart() {
  $('drop').hidden = true
  $('drop').classList.remove('over')
  $('drop-note').hidden = true
}
$('drop').addEventListener('click', (e) => {
  if (e.target === $('drop') && model) hideStart()
})

function logState() {
  const { tris, faces } = summarizeParts(parts)
  // console.warn on purpose: `orca plugin logs` keeps warnings and errors only, and it is the one channel an agent can read without any capability
  console.warn(
    stateLine(PLUGIN_NAME, {
      state: 'ok',
      file: lastStats.name || null,
      source: lastStats.source,
      format: 'step',
      bytes: lastStats.fileBytes,
      parts: parts.length,
      faces,
      triangles: tris,
      size: [fileSize.x, fileSize.y, fileSize.z].map((v) => Number(v.toPrecision(5))),
      unit: unitInfo.short,
      up: state.up,
      quality: lastStats.quality,
      readMs: Math.round(lastStats.readMs),
      buildMs: Math.round(lastStats.buildMs),
      firstViewMs: Math.round(lastStats.firstViewMs),
      converterMB: Math.round(lastStats.wasmMB)
    })
  )
}

async function openFiles(fileList, source) {
  const plan = planOpen(pickFile(fileList, SUPPORTED_EXT), { hardMax: HARD_MAX_BYTES }, false, extOf)
  if (plan.action === 'nothing') return showStart(t('drop_nothing'), true)
  if (plan.action === 'unsupported') return showStart(['glb', 'ply', 'obj', 'stl', '3mf'].includes(plan.ext) ? t('unsupported_other', { ext: plan.ext }) : t('unsupported_file', { ext: plan.ext || '?', list: FORMAT_LIST }), true)
  if (plan.action === 'toobig') return showStart(t('too_big', { size: F.mb(plan.file.size), max: F.mb(HARD_MAX_BYTES) }), true)
  const { file, ignored } = plan
  hideStart() // the file is accepted: the busy panel, the memory gate and any result are visible, the start card is not in the way
  const seq = ++loadSeq
  const fileStartedAt = performance.now()
  const inc = { name: file.name, source }
  incoming = inc
  stopJob()
  current = null
  hideImportGate()
  showBusy(true)
  $('busy-text').textContent = t('loading', { type: 'STEP', size: F.mb(file.size) })
  $('busy-hint').textContent = ''
  setStateAttr('loading')
  let buf
  try {
    buf = await file.arrayBuffer()
  } catch (e) {
    if (seq === loadSeq) reject(t('read_failed', { why: String((e && e.message) || e).slice(0, 200) }))
    return
  }
  if (seq !== loadSeq) return // another file was opened while this one was being read
  pendingIgnored = ignored
  acceptBytes(new Uint8Array(buf), inc, seq, performance.now() - fileStartedAt)
}

const hasFiles = (e) => e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files')
window.addEventListener('dragenter', (e) => {
  if (!hasFiles(e)) return
  e.preventDefault()
  const r = dragReducer(dragDepth, { type: 'enter' })
  dragDepth = r.depth
  if (r.started) {
    dropWasShown = !$('drop').hidden
    $('drop').hidden = false
    $('drop').classList.add('over')
    $('drop-title').textContent = model ? t('drop_title_replace') : t('drop_title')
  }
})
window.addEventListener('dragover', (e) => {
  if (hasFiles(e)) {
    e.preventDefault() // lets the drop happen here instead of navigating the frame to the file
    e.dataTransfer.dropEffect = 'copy'
  }
})
function dragEnded() {
  dragDepth = 0
  $('drop').classList.remove('over')
  $('drop-title').textContent = t('drop_title')
  if (!dropWasShown) hideStart() // the overlay only appeared for the drag: take it down again (a start page that was already up stays)
}
window.addEventListener('dragleave', (e) => {
  if (!hasFiles(e)) return
  const r = dragReducer(dragDepth, { type: 'leave', leftWindow: e.relatedTarget === null && e.clientX <= 0 })
  dragDepth = r.depth
  if (r.ended) dragEnded()
})
window.addEventListener('dragend', dragEnded)
window.addEventListener('drop', (e) => {
  if (!hasFiles(e)) return
  e.preventDefault()
  dragDepth = 0
  $('drop').classList.remove('over')
  openFiles(e.dataTransfer.files, 'drop')
})
// Cmd+V of a file copied in Finder
window.addEventListener('paste', (e) => {
  const files = e.clipboardData && e.clipboardData.files
  if (files && files.length) {
    e.preventDefault()
    openFiles(files, 'paste')
  }
})
$('file-input').accept = SUPPORTED_EXT.map((e) => '.' + e).join(',')
$('file-input').onchange = (e) => {
  const files = Array.from(e.target.files || [])
  e.target.value = '' // the same file can be chosen again
  if (files.length) openFiles(files, 'picker')
}
$('b-pick').onclick = () => $('file-input').click()
$('b-open').onclick = () => $('file-input').click()

new ResizeObserver(resize).observe($('stage'))
// the toolbar, the side tabs and the measuring bar are built from the page's elements (chrome-layout.js), before the shell wires them
chrome = buildChrome({ t, locale, version: PLUGIN_VERSION, step: true, tabPref: { get: () => prefs.tab, set: (v) => ((prefs.tab = v), savePrefs()) } })
const qualityHome = document.createComment('quality controls in Info')
$('quality-sec').before(qualityHome)
const partActions = document.createElement('div')
partActions.className = 'step-part-actions'
const pathLabel = document.createElement('p')
pathLabel.id = 'selection-path'
pathLabel.className = 'hint'
pathLabel.hidden = true
pathLabel.setAttribute('role', 'status')
for (const [id, label, action] of [
  ['b-isolate-selection', 'isolate_parts', () => isolateSelected(false)],
  ['b-show-all-parts', 'show_all_parts', showAllParts],
  ['b-focus-view', 'focus_view', () => canvas.focus({ preventScroll: true })]
]) {
  const button = document.createElement('button')
  button.type = 'button'
  button.id = id
  button.textContent = t(label)
  button.onclick = action
  partActions.append(button)
}
$('tree-wrap').before(pathLabel, partActions)
refreshSelectionActions()
initBomUi() // the hosts of the parts table and the size filter exist now (chrome-layout.js)
const shell = initShell({ getPrefs: () => prefs, savePrefs, onLayout: resize, popovers: chrome.popovers })
chrome.hooks.fitAll = () => resetView()
chrome.hooks.lookFrom = (dir) => lookFrom(dir)
chrome.hooks.fitSelected = () => fitView()
chrome.hooks.openPanel = () => shell.setPanelOpen(true)
chrome.hooks.resetAppearance = () => resetAppearance()
chrome.hooks.isolate = () => isolateSelected(false)
chrome.hooks.setMulti = (on) => (multiSelect = on)
chrome.hooks.clearSelection = () => selectRow(-1, false)
chrome.hooks.setBackground = (m, c) => setBackground(m, c)
chrome.hooks.shadingOriginal = () => {
  $('shading').value = 'original'
  $('shading').dispatchEvent(new Event('change', { bubbles: true }))
}
// the segment of the measuring bar sets the (hidden) select, which stays the one source of the mode
chrome.measureBar.bind({
  setMode: (m) => {
    $('measure-mode').value = m
    $('measure-mode').dispatchEvent(new Event('change', { bubbles: true }))
  },
  // "Delete": the unfinished measurement, else the selected one
  clear: () => clearMeasure(), // the unfinished measurement; finished ones are deleted in the Measure tab
  done: () => setMeasure(false),
  finishChain: (closed) => measure.finishChain(closed)
})
measureTab = chrome.bindMeasureTab({
  measure,
  locale,
  copy: copyText,
  flash,
  startMeasuring: () => {
    if (!state.measure) setMeasure(true)
  },
  confirm: askConfirm
})
installMeasureInteraction({
  canvas,
  camera,
  controls,
  measure,
  canEdit: () => !!model && (state.measure || chrome.tabs.current() === 'measure'),
  isMeasuring: () => state.measure,
  pickAt: (x, y) => {
    const r = canvas.getBoundingClientRect()
    ray.setFromCamera(new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, -(((y - r.top) / r.height) * 2 - 1)), camera)
    return pickHit(parts.filter((p) => p.kind === 'mesh' && shownPart(p)).map((p) => p.obj))
  }
})
syncMeasureBar()
updateControls() // no model yet: no tabs (the empty panel says what to do)
// whatever nobody caught: a line in the log (`orca plugin logs`) and a message for the person; a model that is on screen stays
installErrorGuard(window, {
  plugin: PLUGIN_NAME,
  onFatal: (why) => {
    if (model) flash(t('unexpected_error', { why }))
    else setMsg(t('unexpected_error', { why }), true)
  }
})
const exportCtx = {
  t,
  openExport: () => chrome.openExport(), // the export is a dialog over the view
  fmtMB: F.mb,
  shell,
  pluginName: PLUGIN_NAME,
  locale,
  plain: true, // a converted CAD model: no textures, point clouds or slicer data
  hasModel: () => !!model,
  glLost: contextUnavailable,
  currentName: () => (lastStats && lastStats.name) || '',
  nextFrame: () => new Promise((r) => requestAnimationFrame(() => r())),
  counts: exportCounts,
  exportable: (only) => parts.some((p) => !only || p.visible),
  buildMesh: (fmt, o) => explode.assembled(() => buildMeshCopy(fmt, o)),
  buildCompressed: (o) => explode.assembled(() => buildCompressedCopy(o)),
  originalBytes: () => (lastStats && lastStats.fileBytes) || 0,
  gltfScale: () => ({ k: unitInfo.short !== 'm' && UNIT_METERS[unitInfo.short] ? UNIT_METERS[unitInfo.short] : 1, unit: unitInfo.short }),
  view: () => ({ renderer, scene, camera, controls, canvas: renderer?.domElement, helpers, overlay: measure, spinner: studioUi && studioUi.isActive() ? studioUi.studio.spin : null }),
  resize,
  requestRender,
  saveBytes
}
exportUi = initExportUi(exportCtx)

// ---------- tools: the working copy ----------
// The Tools section (shared/tools-ui.js) changes the model that is on screen; this adapter tells it how this viewer holds its model.
// The parts here are the leaves of the assembly tree, so removing or merging them is left to "hide" and "export only the visible".
const toolsAdapter = {
  modelRoot,
  homeOf: (obj) => explode.home(obj),
  assemble: () => explode.collapse(),
  structure: false,
  getModel: () => model,
  getParts: () => parts,
  getUnit: () => unitInfo,
  setUnit: (u) => {
    // a unit the tools made has a label; the one that comes back from a reset is the viewer's own record, put back as it was
    unitInfo = u.label !== undefined && u.mode === undefined ? { ...unitInfo, short: u.short, mode: 'tool', toolLabel: u.label } : { ...u }
  },
  getUp: () => state.up,
  setUp: (u) => {
    state.up = u
    $('up').value = u
    applyUp()
  },
  afterChange() {
    if (!model) return
    refreshEdges()
    checkInfo = null // the numbers were of the model before
    fitBounds()
    buildHelpers()
    resetView()
    updateClip()
    if (measure.store.count()) flash(t('mp_dropped'))
    measure.clearAll() // the geometry was changed by a tool: the old points are not on the surface any more
    buildStats()
    syncSelection(false)
    refreshPartCard(true) // the numbers were of the working copy before
    overlapCard?.invalidate()
    invalidateExport()
    requestRender()
  }
}
toolsUi = initToolsUi({
  t,
  locale,
  A: toolsAdapter,
  hasModel: () => !!model,
  beforeChange: () => explode.collapse(),
  selectedPart: () => -1,
  measure: () => ({ size: [fileSize.x, fileSize.y, fileSize.z], tris: parts.reduce((a, p) => a + p.tris, 0) }),
  onCheck: (r) => {
    checkInfo = r.total
    buildStats()
  },
  fmtLen: F.len,
  fmtVol: (v, u) => F.vol(v, u),
  fmtArea: (v, u) => F.area(v, u),
  view: () => ({ renderer, scene, camera, canvas: renderer?.domElement, helpers }),
  resize,
  nextFrame: () => new Promise((r) => requestAnimationFrame(() => r()))
})
function removeStudio() {
  const section = $('studio-sec')
  const background = $('st-bgmode-row')
  if (section && background && section.contains(background)) $('studio-anchor').before(background)
  $('st-reset')?.remove()
  section?.remove()
  const studio = studioUi?.studio
  const group = studio?.group ?? scene.children.find((object) => object.name === 'studio')
  studio?.dispose()
  if (group) {
    scene.remove(group)
    group.traverse((object) => {
      object.geometry?.dispose()
      object.material?.dispose()
      object.shadow?.dispose()
    })
  }
  scene.environment = null
  studioUi = studioUiRef = syncLooks = null
}

function initializeStudio() {
  studioUi = initStudioUi({
    t,
    prefs: () => prefs,
    savePrefs,
    hasModel: () => !!model,
    insertBefore: 'studio-anchor',
    afterApply: () => {
      // a look chosen from the tiles shows its own background again; editing a light or the floor leaves a chosen background alone
      const preset = studioUiRef ? studioUiRef.studio.state.preset : null
      if (preset && preset !== 'custom' && preset !== lastPreset && bgModel.mode !== 'look') setBackground('look')
      if (preset && preset !== 'custom') lastPreset = preset
      refreshBg() // the background and the Studio button follow the look
      if (syncLooks) syncLooks()
    },
    beforeSpin: () => {
      clearMeasure()
      explode.collapse()
    },
    studioCtx: {
      scene,
      camera,
      renderer,
      controls,
      canvas,
      spinRoot,
      get modelRoot() { return renderCandidate?.group ?? modelRoot },
      baseLights: [hemisphere, headlight],
      getBox: () => renderCandidate?.nextBox ?? boundsBox,
      getStats: () => {
        const sm = summarizeParts(renderCandidate?.newParts ?? parts)
        return { tris: sm.tris, points: 0, splat: false }
      },
      requestRender
    }
  })
  studioUiRef = studioUi
  syncLooks = chrome.decorateStudio()
  lastPreset = studioUi.studio.state.preset
  const section = $('studio-sec')
  section.addEventListener('toggle', () => { section.open = true })
  refreshBg()
}
initializeStudio()
overlapCard = createOverlapCard({
  t,
  fmt: F.int,
  host: $('ov-host'),
  A: toolsAdapter,
  hasModel: () => !!model,
  nameOf: (i) => labeledRows[partRows[i]]?.name || parts[i]?.name || '',
  select: (list) => selectFromTable(list, 'replace'),
  fmtVol: (v, u) => F.vol(v, u),
  fmtLen: F.len,
  view: () => ({ camera, controls, diag }),
  requestRender
})
$('parts').title = t('tip_selection')
partCard = initPartCard({
  t,
  locale,
  A: toolsAdapter,
  host: $('part-count') || $('parts'), // the cards stand after the count line under the tree
  chipHost: $('stage'),
  meshNote: true, // the sizes come from the triangle mesh of the CAD kernel
  upAxis: () => (state.up === 'y' ? 'y' : 'z'), // the axis of the file that is up (the "Up is" choice)
  meshQuality: () => (lastStats && ['coarse', 'normal', 'fine'].includes(lastStats.quality) ? lastStats.quality : null), // the quality the model on screen was built with
  unitSrc: () => (unitFromFile(unitInfo.mode) ? 'file' : 'assumed'), // one rule for the note under the numbers and for the weight card (weight-core.js)
  weight: { mode: () => unitInfo.mode }, // the card "Estimate the weight" (STEP only): only where the unit is the file's own
  fmtLen: F.len,
  fmtVol: (v, u) => F.vol(v, u),
  fmtArea: (v, u) => F.area(v, u),
  getSelection: () => {
    const indices = selectedIndices()
    return { indices, label: partCardRow(indices)?.name ?? null }
  },
  clear: () => selectRow(-1, false),
  fit: () => fitView(),
  isolate: () => isolateSelected(false),
  openPanel: () => shell.setPanelOpen(true),
  measureParts: () => {
    state.measureMode = 'parts'
    $('measure-mode').value = 'parts'
    shell.setPanelOpen(true)
    setMeasure(true)
  },
  flash,
  isCut: (p) => {
    if (!state.clip.axis) return false
    if (!p.obj.geometry.boundingBox) p.obj.geometry.computeBoundingBox()
    p.obj.updateWorldMatrix(true, false)
    const b = p.obj.geometry.boundingBox
    let inside = 0
    for (let k = 0; k < 8; k++) {
      const v = new THREE.Vector3(k & 1 ? b.max.x : b.min.x, k & 2 ? b.max.y : b.min.y, k & 4 ? b.max.z : b.min.z).applyMatrix4(p.obj.matrixWorld)
      if (clipPlane3.distanceToPoint(v) >= 0) inside++
    }
    return inside > 0 && inside < 8
  },
  describe: (i) => ({ name: partCardRow([i])?.name || parts[i].name, colour: rowSwatch({ meshes: [i] }), colourSrc: 'derived' }), // the colour shown (the converter's, or the viewer's own grey)
  prefs: { get: (k) => prefs[k], set: (k, v) => ((prefs[k] = v), savePrefs()) }
})
setHasModel(false)
let gotDocument = false
if (typeof orca.document === 'object' && orca.document && typeof orca.document.onDidChange === 'function') {
  setMsg(t('waiting'))
  refreshBg() // the empty view already has the theme's background
  resize()
  orca.document.onDidChange((d) => {
    gotDocument = true
    onDocument(d)
  })
  // A sidebar panel has the same page but no document: say so instead of waiting for one forever.
  if (typeof orca.document.get === 'function') {
    Promise.resolve(orca.document.get()).catch(() => {
      if (!gotDocument) startOrRestore()
    })
  }
  setTimeout(() => {
    if (!gotDocument && !model && incoming.source === 'editor') startOrRestore()
  }, 4000)
} else {
  // opened as a sidebar panel: there is no file; the start page, or the file that was kept
  refreshBg()
  resize()
  startOrRestore()
}
