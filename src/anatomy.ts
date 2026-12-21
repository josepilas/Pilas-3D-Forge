import { Mesh, MeshStandardMaterial, type BufferGeometry, type Object3D } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { makeNode, type ForgeNode, type Project, type Vec3 } from './core'

// Écorché skeletal subset, CC BY-SA 4.0. See public/anatomy/README.md.
// Keep original meshes in the registry. Each editor component gets its own
// disposable geometry and material, including baked vertex shading.
type Bone = Mesh<BufferGeometry, MeshStandardMaterial>
const library = new Map<string, Bone>()
let loading: Promise<void> | undefined

export function isBone(key: string) {
  return /^bone-FMA[0-9]+$/.test(key)
}

async function load() {
  const response = await fetch((import.meta.env?.BASE_URL ?? './') + 'anatomy/skeleton.glb')
  if (!response.ok) throw new Error(`Falha ao abrir a anatomia (${response.status})`)
  const { scene } = await new GLTFLoader().parseAsync(await response.arrayBuffer(), '')
  const bones = new Map<string, Bone>()
  for (const mesh of scene.children) {
    const key = 'bone-' + mesh.userData.fma
    if (
      !(mesh instanceof Mesh) ||
      !(mesh.material instanceof MeshStandardMaterial) ||
      !isBone(key) ||
      bones.has(key)
    )
      throw new Error('Componente anatômico inválido.')
    bones.set(key, mesh)
  }
  if (bones.size !== 262) throw new Error('Conjunto anatômico incompleto.')
  for (const [key, mesh] of bones) library.set(key, mesh)
}

export async function ensureBones(): Promise<void> {
  loading ??= load().catch((error) => {
    loading = undefined
    throw error
  })
  return loading
}

export function cloneBone(key: string): Object3D {
  const source = library.get(key)
  if (!source) throw new Error(`Estrutura anatômica ausente: ${key}`)
  const result = source.clone()
  result.geometry = source.geometry.clone()
  result.material = source.material.clone()
  // Translation belongs to the editable scene node, not its mesh.
  result.position.set(0, 0, 0)
  result.updateMatrix()
  return result
}

const digits = ['Polegar', 'Indicador', 'Médio', 'Anelar', 'Mínimo']
const digitPatterns = [
  /thumb|first metacarpal/i,
  /index finger|second metacarpal/i,
  /middle finger|third metacarpal/i,
  /ring finger|fourth metacarpal/i,
  /little finger|fifth metacarpal/i,
]

function region(mesh: Bone) {
  const { name, side } = mesh.userData
  const s = side === 'left' ? 'E' : 'D'
  const digit = digitPatterns.findIndex((pattern) => pattern.test(name))
  if (digit >= 0) return 'digit-' + s + digit
  if (/carpal|scaphoid|lunate|triquetr|pisiform|trapez|capitate|hamate/i.test(name)) return 'wrist-' + s
  if (/radius|ulna/i.test(name)) return 'elbow-' + s
  if (/humerus/i.test(name)) return 'shoulder-' + s
  if (/toe|metatarsal|talus|calcaneus|navicular|cuboid|cuneiform/i.test(name)) return 'ankle-' + s
  if (/tibia|fibula|patella/i.test(name)) return 'knee-' + s
  if (/femur/i.test(name)) return 'hip-' + s
  if (/hip bone|sacrum/i.test(name)) return 'pelvis'
  if (/rib|costal|sternum|manubrium|xiphoid|clavicle|scapula/i.test(name)) return 'ribcage'
  if (/vertebra|atlas|axis/i.test(name)) return 'spine'
  if (/mandible|lower .*tooth/i.test(name)) return 'jaw'
  return 'skull'
}

export async function skeleton(): Promise<Project> {
  await ensureBones()
  const nodes: ForgeNode[] = []
  const pivots = new Map<string, Vec3>()
  function local(position: Vec3, parent: string | null): Vec3 {
    if (!parent) return position
    const origin = pivots.get(parent)
    if (!origin) throw new Error(`Articulação desconhecida: ${parent}`)
    return position.map((n, i) => Number((n - origin[i]).toFixed(7))) as Vec3
  }
  function group(id: string, name: string, origin: Vec3, parent: string | null = 'skeleton') {
    pivots.set(id, origin)
    nodes.push({ ...makeNode('group', id, name), parent, position: local(origin, parent) })
  }

  // Approximate pivot positions measured in this asset's rest pose, in meters.
  // Joint rotations are rigid transforms without anatomical constraints.
  group('skeleton', 'Esqueleto humano', [0, 0, 0], null)
  group('skull', 'Crânio', [0, 1.548, -0.015])
  group('jaw', 'Mandíbula', [0, 1.566, 0.014], 'skull')
  group('spine', 'Coluna vertebral', [0, 0.98, -0.035])
  group('ribcage', 'Tórax e cintura escapular', [0, 1.28, -0.06])
  group('pelvis', 'Pelve', [0, 0.91, -0.025])
  for (const s of ['E', 'D']) {
    const sign = s === 'E' ? 1 : -1
    group('shoulder-' + s, 'Ombro ' + s, [sign * 0.164, 1.386, -0.004])
    group('elbow-' + s, 'Cotovelo ' + s, [sign * 0.216, 1.109, -0.011], 'shoulder-' + s)
    group('wrist-' + s, 'Mão ' + s, [sign * 0.249, 0.88, 0.033], 'elbow-' + s)
    for (const [i, digit] of digits.entries()) {
      group('digit-' + s + i, digit + ' ' + s, [sign * (0.27 - i * 0.009), 0.856, 0.045], 'wrist-' + s)
    }
    group('hip-' + s, 'Quadril ' + s, [sign * 0.086, 0.883, 0.001])
    group('knee-' + s, 'Joelho ' + s, [sign * 0.074, 0.443, 0.003], 'hip-' + s)
    group('ankle-' + s, 'Tornozelo ' + s, [sign * 0.073, 0.07, -0.004], 'knee-' + s)
  }
  for (const [key, mesh] of library) {
    const node = makeNode('model', key, mesh.userData.name)
    node.asset = key
    node.parent = region(mesh)
    node.position = local(mesh.position.toArray(), node.parent)
    const bone = mesh.userData.tissue === 'bone'
    node.material = {
      color: bone ? '#fff8ef' : '#fffdf9',
      roughness: bone ? 0.72 : 0.48,
      metalness: 0,
      emissive: '#000000',
      opacity: 1,
      texture: bone ? 'bone' : null,
    }
    nodes.push(node)
  }
  const key = makeNode('directional', 'key', 'Luz principal')
  key.position = [-3, 4, 4]
  Object.assign(key.light!, { color: '#fff2de', intensity: 1.75, target: [0, 0.9, 0] })
  const rim = makeNode('directional', 'rim', 'Contraluz')
  rim.position = [2, 2.5, -3]
  Object.assign(rim.light!, { color: '#c0d7ff', intensity: 2.25, target: [0, 0.9, 0] })
  const portrait = makeNode('camera', 'portrait', 'Câmera principal')
  portrait.position = [1.1, 1.05, 3.28]
  portrait.camera = { target: [0, 0.85, 0], fov: 32 }
  nodes.push(key, rim, portrait)
  // Explicit coverage of the entire supplied dataset. These gap limits are
  // for spotting gross detachment in the asset, not clinical tolerances.
  const spec: NonNullable<Project['spec']> = {
    assetType: 'skeleton',
    units: 'meters',
    upAxis: 'Y',
    components: [...library.keys()].map((id) => ({ id, required: true })),
    relationships: [],
  }
  const pairs = [
    [13395, 23130],
    [23130, 23464],
    [23130, 23467],
    [23464, 23467],
    [16586, 24474],
    [24474, 24477],
    [24474, 24486],
    [24477, 24480],
    [24477, 24482],
    [24482, 24497],
    [13322, 13395],
  ]
  for (const side of [0, 1])
    for (const [a, b] of pairs)
      spec.relationships.push({
        type: 'attached_to',
        source: 'bone-FMA' + (a + side),
        target: 'bone-FMA' + (b + side),
        maxGap: 0.015,
        severity: 'WARNING',
      })
  return { version: 1, name: 'Anatomia • Esqueleto humano', background: '#232731', nodes, spec }
}
