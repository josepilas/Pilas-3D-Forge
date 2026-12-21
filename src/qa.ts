import { Box3, BufferGeometry, Float32BufferAttribute, Matrix4, Mesh, Object3D, Vector3 } from 'three'
import { MeshBVH } from 'three-mesh-bvh'
import { assemblySchema, type AssemblySpec } from './spec'

export type Finding = {
  id: string
  status: 'PASS' | 'WARNING' | 'FAIL' | 'NOT_TESTED'
  components: string[]
  evidence: string
  measured?: number
  expected?: number
}
export type Report = {
  overall_status: 'PASS' | 'WARNING' | 'FAIL' | 'INCOMPLETE'
  checks: Finding[]
  limitations: string[]
}
type Part = { box: Box3; meshes: Mesh[] }
const mm = (v: number) => (1000 * v).toFixed(2) + ' mm'
const identity = new Matrix4()
const center = (box: Box3) => box.getCenter(new Vector3())

// Project the declared contact patch centres onto the ground. A necessary
// screening heuristic for this chair profile, not a centre-of-mass simulation.
function surrounds(pts: Vector3[], target: Vector3) {
  const angles = pts.map((p) => Math.atan2(p.z - target.z, p.x - target.x)).sort((a, b) => a - b)
  return (
    angles.length >= 3 &&
    angles.every((v, i) => (angles[i + 1] ?? angles[0] + 2 * Math.PI) - v < Math.PI - 1e-5)
  )
}

export function inspectAssembly(root: Object3D, input?: AssemblySpec): Report {
  const spec = input && assemblySchema.parse(input)
  const checks: Finding[] = [],
    limitations = [
      'Triagem geométrica em metros. Resistência, massa e estabilidade dinâmica não foram testadas.',
    ]
  function check(
    id: string,
    status: Finding['status'],
    components: string[],
    evidence: string,
    measured?: number,
    expected?: number,
  ) {
    checks.push({ id, status, components, evidence, measured, expected })
  }
  root.updateWorldMatrix(true, true)
  const byId = new Map<string, Object3D[]>(),
    byName = new Map<string, Object3D[]>()
  const meshes: Mesh[] = []
  const index = (map: Map<string, Object3D[]>, key: unknown, obj: Object3D) => {
    if (typeof key !== 'string' || !key) return
    if (!map.has(key)) map.set(key, [])
    map.get(key)!.push(obj)
  }
  root.traverseVisible((obj) => {
    index(byId, obj.userData.pilasComponentId ?? obj.userData.componentId, obj)
    index(byName, obj.name, obj)
    if (obj instanceof Mesh && obj.geometry.attributes.position?.count) meshes.push(obj)
  })
  const bounds = new Map(meshes.map((m) => [m, new Box3().setFromObject(m, true)]))
  const total = new Box3()
  for (const box of bounds.values()) total.union(box)
  const tol = spec?.tolerance ?? Math.max(0.00001, total.getSize(new Vector3()).length() * 0.001)
  check(
    'visible_meshes',
    meshes.length ? 'PASS' : 'FAIL',
    [],
    meshes.length + ' malhas visíveis.',
    meshes.length,
    1,
  )

  // Build on disposable world-space positions, never reindex the render buffers.
  // This ensures true meter distances even under nested nonuniform scaling.
  const cache = new Map<Mesh, { geo: BufferGeometry; bvh: MeshBVH }>()
  let vertices = 0,
    queries = 0
  function geometry(m: Mesh) {
    if (cache.has(m)) return cache.get(m)!
    const attr = m.geometry.attributes.position
    if (
      'isInstancedMesh' in m ||
      (vertices += attr.count) > 500000 ||
      (m.geometry.index?.count ?? 0) > 1500000
    )
      return
    const geo = new BufferGeometry(),
      arr = new Float32Array(attr.count * 3),
      v = new Vector3()
    for (let i = 0; i < attr.count; i++)
      m.getVertexPosition(i, v)
        .applyMatrix4(m.matrixWorld)
        .toArray(arr, i * 3)
    geo.setAttribute('position', new Float32BufferAttribute(arr, 3))
    if (m.geometry.index) geo.setIndex(m.geometry.index.clone())
    const bvh = new MeshBVH(geo)
    geo.boundsTree = bvh
    const item = { geo, bvh }
    cache.set(m, item)
    return item
  }
  const distances = new Map<string, number>()
  function distance(a: Part, b: Part) {
    let gap = Infinity
    for (const x of a.meshes)
      for (const y of b.meshes) {
        const key = x.id < y.id ? x.id + '-' + y.id : y.id + '-' + x.id
        if (x === y) return
        if (!distances.has(key)) {
          if (++queries > 200) return
          const left = geometry(x),
            right = geometry(y)
          if (!left || !right) return
          const hit = left.bvh.closestPointToGeometry(right.geo, identity, undefined, undefined, 1e-8)
          if (!hit || !Number.isFinite(hit.distance)) return
          distances.set(key, hit.distance)
        }
        gap = Math.min(gap, distances.get(key)!)
        if (gap < 1e-8) return 0
      }
    return Number.isFinite(gap) ? gap : undefined
  }

  if (!spec) {
    check(
      'spec',
      'NOT_TESTED',
      [],
      'Sem especificação, não é possível determinar peças ausentes ou encaixes intencionais.',
    )
    if (meshes.length > 1 && meshes.length <= 48) {
      function nearestId(m: Object3D) {
        for (let obj: Object3D | null = m; obj; obj = obj.parent)
          if (obj.userData.pilasComponentId) return obj.userData.pilasComponentId as string
        return m.name || m.uuid
      }
      const parts = meshes.map((m) => ({ box: bounds.get(m)!, meshes: [m] }))
      for (const a of parts) {
        if (a.box.min.y <= tol) continue
        const nearby = parts.filter((b) => b !== a && a.box.clone().expandByScalar(tol).intersectsBox(b.box))
        const id = nearestId(a.meshes[0])
        let unknown = false
        const connected = nearby.some((b) => {
          const gap = distance(a, b)
          if (gap === undefined) unknown = true
          return gap !== undefined && gap <= tol
        })
        if (!connected)
          check(
            'isolated',
            unknown ? 'NOT_TESTED' : 'WARNING',
            [id],
            unknown
              ? 'Limite de consultas de distância.'
              : 'Peça elevada sem contato detectado. Verifique se a folga é intencional.',
            a.box.min.y,
            tol,
          )
      }
    } else if (meshes.length > 48)
      check('isolated', 'NOT_TESTED', [], 'Para cenas grandes, especifique as relações a medir.')
  } else {
    if (spec.assetType === 'skeleton')
      limitations.push(
        'Apenas presença das malhas e folgas em pares selecionados. Não comprova precisão anatômica, postura ou mobilidade.',
      )
    const parts = new Map<string, Part>(),
      ground = new Set<string>(),
      edges = new Map<string, Set<string>>()
    for (const c of spec.components) {
      const hits = byId.get(c.id) ?? [
        ...new Set([c.id, ...(c.nodeNames ?? [])].flatMap((name) => byName.get(name) ?? [])),
      ]
      const part: Part = { box: new Box3(), meshes: [] }
      if (hits.length === 1)
        hits[0].traverseVisible((m) => {
          if (m instanceof Mesh && bounds.has(m)) {
            part.meshes.push(m)
            part.box.union(bounds.get(m)!)
          }
        })
      if (part.box.isEmpty()) {
        check(
          'component',
          c.required === false ? 'WARNING' : 'FAIL',
          [c.id],
          hits.length > 1 ? 'Identificação ambígua.' : 'Peça ausente, oculta ou sem geometria.',
        )
      } else {
        parts.set(c.id, part)
        check('component', 'PASS', [c.id], 'Peça presente.')
      }
    }
    const attach = (a: string, b: string) => {
      if (!edges.has(a)) edges.set(a, new Set())
      edges.get(a)!.add(b)
    }
    for (const r of spec.relationships) {
      const { source, target, type } = r
      const a = parts.get(source),
        b = target && parts.get(target)
      const ids = target ? [source, target] : [source]
      const t = r.tolerance ?? tol
      const result = (pass: boolean, note: string, measured: number, expected: number) => {
        check(
          type,
          pass ? 'PASS' : r.severity === 'WARNING' ? 'WARNING' : 'FAIL',
          ids,
          note,
          measured,
          expected,
        )
      }
      if (!a || (target && !b)) {
        check(type, 'NOT_TESTED', ids, 'Falta uma peça para executar esta medição.')
        continue
      }
      if (type === 'ground_contact') {
        const delta = a.box.min.y - (r.groundY ?? 0)
        if (Math.abs(delta) <= t) ground.add(source)
        result(
          Math.abs(delta) <= t,
          'Desnível em relação ao chão de ' + mm(delta) + '. Tolerância de ' + mm(t) + '.',
          delta,
          t,
        )
      } else if (b && target) {
        if (type === 'within_bounds') {
          const faces = r.faces ?? (['x+', 'x-', 'y+', 'y-', 'z+', 'z-'] as const)
          const offsets = faces.map((face) => {
            const k = face[0] as 'x' | 'y' | 'z'
            return face[1] === '+' ? a.box.max[k] - b.box.max[k] : b.box.min[k] - a.box.min[k]
          })
          const excess = Math.max(...offsets)
          result(
            excess <= t,
            excess <= t
              ? 'Dentro dos limites definidos.'
              : 'A peça ultrapassa a face ' + faces[offsets.indexOf(excess)] + ' em ' + mm(excess) + '.',
            Math.max(0, excess),
            t,
          )
          continue
        }
        const d = distance(a, b)
        if (d === undefined) {
          check(
            type,
            'NOT_TESTED',
            ids,
            'Geometria compartilhada, instanciada ou acima do limite de consultas.',
          )
          continue
        }
        if (type === 'clearance_from') {
          const min = r.minGap ?? t
          result(d >= min, 'Distância entre superfícies de ' + mm(d) + '. Mínimo de ' + mm(min) + '.', d, min)
          continue
        }
        const limit = r.maxGap ?? t
        let ok = d <= limit
        let note = 'Distância entre superfícies de ' + mm(d) + '. Máximo de ' + mm(limit) + '.'
        if (type !== 'attached_to') {
          const [lower, upper] = type === 'supports' ? [a.box, b.box] : [b.box, a.box]
          const step = upper.min.y - lower.max.y
          ok =
            ok &&
            center(upper).y > center(lower).y &&
            step >= -t &&
            step <= limit &&
            upper.max.x > lower.min.x &&
            lower.max.x > upper.min.x &&
            upper.max.z > lower.min.z &&
            lower.max.z > upper.min.z
          note += ' Desnível vertical de ' + mm(step) + '.'
        }
        result(ok, note, d, limit)
        if (ok) {
          if (type !== 'rests_on') attach(source, target)
          if (type !== 'supports') attach(target, source)
        }
      }
    }
    const reached = new Set(ground)
    for (const id of reached) for (const other of edges.get(id) ?? []) reached.add(other)
    for (const c of spec.components) {
      if (!c.requireGrounded || !parts.has(c.id)) continue
      check(
        'ground_path',
        reached.has(c.id) ? 'PASS' : 'FAIL',
        [c.id],
        reached.has(c.id) ? 'Caminho de apoio até o chão.' : 'Sem caminho de apoio confirmado até o chão.',
      )
    }
    if (spec.assetType === 'chair') {
      const seat = spec.components.find((c) => c.role === 'seat')
      const legs = spec.components.filter((c) => c.role === 'support_leg')
      if (seat && parts.has(seat.id) && legs.length >= 3) {
        const feet = legs.filter((c) => ground.has(c.id)).map((c) => center(parts.get(c.id)!.box))
        const ok = surrounds(feet, center(parts.get(seat.id)!.box))
        check(
          'support_polygon',
          !spec.relationships.some((r) => r.type === 'ground_contact')
            ? 'NOT_TESTED'
            : ok
              ? 'PASS'
              : 'WARNING',
          [seat.id, ...legs.map((c) => c.id)],
          'Projeção do centro do assento no polígono dos pés em contato com o chão.',
          feet.length,
        )
      }
    }
    if (!spec.relationships.length)
      check('relationships', 'NOT_TESTED', [], 'Nenhum encaixe ou apoio especificado.')
    limitations.push(
      'Limites e apoios usam eixos mundiais. As distâncias BVH medem superfícies, não volumes de interseção.',
    )
  }
  for (const { geo } of cache.values()) geo.dispose()
  const has = (s: Finding['status']) => checks.some((c) => c.status === s)
  return {
    overall_status: has('FAIL')
      ? 'FAIL'
      : has('NOT_TESTED')
        ? 'INCOMPLETE'
        : has('WARNING')
          ? 'WARNING'
          : 'PASS',
    checks,
    limitations,
  }
}
