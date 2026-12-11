#!/usr/bin/env node
// End-to-end test of the "incomplete STEP file" handling: the sample assembly without its END-ISO-10303-21 line is read anyway and the page shows
// a warning; a whole file shows none; a file that is cut off in the middle and cannot be read says it is probably incomplete.
//   node dev/e2e-incomplete.mjs        (the browser is the headless shell of Playwright, see dev/browser.mjs; CHROME may name another headless binary)
import { spawn, execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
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
const dir = mkdtempSync(join(tmpdir(), 'incomplete-e2e-'))
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const rnd = Math.floor(Math.random() * 80)
const port = 8890 + rnd
const chromePort = 9390 + rnd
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

  const whole = readFileSync(modelFile, 'utf8')
  const end = whole.lastIndexOf('END-ISO-10303-21')
  const cases = {
    whole,
    noEnd: whole.slice(0, end), // only the closing line is missing
    padded: whole + '\n'.repeat(3000), // reads fine, but the closing line is out of the last 2 KB the check looks at
    cutHalf: whole.slice(0, Math.floor(whole.length / 2)) // cut off in the middle of the data
  }
  const files = {}
  for (const [k, v] of Object.entries(cases)) { files[k] = join(dir, k + '.step'); writeFileSync(files[k], v) }
  const load = async (file, lang) => {
    await send('Page.navigate', { url: `http://127.0.0.1:${port}/h/index.html?file=${encodeURIComponent(file)}&lang=${lang}` })
    await sleep(300)
    await waitFor(`['ok', 'error'].includes(document.documentElement.dataset.state) && document.getElementById('busy').hidden`, 120000, 'the file to settle')
    return ev(`({ state: document.documentElement.dataset.state, warn: document.getElementById('warn').hidden ? '' : document.getElementById('warn').textContent, msg: document.getElementById('msg').className.includes('hide') ? '' : document.getElementById('msg-text').textContent })`)
  }
  for (const lang of ['en', 'de']) {
    console.log(`--- ${lang}`)
    const w = await load(files.whole, lang)
    check(w.state === 'ok' && !/END-ISO-10303-21/.test(w.warn), `a whole file is read without a warning (${w.state})`)
    const n = await load(files.noEnd, lang)
    check(n.state === 'error' && /END-ISO-10303-21/.test(n.msg), `a file without its closing line that the converter cannot read says why (${n.state}: ${n.msg.slice(0, 60)})`)
    check(lang === 'en' ? /probably incomplete/.test(n.msg) : /wahrscheinlich unvollständig/.test(n.msg), 'in the language of the page')
    const p = await load(files.padded, lang)
    check(p.state === 'ok', `a file the converter reads, whose closing line is not in the tail, is still shown (${p.state})`)
    check(/END-ISO-10303-21/.test(p.warn), `and the page warns: ${p.warn.slice(0, 70)}`)
    check(lang === 'en' ? /probably incomplete/.test(p.warn) : /wahrscheinlich unvollständig/.test(p.warn), 'in the language of the page')
    const h = await load(files.cutHalf, lang)
    check(h.state === 'error' ? /END-ISO-10303-21/.test(h.msg) : /END-ISO-10303-21/.test(h.warn), `a file cut off in the middle gives the reason or at least the warning (${h.state}: ${(h.msg || h.warn).slice(0, 70)})`)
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
