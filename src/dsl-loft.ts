import type { ForgeNode, Vec3 } from './core'
import { fail, start, type Reader, type Statement, type Token } from './dsl-syntax'

type Pair = [number, number]
type Ring = { y: number; radii: Pair; center: Pair; twist: number; token: Token }

function span(a: Vec3, b: Vec3) {
  return (a[0] - b[0]) ** 2 + (a[2] - b[2]) ** 2
}

// Angle zero starts at +X. Both the ellipse parameter and the absolute twist
// turn about +Y, so increasing angles carry +X toward -Z.
export class LoftBuffer {
  private readonly rings: Ring[] = []

  constructor(
    private readonly segments: number,
    private readonly caps: boolean,
  ) {
    if (!Number.isInteger(segments) || segments < 3 || segments > 128)
      fail(start, 'Loft segments must be an integer from 3 to 128.')
    if (typeof caps !== 'boolean') fail(start, 'Loft caps must be true or false.')
  }

  add(r: Reader, statement: Statement): void {
    if (r.head.text !== 'ring' || statement.body) fail(r.head, 'Expected ring y [rx,rz] inside loft.')
    const token = r.here
    const y = r.num()
    if (Math.abs(y) > 10000) fail(token, 'Ring height must be within ±10000 m.')
    const previous = this.rings.at(-1)
    if (previous && Math.fround(y) <= Math.fround(previous.y))
      fail(token, 'Ring heights must increase strictly at mesh precision.')

    const size = r.here
    const radii = r.vector(2)
    if (radii.some((radius) => radius <= 0 || radius > 10000))
      fail(size, 'Both ring radii must be positive and at most 10000 m.')
    let center: Pair | undefined
    let twist: number | undefined
    while (r.more) {
      const option = r.take()
      if (option.text === 'center') {
        if (center) fail(option, 'Repeated ring center.')
        center = r.vector(2)
        if (center.some((n) => Math.abs(n) > 10000)) fail(option, 'Ring center must be within ±10000 m.')
      } else if (option.text === 'twist') {
        if (twist !== undefined) fail(option, 'Repeated ring twist.')
        twist = r.num() % 360
      } else fail(option, 'Expected center [x,z] or twist degrees.')
    }

    const count = this.rings.length + 1
    // One extra side vertex per ring for the UV seam. Each cap has a separate
    // perimeter and center so computed normals stay flat at the two ends.
    if ((count + (this.caps ? 2 : 0)) * (this.segments + 1) > 4096)
      fail(r.head, 'Loft exceeds 4096 vertices. Reduce segments or ring count.')
    if (2 * this.segments * (count - 1 + Number(this.caps)) > 8192)
      fail(r.head, 'Loft exceeds 8192 triangles. Reduce segments or ring count.')
    this.rings.push({ y, radii, center: center ?? [0, 0], twist: twist ?? 0, token: r.head })
  }

  build(t: Token): NonNullable<ForgeNode['geometry']> {
    const { rings, segments } = this
    if (rings.length < 2) fail(t, 'A loft needs at least two rings.')
    const vertices: Vec3[] = []
    const uv: Pair[] = []
    const faces: Vec3[] = []
    const stride = segments + 1
    const bottom = rings[0].y
    const height = rings.at(-1)!.y - bottom
    const circle: Pair[] = Array.from({ length: segments }, (_, i) => {
      const a = (i * Math.PI * 2) / segments
      return [Math.cos(a), Math.sin(a)]
    })

    for (const ring of rings) {
      const {
        y,
        center: [cx, cz],
        radii: [rx, rz],
      } = ring
      const angle = (ring.twist * Math.PI) / 180
      const c = Math.cos(angle)
      const s = Math.sin(angle)
      const offset = vertices.length
      for (let i = 0; i <= segments; i++) {
        // Repeat the exact first point, including its floating-point bits.
        const [u, v] = circle[i % segments]
        const x = cx + rx * u * c - rz * v * s
        const z = cz - rx * u * s - rz * v * c
        if (Math.abs(x) > 10000 || Math.abs(z) > 10000)
          fail(ring.token, 'Ring vertex exceeds ±10000 m. Reduce the center offset or radii.')
        vertices.push([x, y, z])
        uv.push([i / segments, (y - bottom) / height])
        if (!i) continue

        // Detect a collapsed edge or cap after conversion to GPU float32.
        const a = offset + i - 1
        const [px, , pz] = vertices[a]
        const dx = Math.fround(px) - Math.fround(cx)
        const dz = Math.fround(pz) - Math.fround(cz)
        const nx = Math.fround(x) - Math.fround(cx)
        const nz = Math.fround(z) - Math.fround(cz)
        if (Math.fround(dz * nx - dx * nz) <= 0)
          fail(ring.token, 'Ring collapses at mesh precision. Increase radii or reduce the center offset.')
        if (offset) {
          const b = a - stride
          // Split on the shorter diagonal, including for negative twists.
          // Both diagonals cover the same vertical distance.
          if (span(vertices[b], vertices[a + 1]) < span(vertices[b + 1], vertices[a]))
            faces.push([b, b + 1, a + 1], [b, a + 1, a])
          else faces.push([b, b + 1, a], [b + 1, a + 1, a])
        }
      }
    }

    if (this.caps) {
      for (const index of [0, rings.length - 1]) {
        const {
          center: [x, z],
          y,
        } = rings[index]
        const center = vertices.length
        vertices.push([x, y, z])
        uv.push([0.5, 0.5])
        for (let i = 0; i < segments; i++) {
          vertices.push([...vertices[index * stride + i]])
          const [u, v] = circle[i]
          uv.push([0.5 + u / 2, 0.5 + (index ? v : -v) / 2])
          const a = center + 1 + i
          const b = center + 1 + ((i + 1) % segments)
          faces.push(index ? [center, a, b] : [center, b, a])
        }
      }
    }
    return { vertices, faces, uv }
  }
}
