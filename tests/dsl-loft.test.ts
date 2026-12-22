import assert from 'node:assert/strict'
import test from 'node:test'
import { Vector3 } from 'three'
import { makeNode, projectSchema } from '../src/core.ts'
import { LoftBuffer } from '../src/dsl-loft.ts'
import { DslError, Reader, type Statement, type Token } from '../src/dsl-syntax.ts'
import { buildGeometry } from '../src/geometry.ts'

const loft: Token = { text: 'loft', line: 2, column: 1 }

// Exercise the same Reader contract as the compiler without requiring a full program.
function add(buffer: LoftBuffer, line: number, text: string, nested = false) {
  const tokens = Array.from(text.matchAll(/\S+/g), (m) => ({
    text: m[0],
    line,
    column: m.index + 1,
  }))
  const statement: Statement = nested ? { tokens, body: [] } : { tokens }
  const reader = new Reader(tokens, new Map([['width', 0.2]]))
  reader.take()
  buffer.add(reader, statement)
  reader.done()
}

test('closed elliptical loft has outward winding, separate flat caps and a seamless position loop', () => {
  const segments = 12
  const stride = segments + 1
  const buffer = new LoftBuffer(segments, true)
  add(buffer, 3, 'ring -1 [2,1]')
  add(buffer, 4, 'ring 0 [2,1]')
  add(buffer, 5, 'ring 3 [2,1]')
  const node = makeNode('mesh', 'elliptic')
  node.geometry = buffer.build(loft)
  projectSchema.parse({ version: 1, name: 'Test', background: '#222222', nodes: [node] })
  const { vertices, faces, uv } = node.geometry
  assert.ok(vertices && faces && uv)
  assert.equal(vertices.length, 5 * stride)
  assert.equal(faces.length, 6 * segments)
  assert.equal(uv.length, vertices.length)
  assert.ok(uv.flat().every((x) => x >= 0 && x <= 1))
  for (const [i, v] of [0, 0.25, 1].entries()) {
    const a = i * stride
    assert.deepEqual(vertices[a], vertices[a + segments])
    assert.deepEqual(uv[a], [0, v])
    assert.deepEqual(uv[a + segments], [1, v])
  }

  const edges = new Map<string, number>()
  let volume = 0
  for (const [i, j, k] of faces) {
    const a = new Vector3(...vertices[i])
    const b = new Vector3(...vertices[j])
    const c = new Vector3(...vertices[k])
    const normal = b.clone().sub(a).cross(c.clone().sub(a))
    if (i < 3 * stride) {
      assert.ok(j < 3 * stride && k < 3 * stride)
      assert.ok(normal.x * a.x + normal.z * a.z > 0)
    } else {
      assert.ok(j >= 3 * stride && k >= 3 * stride)
      assert.ok(normal.y * a.y > 0)
    }
    volume += a.dot(normal) / 6
    // After welding identical positions for this check, each directed edge
    // must occur once and have a matching reverse on the adjacent triangle.
    for (const [u, v] of [[i, j], [j, k], [k, i]]) {
      const edge = vertices[u].join(',') + '/' + vertices[v].join(',')
      edges.set(edge, (edges.get(edge) ?? 0) + 1)
    }
  }
  for (const [edge, count] of edges) {
    assert.equal(count, 1)
    assert.equal(edges.get(edge.split('/').reverse().join('/')), 1)
  }
  const area = segments * Math.sin((2 * Math.PI) / segments)
  assert.ok(Math.abs(volume - area * 4) < 1e-10)

  const geometry = buildGeometry(node, new Map())
  const normals = geometry.getAttribute('normal')
  for (let i = 0; i < vertices.length; i++)
    assert.equal(normals.getY(i), i < 3 * stride ? 0 : i < 4 * stride ? -1 : 1)
  geometry.dispose()
})

test('open rings accept expressions and units with an absolute right-handed twist and local XZ center', () => {
  const buffer = new LoftBuffer(8, false)
  add(buffer, 3, 'ring 0 [$width,10cm] center [1,2] twist 90deg')
  add(buffer, 4, 'ring 5cm [0.3,0.1] twist -45 center [1.1,2]')
  add(buffer, 5, 'ring 100mm [0.2,0.1]')
  const { vertices, faces, uv } = buffer.build(loft)
  assert.ok(vertices && faces && uv)
  assert.equal(vertices.length, 27)
  assert.equal(faces.length, 32)
  assert.deepEqual(vertices[0], [1, 0, 1.8])
  assert.deepEqual(vertices[2], [0.9, 0, 2])
  assert.ok(Math.abs(vertices[9][0] - 1.1 - 0.3 * Math.SQRT1_2) < 1e-12)
  assert.ok(Math.abs(vertices[9][2] - 2 - 0.3 * Math.SQRT1_2) < 1e-12)
  assert.deepEqual(vertices[18], [0.2, 0.1, 0])
  assert.deepEqual(uv[9], [0, 0.5])
  assert.deepEqual(vertices[9], vertices[17])
  for (const [a, b, c] of faces) {
    const rows: Set<number> = new Set([vertices[a][1], vertices[b][1], vertices[c][1]])
    assert.equal(rows.size, 2)
  }
})

test('loft diagnostics identify malformed fields, nested geometry and precision loss', () => {
  for (const segments of [2, 3.5, 129, NaN]) assert.throws(() => new LoftBuffer(segments, true), /segments/)
  const invalid = [
    'ring 1 [0,1]', 'ring 1 [1,-2]', 'ring 1 [1]', 'ring 1 [1,2,3]',
    'ring 10001 [1,1]', 'ring 1 [1,1] center [0,10001]',
    'ring 1 [1,1] twist 0 twist 10', 'ring 1 [1,1] center [0,0] center [0,1]',
    'ring 1 [1,1] angle 30', 'ring 1 [1,1] twist', 'v [0,0,0]',
  ]
  const buffer = new LoftBuffer(8, false)
  for (const text of invalid)
    assert.throws(() => add(buffer, 5, text), (e) => e instanceof DslError && e.token.line === 5)
  assert.throws(() => add(buffer, 6, 'ring 1 [1,1]', true), /L6:1/)
  add(buffer, 7, 'ring 1 [1,1]')
  assert.throws(() => buffer.build(loft), /L2:1.*two rings/)
  for (const y of ['0', '1', '1.000000001'])
    assert.throws(() => add(buffer, 8, 'ring ' + y + ' [1,1]'), /L8:6.*increase/)
  add(buffer, 9, 'ring 2 [1,1] center [10000,0]')
  assert.throws(() => buffer.build(loft), /L9:1.*vertex/)
  const tiny = new LoftBuffer(8, true)
  add(tiny, 3, 'ring 0 [1,1]')
  add(tiny, 4, 'ring 1 [0.000001,1] center [9000,0]')
  assert.throws(() => tiny.build(loft), /L4:1.*precision/)
})

test('vertex budget counts the seam and both optional cap fans', () => {
  for (const caps of [true, false]) {
    const buffer = new LoftBuffer(127, caps)
    const count = caps ? 30 : 32
    for (let i = 0; i < count; i++) add(buffer, i + 3, 'ring ' + i + ' [1,1]')
    const mesh = buffer.build(loft)
    assert.equal(mesh.vertices?.length, 4096)
    assert.ok(mesh.faces!.every((face) => face.every((i) => i >= 0 && i < 4096)))
    assert.throws(() => add(buffer, 40, 'ring 35 [1,1]'), /L40:1.*4096/)
  }
})
