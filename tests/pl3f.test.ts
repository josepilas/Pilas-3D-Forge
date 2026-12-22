import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import test from 'node:test'
import { Group, Mesh, Object3D } from 'three'
import { Engine, type Project } from '../src/core'
import { empty } from '../src/demos'
import { buildGeometry, place } from '../src/geometry'
import { inspectAssembly } from '../src/qa'
import { compileDSL } from '../src/dsl'
import { submitProgram, standaloneSource } from '../src/dsl-source'
import { bindParameters } from '../src/dsl-parameters'

const compile = (body: string) => compileDSL('pilas 1\n' + body, empty())
function audit(project: Project) {
  const root = new Group()
  const nodes = new Map(project.nodes.map((n) => [n.id, n]))
  const objects = new Map<string, Object3D>()
  for (const node of project.nodes) {
    const obj = node.geometry ? new Mesh(buildGeometry(node, nodes)) : new Group()
    obj.userData.pilasComponentId = node.id
    obj.visible = node.visible
    place(obj, node)
    objects.set(node.id, obj)
  }
  for (const node of project.nodes)
    (node.parent ? objects.get(node.parent)! : root).add(objects.get(node.id)!)
  return inspectAssembly(root, project.spec)
}

test('overrides preserve comments, quoted text, multiple statements and source replay', () => {
  const program =
    '\uFEFF// param h = 100\r\npilas 1; scene "param h = 10"; param h = (2 * 5cm) range 4cm 20cm; param w = ($h*2)\r\nbox slab size [$w,$h,10cm]'
  const e = new Engine(empty())
  const preview = submitProgram(e, program, 0, true, { h: 0.12 })
  assert.equal(e.project.nodes.length, 0)
  assert.deepEqual(
    preview.parameters.map((p) => p.value),
    [0.12, 0.24],
  )
  assert.equal(standaloneSource(e.project), undefined)
  submitProgram(e, program, 0, false, { h: 0.12 })
  const source = standaloneSource(e.project)!
  assert.match(source, /param h = 0\.12 range 4cm 20cm/)
  assert.match(source, /\/\/ param h = 100/)
  assert.equal(e.project.name, 'param h = 10')
  assert.equal(e.project.nodes[0].geometry!.width, 0.24)
  assert.deepEqual(compileDSL(source, empty()).project, e.project)
})

test('invalid parameters and part recursion fail atomically with diagnostics', () => {
  const e = new Engine(empty())
  const source = 'pilas 1; param span = 15cm range .1 .2; box b width $span'
  assert.throws(() => submitProgram(e, source, 0, false, { span: 0.25 }), /must be in/)
  assert.throws(() => submitProgram(e, source, 0, false, { typo: 0.12 }), /Unknown parameter/)
  assert.throws(() => bindParameters(source, { span: NaN }), /numeric parameters/)
  for (const text of [
    'group g { param span = 5 }',
    'param length = 2 range 5 1',
    'param constructor = 2',
    'part foo x x { box @-b }; place foo as b with [1,2]',
    'part x { place x as @-x }; place x as start',
    'part x { place y as @-y }; part y { place x as @-x }; place x as start',
    'part leg h {box @-body height $h}; place leg as a',
    'if 1 == 1 { let hidden = 1 }; box b width $hidden',
    'loft b caps error { ring 0 [1,1]; ring 1 [1,1] }',
    'loft b { ring 1 [1,1]; ring 1 [2,3] }',
    'part x {box @-base}; place x as a; place x as a',
  ])
    assert.throws(() => submitProgram(e, 'pilas 1\n' + text, 0), /L2:/)
  assert.equal(e.revision, 0)
  assert.equal(e.canUndo, false)
})

test('nested placements inherit definition scope with local arguments and generated IDs', () => {
  const { project, measurements } = compile(`let r = 2cm
 material paint color #612da7
 part pin h { cylinder @-body height $h radius $r radiusTop $r mat paint }
 part pair height { repeat i 2 { place pin as @-p$i with [$height] at [$i*0.2,0,0] } }
 group group1 { place pair as front with [14cm] }
 place pair as back with [24cm] at [0,0,-1]
 measure h back size.y`)
  assert.equal(project.nodes.find((n) => n.id === 'front-p0-body')!.parent, 'front-p0')
  assert.equal(project.nodes.find((n) => n.id === 'back-p1-body')!.material!.color, '#612da7')
  assert.ok(Math.abs(measurements[0].value - 0.24) < 1e-6)
})

test('PL3F chair fits at both width extremes, including optional cushion and detached support failure', async () => {
  const source = await readFile('examples/chair.pl3f', 'utf8')
  for (const largura of [0.44, 0.68]) {
    const e = new Engine(empty())
    const almofada = Number(largura > 0.5)
    const result = submitProgram(e, source, 0, false, { largura, altura: almofada ? 0.44 : 0.34, almofada })
    assert.ok(Math.abs(result.measurements.find((m) => m.name === 'larguraFinal')!.value - largura) < 1e-6)
    assert.equal(
      e.project.nodes.some((n) => n.id === 'cushion'),
      !!almofada,
    )
    assert.equal(audit(e.project).overall_status, 'PASS')
    submitProgram(e, 'pilas 1; move p0 by [0,3cm,0]', 1)
    assert.equal(audit(e.project).overall_status, 'FAIL')
    e.undo()
    assert.ok(standaloneSource(e.project))
  }
})

test('loft sculpture uses the requested final height and all registered assembly contacts', async () => {
  const source = await readFile('examples/twist.pl3f', 'utf8')
  const e = new Engine(empty())
  const { measurements } = submitProgram(e, source, 0, false, { altura: 0.4, torcao: 200 })
  assert.ok(Math.abs(measurements.find((m) => m.name === 'total')!.value - 0.4) < 1e-5)
  assert.equal(e.project.nodes.filter((n) => n.kind === 'mesh').length, 3)
  assert.equal(audit(e.project).overall_status, 'PASS')
})
