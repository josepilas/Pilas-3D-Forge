import assert from 'node:assert/strict'
import test from 'node:test'
import { executeDraft, makeNode, type Project } from '../src/core'
import { empty } from '../src/demos'
import { Reader, parseSource } from '../src/dsl-syntax'
import { SpatialSolver } from '../src/dsl-spatial'

// The compiler consumes the verb and the output variable before dispatching.
function reader(args: string) {
  const [line] = parseSource('pilas 1\n' + args)
  return new Reader(
    line.tokens,
    new Map([
      ['gap', 0.015],
      ['i', 1],
    ]),
  )
}

function fixture(project: Project) {
  const solver = new SpatialSolver(project)
  return {
    measure: (text: string) => solver.measure(reader(text)),
    snap: (text: string) => solver.snap(reader(text)),
  }
}

function near(actual: number, expected: number) {
  assert.ok(Math.abs(actual - expected) < 1e-6, `Expected ${actual} to be close to ${expected}`)
}

test('measures transformed vertices instead of the rotated corners of a local box', () => {
  const base = makeNode('group', 'base')
  base.position = [4, 3, 2]
  base.rotation = [0, 0, 90]
  base.scale = [2, 3, 4]
  const triangle = makeNode('mesh', 'tri_1')
  triangle.parent = 'base'
  triangle.geometry = {
    vertices: [
      [0, 0, 0],
      [2, 0, 0],
      [0, 2, 0],
    ],
    faces: [[0, 1, 2]],
  }
  triangle.rotation = [0, 0, 45]
  const { measure } = fixture({ ...empty(), nodes: [triangle, base] })
  near(measure('tri_$i min.x'), 4 - 3 * Math.SQRT2)
  near(measure('tri_1 max.x'), 4)
  near(measure('base center.z'), 2)
  near(measure('base size.z'), 0)
  near(measure('base size.y'), 4 * Math.SQRT2)
  near(measure('base center.y'), 3)
})

test('group bounds include visible descendants and follow subsequent mutations of the draft', () => {
  const g = makeNode('group', 'frame')
  const nested = makeNode('group', 'bracket')
  nested.parent = g.id
  nested.position = [0, 2, 0]
  const a = makeNode('sphere', 'ball')
  a.parent = nested.id
  const b = makeNode('box', 'base')
  b.parent = g.id
  const ignored = makeNode('model', 'hidden')
  ignored.asset = 'local'
  ignored.parent = g.id
  ignored.visible = false
  const draft = { ...empty(), nodes: [g, nested, a, b, ignored] }
  const { measure, snap } = fixture(draft)
  near(measure('frame size.y'), 3)
  const patch = snap('bracket bottom to base top')
  assert.deepEqual(patch, { op: 'update', id: 'bracket', patch: { position: [0, 1, 0] } })
  near(measure('frame size.y'), 3)
  executeDraft(draft, patch, null)
  near(measure('frame size.y'), 2)
  executeDraft(draft, { op: 'remove', id: 'bracket' }, null)
  near(measure('frame size.y'), 1)
  assert.throws(() => measure('ball center.y'), /Unknown node/)
})

test('orphan vertices cannot enlarge a mesh or change the snapped face position', () => {
  const panel = makeNode('mesh', 'panel')
  panel.geometry = {
    vertices: [
      [0, 0, 0],
      [1, 0, 0],
      [0, 1, 0],
      [30, -80, 40],
    ],
    faces: [[0, 1, 2]],
  }
  const draft = { ...empty(), nodes: [panel, makeNode('box', 'base')] }
  const { measure, snap } = fixture(draft)
  near(measure('panel max.x'), 1)
  near(measure('panel min.y'), 0)
  near(measure('panel size.z'), 0)
  executeDraft(draft, snap('panel bottom to base top'), null)
  near(measure('panel min.y'), 0.5)
  near(measure('panel center.x'), 0)
})

test('masked world snap inverts rotated scaled parents, including nested shear and a translated pivot', () => {
  const rig = makeNode('group', 'rig')
  rig.scale = [1.5, 2, 0.8]
  rig.rotation = [30, 5, 14]
  rig.position = [4, 5, 6]
  const frame = makeNode('group', 'frame')
  frame.parent = rig.id
  frame.scale = [1.1, 0.55, 1.7]
  frame.rotation = [-25, 37, 41]
  const body = makeNode('box', 'body')
  body.rotation = [0, 40, 0]
  body.parent = frame.id
  body.position = [1, 2, 3]
  const room = makeNode('group', 'room')
  room.position = [-1, 4, -2]
  room.scale = [3, 4, 1]
  const support = makeNode('box', 'support')
  support.parent = room.id
  support.position = [0, 1, -2]
  const draft = { ...empty(), nodes: [rig, frame, body, room, support] }
  const { measure, snap } = fixture(draft)
  const x = measure('body center.x')
  const z = measure('body center.z')
  const height = measure('body size.y')
  executeDraft(draft, snap('body bottom to support top offset [2,$gap,3] axes y'), null)
  near(measure('body min.y'), 10.015)
  near(measure('body center.x'), x)
  near(measure('body center.z'), z)
  near(measure('body size.y'), height)
  executeDraft(draft, snap('body right to support left axes zx offset [-2cm,2m,4cm]'), null)
  near(measure('body max.x'), -2.52)
  near(measure('body min.y'), 10.015)
  near(measure('body center.z'), -3.96)
  executeDraft(draft, snap('body back to support front'), null)
  near(measure('body min.z'), -3.5)
  near(measure('body center.y'), 8)
  near(measure('body center.x'), -1)
})

test('rejects ambiguous graph edits, unresolved ancestors and unsupported geometry', () => {
  const root = makeNode('group', 'root1')
  const nested = makeNode('group', 'nested')
  nested.parent = root.id
  const child = makeNode('box', 'child')
  child.parent = nested.id
  const { measure, snap } = fixture({ ...empty(), nodes: [root, nested, child] })
  assert.throws(() => snap('child center to child center'), /itself/)
  assert.throws(() => snap('root1 center to child center'), /descendant/)
  assert.throws(() => snap('child center to root1 center'), /descendant/)
  nested.visible = false
  assert.throws(() => measure('root1 size.x'), /No visible geometry/)
  assert.throws(() => measure('child size.x'), /Hidden parent/)
  nested.visible = true
  root.parent = 'nested'
  assert.throws(() => measure('root1 size.x'), /cycle/)
  root.parent = 'missing'
  assert.throws(() => measure('child size.x'), /parent group/)
  for (const kind of ['model', 'boolean', 'camera', 'point'] as const) {
    const group = makeNode('group', 'grp')
    const node = makeNode(kind, 'part')
    node.parent = group.id
    const query = fixture({ ...empty(), nodes: [group, node] })
    assert.throws(() => query.measure('grp max.y'), /Unsupported/)
  }
})

test('invalid fields, offsets, axis masks, shapes and local position overflow are rejected at source tokens', () => {
  const a = makeNode('box', 'a')
  const b = makeNode('box', 'b')
  const { measure, snap } = fixture({ ...empty(), nodes: [a, b] })
  for (const args of ['a foo.x', 'a min.w', 'a size.x trailing', 'missing min.x']) {
    assert.throws(() => measure(args), /^DslError: L2:/)
  }
  for (const args of [
    'a corner to b center',
    'a top b bottom',
    'a top to b front axes zz',
    'a top to b bottom axes xq',
    'a top to b bottom axes x axes y',
    'a top to b bottom offset [1,2]',
    'a top to b bottom trailing',
    'a top to b bottom offset [0,0,0] offset [1,2,3]',
    'a top to b bottom offset [0,0,10001]',
  ])
    assert.throws(() => snap(args), /^DslError: L2:/)
  a.geometry!.bevel = 1
  assert.throws(() => measure('a min.z'), /Bevel/)
  near(measure('b max.y'), 0.5)
})

test('bounds work before building large geometry and across repeated queries', () => {
  const g = makeNode('group', 'g')
  const nodes = Array.from({ length: 130 }, (_, i) => {
    const sphere = makeNode('sphere', 's' + i)
    sphere.parent = g.id
    sphere.geometry!.segments = 128
    return sphere
  })
  const dense = fixture({ ...empty(), nodes: [g, ...nodes] })
  assert.throws(() => dense.measure('g size.x'), /budget/)
  const single = fixture({ ...empty(), nodes: [makeNode('box', 'part')] })
  for (let i = 0; i < 1024; i++) single.measure('part max.x')
  assert.throws(() => single.measure('part max.x'), /limit/)
})
