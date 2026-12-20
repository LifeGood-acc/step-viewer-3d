import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const [kernelRoot, recipePath, output] = process.argv.slice(2)
const fromKernel = (file) => import(pathToFileURL(join(kernelRoot, file)).href)
const { loadOcct } = await fromKernel('tools/precise.mjs')
const { buildPlanOcc } = await fromKernel('editor/src/kernel-occt.js')
const { parseRecipe, planRecipe } = await fromKernel('editor/src/recipe.js')
const { R, oc } = await loadOcct()
const text = readFileSync(recipePath, 'utf8')
const recipe = JSON.parse(text)
const plan = planRecipe(parseRecipe(text))
const [blank, round, bevel, pocket, holes] = plan.steps
if (plan.engine !== 'precise' || blank?.type !== 'box' || round?.type !== 'fillet' ||
    bevel?.type !== 'chamfer' || pocket?.type !== 'extrude' || pocket.op !== 'cut' ||
    holes?.type !== 'hole' || !holes.shape.counterbore || holes.placements.length !== 4) {
  throw new Error('Expected the Precise milled enclosure and its four counterbored screw locations')
}

const [length, width, height] = blank.shape.size
const diameter = holes.shape.d
const lidHeight = 4
const lidTop = height + lidHeight
const lidName = 'Enclosure lid'
const lidFeatures = [
  { type: 'box', size: [length - 1, width - 1, lidHeight] },
  { type: 'fillet', radius: round.shape.radius - 0.5, edges: 'parallel-z' },
  { type: 'chamfer', size: 0.65, edges: 'top' },
  ...holes.placements.map(({ t: [x, y] }) => ({ type: 'hole', d: diameter + 0.35, depth: 'through', at: [x, y, 0] }))
]
const solid = (name, features) => buildPlanOcc(R, oc,
  planRecipe(parseRecipe(JSON.stringify({ format: '3dparam', version: 1, engine: 'precise', name, features }))))
const body = buildPlanOcc(R, oc, plan)
const lid = solid(lidName, lidFeatures)
const hex = Array.from({ length: 6 }, (_, i) => [2.4 * Math.cos(i * Math.PI / 3), 2.4 * Math.sin(i * Math.PI / 3)])
const screw = solid('Socket screw', [
  { type: 'cylinder', h: 13, d: diameter - 0.2 },
  { type: 'cylinder', h: 3.8, d: holes.shape.counterbore.d - 2.7, at: [0, 0, 12.8] },
  { type: 'chamfer', size: 0.44, edges: 'top' },
  { type: 'extrude', op: 'cut', h: 2.6, at: [0, 0, 14.5], profile: { kind: 'polygon', points: hex } }
])
const exports = [
  { shape: body.shape, name: recipe.name },
  { shape: lid.shape.clone().translate([0, 0, height]), name: lidName },
  ...holes.placements.map(({ t: [x, y] }, i) => ({
    shape: screw.shape.clone().translate([x, y, lidTop - 12.8]), name: `Socket screw ${i + 1}`
  }))
]
try {
  const blob = R.exportSTEP(exports.map((part) => ({ ...part, color: '#b0b8c5' })))
  writeFileSync(output, Buffer.from(await blob.arrayBuffer()))
  console.log(`STEP export: ${exports.map(({ name }) => name).join(', ')}`)
} finally {
  for (const { shape } of exports.slice(1)) shape.delete()
  for (const item of [body, lid, screw]) item.dispose()
}
