import test from 'node:test'
import assert from 'node:assert/strict'
import { Group, Mesh } from 'three'
import { chair } from '../src/chair'
import { Engine } from '../src/core'
import { buildGeometry, place } from '../src/geometry'
import { inspectAssembly } from '../src/qa'

function screen(input?: unknown, withSpec = true) {
  const e = new Engine(chair())
  if (input) e.apply([input], 0)
  const root = new Group(),
    nodes = new Map(e.project.nodes.map((n) => [n.id, n]))
  for (const n of nodes.values()) {
    if (!n.geometry) continue
    const obj = new Mesh(buildGeometry(n, nodes))
    place(obj, n)
    obj.userData.pilasComponentId = n.id
    obj.visible = n.visible
    root.add(obj)
  }
  return inspectAssembly(root, withSpec ? e.project.spec : undefined)
}
test('intact chair passes declared checks including grounded support polygon', () => {
  const report = screen()
  assert.equal(
    report.overall_status,
    'PASS',
    JSON.stringify(report.checks.filter((c) => c.status !== 'PASS')),
  )
  assert.ok(report.checks.some((c) => c.id === 'support_polygon'))
})
const bad: [string, string, object, string][] = [
  ['detached floating backrest', 'back-1', { position: [0, 1.2, 0] }, 'ground_path'],
  ['rail pokes through side', 'rail-front', { geometry: { width: 0.53 } }, 'within_bounds'],
  ['lifted foot', 'leg_front_left', { position: [-0.192, 0.24, 0.18] }, 'ground_contact'],
  ['broken connection under seat', 'leg_front_right', { geometry: { height: 0.402 } }, 'supports'],
  ['required part hidden', 'seat', { visible: false }, 'component'],
]
for (const [title, id, patch, rule] of bad)
  test(title, () => {
    const report = screen({ op: 'update', id, patch })
    assert.equal(report.overall_status, 'FAIL')
    assert.ok(report.checks.some((c) => c.status === 'FAIL' && c.components.includes(id) && c.id === rule))
  })
test('deleting a component does not delete the corresponding requirement', () => {
  const report = screen({ op: 'remove', id: 'leg_rear_left' })
  assert.equal(report.overall_status, 'FAIL')
  assert.ok(
    report.checks.some(
      (c) => c.id === 'component' && c.status === 'FAIL' && c.components.includes('leg_rear_left'),
    ),
  )
  assert.ok(report.checks.some((c) => c.status === 'NOT_TESTED'))
})
test('without a spec, elevated parts are flagged but completeness stays unknown', () => {
  const report = screen({ op: 'update', id: 'seat', patch: { position: [2, 2, 0] } }, false)
  assert.equal(report.overall_status, 'INCOMPLETE')
  assert.ok(
    report.checks.some((c) => c.id === 'isolated' && c.status === 'WARNING' && c.components.includes('seat')),
  )
})
