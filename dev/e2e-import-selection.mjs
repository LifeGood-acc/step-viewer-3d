#!/usr/bin/env node
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { browserPath } from './browser.mjs'
import { nestedStep, NESTED_TREE } from './make-nested-step.mjs'
import { HARD_MAX_BYTES, WARN_BYTES } from '../editor/lib.js'

const here = fileURLToPath(new URL('.', import.meta.url))
const inRepo = (name) => join(here, '..', name)
const box = (name, size, at) => ({ name, at, box: { size } })
const plate = nestedStep(box('Plate 120 x 50 x 6', [120, 50, 6]))
const twinTree = structuredClone(NESTED_TREE)
twinTree.kids.find((n) => n.name === 'Frame').kids[0] = box('Pin', [4, 4, 6], [4, 4, 0])
const twins = nestedStep(twinTree)
const largeTree = {
  name: 'Workshop',
  kids: Array.from({ length: 20 }, (_, group) => ({
    name: `Rack ${group + 1}`,
    at: [(group % 5) * 170, Math.floor(group / 5) * 170, 0],
    kids: Array.from({ length: 25 }, (_, i) => ({
      name: i % 2 === 0 ? 'Block' : 'Spacer',
      at: [(i % 5) * 30, Math.floor(i / 5) * 30, 0],
      box: { size: i % 2 === 0 ? [18, 12, 9] : [9, 6, 3], divisions: 3 }
    }))
  }))
}
const invalid = 'ISO-10303-21;\nHEADER;\nENDSEC;\nDATA;\n#1=SYNTHETIC();\nENDSEC;\nEND-ISO-10303-21;\n'

function fixtures(dir) {
  const file = (name, contents) => {
    const path = join(dir, name)
    writeFileSync(path, contents)
    return path
  }
  const curved = join(dir, 'curved.step')
  copyFileSync(inRepo('samples/assembly.step'), curved)
  const large = nestedStep(largeTree)
  const size = Buffer.byteLength(large)
  assert.ok(size > WARN_BYTES && size < HARD_MAX_BYTES, `Assembly must cross the warning threshold and remain importable (${size} bytes)`)
  return {
    plate: file('plate-120-50-6.step', plate),
    twins: file('same-name.step', twins),
    large: file('assembly-500.step', large),
    invalid: file('invalid.step', invalid),
    curved
  }
}

if (process.argv[2] === '--fixtures') {
  assert.ok(process.argv[3], 'Pass an existing output directory after --fixtures.')
  console.log(fixtures(process.argv[3]))
} else {
  const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE || 'playwright-core')
  const executablePath = browserPath()
  const dir = mkdtempSync(join(tmpdir(), 'step-import-selection-'))
  let server
  let browser
  try {
    const files = fixtures(dir)
    server = spawn('python3', [join(here, 'harness_server.py'), '0'], { stdio: ['ignore', 'pipe', 'inherit'] })
    const [chunk] = await Promise.race([
      once(server.stdout, 'data'),
      once(server, 'exit').then(([code]) => { throw new Error(`Harness exited with ${code}`) })
    ])
    const port = Number(String(chunk).trim())
    assert.ok(port > 0, 'Harness assigned a port')
    browser = await chromium.launch({ executablePath, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
    const page = await browser.newPage({ viewport: { width: 1100, height: 850 } })
    const errors = []
    const stats = []
    page.on('pageerror', (err) => errors.push(err.message))
    page.on('console', (m) => {
      const prefix = 'step-viewer-3d-state '
      if (m.text().startsWith(prefix)) stats.push(JSON.parse(m.text().slice(prefix.length)))
    })
    const open = (file) => page.locator('#file-input').setInputFiles(file)
    const visible = () => page.evaluate(() => window.__h.parts.filter((p) => p.obj.visible).length)
    const stage = page.locator('#gl')
    const path = page.locator('#selection-path')
    const settled = () => page.waitForFunction(() => document.documentElement.dataset.state === 'ok' && document.getElementById('busy').hidden, null, { timeout: 120000 })
    const manualEdgesFailure = async (preference) => {
      await page.evaluate(async () => {
        const { BufferGeometry } = await import('three')
        const proto = BufferGeometry.prototype
        const setAttribute = proto.setAttribute
        const parts = window.__h.parts
        const before = parts.map((p) => [p.edgeObj, p.edgeSig, p.obj.children.length, p.obj.material, p.obj.material.polygonOffset])
        const disposed = new Set()
        let attempts = 0
        proto.setAttribute = function (name, value) {
          if (name === 'position' && new Error().stack.includes('at prepareEdges')) {
            this.addEventListener('dispose', () => disposed.add(this))
            if (++attempts === 2) throw new Error('test: second manual CAD edge failed')
          }
          return setAttribute.call(this, name, value)
        }
        window.endManualFault = () => {
          proto.setAttribute = setAttribute
          const sameParts = parts.every((p, i) => {
            const [lines, sig, children, material, offset] = before[i]
            return p.edgeObj === lines && p.edgeSig === sig && p.obj.children.length === children &&
              p.obj.material === material && p.obj.material.polygonOffset === offset
          })
          return { sameParts, attempts, disposed: disposed.size, preference: window.__h.state.edges }
        }
      })
      await page.locator('#b-look').click()
      const checkbox = page.getByRole('checkbox', { name: 'Kanten zeigen', exact: true })
      assert.equal(await checkbox.isChecked(), false)
      await checkbox.click()
      const result = await page.evaluate(() => window.endManualFault())
      assert.deepEqual(result, { sameParts: true, attempts: 2, disposed: 2, preference })
      assert.match(await page.locator('#msg-text').textContent(), /second manual CAD edge failed/)
      assert.equal(await checkbox.isChecked(), false)
      assert.equal(await page.locator('#b-edges').getAttribute('aria-pressed'), 'false')
      await page.locator('#b-look-done').click()
    }
    const expectLoaded = async (count, name) => {
      await settled()
      assert.equal(stats.length, count)
      assert.equal(stats.at(-1).file, name)
      const { firstViewMs, readMs, buildMs } = stats.at(-1)
      assert.ok(firstViewMs >= readMs + buildMs - 1, 'First-view time includes conversion and scene construction')
      assert.equal(await page.evaluate(() => window.renderedMeshes.has(window.__h.parts[0].obj)), true)
    }

    await page.goto(`http://127.0.0.1:${port}/h/index.html?nodoc=1&lang=de`)
    await page.locator('#b-pick').waitFor()
    await page.evaluate(() => {
      const { scene } = window.__h
      scene.onAfterRender = () => {
        const meshes = new Set()
        let edgeCount = 0
        scene.traverseVisible((obj) => { if (obj.isMesh) meshes.add(obj) })
        scene.traverseVisible((obj) => { if (obj.isLineSegments && obj.parent.isMesh) edgeCount++ })
        if (document.documentElement.dataset.state === 'rendering') {
          window.renderedMeshes = meshes
          window.renderedEdges = edgeCount
          window.renderedPolygonOffset = [...meshes].find((o) => o.geometry.index && o.material.isMeshStandardMaterial)?.material.polygonOffset
        } else window.liveRenderedMeshes = meshes
      }
    })
    const renderFailure = async (file, fault) => {
      await page.evaluate(async (fault) => {
        const { BufferGeometry } = await import('three')
        const view = window.__h
        const oldParts = view.parts
        const oldCamera = view.camera.position.toArray()
        const oldMeasures = view.measure.store.list()
        const oldMeasure = view.measure.store.selected()
        const oldSelection = document.getElementById('selection-path').textContent
        const renderer = view.renderer
        const oldSurface = renderer.domElement
        const draw = renderer.render
        const dispose = renderer.dispose
        const oldInput = document.getElementById('gl')
        const gl = renderer.getContext()
        const isLost = gl.isContextLost
        const setAttribute = BufferGeometry.prototype.setAttribute
        const created = new Set()
        const disposed = new Set()
        let draws = 0
        let callbackCalls = 0
        let retirements = 0
        let lose = false
        renderer.dispose = function () {
          retirements++
          return dispose.call(this)
        }
        BufferGeometry.prototype.setAttribute = function (name, value) {
          if (name === 'position' && /\b(makePart|makeHelpers|prepareEdges)\b/.test(new Error().stack)) {
            created.add(this)
            this.addEventListener('dispose', () => disposed.add(this))
          }
          return setAttribute.call(this, name, value)
        }
        gl.isContextLost = function () {
          if (fault === 'before' && document.documentElement.dataset.state === 'rendering') lose = true
          return lose || isLost.call(this)
        }
        renderer.render = function (...args) {
          if (document.documentElement.dataset.state !== 'rendering') return draw.apply(this, args)
          draws++
          if (fault === 'throw') {
            const published = new Set(oldParts.map((p) => p.obj))
            let target
            args[0].traverseVisible((o) => { if (!target && o.isMesh && o.material.isMeshStandardMaterial && !published.has(o)) target = o })
            if (!target) throw new Error('test: could not find the mesh to instrument')
            target.onBeforeRender = () => {
              callbackCalls++
              throw new Error('test: import mesh onBeforeRender failed')
            }
          }
          draw.apply(this, args)
          if (fault === 'after') lose = true
        }
        window.endRenderFailure = () => {
          renderer.render = draw
          renderer.dispose = dispose
          gl.isContextLost = isLost
          BufferGeometry.prototype.setAttribute = setAttribute
          const sameParts = view.parts === oldParts
          const measurements = view.measure.store.list()
          const sameMeasurement = view.measure.store.selected() === oldMeasure && measurements.length === oldMeasures.length &&
            measurements.every((m, i) => m === oldMeasures[i])
          const sameSelection = document.getElementById('selection-path').textContent === oldSelection
          const sameCamera = JSON.stringify(view.camera.position.toArray()) === JSON.stringify(oldCamera)
          const rendererReplaced = view.renderer !== renderer && view.renderer.getContext() !== gl
          const surfaceRetired = !oldSurface.isConnected && oldSurface.dispatchEvent(new Event('webglcontextlost', { cancelable: true }))
          const surfaceCount = document.querySelectorAll('.step-render-surface').length
          const sameInput = document.getElementById('gl') === oldInput
          const oldPartsDrawn = oldParts.every((p) => !p.obj.visible || window.liveRenderedMeshes?.has(p.obj))
          return { draws, callbackCalls, retirements, rendererReplaced, surfaceRetired, surfaceCount, sameInput, oldPartsDrawn,
            created: created.size, disposed: disposed.size, sameParts, sameMeasurement, sameSelection, sameCamera }
        }
      }, fault)
      await open(file)
      await page.locator('#drop-note').waitFor()
      assert.match(await page.locator('#drop-note').textContent(), fault === 'throw' ? /import mesh onBeforeRender failed/ : /Grafikkontext/)
      const result = await page.evaluate(() => window.endRenderFailure())
      assert.equal(result.draws, fault === 'before' ? 0 : 1)
      assert.ok(result.created > 0)
      assert.equal(result.disposed, result.created)
      assert.ok(result.sameParts && result.sameMeasurement && result.sameSelection && result.sameCamera)
      assert.equal(result.surfaceCount, 1)
      assert.equal(result.sameInput, true)
      assert.equal(await page.locator('#studio-sec').count(), 1)
      assert.equal(await page.locator('#st-bgmode-row').count(), 1)
      assert.equal(await page.locator('#busy').isHidden(), true)
      if (fault === 'throw') {
        assert.equal(result.callbackCalls, 1)
        assert.equal(result.retirements, 1)
        assert.ok(result.rendererReplaced && result.surfaceRetired && result.oldPartsDrawn)
      } else {
        assert.equal(result.retirements, 0)
        await page.locator('.step-render-surface').dispatchEvent('webglcontextrestored')
        await settled()
      }
    }

    await renderFailure(files.twins, 'throw')
    assert.equal(stats.length, 0)
    assert.equal(await page.locator('#b-pick').isEnabled(), true)
    await open(files.twins)
    await expectLoaded(1, 'same-name.step')
    await page.locator('#tp-parts').waitFor()
    assert.match(await stage.getAttribute('aria-label'), /Eingabetaste.*Bauteilbaum/)
    assert.equal(await page.locator('#b-isolate-selection').textContent(), 'Isolieren')
    assert.equal(await page.locator('#b-show-all-parts').textContent(), 'Alle anzeigen')
    const pins = page.locator('#parts .part:not(.group)').filter({ has: page.getByText('Pin', { exact: true }) })
    assert.equal(await pins.count(), 2)
    await pins.first().focus()
    await page.keyboard.press('Enter')
    assert.match(await path.textContent(), /Machine › Frame › Pin/)
    assert.equal(await pins.first().getAttribute('aria-selected'), 'true')
    assert.equal(await pins.last().getAttribute('aria-selected'), 'false')
    assert.ok(await page.evaluate(() => window.__h.helpers.children.some((o) => o.material?.isLineDashedMaterial)))
    await page.keyboard.press('i')
    assert.equal(await visible(), 1)
    assert.equal(await pins.first().evaluate((el) => el === document.activeElement), true)
    await page.locator('#b-focus-view').click()
    assert.equal(await stage.evaluate((el) => el === document.activeElement), true)
    await page.keyboard.press('Shift+I')
    assert.equal(await visible(), 8)
    await page.keyboard.press('Enter')
    assert.equal(await pins.first().evaluate((el) => el === document.activeElement), true)
    await pins.last().click()
    assert.match(await path.textContent(), /Machine › Cover › Pin/)
    await page.locator('#b-isolate-selection').click()
    assert.equal(await visible(), 1)
    // Click the projected centre of the only visible solid after fitting it.
    await stage.focus()
    await page.keyboard.press('f')
    await page.keyboard.press('Escape')
    const position = await stage.evaluate((canvas) => {
      const { camera, parts } = window.__h
      const obj = parts.find((p) => p.obj.visible).obj
      camera.updateMatrixWorld()
      obj.updateWorldMatrix(true, false)
      const point = obj.geometry.boundingBox.getCenter(obj.position.clone()).applyMatrix4(obj.matrixWorld).project(camera)
      return { x: (point.x + 1) * canvas.clientWidth / 2, y: (1 - point.y) * canvas.clientHeight / 2 }
    })
    await stage.click({ position })
    assert.match(await path.textContent(), /Machine › Cover › Pin/)
    await page.locator('#b-show-all-parts').click()
    assert.equal(await visible(), 8)
    console.log('DE: Isolate, Show all, same-named children, highlight, canvas pick and keyboard focus')

    // Fail on the second CAD edge geometry after successful conversion and after allocating the first edge.
    await page.evaluate(async () => {
      const { BufferGeometry } = await import('three')
      const proto = BufferGeometry.prototype
      const setAttribute = proto.setAttribute
      const old = window.__h.parts.map((p) => p.obj)
      const measurement = window.__h.measure.store.add({ kind: 'distance', pts: [[0, 0, 0], [1, 0, 0]] })
      const allocated = new Set()
      const disposed = new Set()
      let edges = 0
      proto.setAttribute = function (name, value) {
        const stack = new Error().stack
        if (name === 'position' && /\b(makePart|makeHelpers|prepareEdges)\b/.test(stack)) {
          allocated.add(this)
          this.addEventListener('dispose', () => disposed.add(this))
          if (stack.includes('at prepareEdges') && ++edges === 2) throw new Error('test: second CAD edge failed')
        }
        return setAttribute.call(this, name, value)
      }
      window.endEdgeFault = () => {
        proto.setAttribute = setAttribute
        return {
          edges,
          allocated: allocated.size,
          disposed: disposed.size,
          sameParts: window.__h.parts.every((p, i) => p.obj === old[i]) && window.__h.parts.length === old.length,
          sameMeasurement: window.__h.measure.store.get(measurement.id) === measurement
        }
      }
    })
    await open(files.twins)
    await page.locator('#drop-note').waitFor()
    assert.match(await page.locator('#drop-note').textContent(), /second CAD edge failed/)
    const failure = await page.evaluate(() => window.endEdgeFault())
    assert.equal(failure.edges, 2)
    assert.ok(failure.allocated > failure.edges)
    assert.equal(failure.disposed, failure.allocated)
    assert.ok(failure.sameParts && failure.sameMeasurement)
    assert.match(await path.textContent(), /Machine › Cover › Pin/)
    assert.equal(await pins.last().getAttribute('aria-selected'), 'true')
    assert.equal(stats.length, 1)
    await page.keyboard.press('Escape')
    console.log('DE: A late edge failure preserves model, measurement and selection and disposes staged geometry')

    for (const fault of ['throw', 'throw', 'throw', 'before', 'after']) {
      await renderFailure(files.plate, fault)
      assert.equal(stats.length, 1)
      assert.equal(await visible(), 8)
      assert.equal(await pins.last().getAttribute('aria-selected'), 'true')
      await page.keyboard.press('Escape')
    }
    await page.locator('#st-preset').evaluate((select) => {
      select.value = 'product_white'
      select.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await renderFailure(files.plate, 'throw')
    assert.equal(stats.length, 1)
    assert.equal(await page.locator('#st-preset').inputValue(), 'product_white')
    await page.keyboard.press('Escape')
    await page.locator('#st-preset').evaluate((select) => {
      select.value = 'original'
      select.dispatchEvent(new Event('change', { bubbles: true }))
    })
    console.log('DE: Repeated errors inside render replace the renderer and preserve the model, including with a Studio look')

    await open(files.large)
    await page.locator('#b-gate-cancel').waitFor()
    assert.equal(await page.locator('#quality').inputValue(), 'coarse')
    assert.match(await page.locator('#gate-text').textContent(), /Konverter.*GB.*Normal/)
    assert.equal(await page.locator('#b-gate-cancel').evaluate((el) => el === document.activeElement), true)
    await page.keyboard.press('Escape')
    await settled()
    assert.equal(stats.length, 1)
    assert.equal(await visible(), 8)
    assert.match(await path.textContent(), /Machine › Cover › Pin/)
    await open(files.large)
    await page.locator('#b-go').click()
    await expectLoaded(2, 'assembly-500.step')
    assert.equal(stats.at(-1).parts, 500)
    assert.equal(stats.at(-1).quality, 'coarse')
    assert.equal(await page.locator('#b-edges').getAttribute('aria-pressed'), 'false')
    assert.equal(await page.evaluate(() => window.__h.state.edges), true)
    assert.equal(await page.evaluate(() => window.renderedEdges), 0)
    await manualEdgesFailure(true)
    console.log('Assembly first view', JSON.stringify(stats.at(-1)))

    await open(files.invalid)
    await page.locator('#drop-note').waitFor()
    assert.equal(stats.length, 2)
    assert.equal(await visible(), 500)
    await page.keyboard.press('Escape')
    await open(files.plate)
    await expectLoaded(3, 'plate-120-50-6.step')
    assert.deepEqual(stats.at(-1).size, [120, 50, 6])
    assert.equal(stats.at(-1).unit, 'mm')
    assert.equal(await page.locator('#b-edges').getAttribute('aria-pressed'), 'true')
    assert.equal(await page.evaluate(() => !!window.__h.parts[0].edgeObj?.visible), true)
    await page.locator('#b-edges').evaluate((button) => button.click())
    assert.equal(await page.evaluate(() => window.__h.state.edges), false)
    console.log('DE: Failed import preserves the assembly. The plate measures 120 × 50 × 6 mm.')

    // Pass through the real request and acknowledgement. Hold only the completed result so cancel stays deterministic.
    await page.evaluate(() => {
      const Worker = window.Worker
      window.Worker = class extends Worker {
        constructor(...args) {
          super(...args)
          this.addEventListener('message', (event) => {
            if (this.stepRead && event.data.type === 'reading') window.readAck = true
            if (this.stepRead && event.data.type === 'done') event.stopImmediatePropagation()
          })
        }
        postMessage(message, transfer) {
          super.postMessage(message, transfer || [])
          if (message.type === 'read') window.readPosted = this.stepRead = true
        }
        terminate() {
          super.terminate()
          if (this.stepRead) window.readTerminated = true
        }
      }
      window.restoreWorker = () => { window.Worker = Worker }
    })
    await open(files.twins)
    await page.waitForFunction(() => window.readPosted && window.readAck && !window.readTerminated)
    await page.locator('#b-cancel').click()
    await settled()
    assert.equal(await page.evaluate(() => window.readTerminated), true)
    assert.equal(await visible(), 1)
    assert.equal(stats.length, 3)
    await page.evaluate(() => window.restoreWorker())
    await open(files.twins)
    await expectLoaded(4, 'same-name.step')
    assert.equal(await page.locator('#b-edges').getAttribute('aria-pressed'), 'false')
    await manualEdgesFailure(false)
    await page.locator('#b-edges').evaluate((button) => button.click())
    assert.equal(await page.locator('#b-edges').getAttribute('aria-pressed'), 'true')
    assert.equal(await page.evaluate(() => window.__h.parts.every((p) => p.edgeObj?.visible)), true)
    console.log('DE: The converter acknowledged read, its worker terminated on cancel, and the same file reopened')

    for (const enabled of [false, true]) {
      await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))
      await page.evaluate((enabled) => {
        const request = window.requestAnimationFrame
        window.changedPendingEdges = false
        window.requestAnimationFrame = (callback) => request.call(window, (time) => {
          if (!window.changedPendingEdges && document.documentElement.dataset.state === 'rendering') {
            window.requestAnimationFrame = request
            const button = document.getElementById('b-edges')
            if (button.getAttribute('aria-pressed') === String(enabled)) throw new Error('test: expected the opposite edge setting before the first render')
            button.click()
            window.changedPendingEdges = true
          }
          callback(time)
        })
      }, enabled)
      const count = stats.length + 1
      await open(files.plate)
      await expectLoaded(count, 'plate-120-50-6.step')
      const edges = await page.evaluate(() => ({
        changed: window.changedPendingEdges,
        preference: window.__h.state.edges,
        rendered: window.renderedEdges,
        offset: window.renderedPolygonOffset,
        committed: !!window.__h.parts[0].edgeObj?.visible
      }))
      assert.ok(edges.changed)
      assert.equal(edges.preference, enabled)
      assert.equal(edges.rendered > 0, enabled)
      assert.equal(edges.offset, enabled)
      assert.equal(edges.committed, enabled)
      assert.equal(await page.locator('#b-edges').getAttribute('aria-pressed'), String(enabled))
    }
    console.log('DE: Edge changes between preparation and render agree with line geometry, polygon offset and the button in both directions')

    await page.close()
    const en = await browser.newPage({ viewport: { width: 1100, height: 850 } })
    const quality = []
    en.on('pageerror', (err) => errors.push(err.message))
    en.on('console', (m) => {
      const prefix = 'step-viewer-3d-state '
      if (m.text().startsWith(prefix)) quality.push(JSON.parse(m.text().slice(prefix.length)))
    })
    await en.goto(`http://127.0.0.1:${port}/h/index.html?file=${encodeURIComponent(files.curved)}&lang=en&q=coarse`)
    await en.waitForFunction(() => document.documentElement.dataset.state === 'ok')
    assert.match(await en.locator('#gl').getAttribute('aria-label'), /Enter.*part tree/)
    assert.equal(await en.locator('#b-isolate-selection').textContent(), 'Isolate')
    assert.equal(await en.locator('#b-show-all-parts').textContent(), 'Show all')
    await en.evaluate(() => window.__h.chrome.selectTabOf('info'))
    for (const q of ['normal', 'fine']) {
      await en.locator('#quality').selectOption(q)
      await en.waitForFunction(() => document.documentElement.dataset.state === 'ok')
    }
    assert.deepEqual(quality.map((s) => s.quality), ['coarse', 'normal', 'fine'])
    assert.ok(quality[0].triangles < quality[1].triangles && quality[1].triangles < quality[2].triangles,
      'The curved fixture uses progressively more triangles')
    console.log('Quality measurements', JSON.stringify(quality.map(({ quality, triangles, readMs, buildMs, firstViewMs, converterMB }) => ({ quality, triangles, readMs, buildMs, firstViewMs, converterMB }))))
    assert.deepEqual(errors, [])
  } finally {
    try {
      await browser?.close()
    } finally {
      server?.kill()
      rmSync(dir, { recursive: true, force: true })
    }
  }
}
