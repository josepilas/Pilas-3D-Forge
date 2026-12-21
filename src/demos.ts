import { makeNode, type ForgeNode, type Kind, type Project, type Vec3 } from './core'

export function empty(): Project {
  return { version: 1, name: 'Sem título', nodes: [], background: '#262932' }
}

const orange = '#ff6c1c',
  shell = '#ecf0f0',
  ink = '#172030',
  metal = '#67717f',
  cyan = '#61efff'
const zero: Vec3 = [0, 0, 0]
type Geometry = NonNullable<ForgeNode['geometry']>
function studio(name: string, height: number) {
  const project = { ...empty(), name }
  function node(
    kind: Kind,
    id: string,
    label: string,
    parent: string | null,
    position: Vec3,
    rotation: Vec3 = zero,
  ) {
    const n = makeNode(kind, id, label)
    Object.assign(n, { position, parent, rotation })
    project.nodes.push(n)
    return n
  }
  function group(
    id: string,
    label: string,
    parent: string | null = null,
    position: Vec3 = zero,
    rotation: Vec3 = zero,
  ) {
    return node('group', id, label, parent, position, rotation).id
  }
  let seq = 0
  function part(
    kind: Kind,
    parent: string,
    label: string,
    p: Vec3,
    color: string,
    geometry: Geometry,
    rotation: Vec3 = zero,
    scale: Vec3 = [1, 1, 1],
    id?: string,
  ) {
    const n = node(kind, id ?? 'part-' + ++seq, label, parent, p, rotation)
    n.scale = scale
    n.geometry = { ...n.geometry, ...geometry }
    Object.assign(n.material!, {
      color,
      roughness: color === metal ? 0.29 : 0.43,
      metalness: color === metal ? 0.86 : color === ink ? 0.55 : 0.13,
    })
    if (color === cyan) n.material!.emissive = '#22ceff'
    return n
  }
  function ell(parent: string, label: string, p: Vec3, r: Vec3, color: string, rotation: Vec3 = zero) {
    return part('sphere', parent, label, p, color, { radius: 1, segments: 24 }, rotation, r)
  }
  function tube(parent: string, label: string, path: Vec3[], radius: number, color: string) {
    return part('tube', parent, label, zero, color, { path, radius, segments: 24 })
  }
  function finish() {
    const key = node('directional', 'key', 'Luz principal', null, [4, 7, 5])
    const rim = node('directional', 'rim', 'Contraluz', null, [-4, 3, -3])
    Object.assign(key.light!, { color: '#fff1e0', intensity: 2.2 })
    Object.assign(rim.light!, { color: '#b1d6ff', intensity: 2.5 })
    const cam = node('camera', 'portrait', 'Câmera principal', null, [
      height * 0.55,
      height * 0.84,
      height * 2,
    ])
    Object.assign(cam.camera!, { target: [0, height * 0.5, 0], fov: 34 })
    return project
  }
  return { part, group, ell, tube, finish }
}

// An articulated explorer. Each group origin is a functioning joint.
export function rover() {
  const { part, group, ell, tube, finish } = studio('Atlas • Explorador', 3.55)
  const block = (parent: string, label: string, p: Vec3, d: Vec3, bevel: number, c: string, id?: string) =>
    part('box', parent, label, p, c, { width: d[0], height: d[1], depth: d[2], bevel }, zero, [1, 1, 1], id)
  const disc = (
    parent: string,
    label: string,
    p: Vec3,
    radius: number,
    height: number,
    c: string,
    rotation: Vec3 = zero,
  ) => part('cylinder', parent, label, p, c, { radius, radiusTop: radius, height, segments: 48 }, rotation)
  const head = group('head', 'Capacete', null, [0, 2.62, 0], [0, -4, -4])
  block(head, 'Carcaça', zero, [1.88, 1.24, 1.32], 0.38, orange, 'helmet')
  block(head, 'Moldura', [0, 0.01, 0.397], [1.79, 1.11, 0.65], 0.305, ink)
  const glass = block(head, 'Visor', [0, 0.018, 0.467], [1.69, 1.01, 0.59], 0.28, '#0a1522')
  Object.assign(glass.material!, { metalness: 0.42, roughness: 0.18 })
  for (const s of [-1, 1]) {
    ell(head, 'Sensor óptico', [0.323 * s, 0.03, 0.761], [0.106, 0.195, 0.045], cyan)
    disc(head, 'Fone externo', [0.948 * s, 0, -0.03], 0.363, 0.165, ink, [0, 0, 90])
    disc(head, 'Placa lateral', [1.028 * s, 0, -0.03], 0.293, 0.12, shell, [0, 0, 90])
    disc(head, 'Eixo', [1.098 * s, 0, -0.03], 0.144, 0.04, metal, [0, 0, 90])
    disc(head, 'LED lateral', [1.12 * s, 0, -0.03], 0.077, 0.025, cyan, [0, 0, 90])
    for (let i = 0; i < 3; i++)
      block(head, 'Respiro', [s * 0.42, 0.624, -0.23 + i * 0.117], [0.32, 0.018, 0.045], 0.008, ink)
  }
  tube(
    head,
    'Antena',
    [
      [0.71, 0.11, -0.45],
      [0.82, 0.65, -0.46],
      [0.92, 1.02, -0.46],
    ],
    0.032,
    metal,
  )
  ell(head, 'Baliza', [0.92, 1.02, -0.46], [0.105, 0.105, 0.105], orange)
  const chest = group('body', 'Tronco', null, [0, 1.497, 0])
  disc(chest, 'Gola', [0, 0.49, 0], 0.435, 0.24, ink)
  disc(chest, 'Anel', [0, 0.5, 0], 0.45, 0.08, metal)
  block(chest, 'Módulo central', zero, [1.31, 0.94, 0.96], 0.24, shell, 'armor')
  block(chest, 'Bateria', [0, 0, -0.53], [1.1, 0.81, 0.34], 0.13, orange)
  block(chest, 'Painel', [0, 0.02, 0.467], [0.85, 0.44, 0.09], 0.044, ink)
  disc(chest, 'Indicador', [-0.183, 0.03, 0.526], 0.136, 0.034, orange, [90, 0, 0])
  disc(chest, 'Lente', [-0.183, 0.03, 0.55], 0.078, 0.03, cyan, [90, 0, 0])
  for (let i = 0; i < 3; i++)
    block(
      chest,
      'Nível',
      [0.154, 0.105 - i * 0.086, 0.519],
      [0.24, 0.038, 0.017],
      0.007,
      i === 2 ? metal : cyan,
    )
  disc(chest, 'Quadril', [0, -0.48, 0], 0.48, 0.23, ink)
  for (const s of [-1, 1]) {
    const side = s === 1 ? 'E' : 'D'
    const arm = group('arm-' + side, 'Braço ' + side, null, [0.75 * s, 1.68, 0], [2, 0, s * 13])
    ell(arm, 'Ombro', zero, [0.24, 0.24, 0.24], ink)
    disc(arm, 'Articulação', [0, -0.285, 0], 0.149, 0.42, metal)
    disc(arm, 'Junta', [0, -0.45, 0], 0.18, 0.19, ink)
    block(arm, 'Antebraço', [0, -0.62, 0.03], [0.446, 0.55, 0.54], 0.15, orange)
    disc(arm, 'Punho', [0, -0.902, 0.03], 0.176, 0.156, metal)
    for (const t of [-1, 1]) block(arm, 'Garra', [t * 0.104, -1.055, 0.065], [0.15, 0.242, 0.29], 0.064, ink)
    const leg = group('leg-' + side, 'Perna ' + side, null, [0.375 * s, 1, 0])
    disc(leg, 'Pistão', [0, -0.21, 0], 0.196, 0.49, metal)
    for (let i = 0; i < 3; i++) disc(leg, 'Sanfona', [0, -0.08 - i * 0.076, 0], 0.22, 0.045, ink)
    block(leg, 'Canela', [0, -0.428, 0], [0.5, 0.476, 0.574], 0.145, shell)
    block(leg, 'Bota', [0, -0.7, 0.079], [0.65, 0.37, 0.94], 0.146, orange)
    block(leg, 'Sola', [0, -0.86, 0.079], [0.66, 0.127, 0.944], 0.062, ink)
    for (let i = 0; i < 4; i++)
      block(leg, 'Friso', [0.323 * s, -0.839, 0.335 - 0.15 * i], [0.03, 0.068, 0.058], 0.01, metal)
  }
  const base = group('pad', 'Base de carga')
  disc(base, 'Plataforma', [0, 0.033, 0], 1.48, 0.069, ink)
  disc(base, 'Borda', [0, 0.046, 0], 1.485, 0.016, cyan)
  disc(base, 'Superfície', [0, 0.072, 0], 1.42, 0.018, metal).material!.texture = 'brushed'
  return finish()
}
