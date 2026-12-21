import { makeNode, type Project, type Vec3 } from './core'
import type { AssemblySpec } from './spec'

// Independent design intent survives edits to the geometry, including deletion.
export function chair(): Project {
  const spec: AssemblySpec = {
    assetType: 'chair',
    units: 'meters',
    upAxis: 'Y',
    tolerance: 0.0015,
    components: [],
    relationships: [],
  }
  const p: Project = { version: 1, name: 'Cadeira • Carvalho', background: '#28292d', nodes: [], spec }
  function part(id: string, name: string, role: string, position: Vec3, size: Vec3, bevel = 0.004) {
    const n = makeNode('box', id, name)
    n.position = position
    const [width, height, depth] = size
    n.geometry = { width, height, depth, bevel }
    Object.assign(n.material!, { color: '#ffdbb0', texture: 'oak', repeat: 1, roughness: 0.46, metalness: 0 })
    p.nodes.push(n)
    spec.components.push({ id, role, required: true, requireGrounded: true })
    return id
  }
  const rel = spec.relationships
  const seat = part('seat', 'Assento', 'seat', [0, 0.456, 0], [0.476, 0.042, 0.45], 0.015)
  const leg = (x: number, z: number) => 'leg_' + (z > 0 ? 'front_' : 'rear_') + (x > 0 ? 'right' : 'left')
  for (const x of [-1, 1])
    for (const z of [-1, 1]) {
      const id = part(
        leg(x, z),
        'Pé ' + (z > 0 ? 'dianteiro ' : 'traseiro ') + (x > 0 ? 'D' : 'E'),
        'support_leg',
        [x * 0.192, 0.2175, z * 0.18],
        [0.045, 0.435, 0.045],
      )
      rel.push(
        { type: 'ground_contact', source: id },
        { type: 'supports', source: id, target: seat },
        { type: 'within_bounds', source: id, target: seat, faces: ['x-', 'x+', 'z-', 'z+', 'y+'] },
      )
    }
  for (const s of [-1, 1]) {
    const a = part(
      'rail-' + (s > 0 ? 'front' : 'rear'),
      s > 0 ? 'Travessa frontal' : 'Travessa traseira',
      'rail',
      [0, 0.395, s * 0.18],
      [0.339, 0.068, 0.026],
    )
    const b = part(
      'rail-' + (s > 0 ? 'right' : 'left'),
      s > 0 ? 'Travessa direita' : 'Travessa esquerda',
      'rail',
      [s * 0.192, 0.395, 0],
      [0.026, 0.068, 0.315],
    )
    for (const t of [-1, 1]) {
      rel.push(
        { type: 'attached_to', source: a, target: leg(t, s) },
        { type: 'attached_to', source: b, target: leg(s, t) },
        { type: 'within_bounds', source: a, target: leg(t, s), faces: [t > 0 ? 'x+' : 'x-'] },
        { type: 'within_bounds', source: b, target: leg(s, t), faces: [t > 0 ? 'z+' : 'z-'] },
      )
    }
    const upright = part(
      'post-' + (s > 0 ? 'right' : 'left'),
      'Montante ' + (s > 0 ? 'D' : 'E'),
      'post',
      [s * 0.192, 0.681, -0.18],
      [0.045, 0.408, 0.045],
    )
    rel.push({ type: 'rests_on', source: upright, target: seat })
    for (const [i, y] of [0.636, 0.73, 0.83].entries()) {
      const id = 'back-' + i
      if (s === -1)
        part(
          id,
          'Encosto ' + (i + 1),
          'backrest',
          [0, y, -0.18],
          [0.339, i === 2 ? 0.098 : 0.065, 0.027],
          0.007,
        )
      rel.push(
        { type: 'attached_to', source: id, target: upright },
        { type: 'within_bounds', source: id, target: upright, faces: [s > 0 ? 'x+' : 'x-'] },
      )
    }
  }
  const key = makeNode('directional', 'key', 'Luz principal')
  key.position = [3, 5, 4]
  const rim = makeNode('directional', 'rim', 'Contraluz')
  rim.position = [-4, 2, -3]
  const camera = makeNode('camera', 'portrait', 'Câmera principal')
  camera.position = [0.93, 0.94, 1.6]
  camera.camera = { target: [0, 0.44, 0], fov: 38 }
  p.nodes.push(key, rim, camera)
  return p
}
