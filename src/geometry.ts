import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { ADDITION, Brush, Evaluator, INTERSECTION, SUBTRACTION } from 'three-bvh-csg'
import type { ForgeNode } from './core'

export function place(object: T.Object3D, node: ForgeNode) {
  object.position.fromArray(node.position)
  const [x, y, z] = node.rotation.map(T.MathUtils.degToRad)
  object.rotation.set(x, y, z, 'XYZ')
  object.scale.fromArray(node.scale)
  object.updateMatrix()
}

// At radius zero a lathe ring collapses into a pole. Keep just the nonzero
// triangle of each quad there, including for the downstream CSG solver.
function lathe(profile: [number, number][], segments: number) {
  const geometry = new T.LatheGeometry(
    profile.map(([r, y]) => new T.Vector2(r, y)),
    segments,
  )
  const indices = []
  for (let i = 0; i < segments; i++) {
    for (let j = 0; j < profile.length - 1; j++) {
      const a = i * profile.length + j,
        b = a + profile.length
      if (profile[j][0] > 0) indices.push(a, b, a + 1)
      if (profile[j + 1][0] > 0) indices.push(b + 1, a + 1, b)
    }
  }
  geometry.setIndex(indices)
  return geometry
}

// Project onto the two widest local axes as a fallback. Explicit UVs always
// win; split vertices at seams when authoring indexed meshes.
function planarUVs(geometry: T.BufferGeometry) {
  geometry.computeBoundingBox()
  const box = geometry.boundingBox!
  const size = box.getSize(new T.Vector3()).toArray()
  const [u, v] = [0, 1, 2]
    .sort((a, b) => size[b] - size[a])
    .slice(0, 2)
    .sort((a, b) => a - b)
  const positions = geometry.getAttribute('position')
  const coords: number[] = []
  for (let i = 0; i < positions.count; i++) {
    for (const axis of [u, v]) {
      coords.push((positions.getComponent(i, axis) - box.min.getComponent(axis)) / (size[axis] || 1))
    }
  }
  return coords
}

function primitive({ kind, geometry }: ForgeNode): T.BufferGeometry {
  // The protocol fills in and validates the fields for each geometry kind.
  const {
    width,
    height,
    depth,
    radius,
    radiusTop,
    tube,
    segments,
    bevel,
    profile,
    path,
    vertices,
    faces,
    uv,
  } = geometry as Required<NonNullable<ForgeNode['geometry']>>
  switch (kind) {
    case 'mesh': {
      const surface = new T.BufferGeometry()
      surface.setAttribute('position', new T.Float32BufferAttribute(vertices.flat(), 3))
      surface.setIndex(faces.flat())
      surface.computeVertexNormals()
      surface.setAttribute('uv', new T.Float32BufferAttribute(uv ? uv.flat() : planarUVs(surface), 2))
      return surface
    }
    case 'box':
      return bevel
        ? new RoundedBoxGeometry(width, height, depth, 4, bevel)
        : new T.BoxGeometry(width, height, depth)
    case 'plane':
      return new T.PlaneGeometry(width, height)
    case 'sphere':
      return new T.SphereGeometry(radius, segments, Math.max(3, Math.ceil(segments / 2)))
    case 'cylinder':
      return new T.CylinderGeometry(radiusTop, radius, height, segments)
    case 'cone':
      return new T.ConeGeometry(radius, height, segments)
    case 'torus':
      return new T.TorusGeometry(radius, tube, Math.max(8, Math.ceil(segments / 3)), segments)
    case 'capsule': {
      const caps = new T.CapsuleGeometry(radius, height - 2 * radius, Math.ceil(segments / 4), segments)
      // Three emits a full quad per pole. The first triangle on the lower
      // ring and last triangle on the upper ring each repeat a pole.
      const index = caps.index!.array
      caps.setIndex(
        Array.from(index).filter(
          (_, i) => (i >= 6 * segments || i % 6 >= 3) && (i < index.length - 6 * segments || i % 6 < 3),
        ),
      )
      return caps
    }
    case 'lathe':
      return lathe(profile, segments)
    case 'extrude': {
      const shape = new T.Shape(profile.map(([x, y]) => new T.Vector2(x, y)))
      const body = depth - 2 * bevel
      return new T.ExtrudeGeometry(shape, {
        depth: body,
        bevelEnabled: bevel > 0,
        bevelSegments: 3,
        bevelThickness: bevel,
        bevelSize: bevel,
        bevelOffset: -bevel,
      }).translate(0, 0, -body / 2)
    }
    case 'tube': {
      const curve = new T.CatmullRomCurve3(path.map((point) => new T.Vector3(...point)))
      return new T.TubeGeometry(curve, segments, radius, 16)
    }
    default:
      throw new Error(`No primitive for ${kind}`)
  }
}

// Boolean parameters refer to regular solids. Bake both local transforms into
// disposable brushes. Neither input visibility nor parent transforms participate.
export function buildGeometry(node: ForgeNode, nodes: Map<string, ForgeNode>): T.BufferGeometry {
  if (node.kind !== 'boolean') return primitive(node)
  const brush = (id: string) => {
    const source = nodes.get(id)!
    const instance = new Brush(primitive(source))
    place(instance, source)
    instance.updateMatrixWorld()
    return instance
  }
  const { left, right, operation } = node.geometry!
  const a = brush(left!),
    b = brush(right!)
  const evaluator = new Evaluator()
  evaluator.useGroups = false
  const operationCode = { union: ADDITION, subtract: SUBTRACTION, intersect: INTERSECTION }[operation!]
  try {
    const result = evaluator.evaluate(a, b, operationCode)
    return result.geometry.applyMatrix4(result.matrixWorld)
  } finally {
    for (const source of [a, b]) {
      source.disposeCacheData()
      source.geometry.dispose()
    }
  }
}
