// The scene of the catalog cover (dev/make-cover.mjs, docs/COVER.md): the synthetic samples/assembly.step on the dark theme with the
// Studio look "studio_dark", grid and axes off, part colors on, "Part 2" selected, zoomed in three wheel steps.
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const plugin = resolve(dirname(fileURLToPath(import.meta.url)), '..')

export default {
  file: async () => join(plugin, 'samples', 'assembly.step'),
  theme: 'dark',
  ready: `document.documentElement.dataset.state === 'ok'`,
  async steps(b, sleep) {
    await b.ev(`document.getElementById('b-studio').click()`); await sleep(300)
    await b.ev(`document.querySelector('#st-tiles [data-preset="studio_dark"]').click()`); await b.ev('document.body.click()'); await sleep(500)
    await b.ev(`document.getElementById('b-grid').click()`); await b.ev(`document.getElementById('b-axes').click()`)
    await b.ev(`document.getElementById('l-color').click()`)
    const leaf = await b.ev(`window.__h.rows.findIndex((r) => r.name === "Part 2")`)
    await b.ev(`document.querySelector('.part[data-i="${leaf}"]').dispatchEvent(new MouseEvent('click', { bubbles: true }))`)
    const r = await b.ev(`(() => { const c = window.__h.renderer.domElement.getBoundingClientRect(); return [c.x + c.width / 2, c.y + c.height / 2] })()`)
    for (let i = 0; i < 3; i++) { await b.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: r[0], y: r[1], deltaX: 0, deltaY: -120 }); await sleep(60) }
    await sleep(800)
  },
  frame: {
    icon: 'assets/icon.png',
    name: 'STEP Viewer 3D',
    tag: 'STEP assemblies as a part tree with colors, sizes and units from the file',
    a1: 'rgba(240,90,40,.5)',
    a2: 'rgba(240,180,60,.3)'
  }
}
