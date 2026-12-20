// Parts list, optional columns: size (smallest box round the part), volume (closed mesh), mass (density chosen, unit from the file).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { meshExtent, meshMeasures, meshSignature, buildBom, createBomMesh, bomCsv, bomExtraColumns, csvNumber, csvSeparator, STRINGS } from '../editor/lib.js'
import { densityOf } from '../editor/shared/weight-core.js'

const editor = join(dirname(fileURLToPath(import.meta.url)), '..', 'editor')
const near = (a, b, rel = 1e-4) => Math.abs(a - b) <= rel * Math.max(Math.abs(b), 1e-9)

// A closed box w x d x h with 8 shared vertices and 12 triangles, optionally turned about a skew axis, mirrored and moved.
function box(w, d, h, { turn = 0, mirror = false, move = [0, 0, 0], open = false } = {}) {
  const c = [[0, 0, 0], [w, 0, 0], [w, d, 0], [0, d, 0], [0, 0, h], [w, 0, h], [w, d, h], [0, d, h]]
  const ax = (() => { const l = Math.hypot(1, 2, 3); return [1 / l, 2 / l, 3 / l] })()
  const ca = Math.cos(turn), sa = Math.sin(turn)
  const rot = (p) => { // Rodrigues
    const dotp = ax[0] * p[0] + ax[1] * p[1] + ax[2] * p[2]
    const cr = [ax[1] * p[2] - ax[2] * p[1], ax[2] * p[0] - ax[0] * p[2], ax[0] * p[1] - ax[1] * p[0]]
    return [0, 1, 2].map((i) => p[i] * ca + cr[i] * sa + ax[i] * dotp * (1 - ca))
  }
  const pts = c.map((p) => rot(mirror ? [-p[0], p[1], p[2]] : p).map((v, i) => v + move[i]))
  const quads = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]]
  const tris = quads.flatMap(([a, b, cc, e]) => [[a, b, cc], [a, cc, e]])
  if (open) tris.pop()
  return { position: new Float32Array(pts.flat()), index: new Uint32Array(tris.flat()) }
}
const cylinder = (r, h, n = 64) => {
  const pos = []
  for (let k = 0; k < n; k++) { const a = (2 * Math.PI * k) / n; pos.push(r * Math.cos(a), r * Math.sin(a), 0, r * Math.cos(a), r * Math.sin(a), h) }
  pos.push(0, 0, 0, 0, 0, h)
  const lo = 2 * n, hi = 2 * n + 1, idx = []
  for (let k = 0; k < n; k++) {
    const a = 2 * k, b = 2 * ((k + 1) % n)
    idx.push(a, b, a + 1, b, b + 1, a + 1, lo, b, a, hi, a + 1, b + 1)
  }
  return { position: new Float32Array(pos), index: new Uint32Array(idx) }
}

test('size: the same three numbers for a part moved, turned and mirrored; a cube and a plate too', () => {
  for (const opts of [{}, { turn: 0.7 }, { turn: 2.1, move: [50, -3, 9] }, { turn: 1.3, mirror: true }, { turn: 4, mirror: true, move: [-7, 8, 1] }]) {
    const b = box(10, 20, 30, opts)
    const e = meshExtent(b.position, b.index)
    assert.ok(near(e[0], 30) && near(e[1], 20) && near(e[2], 10), JSON.stringify([opts, e]))
  }
  for (const turn of [0, 0.6, 1.9]) {
    const cube = box(8, 8, 8, { turn })
    const e = meshExtent(cube.position, cube.index)
    assert.ok(e.every((v) => near(v, 8)), `cube ${turn}: ${e}`)
    const plate = box(100, 60, 2, { turn })
    const p = meshExtent(plate.position, plate.index)
    assert.ok(near(p[0], 100) && near(p[1], 60) && near(p[2], 2), `plate ${turn}: ${p}`)
  }
  assert.equal(meshExtent(new Float32Array(0), new Uint32Array(0)), null)
})

test('size: a cylinder is its length and its diameter twice', () => {
  const c = cylinder(5, 20)
  const e = meshExtent(c.position, c.index)
  assert.ok(near(e[0], 20) && near(e[1], 10, 2e-2) && near(e[2], 10, 2e-2), String(e))
})

test('volume: a closed box is w*d*h, the same turned and mirrored; an open one has none (not 0)', () => {
  const b0 = box(10, 20, 30)
  assert.ok(near(meshMeasures(b0.position, b0.index).volume, 6000))
  for (const opts of [{ turn: 0.8, move: [5, 5, 5] }, { turn: 2, mirror: true }]) {
    const b = box(10, 20, 30, opts)
    assert.ok(near(meshMeasures(b.position, b.index).volume, 6000), JSON.stringify(opts))
  }
  const o = box(10, 20, 30, { open: true })
  const m = meshMeasures(o.position, o.index)
  assert.equal(m.volume, null)
  assert.ok(near(m.ext[0], 30)) // the size is still there
  const c = cylinder(5, 20)
  assert.ok(near(meshMeasures(c.position, c.index).volume, Math.PI * 25 * 20, 2e-2))
})

const mk = (name, g) => ({ name, faces: 6, sig: meshSignature(g.position, g.index), measures: meshMeasures(g.position, g.index) })
const leaf = (name, i) => ({ depth: 0, name, meshes: [i], group: false })
const labels = { length: 'Length', width: 'Width', height: 'Height', volume: 'Volume', mass: 'Mass', approx: 'mesh approximation', assumed: 'unit assumed' }
const header = ['Assembly path', 'Part name', 'Quantity']

test('the old three columns stay byte for byte; without the choice buildBom gives the same lines as before', () => {
  const meshes = [mk('Block', box(10, 20, 30)), mk('Block', box(10, 20, 30, { turn: 1, move: [9, 9, 9] }))]
  const rows = [leaf('Block', 0), leaf('Block', 1)]
  const plain = buildBom(rows, meshes)
  assert.deepEqual(plain, [{ path: '', name: 'Block', count: 2 }])
  assert.equal(bomCsv(plain, header, ','), 'Assembly path,Part name,Quantity\r\n,Block,2\r\n')
  const withM = buildBom(rows, meshes, true)
  assert.equal(withM.length, 1)
  assert.equal(withM[0].count, 2)
  const x = bomExtraColumns(withM, labels, { unit: 'mm', mode: 'file', density: null, comma: false })
  const csv = bomCsv(x.lines, [...header, ...x.header], ',')
  const lines = csv.split('\r\n')
  assert.ok(lines[0].startsWith('Assembly path,Part name,Quantity,Length (mm),Width (mm),Height (mm),"Volume (mm³, mesh approximation)"'))
  assert.equal(lines[1], ',Block,2,30,20,10,6000') // size and volume of one block, quantity 2
  assert.ok(!lines[0].includes('Mass'))
})

test('mass: volume x chosen density in grams, only with a unit from the file and a closed mesh; otherwise an empty cell, never 0', () => {
  const meshes = [mk('Block', box(10, 20, 30)), mk('Open', box(10, 20, 30, { open: true }))]
  const lines = buildBom([leaf('Block', 0), leaf('Open', 1)], meshes, true)
  const steel = densityOf('steel')
  const file = bomExtraColumns(lines, labels, { unit: 'mm', mode: 'file', density: steel, comma: false })
  assert.equal(file.header[4], 'Mass (g, mesh approximation)')
  assert.equal(file.lines[0].extra[4], '47.1') // 6 cm³ x 7.85
  assert.equal(file.lines[1].extra[3], '') // open: no volume
  assert.equal(file.lines[1].extra[4], '') // and no mass
  const assumed = bomExtraColumns(lines, labels, { unit: 'mm', mode: 'default', density: steel, comma: false })
  assert.equal(assumed.lines[0].extra[4], '') // unit not from the file: no mass
  assert.ok(assumed.header[0].includes('unit assumed'))
  assert.equal(assumed.lines[0].extra[3], '6000') // the volume stays, in the model's unit
  const none = bomExtraColumns(lines, labels, { unit: 'mm', mode: 'file', density: null, comma: false })
  assert.equal(none.header.length, 4)
  assert.equal(none.lines[0].extra.length, 4)
})

test('numbers: decimal comma in the German file (semicolon separator), point in English; 6 digits; no exponent', () => {
  assert.equal(csvNumber(47.1, true), '47,1')
  assert.equal(csvNumber(47.1, false), '47.1')
  assert.equal(csvNumber(1 / 3), '0.333333')
  assert.equal(csvNumber(1234567.891), '1234570')
  assert.equal(csvNumber(0.00000123456789), '0.00000123457')
  assert.equal(csvNumber(NaN), '')
  assert.equal(csvNumber(null), '')
  const meshes = [mk('Block', box(10.5, 20, 30))]
  const x = bomExtraColumns(buildBom([leaf('Block', 0)], meshes, true), labels, { unit: 'mm', mode: 'file', density: densityOf('pla'), comma: true })
  const csv = bomCsv(x.lines, [...header, ...x.header], csvSeparator('de'))
  const row = csv.split('\r\n')[1]
  assert.equal(row, ';Block;1;30;20;"10,5";6300;"7,812"') // a field with the decimal comma is quoted like any CSV field with a comma; 6.3 cm³ x 1.24 g/cm³
})

test('the choice of columns is in both pages, both languages, and the button sends it', () => {
  for (const f of ['index.html', 'panel.html']) assert.ok(readFileSync(join(editor, f), 'utf8').includes('id="b-bom-extra"'), f)
  for (const k of ['bom_x_tip', 'bom_x_none', 'bom_x_size', 'bom_x_mass', 'bom_col_length', 'bom_col_width', 'bom_col_height', 'bom_col_volume', 'bom_col_mass', 'bom_col_approx', 'bom_col_assumed']) assert.ok(STRINGS.en[k] && STRINGS.de[k], k)
  const js = readFileSync(join(editor, 'viewer.js'), 'utf8')
  assert.ok(js.includes('bomExtraColumns(lines, labels'))
})

test('the imported parts list measures geometry lazily and reuses the result', () => {
  const shape = box(1, 2, 3)
  let positionsRead = 0
  const mesh = createBomMesh({
    name: 'B',
    faces: Array(6),
    get position() {
      positionsRead++
      return shape.position
    },
    index: shape.index
  })
  const rows = [leaf('B', 0)]
  assert.equal(positionsRead, 0, 'creating an import entry reads no positions')
  assert.equal(mesh.dimensions, undefined)
  assert.deepEqual(buildBom(rows, [mesh]), [{ path: '', name: 'B', count: 1 }])
  assert.equal(positionsRead, 1, 'the default list reads only the signature')
  assert.equal(mesh.dimensions, undefined)

  const [line] = buildBom(rows, [mesh], true)
  assert.deepEqual(line.ext, [3, 2, 1])
  assert.ok(near(line.volume, 6))
  assert.equal(positionsRead, 2, 'the extra columns measure the geometry once')
  const cached = mesh.dimensions
  assert.ok(cached)
  assert.equal(mesh.measures, cached)
  assert.equal(mesh.measures, cached)
  assert.deepEqual(buildBom(rows, [mesh], true), [line])
  assert.equal(positionsRead, 2, 'the real getter reuses this.dimensions on every later access')
})

test('with indices every line names the mesh of every placed copy; without them the lines are the same as before (G-S1 parts table)', () => {
  const meshes = [mk('Block', box(10, 20, 30)), mk('Pin', box(2, 2, 9)), mk('Block', box(10, 20, 30, { turn: 1, move: [9, 9, 9] })), mk('Block', box(10, 20, 30, { move: [40, 0, 0] }))]
  const rows = [leaf('Block', 0), leaf('Pin', 1), leaf('Block', 2), leaf('Block', 3)]
  const ix = buildBom(rows, meshes, false, true)
  assert.deepEqual(ix, [{ path: '', name: 'Block', count: 3, meshes: [0, 2, 3] }, { path: '', name: 'Pin', count: 1, meshes: [1] }])
  assert.deepEqual(buildBom(rows, meshes), ix.map(({ meshes: _m, ...l }) => l))
  const both = buildBom(rows, meshes, true, true)
  assert.deepEqual(both.map((l) => l.meshes), [[0, 2, 3], [1]])
  assert.ok(both[0].ext && both[0].ext.length === 3)
  for (const l of ix) assert.equal(l.meshes.length, l.count)
})
