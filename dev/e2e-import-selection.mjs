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
    name: group === 19 ? 'Rack 19' : `Rack ${group + 1}`, // two same-named sibling groups
    at: [(group % 5) * 170, Math.floor(group / 5) * 170, 0],
    kids: Array.from({ length: 25 }, (_, i) => ({
      name: group === 0 && i === 1 ? 'Stop (1)' : i % 2 === 0 ? 'Block' : 'Spacer',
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

function projectedCenter(canvas) {
  const { camera, parts } = window.__h
  const obj = parts.find((p) => p.obj.visible).obj
  camera.updateMatrixWorld()
  obj.updateWorldMatrix(true, false)
  const point = obj.geometry.boundingBox.getCenter(obj.position.clone()).applyMatrix4(obj.matrixWorld).project(camera)
  return { x: (point.x + 1) * canvas.clientWidth / 2, y: (1 - point.y) * canvas.clientHeight / 2 }
}

async function checkFirstImport(page, url, file, locale) {
  await page.goto(`${url}?nodoc=1&lang=${locale}`)
  await page.locator('#b-pick').waitFor({ state: 'visible' })
  const input = page.locator('#file-input')
  const quality = page.locator('#quality')
  const gate = page.locator('#drop #gate')
  const cancel = page.locator('#b-gate-cancel')
  const go = page.locator('#b-go')
  const checkWarning = async () => {
    await page.waitForFunction(() => document.documentElement.dataset.state === 'awaiting-confirmation')
    await gate.waitFor({ state: 'visible' })
    assert.equal(await page.evaluate(() => window.__h.parts.length), 0)
    assert.equal(await quality.inputValue(), 'coarse')
    assert.match(await gate.locator('#gate-text').textContent(), /Normal.*GB|GB.*Normal/)
    assert.equal(await cancel.evaluate((el) => el === document.activeElement), true)
  }
  const cancelWarning = async () => {
    await page.keyboard.press('Escape')
    await page.waitForFunction(() => document.documentElement.dataset.state === 'cancelled')
    await go.waitFor({ state: 'visible' })
    assert.equal(await go.textContent(), locale === 'de' ? 'Erneut versuchen' : 'Try again')
    assert.equal(await go.evaluate((el) => el === document.activeElement), true)
    assert.equal(await cancel.isHidden(), true)
    assert.equal(await page.locator('#b-pick').isVisible(), true)
  }
  await input.setInputFiles(file)
  await checkWarning()
  await cancelWarning()
  await go.click()
  await checkWarning()
  await cancelWarning()
  await page.keyboard.press('Enter')
  await checkWarning()
  await cancelWarning()
  await input.setInputFiles(file)
  await checkWarning()
  await page.keyboard.press('Shift+Tab')
  assert.equal(await go.evaluate((el) => el === document.activeElement), true)
  await page.keyboard.press('Enter')
  await page.waitForFunction(() => document.documentElement.dataset.state === 'ok', null, { timeout: 120000 })
  assert.equal(await page.evaluate(() => window.__h.parts.length), 500)
  assert.equal(await quality.inputValue(), 'coarse')
  assert.equal(await page.locator('#b-edges').getAttribute('aria-pressed'), 'false')
  assert.equal(await page.locator('#drop').isHidden(), true)
  assert.equal(await page.locator('#tp-info #quality-sec').count(), 1)
  console.log(`${locale.toUpperCase()}: First-file warning, cancel, Retry by click and Enter, choose the same file again and load Coarse by keyboard`)
}

async function checkReplacementWarning(page, file, locale) {
  await page.setViewportSize({ width: 1100, height: 850 })
  await page.waitForFunction(() => document.body.dataset.layout === 'wide')
  const panel = page.locator('#b-panel')
  const path = page.locator('#selection-path')
  const gate = page.locator('#tp-info #gate')
  const cancel = page.locator('#b-gate-cancel')
  const panelPrefs = () => page.evaluate(() => {
    const prefs = JSON.parse(localStorage.getItem('step-viewer-3d.v2') || '{}')
    return { open: prefs.ui?.panelWide, tab: prefs.tab }
  })
  if (await panel.getAttribute('aria-pressed') === 'false') await panel.click()
  await page.evaluate(() => {
    const { parts, chrome } = window.__h
    chrome.selectTabOf('parts')
    window.beforeWarning = parts
  })
  const selection = await path.textContent()
  assert.ok(selection)
  const selectedRows = () => page.locator('#parts [aria-selected="true"]').evaluateAll((rows) => rows.map((r) => r.dataset.i))
  const selected = await selectedRows()
  assert.ok(selected.length > 0)
  for (const open of [true, false]) {
    if (!open) await panel.click()
    assert.equal(await panel.getAttribute('aria-pressed'), String(open))
    const saved = await panelPrefs()
    if (!open) assert.equal(saved.open, false)
    await page.locator('#file-input').setInputFiles(file)
    await page.waitForFunction(() => document.documentElement.dataset.state === 'awaiting-confirmation')
    await gate.waitFor({ state: 'visible' })
    assert.equal(await panel.getAttribute('aria-pressed'), 'true')
    assert.equal(await cancel.evaluate((el) => el === document.activeElement), true)
    assert.equal(await page.locator('#quality').inputValue(), 'coarse')
    assert.match(await gate.locator('#gate-text').textContent(), /Normal.*GB|GB.*Normal/)
    assert.deepEqual(await panelPrefs(), saved)
    if (open) {
      await cancel.click()
    } else {
      // Changing the layout normally reapplies the saved closed state during an import.
      await page.setViewportSize({ width: 1360, height: 890 })
      await page.waitForFunction(() => document.body.dataset.layout === 'three')
      await gate.waitFor({ state: 'visible' })
      assert.equal(await cancel.evaluate((el) => el === document.activeElement), true)
      await page.keyboard.press('Escape')
    }
    await page.waitForFunction(() => document.documentElement.dataset.state === 'ok')
    assert.equal(await gate.isHidden(), true)
    assert.equal(await panel.getAttribute('aria-pressed'), String(open))
    assert.deepEqual(await panelPrefs(), saved)
    assert.equal(await page.evaluate(() => window.__h.chrome.tabs.current()), 'parts')
    assert.equal(await page.evaluate(() => window.__h.parts === window.beforeWarning), true)
    assert.equal(await path.textContent(), selection)
    assert.deepEqual(await selectedRows(), selected)
    assert.equal(await page.locator('#gl').evaluate((el) => el === document.activeElement), true)
  }
  console.log(`${locale.toUpperCase()}: Replacement warning opens either sidebar state and cancellation restores the panel, selection and model`)
}

async function checkSiblingSelection(page, locale) {
  await page.evaluate(() => window.__h.chrome.selectTabOf('parts'))
  const blocks = await page.evaluate(() => {
    const { rows } = window.__h
    const rack = rows.findIndex((r) => r.group && r.name === 'Rack 1')
    const blocks = []
    for (let i = rack + 1; i < rows.length && rows[i].depth > rows[rack].depth; i++) {
      if (rows[i].depth === rows[rack].depth + 1 && !rows[i].group && rows[i].name === 'Block') {
        blocks.push({ row: i, mesh: rows[i].meshes[0] })
      }
    }
    return blocks.slice(0, 2)
  })
  assert.equal(blocks.length, 2)
  const stage = page.locator('#gl')
  const path = page.locator('#selection-path')
  const filter = page.locator('#filter')
  const row = (n) => page.locator(`#parts .part[data-i="${blocks[n - 1].row}"]`)
  const label = (n) => `Block (${n})`
  const checkCardName = async (name, source) => {
    const cardName = page.locator('#part-card .pc-name')
    assert.equal(await cardName.textContent(), name)
    assert.equal(await cardName.getAttribute('data-src'), source)
  }
  const checkSelected = async (n) => {
    await checkCardName(label(n), 'derived')
    assert.equal(await row(n).getAttribute('aria-selected'), 'true')
    assert.equal(await path.textContent(), `${locale === 'de' ? 'Auswahl' : 'Selection'}: Workshop › Rack 1 › ${label(n)}`)
    assert.ok((await page.locator('#sel-chip').textContent()).startsWith(`${label(n)} · `))
  }
  for (const n of [1, 2]) {
    assert.equal(await row(n).locator('.nm').textContent(), label(n))
    assert.equal(await row(n).and(page.getByRole('treeitem', { name: label(n), exact: true })).count(), 1)
    const checkboxName = `${locale === 'de' ? 'Sichtbar' : 'Visible'}: ${label(n)}`
    assert.equal(await row(n).getByRole('checkbox', { name: checkboxName, exact: true }).count(), 1)
    const number = row(n).locator('.step-part-number')
    assert.equal((await number.textContent()).trim(), `(${n})`)
    assert.ok(await number.evaluate((el) => {
      const range = document.createRange()
      range.selectNodeContents(el)
      const cell = el.closest('.nm')
      const fits = () => {
        const text = range.getBoundingClientRect()
        const clip = cell.getBoundingClientRect()
        return text.width > 0 && text.left >= clip.left - 1 && text.right <= clip.right + 1
      }
      if (!fits()) return false
      const base = el.previousElementSibling
      if (base.scrollWidth > base.clientWidth + 1) return false
      const width = cell.style.maxWidth
      cell.style.maxWidth = `${Math.ceil(range.getBoundingClientRect().width) + 2}px`
      const fitsWhenTruncated = base.scrollWidth > base.clientWidth && fits()
      cell.style.maxWidth = width
      return fitsWhenTruncated
    }), 'the name fits at 1360 px and the number remains readable when the name is clipped')
  }
  for (const n of [1, 2]) {
    const other = 3 - n
    await filter.fill(label(n))
    await row(other).waitFor({ state: 'detached' })
    await row(n).waitFor({ state: 'visible' })
    const matches = page.locator('#parts [role="treeitem"]')
    assert.equal(await matches.count(), 20)
    const contexts = await matches.evaluateAll((items) => items.map((item) => {
      const text = item.querySelector('.step-part-context')
      const base = item.querySelector('.step-part-name')
      return {
        name: text?.textContent,
        displayed: !!text?.getClientRects().length,
        fits: base?.textContent === 'Block' && base.scrollWidth <= base.clientWidth + 1
      }
    }))
    const expected = [...Array.from({ length: 18 }, (_, i) => `Rack ${i + 1}`), 'Rack 19 (1)', 'Rack 19 (2)']
    assert.ok(contexts.every(({ displayed, fits }) => displayed && fits))
    assert.deepEqual(contexts.map(({ name }) => name).sort(), expected.sort())
    assert.equal(await page.getByRole('treeitem', { name: label(n), exact: true }).count(), 0)
    for (const rack of expected) {
      const name = `${label(n)} ${rack}`
      const item = page.getByRole('treeitem', { name, exact: true })
      assert.equal(await item.count(), 1, name)
      const checkboxName = `${locale === 'de' ? 'Sichtbar' : 'Visible'}: ${name}`
      assert.equal(await item.getByRole('checkbox', { name: checkboxName, exact: true }).count(), 1, checkboxName)
    }
    await row(n).focus()
    await page.keyboard.press('Enter')
    await checkSelected(n)
    await page.locator('#b-isolate-selection').click()
    const visible = await page.evaluate(() => window.__h.parts.flatMap((p, i) => p.obj.visible ? [i] : []))
    assert.deepEqual(visible, [blocks[n - 1].mesh])
    await filter.fill('')
    await row(other).waitFor({ state: 'visible' })
    assert.equal(await row(n).and(page.getByRole('treeitem', { name: label(n), exact: true })).count(), 1)
    await checkSelected(n)
    assert.equal(await row(other).locator('.nm').textContent(), label(other))
    assert.equal(await row(other).getAttribute('aria-selected'), 'false')
    await page.locator('#b-focus-view').click()
    await page.keyboard.press('f')
    await page.keyboard.press('Escape')
    assert.equal(await path.isHidden(), true)
    await stage.click({ position: await stage.evaluate(projectedCenter) })
    await checkSelected(n)
    await page.keyboard.press('Enter')
    assert.equal(await row(n).evaluate((el) => el === document.activeElement), true)
    await page.locator('#b-show-all-parts').click()
    assert.equal(await page.evaluate(() => window.__h.parts.filter((p) => p.obj.visible).length), 500)
  }
  for (const [name, source] of [['Stop (1)', 'file'], ['Rack 1', 'file'], ['Rack 19 (1)', 'derived'], ['Rack 19 (2)', 'derived']]) {
    const item = page.getByRole('treeitem', { name, exact: true })
    await item.focus()
    await page.keyboard.press('Enter')
    assert.equal(await item.getAttribute('aria-selected'), 'true')
    assert.equal(await item.locator('.nm').getAttribute('data-src'), source)
    await checkCardName(name, source)
  }
  console.log(`${locale.toUpperCase()}: Same-parent Block siblings keep their names and selection through filter, isolation and viewport picking`)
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
      window.renderSerial = 0
      scene.onAfterRender = (activeRenderer) => {
        const serial = ++window.renderSerial
        const meshes = new Set()
        let edgeCount = 0
        scene.traverseVisible((obj) => { if (obj.isMesh) meshes.add(obj) })
        scene.traverseVisible((obj) => { if (obj.isLineSegments && obj.parent.isMesh) edgeCount++ })
        if (document.documentElement.dataset.state === 'rendering') {
          window.renderedMeshes = meshes
          window.renderedEdges = edgeCount
          window.renderedPolygonOffset = [...meshes].find((o) => o.geometry.index && o.material.isMeshStandardMaterial)?.material.polygonOffset
          window.firstMaterialHex = [...meshes].find((o) => o.geometry.index && o.material.isMeshStandardMaterial)?.material.color.getHexString()
        } else window.liveRender = { meshes, serial, renderer: activeRenderer, context: activeRenderer.getContext(), rendererFrame: activeRenderer.info.render.frame }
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
        const serialBeforeFault = window.renderSerial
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
          const live = window.liveRender
          const oldPartsDrawn = oldParts.every((p) => !p.obj.visible || live?.meshes.has(p.obj))
          const replacementFrame = !!live && live.serial > serialBeforeFault && live.renderer === view.renderer &&
            live.renderer !== renderer && live.context === view.renderer.getContext() && live.context !== gl &&
            live.rendererFrame > 0
          const association = { beforeSerial: serialBeforeFault, afterSerial: live?.serial, rendererFrame: live?.rendererFrame, replacementFrame }
          return { draws, callbackCalls, retirements, rendererReplaced, surfaceRetired, surfaceCount, sameInput, oldPartsDrawn, association,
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
        assert.ok(result.rendererReplaced && result.surfaceRetired && result.oldPartsDrawn && result.association.replacementFrame)
        console.log('Replacement frame', JSON.stringify(result.association))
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
    const position = await stage.evaluate(projectedCenter)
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
    assert.match(await page.locator('#gate-text').textContent(), /Normal.*Konverter.*GB/)
    assert.equal(await page.locator('#b-gate-cancel').evaluate((el) => el === document.activeElement), true)
    await page.keyboard.press('Escape')
    await settled()
    assert.equal(stats.length, 1)
    assert.equal(await visible(), 8)
    assert.match(await path.textContent(), /Machine › Cover › Pin/)
    const sidebar = page.locator('#b-panel')
    assert.equal(await sidebar.getAttribute('aria-pressed'), 'true')
    await sidebar.click()
    await open(files.large)
    await page.locator('#b-go').click()
    await expectLoaded(2, 'assembly-500.step')
    assert.equal(await sidebar.getAttribute('aria-pressed'), 'false')
    await sidebar.click()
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

    const shadingResults = []
    for (const [mode, expected] of [['solid', 'c8ccd2'], ['original', 'b9c0cb']]) {
      await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))
      await page.evaluate((mode) => {
        const request = window.requestAnimationFrame
        window.pendingShading = null
        window.requestAnimationFrame = (callback) => request.call(window, (time) => {
          if (!window.pendingShading && document.documentElement.dataset.state === 'rendering') {
            window.requestAnimationFrame = request
            const select = document.getElementById('shading')
            window.pendingShading = { before: select.value, now: mode }
            select.value = mode
            select.dispatchEvent(new Event('change', { bubbles: true }))
          }
          callback(time)
        })
      }, mode)
      const count = stats.length + 1
      await open(files.plate)
      await expectLoaded(count, 'plate-120-50-6.step')
      const actual = await page.evaluate(() => ({
        pending: window.pendingShading,
        firstHex: window.firstMaterialHex,
        afterHex: window.__h.parts[0].obj.material.color.getHexString(),
        selector: document.getElementById('shading').value,
        state: window.__h.state.shading
      }))
      shadingResults.push({ mode, expected, ...actual,
        passed: actual.pending?.before !== mode && actual.pending?.now === mode && actual.firstHex === expected &&
          actual.afterHex === expected && actual.selector === mode && actual.state === mode })
    }
    console.log('Shading changes before first render', JSON.stringify(shadingResults))
    assert.ok(shadingResults.every(({ passed }) => passed), 'Rendering and the selector must agree after each pending shading change')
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
    await en.close()
    for (const locale of ['de', 'en']) {
      const fresh = await browser.newPage({ viewport: { width: 1360, height: 890 } })
      fresh.on('pageerror', (err) => errors.push(err.message))
      await checkFirstImport(fresh, `http://127.0.0.1:${port}/h/index.html`, files.large, locale)
      await checkSiblingSelection(fresh, locale)
      await checkReplacementWarning(fresh, files.large, locale)
      await fresh.close()
    }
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
