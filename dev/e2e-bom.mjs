#!/usr/bin/env node
// End-to-end test of "Save parts list (CSV)": loads the sample assembly in headless Chrome through the plugin's harness, clicks the real
// button, and checks the file that is saved: name, byte order mark, header, number of lines and quantities against the parts the list shows.
//   node dev/e2e-bom.mjs        (the browser is the headless shell of Playwright, see dev/browser.mjs; CHROME may name another headless binary)
import { spawn, execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { browserPath } from './browser.mjs'

let CHROME
try { CHROME = browserPath() } catch (e) {
  console.error(e.message)
  process.exit(1)
}
const here = dirname(fileURLToPath(import.meta.url))
const plugin = join(here, '..')
const modelFile = join(plugin, 'samples', 'assembly.step')
if (!existsSync(modelFile)) {
  console.error(`sample not found: ${modelFile}`)
  process.exit(1)
}
const dir = mkdtempSync(join(tmpdir(), 'bom-e2e-'))
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const rnd = Math.floor(Math.random() * 80)
const port = 8980 + rnd
const chromePort = 9480 + rnd
// the number of extra parts the test expects on top of the list (0 = exactly what the list shows); only a way to show that the test can fail
const EXPECT_EXTRA = Number(process.env.BOM_EXPECT_EXTRA || 0)
const server = spawn('python3', [join(here, 'harness_server.py'), String(port)], { stdio: 'ignore' })
const chrome = spawn(CHROME, [
  '--headless=new', `--remote-debugging-port=${chromePort}`, '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader', '--no-first-run',
  `--user-data-dir=${join(dir, 'profile')}`, 'about:blank'
], { stdio: 'ignore' })
let failures = 0
let total = 0
const check = (ok, what) => {
  total++
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`)
  if (!ok) failures++
}
let ws
let id = 0
const pend = new Map()
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })) })
async function ev(expression) {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
  if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text))
  return r.result?.result?.value
}
async function waitFor(expr, ms = 60000, what = expr) {
  const t0 = Date.now()
  while (Date.now() - t0 < ms) {
    if (await ev(expr)) return
    await sleep(100)
  }
  throw new Error(`timeout waiting for ${what}`)
}
const open = async (lang) => {
  await send('Page.navigate', { url: `http://127.0.0.1:${port}/h/index.html?file=${encodeURIComponent(modelFile)}&lang=${lang}` })
  await sleep(300)
  await waitFor(`document.documentElement.dataset.state === 'ok'`, 90000, 'the sample to load')
}
// CSV text -> rows of fields (RFC 4180: quotes, doubled quotes, line breaks inside quotes)
function parseCsv(text, sep) {
  const out = []
  let row = []
  let f = ''
  let q = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (q) {
      if (c === '"' && text[i + 1] === '"') { f += '"'; i++ } else if (c === '"') q = false
      else f += c
    } else if (c === '"') q = true
    else if (c === sep) { row.push(f); f = '' } else if (c === '\r' && text[i + 1] === '\n') { row.push(f); out.push(row); row = []; f = ''; i++ } else f += c
  }
  if (f !== '' || row.length) { row.push(f); out.push(row) }
  return out
}
// what the list shows, read from the page: every row of the tree, a group (assembly) or a placed part, with the names of the groups above it
const shownParts = () => ev(`(() => { const out = []; let path = []; for (const r of window.__h.rows) { path = path.slice(0, r.depth); if (r.group) { path.push(r.name); continue } out.push(path.join(' / ')) } return out })()`)
// clicks the real button and returns what Orca's Save dialog was handed
async function saveList() {
  await ev(`window.__saved = null; window.__savedData = null`)
  await ev(`document.getElementById('b-bom-csv').click()`)
  await waitFor(`!!window.__saved`, 20000, 'the saved file')
  return ev(`(() => ({ name: window.__saved.name, mime: window.__saved.mime, bytes: [...new Uint8Array(window.__savedData)] }))()`)
}

try {
  let tries = 0
  let targets
  while (tries++ < 50) {
    targets = await fetch(`http://127.0.0.1:${chromePort}/json`).then((r) => r.json()).catch(() => null)
    if (targets) break
    await sleep(200)
  }
  ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl)
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.method === 'Runtime.exceptionThrown') console.error('PAGE ERROR', d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text); if (d.id && pend.has(d.id)) { pend.get(d.id)({ result: d.result, error: d.error }); pend.delete(d.id) } }
  await new Promise((r) => (ws.onopen = r))
  await send('Page.enable')
  await send('Runtime.enable')
  await send('Emulation.setDeviceMetricsOverride', { width: 1100, height: 800, deviceScaleFactor: 1, mobile: false })

  for (const [lang, sep, header] of [['en', ',', ['Assembly path', 'Part name', 'Quantity']], ['de', ';', ['Baugruppenpfad', 'Teilname', 'Anzahl']]]) {
    console.log(`--- ${lang}`)
    await open(lang)
    const shown = await shownParts()
    const domParts = await ev(`document.querySelectorAll('.part[data-i]').length - window.__h.rows.filter((r) => r.group).length`)
    check(shown.length >= 2, `the list shows ${shown.length} placed parts`)
    check(domParts === shown.length, `the rows in the page agree with the tree (${domParts} part rows)`)
    check(await ev(`!document.getElementById('b-bom-csv').disabled`), 'the button is enabled with a model loaded')

    const file = await saveList()
    // the harness hands the page the bytes without a file name, so the page names the file by its fallback; with a name it would be "<name>-parts-list.csv" (unit-tested: bomFileName)
    check(file.name === 'parts-list.csv', `file name ${file.name}`)
    check(file.mime === 'text/csv', `type ${file.mime}`)
    check(file.bytes.length > 3 && file.bytes[0] === 0xef && file.bytes[1] === 0xbb && file.bytes[2] === 0xbf, 'the file begins with the UTF-8 byte order mark')
    const text = new TextDecoder('utf-8', { ignoreBOM: true, fatal: true }).decode(Uint8Array.from(file.bytes)).replace(/^﻿/, '')
    check(text.endsWith('\r\n') && !/[^\r]\n/.test(text.replace(/"[^"]*"/g, '')), 'lines end with CRLF, the last one too')
    const table = parseCsv(text, sep)
    check(JSON.stringify(table[0]) === JSON.stringify(header), `header ${table[0].join(sep)}`)
    const body = table.slice(1)
    check(body.every((r) => r.length === 3), 'every line has three fields')
    const counts = body.map((r) => Number(r[2]))
    check(body.every((r) => /^[1-9]\d*$/.test(r[2])), 'every quantity is a whole number of at least 1')
    const sum = counts.reduce((a, b) => a + b, 0)
    check(sum === shown.length + EXPECT_EXTRA, `the quantities add up to the ${shown.length + EXPECT_EXTRA} parts the list shows (sum ${sum})`)
    // per assembly path: the quantities of its lines equal the parts shown under exactly that path
    const want = new Map()
    for (const p of shown) want.set(p, (want.get(p) || 0) + 1)
    const got = new Map()
    for (const r of body) got.set(r[0], (got.get(r[0]) || 0) + Number(r[2]))
    check(JSON.stringify([...want].sort()) === JSON.stringify([...got].sort()), `per assembly path the quantities match (${want.size} paths)`)
    check(body.length >= want.size && body.length <= shown.length, `${body.length} lines for ${shown.length} parts (equal parts counted together)`)
    check(body.every((r) => r[1].trim() !== ''), 'every line has a part name')
    const flashed = await ev(`/(\\d+) (lines|Zeilen)/.test(document.body.textContent) ? document.body.textContent.match(/(\\d+) (lines|Zeilen)/)[1] : null`)
    check(flashed === null || Number(flashed) === body.length, `the confirmation names ${flashed} lines`)

    // The part list and the small-parts filter describe the converter's original mesh,
    // even if the working copy is converted from millimeters to centimeters.
    const extra = await ev(`(() => {
      const select = document.getElementById('b-bom-extra')
      select.value = [...select.options].find((o) => o.value && o.value !== 'size').value
      return select.value
    })()`)
    check(!!extra, 'a guide density can be selected')
    const original = await saveList()
    const originalTable = parseCsv(new TextDecoder('utf-8').decode(Uint8Array.from(original.bytes)).replace(/^﻿/, ''), sep)
    check(originalTable[0].length === 8 && originalTable.slice(1).some((r) => r[7]), 'the original CSV contains all five extra columns including a mass')
    await ev(`document.getElementById('bom-card').open = true`)
    await waitFor(`[...document.querySelectorAll('.bom-body .bom-size')].some((e) => /mm/.test(e.textContent))`, 20000, 'the original sizes in the table')
    const sizes = () => ev(`[...document.querySelectorAll('.bom-body .bom-size')].map((e) => e.textContent)`)
    const filter = () => ev(`(() => {
      const slider = document.getElementById('small-range')
      slider.value = '5'
      slider.dispatchEvent(new Event('input', { bubbles: true }))
      return { label: document.getElementById('small-out').textContent, hidden: window.__h.parts.map((p) => !!p.sizeHidden) }
    })()`)
    const originalSizes = await sizes()
    const originalFilter = await filter()
    check(/mm/.test(originalFilter.label), 'the size filter uses the length unit read from the file')
    const originalScale = await ev(`window.__h.parts[0].obj.parent.scale.x`)
    await ev(`document.getElementById('tl-unit-to').value = 'cm'; document.getElementById('tl-convert').click()`)
    await waitFor(`document.documentElement.dataset.tools === 'idle' && !document.getElementById('tl-status').hidden`, 60000, 'unit conversion to finish')
    const convertedScale = await ev(`window.__h.parts[0].obj.parent.scale.x`)
    check(Math.abs(convertedScale - originalScale / 10) < 1e-8, 'the working copy was converted to centimeters')
    const converted = await saveList()
    check(JSON.stringify(converted.bytes) === JSON.stringify(original.bytes), 'the original CSV dimensions, unit and mass stay unchanged')
    await ev(`document.getElementById('bom-card').open = false; document.getElementById('bom-card').open = true`)
    await sleep(100)
    check(JSON.stringify(await sizes()) === JSON.stringify(originalSizes), 'the table dimensions stay in the original unit')
    check(JSON.stringify(await filter()) === JSON.stringify(originalFilter), 'the filter threshold and hidden parts still refer to the original model')
  }
  console.log(failures ? `\n${failures} of ${total} check(s) failed` : `\nall ${total} checks passed`)
} catch (e) {
  console.error('ERROR', e.message)
  failures++
} finally {
  chrome.kill()
  server.kill()
  await sleep(500)
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 })
}
process.exit(failures ? 1 : 0)
