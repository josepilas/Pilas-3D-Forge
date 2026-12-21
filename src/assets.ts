import * as T from 'three'
import { isBone, cloneBone, ensureBones } from './anatomy'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { clone } from 'three/addons/utils/SkeletonUtils.js'
import { Engine, type Project } from './core'

export const textures: Record<string, string> = {
  bone: 'Osso',
  brushed: 'Aço escovado',
  oak: 'Carvalho',
  weave: 'Tecido',
  marble: 'Mármore',
  check: 'Quadriculado',
}
const images = new Map<string, T.Texture>()
const models = new Map<string, T.Object3D>()
const files = new Map<string, string>()
const triangles = new Map<string, number>()

// Canvas textures are deterministic across reloads. Share sources between clones.
function procedural(key: string) {
  if (!Object.hasOwn(textures, key)) throw Error('Textura ausente: ' + key)
  const canvas = document.createElement('canvas')
  const n = (canvas.width = canvas.height = 256)
  const ctx = canvas.getContext('2d')!
  const pixels = ctx.createImageData(n, n)
  let seed = 98171
  const noise = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  for (let y = 0; y < n; y++) {
    const grain = noise()
    for (let x = 0; x < n; x++) {
      const t = ((x + y * 0.5) * Math.PI) / 64
      const wave = Math.sin(t + Math.sin(t * 2 + (y * Math.PI) / 32) + noise() * 0.18)
      const wood = 160 + grain * 25 + 22 * Math.sin(0.51 * y + 1.2 * wave) + noise() * 32
      let v = 0
      switch (key) {
        case 'brushed':
          v = 152 + grain * 49 + 50 * noise()
          break
        case 'check':
          v = ((x >> 5) + (y >> 5)) % 2 ? 244 : 91
          break
        case 'weave':
          v = 157 + (((x >> 2) + (y >> 2)) % 2) * 42 + noise() * 45
          break
        case 'marble':
          v = 240 - 123 * Math.pow(wave, 22) - noise() * 12
          break
        case 'bone':
          v = 236 + noise() * 18 - (noise() > 0.971 ? 60 : 0) + wave * 6
          break
      }
      pixels.data.set(key === 'oak' ? [wood, wood * 0.65, wood * 0.38, 255] : [v, v, v, 255], (x + y * n) * 4)
    }
  }
  ctx.putImageData(pixels, 0, 0)
  return new T.CanvasTexture(canvas)
}
export function getTexture(key: string, repeat = 1) {
  if (!images.has(key)) images.set(key, procedural(key))
  const map = images.get(key)!.clone()
  map.colorSpace = T.SRGBColorSpace
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.repeat.set(repeat, repeat)
  map.needsUpdate = true
  return map
}
export function cloneModel(key: string) {
  if (isBone(key)) return cloneBone(key)
  const source = models.get(key)
  if (!source) throw Error('GLB ausente: ' + key)
  const root = clone(source)
  root.traverse((obj) => {
    if (obj instanceof T.Mesh || obj instanceof T.Line || obj instanceof T.Points) {
      obj.geometry = obj.geometry.clone()
      obj.material = Array.isArray(obj.material) ? obj.material.map((m) => m.clone()) : obj.material.clone()
    }
  })
  return root
}

export function checkAssets(p: Project) {
  let total = 0
  const keys = new Set<string>()
  for (const n of p.nodes) {
    if (n.asset && !isBone(n.asset)) {
      if (!models.has(n.asset)) throw Error('GLB ausente: ' + n.asset)
      total += triangles.get(n.asset)!
      keys.add(n.asset)
    }
    const key = n.material?.texture
    if (key && !Object.hasOwn(textures, key)) {
      if (!images.has(key)) throw Error('Textura ausente: ' + key)
      keys.add(key)
    }
  }
  if (total > 2000000 || p.nodes.filter((n) => n.asset && !isBone(n.asset)).length > 32)
    throw Error('Limite de 32 modelos e 2 milhões de triângulos importados.')
  return [...keys]
}
function dataURL(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
}
async function load(data: string) {
  const key = 'a-' + crypto.randomUUID()
  const match =
    /^data:(image\/(?:png|jpeg|webp)|model\/gltf-binary|application\/octet-stream|);base64,([A-Za-z0-9+/=]+)$/.exec(
      data,
    )
  if (!match || data.length > 46_000_000) throw Error('Arquivo inválido ou maior que 32 MB.')
  const retained = [...files.values()].reduce((n, v) => n + v.length, 0)
  if (retained + data.length > 96_000_000)
    throw Error('Memória de arquivos cheia. Salve e recarregue o projeto.')
  if (match[1].startsWith('image/')) {
    const image = new Image()
    image.src = data
    await image.decode()
    if (image.width > 4096 || image.height > 4096) throw Error('Textura maior que 4096 × 4096.')
    images.set(key, new T.Texture(image))
  } else {
    const bytes = Uint8Array.from(atob(match[2]), (x) => x.charCodeAt(0))
    if (new DataView(bytes.buffer).getUint32(0, true) !== 0x46546c67) throw Error('GLB inválido.')
    const manager = new T.LoadingManager()
    manager.setURLModifier((url) => {
      if (!url.startsWith('blob:') && !/^data:image\/(png|jpeg|webp);base64,/.test(url))
        throw Error('GLB com referência externa.')
      return url
    })
    const report = await validateGlb(bytes.buffer)
    if (report.numErrors) throw Error('GLB inválido: ' + report.messages[0]?.message)
    const gltf = await new GLTFLoader(manager).parseAsync(bytes.buffer, '')
    let count = 0
    gltf.scene.traverse((obj) => {
      if (obj instanceof T.Mesh)
        count += Math.ceil((obj.geometry.index?.count ?? obj.geometry.attributes.position.count) / 3)
    })
    if (!count || count > 2000000) throw Error('GLB sem malhas ou acima de 2 milhões de triângulos.')
    triangles.set(key, count)
    models.set(key, gltf.scene)
  }
  files.set(key, data)
  return key
}
export async function importAsset(file: File, model: boolean) {
  if (file.size > 32 * 1024 * 1024) throw Error('Arquivo maior que 32 MB.')
  if (!model && !/^image\/(png|jpeg|webp)$/.test(file.type)) throw Error('Escolha PNG, JPEG ou WebP.')
  const src = model ? new File([file], file.name, { type: 'model/gltf-binary' }) : file
  return load(await dataURL(src))
}

export async function validateGlb(buffer: ArrayBuffer) {
  const validator = await import('gltf-validator')
  const report = await validator.validateBytes(new Uint8Array(buffer), { maxIssues: 100 })
  return report.issues
}

export function pack(project: Project) {
  return { project, assets: Object.fromEntries(checkAssets(project).map((key) => [key, files.get(key)!])) }
}

export async function unpack(input: unknown) {
  const data = input as ReturnType<typeof pack>
  const p = structuredClone(new Engine(data?.project ?? input).project)
  const mapping = new Map<string, string>()
  async function resolve(id: string) {
    if (!mapping.has(id)) {
      if (!data.assets || !Object.hasOwn(data.assets, id)) throw Error('Arquivo ausente: ' + id)
      mapping.set(id, await load(data.assets[id]))
    }
    return mapping.get(id)!
  }
  for (const n of p.nodes) {
    if (n.asset) {
      if (isBone(n.asset)) await ensureBones()
      else n.asset = await resolve(n.asset)
    }
    if (n.material?.texture && !Object.hasOwn(textures, n.material.texture))
      n.material.texture = await resolve(n.material.texture)
  }
  checkAssets(p)
  return p
}

// Only one autosave slot per origin. History stays in memory.
export function autosave(p?: Project): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('pilas-studio', 1)
    open.onupgradeneeded = () => open.result.createObjectStore('scenes')
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const db = open.result
      try {
        const tx = db.transaction('scenes', p ? 'readwrite' : 'readonly')
        const store = tx.objectStore('scenes')
        const request = p ? store.put(pack(p), 'last') : store.get('last')
        tx.oncomplete = () => resolve(request.result)
        tx.onabort = () => reject(tx.error)
      } catch (e) {
        reject(e)
      } finally {
        db.close()
      }
    }
  })
}
