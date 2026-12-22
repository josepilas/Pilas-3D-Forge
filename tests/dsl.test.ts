import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { Engine } from '../src/core'
import { empty } from '../src/demos'
import { chair } from '../src/chair'
import { compileDSL, runDSL } from '../src/dsl'
import { rememberSource, standaloneSource } from '../src/dsl-source'

const compile = (s: string) => compileDSL('pilas 1\n' + s, empty())
test('background source replays the delivered snapshot or is omitted', () => {
  const e = new Engine(chair())
  const apply = (source: string, dryRun = false) => {
    const before = e.project
    const result = runDSL(e, source, e.revision, dryRun)
    rememberSource(before, e.project, source, result)
  }
  apply('pilas 1; set seat color #0099aa')
  assert.equal(standaloneSource(e.project), undefined)
  const initial = 'pilas 1; scene "Desk"; let w = 34cm; box base width $w // base'
  apply(initial)
  apply('pilas 1; remove base', true)
  assert.equal(standaloneSource(e.project), initial)
  apply('\uFEFF// patch\r\npilas 1;   set base color #778899')
  const combined = standaloneSource(e.project)!
  assert.ok(combined.endsWith('set base color #778899'))
  assert.deepEqual(compileDSL(combined, empty()).project, e.project)
  apply('pilas 1; let w = 40cm; set base width $w')
  assert.equal(standaloneSource(e.project), undefined)
  e.undo()
  assert.equal(standaloneSource(e.project), combined)
  e.apply([{ op: 'remove', id: 'base' }], e.revision)
  assert.equal(standaloneSource(e.project), undefined)
})
test('file mode, units, comments, variables, escaped strings and nested lexical blocks', () => {
  const scene = compileDSL(
    `\uFEFF// comment
pilas 1; scene "A // B; {c}" background #0d1020
let span = (30cm + 10mm) / 2
material ebony color #26262d metalness .4 texture oak
group base name "Base de apoio" {
  repeat i 3 {
    let x = ($i - 1) * $span
    box part_$i mat ebony at [$x, max(3cm, 1mm), 0] size [100mm, 6cm, .2] bevel 2mm
  }
}
set part_2 color #000011
read depth part_1 depth
assert $depth == 0.2 "Wrong depth"
camera lens at [3,4,5] target [0,0,0] fov (pi/4)rad
view lens
select part_1`.replaceAll('\n', '\r\n'),
    empty(),
  )
  assert.equal(scene.mode, 'replace')
  assert.equal(scene.project.name, 'A // B; {c}')
  const [, a, b, c, d] = scene.project.nodes
  assert.equal(a.parent, 'base')
  assert.equal(a.position[0], -0.155)
  assert.deepEqual(b.position, [0, 0.03, 0])
  assert.equal(c.material!.color, '#000011')
  assert.equal(a.material!.color, '#26262d')
  assert.equal(a.material!.texture, 'oak')
  assert.equal(d.camera!.fov, 45)
  assert.equal(scene.selected, 'part_1')
})
test('mesh buffer, UVs, quads, vertex and face changes compile to indexed geometry', () => {
  const { project } = compile(`mesh panel {
    v [0,0,0] uv [0,0]
    v [1,0,0] uv [1,0]
    v [1,1,0] uv [1,1]
    v [0,1,0] uv [0,1]
    quad [0,1,2,3]
  }
  vertex panel 2 by [0,0,35mm]
  face panel 1 [3,0,2]
  texcoord panel 3 [0,.85]`)
  const g = project.nodes[0].geometry!
  assert.deepEqual(g.vertices![2], [1, 1, 0.035])
  assert.deepEqual(g.faces, [
    [0, 1, 2],
    [3, 0, 2],
  ])
  assert.deepEqual(g.uv![3], [0, 0.85])
})
test('curves, profiles, CSG and light parameters', () => {
  const { project } = compile(`lathe turned profile [[0,0], [1,0], [1,2], [0,2]]
profilepoint turned 2 [.4,2]
extrude plate profile [[0,0],[1,0],[1,1],[0,1]] depth 1cm
tube cable path [
[1,0,1], [0,1,0], [-1,0,1]
] radius .1
pathpoint cable 1 by [1,0,0]
box stock visible false
cylinder cutter visible false radius 1cm radiusTop 1cm height 2
boolean cut operation subtract left stock right cutter
spot key target [0,1,0] intensity 10 angle 28 color #ffff00`)
  assert.deepEqual(project.nodes[0].geometry?.profile?.[2], [0.4, 2])
  assert.deepEqual(project.nodes[2].geometry?.path?.[1], [1, 1, 0])
  assert.equal(project.nodes[5].geometry!.operation, 'subtract')
  assert.equal(project.nodes[6].light!.angle, 28)
})
test('dry runs and failed edits preserve project, selection, revision and history', () => {
  let calls = 0
  const e = new Engine(chair(), () => {
    calls++
  })
  e.select('seat')
  const before = e.project
  const source = 'pilas 1; read h seat at.y; move seat by [0,2cm,0]; set seat color #101122'
  assert.equal(runDSL(e, source, 0, true).mode, 'edit')
  assert.equal(e.project, before)
  assert.equal(calls, 0)
  assert.throws(() => runDSL(e, source + '; view missing', 0), /Unknown node/)
  assert.throws(() => runDSL(e, source, 1), /Stale/)
  assert.throws(() => runDSL(e, source + '; remove seat; move seat by [0,0,0]', 0), /Unknown node/)
  assert.equal(e.project, before)
  assert.equal(e.canUndo, false)
  assert.equal(e.selected, 'seat')
  runDSL(e, source, 0)
  assert.equal(calls, 1)
  assert.deepEqual(e.project.spec, before.spec)
  assert.equal(e.revision, 1)
  e.undo()
  assert.equal(e.project, before)
  assert.equal(e.selected, 'seat')
  assert.equal(e.canUndo, false)
  assert.throws(() => runDSL(e, 'pilas 1; set seat height -2', 2), /L1:/)
  assert.equal(e.canRedo, true)
})
test('assembly rules outlive deletion of an expected part', () => {
  const { project } = compile(`assembly chair tolerance 1mm
box seat; box leg; require seat role seat grounded; require leg role support_leg grounded
ground leg; supports leg seat gap 2mm; within leg seat faces x+,x-,z+,z-; remove leg`)
  assert.equal(project.nodes.length, 1)
  assert.equal(project.spec!.components.length, 2)
  assert.equal(project.spec!.relationships[1].maxGap, 0.002)
})
test('single step even for hundreds of generated nodes, and copy remaps hierarchy', () => {
  const e = new Engine(empty())
  runDSL(
    e,
    `pilas 1; group cluster { repeat i 160 { sphere orb_$i radius 5mm at [$i*1cm,0,0] } }
copy cluster as other by [0,1,0]; hide cluster; show cluster`,
    0,
  )
  assert.equal(e.project.nodes.length, 322)
  assert.equal(e.project.nodes.at(-1)!.parent, 'other')
  e.undo()
  assert.equal(e.project.nodes.length, 0)
  assert.equal(e.canUndo, false)
})
test('reject malformed, ambiguous, costly and executable input with source locations', () => {
  for (const [s, msg] of [
    ['scene "Bad";box x { v [0,0,0] }', /Unexpected block/],
    ['box b\nscene "Bad"', /L3:1 scene/],
    ['box b name "unclosed', /Unclosed/],
    ['group x { box b', /Unclosed/],
    ['box bad at [1,2]', /3 components/],
    ['box bad at [1,,3]', /Missing/],
    ['box a size [1,1,1] width 2', /Choose size/],
    ['material unused roughness 1.2', /L2:1 roughness/],
    ['box a in b', /invalid group/],
    ['box a; box a', /Duplicate node ID/],
    ['mesh a { v [0,0,0]; f [0,1,3] }', /Invalid vertex/],
    ['box a; vertex a 0 [0,0,0]', /No vertices/],
    ['group a in b; group b in a', /cycle/],
    ['repeat i 1025 {box b_$i}', /integer/],
    ['repeat i 200 {repeat j 200 {assert 1 == 1}}', /expanded statements/],
    ['assert 1 > 2 "gap"', /gap/],
    ['require x; attach x missing', /distinct known target/],
    ['set nowhere color #cccccc', /Unknown node/],
    ['sphere s radius process.exit(0)', /Unexpected character/],
    ['constructor fake', /Unknown instruction/],
    ['__proto__ a', /Unknown instruction/],
    ['a'.repeat(262145), /262144/],
  ] as const)
    assert.throws(() => compile(s), msg)
  assert.throws(() => compileDSL('pilas 3; sphere b', empty()), /L1:1/)
  assert.throws(() => compile('box b\n  set b typoo 5'), /L3:9 Unknown property/)
})
test('lamp source combines indexed topology, parameters, hierarchy and assembly intent', async () => {
  const program = await readFile('examples/lamp.pl3f', 'utf8')
  const { project, view } = compileDSL(program, empty())
  const shade = project.nodes.find((n) => n.id === 'pleats')!
  assert.equal(shade.geometry!.faces!.length, 96)
  assert.deepEqual(shade.geometry!.vertices![0], shade.geometry!.vertices!.at(-2))
  assert.deepEqual(shade.geometry!.uv!.at(-2), [1, 0])
  assert.equal(shade.parent, 'shade')
  assert.equal(project.spec!.components.length, 12)
  assert.equal(view, 'hero')
})

test('agent reference examples compile, including the patch on the reading light', async () => {
  const guide = await readFile('skills/3d-modeling/references/pl3f.md', 'utf8')
  const programs = [...guide.matchAll(/```text\r?\n([\s\S]*?)```/g)].map((m) => m[1])
  assert.equal(programs.length, 5)
  const readingLight = compileDSL(programs[0], empty()).project
  for (const source of programs.slice(1)) compileDSL(source, readingLight)
})
