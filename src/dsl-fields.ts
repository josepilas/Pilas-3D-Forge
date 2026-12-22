import { material, type Kind, type ForgeNode, type Vec3 } from './core'
import { Reader, fail, type Statement, type Token } from './dsl-syntax'

type Paint = Partial<NonNullable<ForgeNode['material']>>
const materialFields = material.partial()
export type Materials = Map<string, Paint>
type Geo = NonNullable<ForgeNode['geometry']>
type Fields = Partial<Omit<ForgeNode, 'kind' | 'id' | 'material' | 'light' | 'camera'>> & {
  material?: Paint
  light?: Partial<NonNullable<ForgeNode['light']>>
  camera?: Partial<NonNullable<ForgeNode['camera']>>
}

function boolean(r: Reader) {
  if (r.match('true')) return true
  if (r.match('false')) return false
  fail(r.here, 'Expected true or false.')
}
function property(r: Reader, seen: Set<string>) {
  const t = r.take('property')
  if (seen.has(t.text)) fail(t, 'Repeated property ' + t.text + '.')
  seen.add(t.text)
  return t
}
function paint(r: Reader, t: Token, out: Paint) {
  switch (t.text) {
    case 'color':
    case 'emissive':
      out[t.text] = r.color()
      break
    case 'metalness':
    case 'roughness':
    case 'opacity':
    case 'repeat':
      out[t.text] = r.num()
      break
    case 'texture':
      out.texture = r.match('none') ? null : r.id()
      break
    default:
      fail(t, 'Unknown material property ' + t.text + '.')
  }
}

export function defineMaterial(r: Reader, materials: Materials) {
  const id = r.id()
  if (materials.has(id)) fail(r.head, 'Duplicate material ' + id + '.')
  const value: Paint = {},
    seen = new Set<string>()
  if (!r.more) fail(r.head, 'Expected material properties.')
  while (r.more) paint(r, property(r, seen), value)
  const checked = materialFields.safeParse(value)
  if (!checked.success) {
    const issue = checked.error.issues[0]
    fail(r.head, issue.path.join('.') + ' ' + issue.message)
  }
  materials.set(id, checked.data)
}

export function fields(r: Reader, kind: Kind, materials: Materials) {
  const result: Fields = {},
    g: Geo = {},
    overrides: Paint = {}
  let base: Paint | undefined
  const seen = new Set<string>()
  const lamp = ['directional', 'point', 'ambient', 'spot'].includes(kind)
  while (r.more) {
    const t = property(r, seen),
      key = t.text
    switch (key) {
      case 'at':
        result.position = r.vector(3)
        break
      case 'rotate':
        result.rotation = r.vector(3)
        break
      case 'scale':
        result.scale = r.vector(3)
        break
      case 'in':
        result.parent = r.match('root') ? null : r.id()
        break
      case 'name':
        result.name = r.string()
        break
      case 'visible':
        result.visible = boolean(r)
        break
      case 'asset':
        result.asset = r.id()
        break
      case 'mat': {
        const id = r.id()
        base = materials.get(id)
        if (!base) fail(t, 'Unknown material ' + id + '. Declare it before use.')
        break
      }
      case 'color':
        if (lamp) (result.light ??= {}).color = r.color()
        else paint(r, t, overrides)
        break
      case 'fov':
        ;(result.camera ??= {}).fov = r.num()
        break
      case 'target':
        if (kind === 'camera') (result.camera ??= {}).target = r.vector(3)
        else if (kind === 'directional' || kind === 'spot') (result.light ??= {}).target = r.vector(3)
        else fail(t, 'Only cameras, directional and spot lights have a target.')
        break
      case 'angle':
      case 'distance':
      case 'intensity':
        if (
          !lamp ||
          (key === 'angle' && kind !== 'spot') ||
          (key === 'distance' && !['spot', 'point'].includes(kind))
        )
          fail(t, 'Invalid ' + key + ' for ' + kind + '.')
        ;(result.light ??= {})[key] = r.num()
        break
      case 'size': {
        if (!['plane', 'box'].includes(kind)) fail(t, 'size is for box or plane.')
        if (kind === 'box') [g.width, g.height, g.depth] = r.vector(3)
        else [g.width, g.height] = r.vector(2)
        break
      }
      case 'radius':
      case 'radiusTop':
      case 'height':
      case 'width':
      case 'depth':
      case 'tube':
      case 'segments':
      case 'bevel':
        g[key] = r.num()
        break
      case 'path':
      case 'vertices':
      case 'faces':
        g[key] = r.list(3) as Vec3[]
        break
      case 'profile':
      case 'uv':
        g[key] = r.list(2) as [number, number][]
        break
      case 'operation': {
        const op = r.take().text
        if (op !== 'union' && op !== 'subtract' && op !== 'intersect')
          fail(t, 'Expected union, subtract or intersect.')
        g.operation = op
        break
      }
      case 'left':
      case 'right':
        g[key] = r.id()
        break
      case 'metalness':
      case 'roughness':
      case 'emissive':
      case 'texture':
      case 'repeat':
      case 'opacity':
        paint(r, t, overrides)
        break
      default:
        fail(t, 'Unknown property ' + key + ' for ' + kind + '.')
    }
  }
  if (seen.has('size') && ['width', 'height', 'depth'].some((k) => seen.has(k)))
    fail(r.head, 'Choose size or separate dimensions.')
  if (base || Object.keys(overrides).length) result.material = { ...base, ...overrides }
  if (Object.keys(g).length) result.geometry = g
  return result
}

// Low-level indexed editing. All indices are zero-based. A quad is split
// along its first-to-third diagonal so winding stays under author control.
export class MeshBuffer {
  readonly vertices: Vec3[] = []
  readonly faces: Vec3[] = []
  readonly uv: [number, number][] = []
  private locations: Token[] = []
  add(r: Reader, statement: Statement) {
    if (statement.body) fail(r.head, 'Unexpected nested mesh block.')
    switch (r.head.text) {
      case 'v':
        this.vertices.push(r.vector(3))
        if (r.match('uv')) this.uv.push(r.vector(2))
        if (this.vertices.length > 4096) fail(r.head, 'Mesh limit is 4096 vertices.')
        break
      case 'f':
        this.faces.push(r.vector(3))
        this.locations.push(r.head)
        break
      case 'quad': {
        const [a, b, c, d] = r.vector(4)
        this.faces.push([a, b, c], [a, c, d])
        this.locations.push(r.head, r.head)
        break
      }
      default:
        fail(r.head, 'Expected v, f, quad, let or repeat in mesh block.')
    }
    if (this.faces.length > 8192) fail(r.head, 'Mesh limit is 8192 triangles.')
    r.done()
  }
  build(t: Token): Geo {
    const { vertices, faces, uv } = this
    if (uv.length && vertices.length !== uv.length) fail(t, 'Supply UV coordinates for every vertex or none.')
    for (const [i, face] of faces.entries()) {
      if (face.some((j) => !Number.isInteger(j) || !vertices[j]))
        fail(this.locations[i], 'Invalid vertex index. Indices start at 0.')
      if (new Set(face).size !== 3) fail(this.locations[i], 'Repeated vertex in triangle.')
    }
    return uv.length ? { vertices, faces, uv } : { vertices, faces }
  }
}
