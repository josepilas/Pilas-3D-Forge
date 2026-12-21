import assert from 'node:assert/strict'
import test from 'node:test'
import {
  commandJsonSchema,
  commandSchema,
  Engine,
  makeNode,
  projectSchema,
  type Project,
} from '../src/core.ts'

const empty: Project = { version: 1, name: 'Studio', background: '#101520', nodes: [] }
const add = (kind: string, id: string, props = {}) => ({ op: 'add', node: { kind, id, ...props } })
const change = (id: string, patch: object) => ({ op: 'update', id, patch })

test('a single transaction supports forward references, component defaults and partial updates', () => {
  const engine = new Engine(empty)
  engine.apply(
    [
      add('box', 'plate', { parent: 'assembly', geometry: { depth: 0.2 }, material: { color: '#d6144c' } }),
      add('group', 'assembly'),
      add('camera', 'shot', { camera: { fov: 55 } }),
      add('spot', 'key', { light: { angle: 24 } }),
      change('plate', { material: { roughness: 0.25 }, geometry: { bevel: 0.03 } }),
      { op: 'scene', name: 'Bench' },
    ],
    0,
  )
  assert.equal(engine.revision, 1)
  assert.equal(engine.selected, 'key')
  const [plate, , shot, key] = engine.project.nodes
  assert.deepEqual(plate.geometry, { depth: 0.2, width: 1, height: 1, bevel: 0.03 })
  assert.equal(plate.material?.color, '#d6144c')
  assert.equal(plate.material?.roughness, 0.25)
  assert.equal(shot.camera?.fov, 55)
  assert.equal(key.light?.angle, 24)
  assert.ok(Object.isFrozen(plate.material))
  assert.ok(Object.isFrozen(shot.camera?.target))
  assert.deepEqual(projectSchema.parse(JSON.parse(JSON.stringify(engine.project))), engine.project)
  assert.equal(engine.project.name, 'Bench')
  engine.undo()
  assert.deepEqual(engine.project, empty)
  assert.equal(engine.revision, 2)
  engine.redo()
  assert.equal(engine.revision, 3)
  assert.equal(engine.selected, 'key')
})

test('stale and invalid transactions roll back state, selection, revision and redo stack', () => {
  const engine = new Engine(empty)
  engine.apply([add('box', 'base')], 0)
  engine.apply([add('tube', 'path')], 1)
  engine.undo()
  const saved = engine.project
  assert.throws(() => engine.apply([add('box', 'new')], 1), /Stale revision/)
  assert.throws(() => engine.select('missing'), /Unknown node/)
  for (const op of [
    add('sphere', 'base'),
    add('camera', 'dup', { position: [0, 0, 0] }),
    add('point', 'bulb', { rotation: [0, 10, 0] }),
    change('base', { position: [Infinity, 0, 0] }),
    change('base', { scale: [1, 0, 1] }),
    change('base', { kind: 'sphere' }),
    change('base', { id: 'renamed' }),
    change('base', { geometry: { depth: -1 } }),
    change('base', { geometry: { radius: 3 } }),
    change('base', { camera: { fov: 90 } }),
    change('base', { parent: 'missing' }),
    { op: 'remove', id: 'missing' },
    { op: 'script', body: 'alert(1)' },
    JSON.parse('{"op":"update","id":"base","patch":{"__proto__":{}}}'),
  ]) {
    assert.throws(() => engine.apply([add('box', 'new'), op], 3), JSON.stringify(op))
    assert.equal(engine.project, saved)
    assert.equal(engine.selected, 'base')
    assert.equal(engine.revision, 3)
    assert.equal(engine.canRedo, true)
  }
  engine.apply([change('base', { visible: false })], 3)
  assert.equal(engine.canRedo, false)
  assert.throws(() => engine.redo())
})

test('group duplication remaps Boolean dependencies and removal cascades safely', () => {
  const engine = new Engine(empty)
  engine.apply(
    [
      add('group', 'start'),
      add('group', 'tool', { parent: 'start' }),
      add('box', 'part', { parent: 'tool', visible: false }),
      add('cylinder', 'cutter', { parent: 'tool', visible: false }),
      add('boolean', 'out', { parent: 'tool', geometry: { left: 'part', right: 'cutter' } }),
      { op: 'duplicate', id: 'start', newId: 'copy', offset: [2, 0, 0] },
    ],
    0,
  )
  const nodes = engine.project.nodes
  assert.equal(nodes.length, 10)
  assert.deepEqual(nodes[5].position, [2, 0, 0])
  assert.equal(nodes[9].parent, 'copy-1')
  assert.deepEqual(nodes[9].geometry, { operation: 'subtract', left: 'copy-2', right: 'copy-3' })
  assert.throws(() => engine.apply([{ op: 'remove', id: 'part' }], 1), /closed primitive/)
  assert.throws(() => engine.apply([change('start', { parent: 'tool' })], 1), /cycle/)
  assert.throws(() => engine.apply([change('out', { geometry: { right: 'copy-4' } })], 1), /closed primitive/)
  engine.select('part')
  engine.apply([{ op: 'remove', id: 'start' }], 1)
  assert.equal(engine.selected, null)
  assert.equal(engine.project.nodes.length, 5)
  engine.undo()
  assert.equal(engine.selected, 'part')
})

test('invalid procedural parameters fail before rendering', () => {
  const engine = new Engine(empty)
  for (const command of [
    add('box', 'a', { geometry: { bevel: 0.5 } }),
    add('torus', 'a', { geometry: { tube: 2 } }),
    add('capsule', 'a', { geometry: { radius: 0.6 } }),
    add('extrude', 'a', {
      geometry: {
        profile: [
          [0, 0],
          [1, 1],
          [1, 0],
          [0, 1],
        ],
      },
    }),
    add('lathe', 'a', {
      geometry: {
        profile: [
          [-1, 0],
          [0, 0],
        ],
      },
    }),
    add('tube', 'a', {
      geometry: {
        path: [
          [0, 1, 0],
          [0, 1, 0],
        ],
      },
    }),
    add('boolean', 'a'),
  ])
    assert.throws(() => engine.apply([command], 0), JSON.stringify(command))
  assert.equal(engine.revision, 0)
})

test('custom mesh, texture and GLB keys are editable while malformed buffers and URLs are rejected', () => {
  const engine = new Engine(empty)
  const vertices = [
    [0, 0, 0],
    [1, 0, 0],
    [0, 1, 0],
  ]
  engine.apply(
    [
      add('mesh', 'patch', {
        geometry: { vertices, faces: [[0, 1, 2]] },
        material: { texture: 'wood', repeat: 2 },
      }),
      add('model', 'imported', { asset: 'glb-1' }),
    ],
    0,
  )
  vertices[0][0] = 1000
  assert.equal(engine.project.nodes[0].geometry?.vertices?.[0][0], 0)
  for (const invalid of [
    change('patch', { geometry: { faces: [[0, 1, 3]] } }),
    change('patch', { geometry: { faces: [[0, 1, 1]] } }),
    change('patch', {
      geometry: {
        uv: [
          [0, 0],
          [0, 1],
          [1, 1],
          [1, 0],
        ],
      },
    }),
    change('patch', { material: { texture: 'https://example.org/pixel' } }),
    change('imported', { asset: '../file.glb' }),
    change('imported', { geometry: { width: 1 } }),
  ])
    assert.throws(() => engine.apply([invalid], 1))
  engine.apply(
    [
      change('patch', {
        material: { texture: null },
        geometry: {
          uv: [
            [0, 0],
            [0, 1],
            [1, 1],
          ],
        },
      }),
      change('imported', { asset: 'glb-2', material: { roughness: 1 } }),
    ],
    1,
  )
  assert.equal(engine.project.nodes[0].material?.texture, null)
  assert.equal(engine.project.nodes[1].asset, 'glb-2')
  assert.equal(engine.project.nodes[1].material?.roughness, 1)
  assert.equal(engine.project.nodes[1].material?.opacity, 1)
})

test('renderer rejection keeps both history stacks intact on apply, replace, undo and redo', () => {
  let reject = true
  const calls: (string | null)[] = []
  const engine = new Engine(empty, (project, selection) => {
    assert.ok(Object.isFrozen(project))
    calls.push(selection)
    if (reject) throw new Error('Renderer error')
  })
  engine.select(null)
  assert.deepEqual(calls, [])
  assert.throws(() => engine.apply([add('box', 'a')], 0), /Renderer error/)
  assert.throws(() => engine.replace({ ...empty, name: 'New' }), /Renderer error/)
  assert.equal(engine.canUndo, false)
  reject = false
  engine.apply([add('box', 'a')], 0)
  reject = true
  assert.throws(() => engine.undo(), /Renderer error/)
  assert.equal(engine.canRedo, false)
  assert.equal(engine.selected, 'a')
  reject = false
  engine.undo()
  reject = true
  assert.throws(() => engine.redo(), /Renderer error/)
  assert.equal(engine.revision, 2)
  assert.equal(engine.canUndo, false)
  reject = false
  engine.redo()
  assert.equal(engine.revision, 3)
  assert.deepEqual(calls, ['a', null, 'a', null, null, 'a', 'a'])
})

test('large named assemblies work within explicit resource limits', () => {
  const engine = new Engine(empty)
  const bones = Array.from({ length: 206 }, (_, i) => add('capsule', `bone_${i}`))
  assert.throws(() => engine.apply(bones, 0))
  engine.apply(bones.slice(0, 128), 0)
  engine.apply(bones.slice(128), 1)
  assert.equal(engine.project.nodes.length, 206)
  assert.throws(
    () =>
      engine.apply(
        Array.from({ length: 9 }, (_, i) => add('point', `light_${i}`)),
        2,
      ),
    /lights/,
  )
  const dense = Array.from({ length: 100 }, (_, i) => add('sphere', `s${i}`, { geometry: { segments: 128 } }))
  assert.throws(() => engine.apply(dense, 2), /Geometry budget/)
  assert.throws(() =>
    engine.replace({ ...empty, nodes: Array.from({ length: 1025 }, (_, i) => makeNode('box', `b${i}`)) }),
  )
  assert.equal(engine.revision, 2)
})

test('machine-readable input schema covers all commands and strict project parsing round-trips', () => {
  assert.equal(commandJsonSchema.oneOf?.length, 5)
  assert.ok(commandSchema.safeParse(add('sphere', 'part')).success)
  assert.ok(!commandSchema.safeParse(add('sphere', 'part', { unknown: true })).success)
  const lathe = makeNode('lathe', 'vase')
  lathe.geometry!.profile![0][1] = -3
  assert.equal(makeNode('lathe', 'vase').geometry!.profile![0][1], -0.5)
  assert.deepEqual(projectSchema.parse({ ...empty, nodes: [lathe] }).nodes[0], lathe)
})
