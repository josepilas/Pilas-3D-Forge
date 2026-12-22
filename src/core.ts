import { z } from 'zod'
import { assemblySchema } from './spec'

// One wire format for manual edits, imported JSON and agent tools. Nothing here
// depends on Three.js, the DOM or the transport used to submit a transaction.
export const kinds = z.enum([
  'box',
  'sphere',
  'cylinder',
  'cone',
  'torus',
  'plane',
  'capsule',
  'lathe',
  'extrude',
  'tube',
  'boolean',
  'mesh',
  'model',
  'group',
  'camera',
  'point',
  'directional',
  'spot',
  'ambient',
])
export type Kind = z.infer<typeof kinds>
const id = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/)
const name = z.string().trim().min(1).max(96)
const color = z.string().regex(/^#[0-9a-fA-F]{6}$/)
const unit = z.number().min(0).max(1)
const length = z.number().min(0.0001).max(10000)
const coord = z.number().min(-10000).max(10000)
const vec3 = z.tuple([coord, coord, coord])
export type Vec3 = z.infer<typeof vec3>
const degrees = z.number().min(-36000).max(36000)
const scale = z.number().min(0.0001).max(1000)

export const material = z.strictObject({
  color,
  metalness: unit,
  roughness: unit,
  emissive: color,
  opacity: unit,
  texture: id.nullable().optional(),
  repeat: z.number().min(0.01).max(100).optional(),
})
const camera = z.strictObject({ target: vec3, fov: z.number().min(5).max(150) })
const light = z.strictObject({
  color,
  intensity: z.number().min(0).max(100000),
  target: vec3,
  distance: z.number().min(0).max(10000),
  angle: z.number().min(1).max(90),
})
const index = z.int().min(0).max(4095)
const geometry = z
  .strictObject({
    width: length,
    height: length,
    depth: length,
    radius: length,
    radiusTop: length,
    tube: length,
    segments: z.int().min(3).max(128),
    bevel: z.number().min(0).max(5000),
    profile: z
      .array(z.tuple([coord, coord]))
      .min(2)
      .max(64),
    path: z.array(vec3).min(2).max(64),
    operation: z.enum(['union', 'subtract', 'intersect']),
    left: id,
    right: id,
    vertices: z.array(vec3).min(3).max(4096),
    faces: z
      .array(z.tuple([index, index, index]))
      .min(1)
      .max(8192),
    uv: z
      .array(z.tuple([coord, coord]))
      .min(3)
      .max(4096),
  })
  .partial()
  .describe(
    'box: width,height,depth,bevel. plane: width,height. sphere: radius. cylinder: radius (bottom),radiusTop,height. ' +
      'cone: radius,height. capsule: radius,total height (> diameter). torus: radius,tube. lathe: profile [radius,y][]. ' +
      'extrude: simple profile [x,y][] without repeated end,depth,bevel. tube: path [x,y,z][],radius. ' +
      'Curved shapes accept segments. boolean: operation and distinct left/right solid IDs in local coordinates. ' +
      'mesh: vertices, zero-based CCW triangular faces, optional [u,v] per vertex.',
  )
type Geometry = z.infer<typeof geometry>
const patch = z
  .strictObject({
    name,
    visible: z.boolean(),
    parent: id.nullable().describe('Group ID or null. Lights and cameras must be at root.'),
    position: vec3,
    rotation: z.tuple([degrees, degrees, degrees]).describe('XYZ degrees, meshes and groups only'),
    scale: z.tuple([scale, scale, scale]),
    geometry,
    material: material.partial(),
    camera: camera.partial(),
    light: light.partial(),
    asset: id.describe('Local GLB asset key, for model nodes only'),
  })
  .partial()
const addNode = patch.extend({ id, kind: kinds })
export type ForgeNode = {
  id: string
  name: string
  kind: Kind
  parent: string | null
  visible: boolean
  position: Vec3
  rotation: Vec3
  scale: Vec3
  geometry?: Geometry
  asset?: string
  material?: z.infer<typeof material>
  camera?: z.infer<typeof camera>
  light?: z.infer<typeof light>
}

export const commandSchema = z.discriminatedUnion('op', [
  z.strictObject({ op: z.literal('add'), node: addNode }),
  z.strictObject({
    op: z.literal('update'),
    id,
    patch: patch.refine((p) => Object.keys(p).length > 0, 'Provide at least one field to update'),
  }),
  z.strictObject({ op: z.literal('remove'), id }).describe('Removes a subtree'),
  z
    .strictObject({ op: z.literal('duplicate'), id, newId: id, offset: vec3.optional() })
    .describe('Copies a subtree'),
  z
    .strictObject({ op: z.literal('scene'), name: name.optional(), background: color.optional() })
    .refine((op) => !!op.name || !!op.background, 'Provide a scene name or background color'),
])
export type Command = z.infer<typeof commandSchema>
export const commandJsonSchema = z.toJSONSchema(commandSchema, { io: 'input', reused: 'ref' })
const commands = z.array(commandSchema).min(1).max(128)

const shapes = {
  box: { width: 1, height: 1, depth: 1, bevel: 0 },
  plane: { width: 1, height: 1 },
  sphere: { radius: 0.5, segments: 32 },
  cylinder: { radius: 0.5, radiusTop: 0.5, height: 1, segments: 32 },
  cone: { radius: 0.5, height: 1, segments: 32 },
  torus: { radius: 0.4, tube: 0.12, segments: 32 },
  capsule: { radius: 0.25, height: 1, segments: 32 },
  lathe: {
    profile: [
      [0, -0.5],
      [0.35, -0.5],
      [0.45, 0.1],
      [0.22, 0.4],
      [0.22, 0.5],
      [0, 0.5],
    ],
    segments: 32,
  },
  extrude: {
    profile: [
      [-0.5, -0.5],
      [0.5, -0.5],
      [0.5, 0.5],
      [-0.5, 0.5],
    ],
    depth: 1,
    bevel: 0,
  },
  tube: {
    path: [
      [-0.5, 0, 0],
      [0, 0.5, 0],
      [0.5, 0, 0],
    ],
    radius: 0.08,
    segments: 64,
  },
  boolean: { operation: 'subtract', left: undefined, right: undefined },
  mesh: { vertices: undefined, faces: undefined, uv: undefined },
} satisfies Partial<Record<Kind, Geometry>>

export function makeNode(kind: Kind, id: string, name = id): ForgeNode {
  const node: ForgeNode = {
    kind,
    id,
    name,
    visible: true,
    parent: null,
    position: [0, 0, 0],
    rotation: [0, 0, 0],
    scale: [1, 1, 1],
  }
  if (kind === 'group' || kind === 'model') return node
  if (kind === 'camera') {
    node.position = [4, 3, 6]
    node.camera = { target: [0, 0, 0], fov: 45 }
  } else if (kind === 'point' || kind === 'directional' || kind === 'spot' || kind === 'ambient') {
    node.position = [3, 4, 2]
    node.light = {
      color: '#ffffff',
      intensity: { point: 30, directional: 2, spot: 40, ambient: 0.6 }[kind],
      target: [0, 0, 0],
      distance: 0,
      angle: 35,
    }
  } else {
    node.geometry = defined(structuredClone(shapes[kind]))
    node.material = { color: '#a6b7cd', metalness: 0.1, roughness: 0.45, emissive: '#000000', opacity: 1 }
  }
  return node
}

// Keep direct TypeScript calls consistent with JSON's omission of undefined.
function defined<T extends object>(fields: T): T {
  const copy = { ...fields }
  for (const key in copy) if (copy[key] === undefined) delete copy[key]
  return copy
}

// Nested fields merge individually. Arrays are atomic, so a new profile or
// transform never inherits stale values from an earlier, longer array.
function merge(base: ForgeNode, fields: z.infer<typeof patch>): ForgeNode {
  const { geometry, material, camera, light, ...common } = fields
  const node = { ...base, ...defined(common) }
  if (geometry) node.geometry = { ...base.geometry, ...defined(geometry) }
  if (material)
    node.material = {
      color: '#ffffff',
      metalness: 0,
      roughness: 0.62,
      emissive: '#000000',
      opacity: 1,
      ...base.material,
      ...defined(material),
    }
  if (camera) node.camera = { ...base.camera!, ...defined(camera) }
  if (light) node.light = { ...base.light!, ...defined(light) }
  return node
}

type Point = [number, number]
function cross(a: Point, b: Point, c: Point) {
  return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
}

// Reject self-intersecting sections before sending them to triangulation.
function simpleProfile(p: Point[], closed: boolean) {
  const edges = closed ? p.length : p.length - 1
  if (closed && (p.length < 3 || !p.some((v) => cross(p[0], p[1], v) !== 0))) return false
  for (let i = 0; i < edges; i++) {
    const a = p[i],
      b = p[(i + 1) % p.length]
    for (let j = i + 2; j < edges; j++) {
      if (closed && i === 0 && j === edges - 1) continue
      const c = p[j],
        d = p[(j + 1) % p.length]
      if (
        [0, 1].some(
          (k) => Math.max(a[k], b[k]) < Math.min(c[k], d[k]) || Math.max(c[k], d[k]) < Math.min(a[k], b[k]),
        )
      )
        continue
      if (cross(a, b, c) * cross(a, b, d) <= 0 && cross(c, d, a) * cross(c, d, b) <= 0) return false
    }
  }
  return true
}

function geometryIssue(kind: keyof typeof shapes, g: Geometry): string | undefined {
  const extra = Object.keys(g).find((k) => !Object.hasOwn(shapes[kind], k))
  if (extra) return `Unsupported ${kind} parameter: ${extra}`
  if (kind === 'mesh') {
    const { vertices, faces, uv } = g
    if (!vertices || !faces) return 'Provide vertices and faces'
    if (uv && uv.length !== vertices.length) return 'Provide one UV pair per vertex'
    for (const [i, j, k] of faces) {
      const a = vertices[i],
        b = vertices[j],
        c = vertices[k]
      if (!a || !b || !c) return 'Face references an unknown vertex'
      const x = b[0] - a[0],
        y = b[1] - a[1],
        z = b[2] - a[2]
      const u = c[0] - a[0],
        v = c[1] - a[1],
        w = c[2] - a[2]
      if (y * w === z * v && x * w === z * u && x * v === y * u) return 'Degenerate triangle'
    }
  }
  if (g.bevel && g.bevel * 2 >= Math.min(g.width ?? Infinity, g.depth!, g.height ?? Infinity))
    return 'Bevel must be less than half the thickness'
  if (kind === 'capsule' && g.height! <= 2 * g.radius!) return 'Capsule height must exceed the diameter'
  if (kind === 'torus' && g.tube! >= g.radius!) return 'Torus tube must be smaller than the ring radius'
  const points = g.profile ?? g.path
  if (points?.some((v, i) => i > 0 && v.every((n, k) => n === points[i - 1][k])))
    return 'Consecutive profile/path points must be distinct'
  if (g.profile && !simpleProfile(g.profile, kind === 'extrude'))
    return 'Use a simple, non-degenerate profile without repeated endpoints'
  if (kind === 'lathe' && g.profile!.some(([r], i, p) => r < 0 || (r === 0 && i !== 0 && i !== p.length - 1)))
    return 'Lathe radii must be positive except at the ends, which may be zero'
  if (kind === 'lathe' && !g.profile!.some(([r]) => r > 0)) return 'Lathe needs a nonzero radius'
}

const nodeSchema = addNode
  .transform((n) => merge(makeNode(n.kind, n.id), n))
  .superRefine((node, ctx) => {
    const { kind, id, rotation, scale, position } = node
    const mesh = Object.hasOwn(shapes, kind)
    const lamp = !mesh && kind !== 'camera' && kind !== 'group' && kind !== 'model'
    const fail = (message: string) => ctx.addIssue({ code: 'custom', message: `${id}: ${message}` })
    if (!!node.asset !== (kind === 'model')) return fail('Provide an asset key for model nodes only')
    if (
      !!node.geometry !== mesh ||
      (kind !== 'model' && !!node.material !== mesh) ||
      !!node.camera !== (kind === 'camera') ||
      !!node.light !== lamp
    )
      return fail(`Incompatible properties for ${kind}`)
    if (lamp || node.camera) {
      if (node.parent !== null || rotation.some((n) => n !== 0) || scale.some((n) => n !== 1))
        fail('Cameras and lights use root position and target, without rotation or scaling')
      const target = node.camera?.target ?? node.light!.target
      if (kind !== 'ambient' && kind !== 'point' && target.every((v, i) => v === position[i]))
        fail('Position and target must be distinct')
    }
    if (mesh) {
      const issue = geometryIssue(kind as keyof typeof shapes, node.geometry!)
      if (issue) fail(issue)
    }
  })

function triangleBudget(node: ForgeNode) {
  const g = node.geometry
  if (!g) return 0
  const s = g.segments ?? 0
  switch (node.kind) {
    case 'mesh':
      return g.faces?.length ?? 0
    case 'box':
      return g.bevel ? 972 : 12
    case 'plane':
      return 2
    case 'sphere':
      return 2 * s * Math.max(3, Math.ceil(s / 2))
    case 'cylinder':
      return 4 * s
    case 'cone':
      return 2 * s
    case 'torus':
      return 2 * s * Math.max(8, Math.ceil(s / 3))
    case 'capsule':
      return 2 * s * (2 * Math.ceil(s / 4) + 1)
    case 'tube':
      return 32 * s
    case 'lathe':
      return 2 * s * (g.profile!.length - 1)
    case 'extrude':
      return (g.bevel ? 16 : 4) * g.profile!.length
    default:
      return 0
  }
}

export const projectSchema = z
  .strictObject({
    version: z.literal(1),
    name,
    background: color,
    spec: assemblySchema.optional(),
    nodes: z.array(nodeSchema).max(1024),
  })
  .superRefine(({ nodes }, ctx) => {
    const fail = (message: string) => ctx.addIssue({ code: 'custom', message })
    const byId = new Map(nodes.map((n) => [n.id, n]))
    if (byId.size !== nodes.length) return fail('Duplicate node ID')
    if (nodes.filter((n) => n.light).length > 8) fail('Limit: 8 lights')
    if (nodes.filter((n) => n.kind === 'boolean').length > 4) fail('Limit: 4 Boolean operations')
    if (nodes.reduce((sum, n) => sum + triangleBudget(n), 0) > 1500000)
      fail('Geometry budget exceeded (1,500,000 estimated input triangles). Reduce segments or node count.')
    for (const node of nodes) {
      const seen = new Set([node.id])
      let parent = node.parent
      while (parent !== null) {
        if (seen.has(parent)) return fail(`${node.id}: Parent cycle at ${parent}`)
        if (seen.size > 12) return fail(`${node.id}: Limit: 12 nested groups`)
        const group = byId.get(parent)
        if (group?.kind !== 'group') return fail(`${node.id}: Missing or invalid group ${parent}`)
        seen.add(parent)
        parent = group.parent
      }
      if (node.kind !== 'boolean') continue
      const { left, right } = node.geometry!
      if (!left || !right || left === right) return fail(`${node.id}: Specify distinct left and right IDs`)
      for (const key of [left, right]) {
        const operand = byId.get(key)
        if (!operand?.geometry || ['plane', 'tube', 'boolean', 'mesh'].includes(operand.kind))
          return fail(`${node.id}: ${key} must be a closed primitive solid`)
        const { profile, segments } = operand.geometry
        if (operand.kind === 'lathe' && (profile![0][0] !== 0 || profile!.at(-1)![0] !== 0))
          return fail(`${node.id}: Lathe operands must close at both ends`)
        if (segments && segments > 64) return fail(`${node.id}: Limit: 64 segments per Boolean operand`)
      }
    }
  })
export type Project = z.infer<typeof projectSchema>

function subtree(nodes: ForgeNode[], id: string) {
  // Commands may temporarily refer to missing parents or form a cycle. Bound
  // traversal even while the batch is in progress and validate at commit.
  const ids = new Set([id])
  for (const parent of ids) {
    for (const node of nodes) if (node.parent === parent) ids.add(node.id)
  }
  return ids
}

// Shared by the JSON and Pilas front ends. Only run validated commands on an isolated draft.
export function executeDraft(draft: Project, command: Command, selected: string | null) {
  if (command.op === 'scene') {
    draft.name = command.name ?? draft.name
    draft.background = command.background ?? draft.background
    return selected
  }
  const nodes = draft.nodes
  if (command.op === 'add') {
    const { id, kind } = command.node
    if (nodes.some((n) => n.id === id)) throw new Error(`Duplicate node ID: ${id}`)
    nodes.push(merge(makeNode(kind, id), command.node))
    return id
  }
  const index = nodes.findIndex((n) => n.id === command.id)
  if (index < 0) throw new Error(`Unknown node: ${command.id}`)
  if (command.op === 'update') {
    nodes[index] = merge(nodes[index], command.patch)
    return selected
  }
  const ids = subtree(nodes, command.id)
  if (command.op === 'remove') {
    draft.nodes = nodes.filter((n) => !ids.has(n.id))
    return selected && ids.has(selected) ? null : selected
  }
  const { id, newId, offset = [0.25, 0, 0] } = command
  const copies = new Map([...ids].map((key, i) => [key, i ? `${newId}-${i}` : newId]))
  for (const copy of copies.values()) {
    if (nodes.some((n) => n.id === copy)) throw new Error(`Duplicate node ID: ${copy}`)
  }
  for (const src of nodes.filter((n) => ids.has(n.id))) {
    const clone = { ...src, id: copies.get(src.id)! }
    if (src.id === id) {
      clone.position = src.position.map((v, i) => v + offset[i]) as Vec3
      clone.name = src.name.slice(0, 91) + ' copy'
    } else {
      clone.parent = copies.get(src.parent!)!
    }
    if (src.kind === 'boolean') {
      const { left, right } = src.geometry!
      clone.geometry = {
        ...src.geometry,
        left: copies.get(left!) ?? left,
        right: copies.get(right!) ?? right,
      }
    }
    nodes.push(clone)
  }
  return newId
}

function freeze<T>(value: T): T {
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) freeze(child)
    Object.freeze(value)
  }
  return value
}

function parse<S extends z.ZodType>(schema: S, input: unknown): z.output<S> {
  const result = schema.safeParse(input)
  if (!result.success) {
    const issue = result.error.issues[0]
    throw new Error([issue.path.join('.'), issue.message].filter(Boolean).join(': '))
  }
  return result.data
}

const maxSize = 4 * 1024 * 1024
function snapshot(input: unknown) {
  const project = parse(projectSchema, input)
  const size = JSON.stringify(project).length
  if (size > maxSize) throw new Error('Project exceeds the JSON size limit')
  return { project: freeze(project), size, selected: null as string | null }
}
type Snapshot = ReturnType<typeof snapshot>

export class Engine {
  #current: Snapshot
  #past: Snapshot[] = []
  #future: Snapshot[] = []
  #revision = 0
  #beforeCommit?: (project: Project, selected: string | null) => void

  constructor(project: unknown, beforeCommit?: (project: Project, selected: string | null) => void) {
    this.#current = snapshot(project)
    this.#beforeCommit = beforeCommit
  }
  get project() {
    return this.#current.project
  }
  get revision() {
    return this.#revision
  }
  get selected() {
    return this.#current.selected
  }
  get canUndo() {
    return this.#past.length > 0
  }
  get canRedo() {
    return this.#future.length > 0
  }

  select(id: string | null) {
    if (id !== null && !this.project.nodes.some((n) => n.id === id)) throw new Error(`Unknown node: ${id}`)
    this.#current.selected = id
  }

  apply(input: unknown, expectedRevision: number) {
    if (expectedRevision !== this.revision)
      throw new Error(`Stale revision. Inspect the scene and retry at revision ${this.revision}.`)
    const batch = parse(commands, input)
    const draft = { ...this.project, nodes: [...this.project.nodes] }
    let selected = this.selected
    for (const command of batch) {
      selected = executeDraft(draft, command, selected)
      if (draft.nodes.length > 1024) throw new Error('Limit: 1024 nodes')
    }
    // Stop oversized mesh duplications before parsing (and copying) buffers.
    let remaining = maxSize
    for (const node of draft.nodes) {
      remaining -= JSON.stringify(node).length
      if (remaining < 0) throw new Error('Project exceeds the JSON size limit')
    }
    const next = snapshot(draft)
    next.selected = selected
    this.#commit(next)
  }

  replace(project: unknown, selected: string | null = null) {
    const next = snapshot(project)
    if (selected !== null && !next.project.nodes.some((n) => n.id === selected))
      throw new Error(`Unknown node: ${selected}`)
    next.selected = selected
    this.#commit(next)
  }

  #commit(next: Snapshot) {
    // The renderer gets a read-only candidate. If building GPU resources or
    // resolving a local asset fails, leave the document and history untouched.
    this.#beforeCommit?.(next.project, next.selected)
    this.#past.push(this.#current)
    let size = this.#past.reduce((sum, entry) => sum + entry.size, 0)
    while (this.#past.length > 60 || size > 4 * maxSize) size -= this.#past.shift()!.size
    this.#future = []
    this.#current = next
    this.#revision++
  }

  undo() {
    const previous = this.#past.at(-1)
    if (!previous) throw new Error('Nothing to undo')
    this.#beforeCommit?.(previous.project, previous.selected)
    this.#past.pop()
    this.#future.push(this.#current)
    this.#current = previous
    this.#revision++
  }

  redo() {
    const next = this.#future.at(-1)
    if (!next) throw new Error('Nothing to redo')
    this.#beforeCommit?.(next.project, next.selected)
    this.#future.pop()
    this.#past.push(this.#current)
    this.#current = next
    this.#revision++
  }
}
