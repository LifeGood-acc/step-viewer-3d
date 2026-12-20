import { execFileSync } from 'node:child_process'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const coverSources = fileURLToPath(new URL('./cover/', import.meta.url))

async function render() {
  const THREE = await import('three')
  const { parts, rows, modelRoot, renderer } = window.__h
  const label = 'Enclosure lid'
  const row = rows.findIndex(({ name }) => name === label)
  const element = document.querySelector(`.part[data-i="${row}"]`)
  if (parts.length !== 6 || !element || rows[row].meshes.length !== 1) {
    throw new Error(`Expected the six assembly parts and the lid row: ${rows.map(({ name }) => name).join(', ')}`)
  }
  element.click()
  if (element.getAttribute('aria-selected') !== 'true') throw new Error('Select the enclosure lid')
  const [selected] = rows[row].meshes

  const scene = new THREE.Scene()
  modelRoot.updateWorldMatrix(true, true)
  const fromWorld = modelRoot.matrixWorld.clone().invert()
  const meshes = parts.map(({ name, obj }, i) => {
    const material = new THREE.MeshStandardMaterial({
      color: i === selected ? 0xda5510 : name.startsWith('Socket screw') ? 0xa5adbc : 0x929eaf,
      roughness: i === selected ? 0.36 : 0.3,
      metalness: i === selected ? 0.27 : 0.52
    })
    const mesh = new THREE.Mesh(obj.geometry, material)
    mesh.matrixAutoUpdate = false
    mesh.matrix.multiplyMatrices(fromWorld, obj.matrixWorld)
    scene.add(mesh)
    return mesh
  })

  const env = document.createElement('canvas')
  env.width = 512
  env.height = 256
  const ctx = env.getContext('2d')
  ctx.fillStyle = '#303542'
  ctx.fillRect(0, 0, env.width, env.height)
  for (const [x, y, w, h, color] of [
    [48, 30, 178, 42, '#fff3e5'],
    [300, 58, 110, 30, '#d6e8ff'],
    [427, 82, 26, 107, '#c6d5f8'],
    [127, 170, 72, 12, '#7c8395']
  ]) {
    ctx.fillStyle = color
    ctx.fillRect(x, y, w, h)
  }
  const texture = new THREE.CanvasTexture(env)
  texture.mapping = THREE.EquirectangularReflectionMapping
  texture.colorSpace = THREE.SRGBColorSpace
  scene.environment = texture
  scene.environmentIntensity = 1.08

  scene.add(new THREE.HemisphereLight(0xdfe9ff, 0x778195, 1.14))
  for (const [color, intensity, position] of [
    [0xffedda, 2.7, [-70, 100, 145]],
    [0xcbdfff, 2.45, [110, 12, 72]],
    [0xffffff, 1.55, [-55, -92, 12]]
  ]) {
    const light = new THREE.DirectionalLight(color, intensity)
    light.position.fromArray(position)
    scene.add(light)
  }

  const width = 1564
  const height = 1400
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 1000)
  camera.up.set(0, 0, 1)
  camera.position.set(132, -205, 169)
  camera.lookAt(0, 0, 12)
  camera.updateMatrixWorld()
  const bounds = new THREE.Box3()
  const toCamera = new THREE.Matrix4()
  const point = new THREE.Vector3()
  for (const mesh of meshes) {
    toCamera.multiplyMatrices(camera.matrixWorldInverse, mesh.matrix)
    const positions = mesh.geometry.getAttribute('position')
    for (let j = 0; j < positions.count; j++) {
      bounds.expandByPoint(point.fromBufferAttribute(positions, j).applyMatrix4(toCamera))
    }
  }
  const center = bounds.getCenter(new THREE.Vector3())
  const size = bounds.getSize(new THREE.Vector3())
  const halfHeight = Math.max(size.y, size.x * height / width) * 0.55
  const halfWidth = halfHeight * width / height
  camera.left = center.x - halfWidth
  camera.right = center.x + halfWidth
  camera.top = center.y + halfHeight - 4
  camera.bottom = center.y - halfHeight - 4
  camera.updateProjectionMatrix()

  // Attach the leader to a vertex on the imported lid, in the same camera as the render.
  const lid = meshes[selected]
  const positions = lid.geometry.getAttribute('position')
  let anchor, distance = Infinity
  for (let j = 0; j < positions.count; j++) {
    point.fromBufferAttribute(positions, j).applyMatrix4(lid.matrix).project(camera)
    const x = (1 + point.x) / 2
    const y = (1 - point.y) / 2
    const d = Math.hypot(x - 0.5, y - 0.68)
    if (d < distance) {
      anchor = { x, y }
      distance = d
    }
  }
  if (!anchor) throw new Error('No lid anchor in the STEP geometry')

  renderer.setPixelRatio(1)
  renderer.setSize(width, height, false)
  renderer.setClearColor(0x000000, 0)
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 0.97
  renderer.render(scene, camera)
  return {
    png: renderer.domElement.toDataURL('image/png').split(',')[1],
    callout: { label: rows[row].name, status: 'SELECTED', ...anchor },
    count: parts.length
  }
}

export default {
  title: 'STEP\nViewer 3D',
  ready: `document.documentElement.dataset.state === 'ok'`,
  file(dir) {
    if (!process.env.PRECISE_ROOT) throw new Error('Set PRECISE_ROOT to the public 3D Modeler Precise checkout (see docs/COVER.md)')
    const output = join(dir, 'enclosure.step')
    execFileSync(process.execPath, [
      join(coverSources, 'build-enclosure.mjs'),
      resolve(process.env.PRECISE_ROOT),
      join(coverSources, 'milled-enclosure.json'),
      output
    ], { stdio: 'inherit' })
    return output
  },
  render(browser) {
    return browser.ev(`(${render})()`)
  }
}
