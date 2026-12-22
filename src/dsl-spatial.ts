import { Box3, Matrix3, Matrix4, Object3D, Vector3 } from 'three'
import { commandSchema, projectSchema, type ForgeNode, type Project, type Vec3 } from './core'
import { fail, type Reader, type Token } from './dsl-syntax'
import { buildGeometry, place } from './geometry'

type Update = { op: 'update'; id: string; patch: { position: Vec3 } }
const axes = ['x', 'y', 'z'] as const
const anchors = ['top', 'bottom', 'center', 'left', 'right', 'front', 'back'] as const
type Anchor = (typeof anchors)[number]

function anchor(r: Reader): Anchor {
  const token = r.take('anchor')
  const side = anchors.find((a) => a === token.text)
  if (!side) fail(token, 'Expected one of ' + anchors.join(', ') + '.')
  return side
}

function point(box: Box3, side: Anchor) {
  const p = box.getCenter(new Vector3())
  if (side === 'left') p.x = box.min.x
  if (side === 'right') p.x = box.max.x
  if (side === 'bottom') p.y = box.min.y
  if (side === 'top') p.y = box.max.y
  if (side === 'back') p.z = box.min.z
  if (side === 'front') p.z = box.max.z
  return p
}

// Charge for every query, including repeated measurements in expanded loops.
// Estimate tessellation and input array work before parsing/copying the subtree.
function cost(node: ForgeNode) {
  const g = node.geometry
  if (!g) return 256
  const s = g.segments ?? 32
  const profile = g.profile?.length ?? 0
  const rows = (g.vertices?.length ?? 0) + (g.faces?.length ?? 0) + (g.uv?.length ?? 0)
  let work = 256 + 4 * rows + profile * profile + (g.path?.length ?? 0)
  switch (node.kind) {
    case 'box':
      if (g.bevel) work += 3072
      break
    case 'torus':
    case 'sphere':
    case 'capsule':
      work += (s + 1) ** 2
      break
    case 'cone':
    case 'cylinder':
      work += 8 * s
      break
    case 'tube':
      work += 17 * (s + 1)
      break
    case 'extrude':
      work += 48 * profile
      break
    case 'lathe':
      work += (s + 1) * profile
      break
  }
  return work
}

/** One solver per compilation. Always read the latest draft, including earlier snap edits. */
export class SpatialSolver {
  private remaining = 2_000_000
  private queries = 0

  constructor(private readonly project: Project) {}

  private resolve(token: Token, ids: string[]) {
    const nodes = this.project.nodes
    if (++this.queries > 1024 || nodes.length > 1024)
      fail(token, 'Spatial query or scene size limit exceeded.')
    const all = new Map<string, ForgeNode>()
    const children = new Map<string, ForgeNode[]>()
    for (const n of nodes) {
      if (all.has(n.id)) fail(token, 'Duplicate node ID: ' + n.id)
      all.set(n.id, n)
      if (n.parent === null) continue
      if (!children.has(n.parent)) children.set(n.parent, [])
      children.get(n.parent)!.push(n)
    }
    const relevant = new Set<ForgeNode>()
    const parts = ids.map((id) => {
      const root = all.get(id)
      if (!root) fail(token, 'Unknown node ' + id + '.')
      const seen = new Set([id])
      for (let parent = root.parent; parent !== null;) {
        if (seen.has(parent)) fail(token, 'Parent cycle at ' + parent + '.')
        if (seen.size > 12) fail(token, 'Limit: 12 nested groups.')
        if (ids.includes(parent)) fail(token, 'Cannot snap a group to its own descendant or vice versa.')
        seen.add(parent)
        const group = all.get(parent)
        if (group?.kind !== 'group') fail(token, 'Missing or invalid parent group ' + parent + '.')
        if (!group.visible) fail(token, 'Hidden parent group ' + parent + '.')
        relevant.add(group)
        parent = group.parent
      }
      if (!root.visible) fail(token, 'Cannot measure a hidden node: ' + id)
      const meshes: string[] = []
      const queue = [root]
      for (const node of queue) {
        if (!node.visible) continue
        relevant.add(node)
        if (node.kind === 'group') {
          queue.push(...(children.get(node.id) ?? []))
          continue
        }
        if (children.has(node.id)) fail(token, 'Only groups can have children: ' + node.id)
        if (!node.geometry || node.kind === 'boolean' || node.kind === 'model')
          fail(token, `Unsupported spatial geometry: ${node.id} (${node.kind}).`)
        meshes.push(node.id)
      }
      if (!meshes.length) fail(token, 'No visible geometry in ' + id + '.')
      return meshes
    })

    // Other parts of the draft may legitimately have unresolved references.
    // Validate only the measured subtrees and their transform chains.
    for (const node of relevant) {
      this.remaining -= cost(node)
      if (!(this.remaining >= 0))
        fail(token, 'Spatial work budget exceeded. Reduce detail or repeated queries.')
    }
    const result = projectSchema.safeParse({
      version: 1,
      name: 'Query',
      background: '#000000',
      nodes: [...relevant],
    })
    if (!result.success) fail(token, result.error.issues[0].message)
    const valid = new Map(result.data.nodes.map((node) => [node.id, node]))
    const matrices = new Map<string, Matrix4>()
    const identity = new Matrix4()
    const local = new Object3D()
    function world(id: string | null): Matrix4 {
      if (id === null) return identity
      const cached = matrices.get(id)
      if (cached) return cached
      const node = valid.get(id)!
      const parent = world(node.parent)
      place(local, node)
      const matrix = parent.clone().multiply(local.matrix)
      matrices.set(id, matrix)
      return matrix
    }

    // Transform vertices individually. Rotating a local bounding box instead
    // would overestimate the world extents of sloped or curved surfaces.
    const vertex = new Vector3()
    const boxes = parts.map((meshes) => {
      const box = new Box3()
      for (const id of meshes) {
        const matrix = world(id)
        const geometry = buildGeometry(valid.get(id)!, valid)
        try {
          // Indexed buffers can retain orphan vertices while a mesh is being
          // edited. Only vertices referenced by the faces affect its extent.
          const positions = geometry.getAttribute('position')
          const index = geometry.getIndex()
          const count = index?.count ?? positions.count
          for (let i = 0; i < count; i++) {
            vertex.fromBufferAttribute(positions, index ? index.getX(i) : i).applyMatrix4(matrix)
            box.expandByPoint(vertex)
          }
        } finally {
          geometry.dispose()
        }
      }
      if (box.isEmpty() || ![...box.min, ...box.max].every(Number.isFinite))
        fail(token, 'Cannot compute finite world bounds.')
      return box
    })
    const source = valid.get(ids[0])!
    return { boxes, source, parent: world(source.parent) }
  }

  measure(r: Reader): number {
    const token = r.here
    const id = r.id()
    const field = r.take('world measurement')
    const match = /^(min|max|center|size)\.([xyz])$/.exec(field.text)
    if (!match) fail(field, 'Expected min, max, center or size with an axis, e.g. size.x.')
    r.done()
    const {
      boxes: [box],
    } = this.resolve(token, [id])
    const axis = 'xyz'.indexOf(match[2])
    if (match[1] === 'min') return box.min.getComponent(axis)
    if (match[1] === 'max') return box.max.getComponent(axis)
    const vector = match[1] === 'size' ? box.getSize(new Vector3()) : box.getCenter(new Vector3())
    return vector.getComponent(axis)
  }

  snap(r: Reader): Update {
    const token = r.here
    const id = r.id()
    const from = anchor(r)
    r.expect('to')
    const target = r.id()
    if (target === id) fail(token, 'Cannot snap a node to itself.')
    const to = anchor(r)
    let mask: string | undefined
    let offset: Vec3 | undefined
    while (r.more) {
      const option = r.take()
      if (option.text === 'offset' && !offset) offset = r.vector(3)
      else if (option.text === 'axes' && !mask) {
        const value = r.take('axes')
        mask = value.text
        if (!/^[xyz]{1,3}$/.test(mask) || new Set(mask).size !== mask.length)
          fail(value, 'Expected a nonempty subset of xyz without repeating axes.')
      } else fail(option, 'Unknown or duplicate snap option: ' + option.text)
    }
    const {
      boxes: [a, b],
      source,
      parent,
    } = this.resolve(token, [id, target])
    const delta = point(b, to).sub(point(a, from))
    if (offset) delta.add(new Vector3(...offset))
    for (const axis of axes) if (mask && !mask.includes(axis)) delta[axis] = 0

    // Invert the full parent linear map (including shear). Translation cancels
    // for a world displacement. The component's own rotation and scale stay put.
    const basis = new Matrix3().setFromMatrix4(parent)
    if (basis.determinant() === 0) fail(token, 'Cannot snap under a singular transform.')
    const position = delta
      .applyMatrix3(basis.invert())
      .add(new Vector3(...source.position))
      .toArray()
    const patch: Update = { op: 'update', id, patch: { position } }
    if (!commandSchema.safeParse(patch).success) fail(token, 'Snap position outside the valid local range.')
    return patch
  }
}
