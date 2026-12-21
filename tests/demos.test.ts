import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { Mesh, Object3D, Vector3 } from 'three'
import { Engine, type Project } from '../src/core.ts'
import { rover } from '../src/demos.ts'
import { cloneBone, isBone, skeleton } from '../src/anatomy.ts'
import { validateGlb } from '../src/assets.ts'
import { buildGeometry, place } from '../src/geometry.ts'

function worldPosition(project: Project, id: string) {
  const byId = new Map(project.nodes.map((n) => [n.id, new Object3D()]))
  for (const node of project.nodes) {
    const object = byId.get(node.id)!
    place(object, node)
    if (node.parent) byId.get(node.parent)!.add(object)
  }
  return byId.get(id)!.getWorldPosition(new Vector3())
}

test('rover validates, survives project JSON and builds finite textured geometry', () => {
  const { project } = new Engine(rover())
  const saved = JSON.stringify(project)
  assert.equal(JSON.stringify(new Engine(JSON.parse(saved)).project), saved)
  const nodes = new Map(project.nodes.map((n) => [n.id, n]))
  assert.equal(nodes.get('portrait')?.kind, 'camera')
  assert.ok(nodes.get('key')?.light)
  assert.ok(nodes.get('rim')?.light)
  const meshes = project.nodes.filter((n) => n.geometry)
  assert.ok(meshes.length > 60)
  assert.ok(meshes.some((n) => n.material?.texture === 'brushed'))
  for (const node of meshes) {
    const geometry = buildGeometry(node, nodes)
    try {
      for (const key of ['position', 'normal', 'uv']) {
        const attribute = geometry.getAttribute(key)
        assert.ok(attribute.count > 0 && attribute.array.every(Number.isFinite), node.id + ': ' + key)
      }
      geometry.computeBoundingSphere()
      assert.ok(geometry.boundingSphere!.radius > 0, node.id)
    } finally {
      geometry.dispose()
    }
  }
})

async function loadSkeleton() {
  const original = globalThis.fetch
  const bytes = new Uint8Array(await readFile(new URL('../public/anatomy/skeleton.glb', import.meta.url)))
  globalThis.fetch = async (path) => {
    assert.equal(path, './anatomy/skeleton.glb')
    return new Response(bytes)
  }
  try {
    return { project: await skeleton(), bytes }
  } finally {
    globalThis.fetch = original
  }
}

test('anatomy GLB validates and the assembled components retain geometry, FMA IDs and credits', async () => {
  const { project, bytes } = await loadSkeleton()
  const report = await validateGlb(bytes.buffer)
  assert.equal(report.numErrors, 0)
  assert.equal(report.numWarnings, 0)
  const scene = new Engine(project).project
  assert.deepEqual(new Engine(JSON.parse(JSON.stringify(scene))).project, scene)
  const models = scene.nodes.filter((n) => n.kind === 'model')
  assert.equal(models.length, 262)
  let minY = Infinity,
    maxY = -Infinity,
    triangles = 0
  const tissues = new Map<string, number>()
  for (const n of models) {
    assert.ok(n.asset && isBone(n.asset))
    const obj = cloneBone(n.asset)
    assert.ok(obj instanceof Mesh)
    assert.equal(n.asset, 'bone-' + obj.userData.fma)
    assert.match(obj.userData.copyright, /CC BY-SA 4\.0/)
    const tissue = obj.userData.tissue
    tissues.set(tissue, (tissues.get(tissue) ?? 0) + 1)
    assert.equal(obj.material.vertexColors, true)
    assert.ok(obj.geometry.getAttribute('color'))
    assert.ok(obj.geometry.getAttribute('uv'))
    const y = worldPosition(scene, n.id).y
    obj.geometry.computeBoundingBox()
    minY = Math.min(minY, y + obj.geometry.boundingBox.min.y)
    maxY = Math.max(maxY, y + obj.geometry.boundingBox.max.y)
    triangles += obj.geometry.index.count / 3
  }
  assert.ok(Math.abs(minY) < 1e-6)
  assert.ok(Math.abs(maxY - 1.7068) < 1e-6)
  assert.equal(triangles, 246960)
  assert.equal(tissues.get('bone'), 198)
  assert.equal(tissues.get('cartilage'), 36)
  assert.equal(tissues.get('tooth'), 28)
})

test('the explorer supports a localized material and light edit with undo', () => {
  const engine = new Engine(rover())
  const baseline = engine.project
  engine.apply(
    [
      { op: 'update', id: 'helmet', patch: { material: { color: '#d3ffff', texture: 'brushed' } } },
      { op: 'update', id: 'key', patch: { light: { intensity: 3.1 } } },
    ],
    0,
  )
  const nodes = new Map(engine.project.nodes.map((n) => [n.id, n]))
  assert.equal(nodes.get('helmet')?.parent, 'head')
  assert.equal(nodes.get('helmet')?.material?.texture, 'brushed')
  assert.equal(nodes.get('key')?.light?.intensity, 3.1)
  assert.deepEqual(
    nodes.get('armor'),
    baseline.nodes.find((n) => n.id === 'armor'),
  )
  engine.undo()
  assert.deepEqual(engine.project, baseline)
})

test('a joint edit moves attached components in world space around the elbow', async () => {
  const engine = new Engine((await loadSkeleton()).project)
  const baseline = engine.project
  const nodes = new Map(baseline.nodes.map((n) => [n.id, n]))
  assert.equal(baseline.nodes.filter((n) => n.name.endsWith(' rib')).length, 24)
  assert.equal(
    baseline.nodes.filter((n) => n.parent === 'spine' && n.material?.texture === 'bone').length,
    24,
  )
  for (const side of ['E', 'D']) {
    assert.equal(nodes.get('ankle-' + side)?.parent, 'knee-' + side)
    assert.equal(nodes.get('knee-' + side)?.parent, 'hip-' + side)
    assert.equal(nodes.get('wrist-' + side)?.parent, 'elbow-' + side)
    assert.equal(nodes.get('elbow-' + side)?.parent, 'shoulder-' + side)
  }
  engine.apply([{ op: 'update', id: 'elbow-E', patch: { rotation: [-65, 0, -6] } }], 0)
  for (const fixed of ['shoulder-E', 'elbow-E', 'wrist-D', 'skull']) {
    assert.deepEqual(worldPosition(engine.project, fixed), worldPosition(baseline, fixed))
  }
  const pivot = worldPosition(baseline, 'elbow-E')
  const before = worldPosition(baseline, 'wrist-E')
  const after = worldPosition(engine.project, 'wrist-E')
  assert.ok(after.distanceTo(before) > 0.1)
  assert.ok(Math.abs(after.distanceTo(pivot) - before.distanceTo(pivot)) < 1e-8)
  assert.deepEqual(
    engine.project.nodes.find((n) => n.id === 'wrist-E'),
    nodes.get('wrist-E'),
  )
  engine.undo()
  assert.deepEqual(worldPosition(engine.project, 'wrist-E'), before)
})
