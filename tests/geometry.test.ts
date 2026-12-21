import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import { computeMeshVolume } from 'three-bvh-csg'
import { makeNode, projectSchema, type ForgeNode } from '../src/core'
import { buildGeometry, place } from '../src/geometry'
import { rover } from '../src/demos'

function geometry(node: ForgeNode) {
  return buildGeometry(node, new Map())
}

function assertSurface(g: T.BufferGeometry) {
  for (const name of ['position', 'normal', 'uv']) {
    const attribute = g.getAttribute(name)
    assert.ok(attribute.count > 0)
    assert.ok(attribute.array.every(Number.isFinite))
  }
  const vertices = g.getAttribute('position')
  const a = new T.Vector3(),
    b = a.clone(),
    c = a.clone()
  const at = (i: number) => (g.index ? g.index.getX(i) : i)
  for (let i = 0; i < (g.index?.count ?? vertices.count); i += 3) {
    a.fromBufferAttribute(vertices, at(i))
    b.fromBufferAttribute(vertices, at(i + 1))
    c.fromBufferAttribute(vertices, at(i + 2))
    assert.ok(b.sub(a).cross(c.sub(a)).lengthSq() > 0, `Collapsed triangle ${i / 3} in ${g.type}`)
  }
}

test('all primitive defaults produce finite, nondegenerate triangles and UVs', () => {
  for (const kind of [
    'box',
    'plane',
    'cylinder',
    'cone',
    'torus',
    'sphere',
    'capsule',
    'tube',
    'extrude',
    'lathe',
  ] as const) {
    assertSurface(geometry(makeNode(kind, kind)))
  }
})

test('fillets and capsule caps preserve external dimensions', () => {
  for (const kind of ['box', 'extrude', 'capsule'] as const) {
    const node = makeNode(kind, kind)
    if (kind !== 'capsule') node.geometry!.bevel = 0.12
    const result = geometry(node)
    assertSurface(result)
    result.computeBoundingBox()
    const expected = kind === 'capsule' ? [0.5, 1, 0.5] : [1, 1, 1]
    assert.deepEqual(result.boundingBox!.getSize(new T.Vector3()).toArray(), expected)
    assert.deepEqual(result.boundingBox!.getCenter(new T.Vector3()).toArray(), [0, 0, 0])
  }
})

test('indexed triangles retain winding and prefer authored UVs over planar defaults', () => {
  const mesh = makeNode('mesh', 'triangle')
  mesh.geometry = {
    vertices: [
      [0, 1, 0],
      [0, 3, 0],
      [0, 1, 2],
    ],
    faces: [[0, 1, 2]],
  }
  const result = geometry(mesh)
  assertSurface(result)
  assert.deepEqual(Array.from(result.getAttribute('uv').array), [0, 0, 1, 0, 0, 1])
  assert.equal(result.getAttribute('normal').getX(0), 1)
  mesh.geometry.uv = [
    [0.5, 0.5],
    [0, 1],
    [1, 0],
  ]
  assert.deepEqual(Array.from(geometry(mesh).getAttribute('uv').array), mesh.geometry.uv.flat())
})

test('transforms use local XYZ degrees, scale before rotation, translation last', () => {
  const node = makeNode('box', 'part')
  node.position = [2, 3, 4]
  node.rotation = [0, 0, 90]
  node.scale = [2, 4, 1]
  const object = new T.Object3D()
  place(object, node)
  assert.ok(new T.Vector3(1, 0, 0).applyMatrix4(object.matrix).distanceTo(new T.Vector3(2, 5, 4)) < 1e-8)
})

test('Boolean outputs bake local transforms, including hidden operands', () => {
  const a = makeNode('box', 'a'),
    b = makeNode('box', 'b')
  a.position = [3, 0, 0]
  b.position = [3.5, 0, 0]
  a.visible = b.visible = false
  const nodes = new Map([
    ['a', a],
    ['b', b],
  ])
  for (const [operation, minX, maxX] of [
    ['union', 2.5, 4],
    ['subtract', 2.5, 3],
    ['intersect', 3, 3.5],
  ] as const) {
    const result = makeNode('boolean', 'output')
    result.geometry = { operation, left: 'a', right: 'b' }
    const shape = buildGeometry(result, nodes)
    shape.computeBoundingBox()
    assert.equal(shape.boundingBox!.min.x, minX)
    assert.equal(shape.boundingBox!.max.x, maxX)
    assert.ok(Math.abs(computeMeshVolume(shape) - (maxX - minX)) < 1e-6)
  }
})

test('the reference robot passes protocol and tessellation checks', () => {
  const project = projectSchema.parse(rover())
  const nodes = new Map(project.nodes.map((node) => [node.id, node]))
  for (const node of project.nodes) if (node.geometry) assertSurface(buildGeometry(node, nodes))
})
