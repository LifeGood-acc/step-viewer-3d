#!/usr/bin/env node
// End-to-end test of the parts table and the small-parts filter (G-S1) in the STEP viewer, in headless Chromium through the plugin's harness.
//   PLAYWRIGHT_CORE=<folder of playwright-core> CHROMIUM_EXE=<chrome-headless-shell> node dev/e2e-bom-table.mjs
// It loads a generated assembly of 262 parts (3 of the 6 kinds are small), then checks: the table lines and counts, the search, a click that selects every part of a line,
// the sort, the size filter (parts hidden, the tree dimmed, nothing lost from the export), a long table that draws only a window of rows.
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'
import http from 'node:http'
import { readFileSync, statSync } from 'node:fs'
import { nestedStep } from './make-nested-step.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const plugin = join(here, '..')
const CORE = process.env.PLAYWRIGHT_CORE
const EXE = process.env.CHROMIUM_EXE
if (!CORE || !EXE || !existsSync(EXE)) {
  console.error('PLAYWRIGHT_CORE (the playwright-core folder) and CHROMIUM_EXE (a chrome-headless-shell file) must be set; no browser is searched for.')
  process.exit(1)
}
const { chromium } = createRequire(import.meta.url)(CORE)
const dir = mkdtempSync(join(tmpdir(), 'bom-table-'))
let failures = 0
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`)
  if (!ok) failures++
}

// ---- the assembly: 262 parts in groups of 18; kinds 0..2 are small (6 to 12 mm), 3..5 are large
const KINDS = [['Screw M6x20', [6, 6, 20]], ['Nut M6', [10, 10, 5]], ['Washer 6', [12, 12, 1]], ['Bracket', [60, 30, 6]], ['Cover', [120, 80, 8]], ['Housing', [180, 120, 100]]]
let seed = 3
const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296
const subs = []
let sub = null
const N = 262
for (let i = 0; i < N; i++) {
  const k = KINDS[Math.floor(rnd() * KINDS.length)]
  if (!sub || sub.kids.length >= 18) subs.push((sub = { name: `Sub ${subs.length + 1}`, at: [subs.length * 200, 0, 0], kids: [] }))
  sub.kids.push({ name: k[0], at: [Math.floor(rnd() * 150), Math.floor(rnd() * 150), Math.floor(rnd() * 80)], box: { size: k[1] } })
}
const expectLines = new Set(subs.flatMap((s) => s.kids.map((k) => `${s.name}|${k.name}`))).size
const screwsTotal = subs.reduce((a, s) => a + s.kids.filter((k) => k.name === 'Screw M6x20').length, 0)
const m6Lines = new Set(subs.flatMap((s) => s.kids.filter((k) => /m6/i.test(k.name)).map((k) => `${s.name}|${k.name}`))).size
const m6Parts = subs.reduce((a, s) => a + s.kids.filter((k) => /m6/i.test(k.name)).length, 0)
const file = join(dir, 'assembly.step')
writeFileSync(file, nestedStep({ name: 'Assembly', kids: subs }))

const port = 9500 + Math.floor(Math.random() * 300)
const server = spawn('python3', [join(here, 'harness_server.py'), String(port)], { stdio: 'ignore' })
// a second, tiny file server for the plugin folder: the window page below imports the shared modules from it
const files = http.createServer((q, r) => {
  const u = decodeURIComponent(q.url.split('?')[0])
  if (u === '/window.html') {
    r.writeHead(200, { 'content-type': 'text/html' })
    return r.end('<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/editor/shared/shell.css"><body><div id="h" style="width:520px"></div>')
  }
  const p = join(plugin, u)
  if (!p.startsWith(plugin) || !existsSync(p) || statSync(p).isDirectory()) { r.writeHead(404); return r.end() }
  r.writeHead(200, { 'content-type': p.endsWith('.js') ? 'text/javascript' : p.endsWith('.css') ? 'text/css' : 'application/octet-stream' })
  r.end(readFileSync(p))
})
await new Promise((ok) => files.listen(0, '127.0.0.1', ok))
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
await sleep(800)
const browser = await chromium.launch({ executablePath: EXE, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
try {
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(`http://127.0.0.1:${port}/h/index.html?file=${encodeURIComponent(file)}&lang=en`)
  await page.waitForFunction(() => document.documentElement.dataset.state === 'ok', null, { timeout: 120000 })
  await page.waitForFunction(() => !!document.getElementById('bom-card'), null, { timeout: 10000 })
  await page.evaluate(() => { const d = document.getElementById('bom-card'); d.open = true; d.dispatchEvent(new Event('toggle')) })
  await page.waitForFunction(() => document.querySelectorAll('#bom-table .bom-row:not(.bom-head)').length > 0, null, { timeout: 10000 })
  const tally = await page.textContent('#bom-count')
  check(tally.includes(`${expectLines} lines`) && tally.includes(`${N} parts`), `the table counts ${expectLines} lines and ${N} parts (reads: "${tally}")`)
  // sizes come in slices after the load
  await page.waitForFunction(() => [...document.querySelectorAll('#bom-table .bom-size')].every((c) => c.textContent !== '–'), null, { timeout: 15000 })
  const firstSizes = await page.$$eval('#bom-table .bom-row:not(.bom-head) .bom-size', (c) => c.map((x) => x.textContent))
  check(firstSizes.every((s) => /mm/.test(s)), 'every line shows its size with the unit')
  // search
  await page.fill('#bom-search', 'm6')
  await page.waitForFunction((n) => document.getElementById('bom-count').textContent.startsWith(`${n} of`), m6Lines, { timeout: 5000 }).catch(() => {})
  const t2 = await page.textContent('#bom-count')
  check(t2.startsWith(`${m6Lines} of ${expectLines} lines`) && t2.includes(`(${m6Parts} parts)`), `search "m6": ${m6Lines} lines, ${m6Parts} parts (reads: "${t2}")`)
  // "Select matches" selects every part of those lines
  await page.click('#bom-pick')
  const selected = await page.$$eval('#parts .part.sel', (r) => r.length)
  check(selected === m6Parts, `"Select matches" marks ${m6Parts} parts in the tree (marked: ${selected})`)
  const markedLines = await page.$$eval('#bom-table .bom-row.sel', (r) => r.length)
  check(markedLines === m6Lines, `and ${m6Lines} lines in the table (marked: ${markedLines})`)
  // a click on one line selects exactly its parts
  await page.fill('#bom-search', 'screw')
  await sleep(200)
  const firstLine = await page.$eval('#bom-table .bom-row:not(.bom-head)', (r) => ({ n: Number(r.querySelector('.bom-count').textContent), path: r.querySelector('.bom-path').textContent }))
  await page.click('#bom-table .bom-row:not(.bom-head)')
  const sel2 = await page.$$eval('#parts .part.sel:not(.group)', (r) => r.length)
  check(sel2 === firstLine.n, `a click on a line (${firstLine.n} screws in ${firstLine.path}) selects exactly those ${firstLine.n} parts (selected: ${sel2})`)
  // sort by quantity, descending after two clicks
  await page.fill('#bom-search', '')
  await sleep(200)
  await page.click('.bom-head .bom-count button')
  await page.click('.bom-head .bom-count button')
  const counts = await page.$$eval('#bom-table .bom-row:not(.bom-head) .bom-count', (c) => c.map((x) => Number(x.textContent)))
  check(counts.length > 3 && counts.every((v, i) => i === 0 || counts[i - 1] >= v), 'sorted by quantity, descending')
  check((await page.getAttribute('.bom-head .bom-count', 'aria-sort')) === 'descending', 'the column header says aria-sort descending')
  // size filter: the 15 groups stand 200 mm apart, so the diagonal is about 3000 mm and 1.5 % is about 45 mm: above the screws, nuts and washers (longest edge 12 to 20 mm), below the bracket (60 mm)
  const before = await page.evaluate(() => document.querySelectorAll('#parts .part.off').length)
  await page.evaluate(() => { const r = document.getElementById('small-range'); r.value = '1.5'; r.dispatchEvent(new Event('input')) })
  const note = await page.textContent('#small-note')
  const smallParts = subs.reduce((a, s) => a + s.kids.filter((k) => KINDS.findIndex((x) => x[0] === k.name) < 3).length, 0)
  check(note.includes(`${smallParts} of ${N} parts are hidden by size`), `the filter hides ${smallParts} of ${N} parts (note reads: "${note}")`)
  check(/stay in the parts list, the CSV and every export/.test(note), 'the note says that the list, the CSV and every export keep them')
  const off = await page.evaluate(() => document.querySelectorAll('#parts .part.off').length)
  check(off > before, `the tree dims the hidden parts (dimmed rows ${before} -> ${off})`)
  const linesAfter = await page.textContent('#bom-count')
  check(linesAfter.includes(`${expectLines} lines`) && linesAfter.includes(`${N} parts`), 'the parts table still lists every part')
  // with the table open and the filter on, the tree's tool strip stays inside the tree and above the filter (in Orca, item 1142, it ran over the slider: .tree-wrap shrank to 120 px)
  const lay = await page.evaluate(() => {
    const r = (e) => e.getBoundingClientRect()
    const strip = r(document.getElementById('tree-strip')), wrap = r(document.getElementById('tree-wrap')), filter = r(document.getElementById('small-range').parentElement)
    return { strip: strip.bottom, wrap: wrap.bottom, filter: filter.top, open: document.getElementById('bom-card').open }
  })
  check(lay.open && lay.strip <= lay.wrap + 1 && lay.strip <= lay.filter + 1, `the tool strip ends inside the tree and above the size filter (strip ${Math.round(lay.strip)}, tree ${Math.round(lay.wrap)}, filter ${Math.round(lay.filter)})`)
  // the parts list file keeps them: with the filter on, "Save parts list (CSV)" still has a line for every line of the table and every quantity
  await page.click('#b-bom-csv')
  await page.waitForFunction(() => window.__savedData, null, { timeout: 10000 })
  const csv = await page.evaluate(() => new TextDecoder().decode(new Uint8Array(window.__savedData)).replace(/^\uFEFF/, ''))
  const csvLines = csv.trim().split(/\r?\n/)
  check(csvLines.length - 1 === expectLines, `the CSV with the filter on has ${expectLines} lines besides the header (has ${csvLines.length - 1})`)
  const qty = csvLines.slice(1).reduce((a, l) => a + Number(l.split(/[,;]/).pop().replace(/"/g, '')), 0)
  check(qty === N, `and the quantities add up to all ${N} parts (${qty})`)
  // the export keeps them (review 1136, P2-2): the real export path of the viewer with "only visible parts" while the filter is on.
  // A size-hidden part is not hidden for the export: counts, "exportable" and the triangles of a written STL are those of the whole model.
  const ex = await page.evaluate(async () => {
    const c = window.__h.exportCtx
    const stlTris = async (only) => {
      const r = await c.buildMesh('stl', { only, target: 'keep' })
      const b = r instanceof ArrayBuffer ? new Uint8Array(r) : r.bytes instanceof Uint8Array ? r.bytes : r.bytes ? new Uint8Array(r.bytes) : r
      return new DataView(b.buffer, b.byteOffset, b.byteLength).getUint32(80, true)
    }
    return { only: JSON.stringify(c.counts(true)), all: JSON.stringify(c.counts(false)), exportable: c.exportable(true), stlOnly: await stlTris(true), stlAll: await stlTris(false), hidden: window.__h.parts.filter((x) => x.sizeHidden).length, shown: window.__h.parts.filter((x) => x.obj.visible).length }
  })
  check(ex.hidden > 0 && ex.shown < N, `the filter is on while the export is checked (${ex.hidden} parts hidden by size, ${ex.shown} drawn)`)
  check(ex.only === ex.all, `export counts with "only visible parts" are those of all parts (${ex.only} = ${ex.all})`)
  check(ex.exportable === true, 'the export with "only visible parts" is possible')
  check(ex.stlOnly === ex.stlAll && ex.stlAll > 0, `a written STL with "only visible parts" has every triangle (${ex.stlOnly} of ${ex.stlAll})`)
  // a tick shows one hidden part again: the note counts one less (review 1136, P2-3)
  const noteN = async () => Number(((await page.textContent('#small-note')).match(/^(\d+)/) || [])[1])
  const n0 = await noteN()
  await page.click('#parts .part.off:not(.group) input[type="checkbox"]')
  const n1 = await noteN()
  check(n1 === n0 - 1, `after ticking one hidden part the note says ${n1} (was ${n0})`)
  // "all" switches the filter off
  await page.click('#l-all')
  const range = await page.inputValue('#small-range')
  check(range === '0', 'Show all switches the size filter off')
  const off2 = await page.evaluate(() => document.querySelectorAll('#parts .part.off').length)
  check(off2 === 0, 'and nothing is dimmed')
  await page.evaluate(() => { const r = document.getElementById('small-range'); r.value = '1.5'; r.dispatchEvent(new Event('input')) })
  await page.click('#b-show-all-parts')
  check(await page.inputValue('#small-range') === '0', 'the labelled Show all action also resets the size filter')
  check((await page.textContent('#bom-count')) === linesAfter, 'Show all leaves the parts table tally unchanged')
  check(errors.length === 0, `no page errors${errors.length ? ': ' + errors[0] : ''}`)

  // ---- a long table draws only a window of its rows
  const p2 = await browser.newPage({ viewport: { width: 700, height: 700 } })
  p2.on('pageerror', (e) => errors.push(e.message))
  await p2.goto(`http://127.0.0.1:${files.address().port}/window.html`)
  const win = await p2.evaluate(async () => {
    const { createBomTable } = await import('/editor/shared/part-bom-ui.js')
    const lines = Array.from({ length: 6000 }, (_, i) => ({ path: `A / ${Math.floor(i / 10)}`, name: `Part ${i}`, count: 1 + (i % 7), ext: [10 + (i % 50), 5, 5], meshes: [i] }))
    const sel = new Set()
    const chosen = []
    const ui = createBomTable({ t: (k) => k, fmt: String, host: document.getElementById('h'), getLines: () => lines, sizeText: (l) => `${l.ext[0]} mm`, selected: () => sel, onSelect: (m, mode) => chosen.push([m, mode]) })
    ui.render()
    const sc = document.getElementById('bom-scroll')
    const out = { drawn0: ui.stats().drawn, total: ui.stats().lines }
    // review 1136, P2-1: at the first render the rows fill the box (it was 9 rows in a 320 px box)
    const box = sc.getBoundingClientRect()
    const drawnRows = [...document.querySelectorAll('#bom-table .bom-row:not(.bom-head)')]
    out.lastBottom = drawnRows.length ? drawnRows[drawnRows.length - 1].getBoundingClientRect().bottom : 0
    out.boxBottom = box.bottom
    out.boxH = box.height
    // the keyboard: the row it is on takes the focus (no aria-activedescendant on an element without a role)
    sc.focus()
    for (let k = 0; k < 3; k++) sc.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    out.focused = document.activeElement && document.activeElement.id
    out.activedesc = sc.hasAttribute('aria-activedescendant')
    sc.scrollTop = 24 * 3000
    sc.dispatchEvent(new Event('scroll'))
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    const names = [...document.querySelectorAll('#bom-table .bom-name')].map((x) => x.textContent)
    out.drawn1 = ui.stats().drawn
    out.hasRow3000 = names.includes('Part 3000')
    out.hasRow0 = names.includes('Part 0')
    document.querySelector('#bom-table .bom-row:not(.bom-head)').click()
    out.chosen = chosen.length
    return out
  })
  check(win.total === 6000 && win.drawn0 < 60, `6000 lines: only ${win.drawn0} rows are drawn at the top`)
  check(win.drawn1 < 60 && win.hasRow3000 && !win.hasRow0, `scrolled to the middle: ${win.drawn1} rows drawn, row 3000 is there, row 0 is not`)
  check(win.chosen === 1, 'a click on a row of the window reaches the callback')
  check(win.boxH >= 300 && win.lastBottom >= win.boxBottom - 1, `at the first render the drawn rows fill the ${Math.round(win.boxH)} px box (last row ends at ${Math.round(win.lastBottom)}, box at ${Math.round(win.boxBottom)})`)
  check(win.focused === 'bom-r-2' && !win.activedesc, `three arrow keys put the focus on the third row (${win.focused}), no aria-activedescendant`)
  check(errors.length === 0, `no page errors in the window page${errors.length ? ': ' + errors[0] : ''}`)
} finally {
  await browser.close()
  files.close()
  server.kill()
  rmSync(dir, { recursive: true, force: true })
}
console.log(failures ? `${failures} check(s) FAILED` : 'all checks passed')
process.exit(failures ? 1 : 0)
