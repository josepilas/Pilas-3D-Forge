import * as T from 'three'
import { inspectAssembly } from './qa'
import type { AssemblySpec } from './spec'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { TransformControls, type TransformControlsMode } from 'three/addons/controls/TransformControls.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { clone as cloneHierarchy } from 'three/addons/utils/SkeletonUtils.js'
import { cloneModel, getTexture } from './assets'
import type { ForgeNode, Project, Vec3 } from './core'
import { buildGeometry, place } from './geometry'

type Mode = 'select' | TransformControlsMode
type Entry = { object: T.Object3D; key: string; node: ForgeNode }
type Measurement = { box: T.Box3; triangles: number }
type View = { eye: T.Vector3; target: T.Vector3; fov: number }
const directions = new Map<string, Vec3>([
  ['perspective', [4, 1.25, 6]],
  ['front', [0, 0, 1]],
  ['side', [1, 0, 0]],
  ['back', [0, 0, -1]],
  ['top', [0, 1, 0.000001]],
  ['bottom', [0, -1, 0.000001]],
])
const vector = (v: T.Vector3) => v.toArray().map((x) => Number(x.toPrecision(7))) as Vec3
const ownedMaps = new WeakMap<T.Object3D, T.Texture>()

function bounds(box: T.Box3) {
  if (box.isEmpty()) return null
  return {
    min: vector(box.min),
    max: vector(box.max),
    center: vector(box.getCenter(new T.Vector3())),
    size: vector(box.getSize(new T.Vector3())),
  }
}

function disposeNode({ object }: Entry) {
  // Imported textures belong to the asset registry. Procedural texture
  // instances carry independent UV transforms and belong to this mesh.
  ownedMaps.get(object)?.dispose()
  object.traverse((child) => {
    if (child instanceof T.Light) child.dispose()
    if (child instanceof T.SkinnedMesh) child.skeleton.dispose()
    if (child instanceof T.Mesh || child instanceof T.Line || child instanceof T.Points) {
      child.geometry.dispose()
      for (const m of [child.material].flat()) m.dispose()
    }
  })
}

function createObject(node: ForgeNode, nodes: Map<string, ForgeNode>): T.Object3D {
  const { kind, light, camera, material } = node
  if (kind === 'group') return new T.Group()
  if (kind === 'model') {
    const root = new T.Group().add(cloneModel(node.asset!))
    if (material) {
      const { texture, repeat, opacity, ...pbr } = material
      const map = texture ? getTexture(texture, repeat ?? 1) : null
      if (map) ownedMaps.set(root, map)
      root.traverse((child) => {
        if (!(child instanceof T.Mesh)) return
        const override = (source: T.Material) => {
          const surface =
            source instanceof T.MeshStandardMaterial
              ? source
              : new T.MeshStandardMaterial({ vertexColors: source.vertexColors, side: source.side })
          if (source !== surface) source.dispose()
          surface.setValues({ ...pbr, opacity, transparent: opacity < 1, depthWrite: opacity === 1 })
          if (texture !== undefined) surface.map = map
          return surface
        }
        child.material = Array.isArray(child.material)
          ? child.material.map(override)
          : override(child.material)
      })
    }
    return root
  }
  if (camera) return new T.PerspectiveCamera(camera.fov, 1, 0.001, 100000)
  if (light) {
    const { color, intensity, distance, angle } = light
    switch (kind) {
      case 'point':
        return new T.PointLight(color, intensity, distance)
      case 'ambient':
        return new T.AmbientLight(color, intensity)
      case 'spot':
        return new T.SpotLight(color, intensity, distance, T.MathUtils.degToRad(angle), 0.3)
      default:
        return new T.DirectionalLight(color, intensity)
    }
  }
  const geometry = buildGeometry(node, nodes)
  const { texture, repeat, ...parameters } = material!
  const map = texture ? getTexture(texture, repeat ?? 1) : null
  const surface = new T.MeshStandardMaterial({
    ...parameters,
    map,
    transparent: parameters.opacity < 1,
    depthWrite: parameters.opacity === 1,
    side: ['plane', 'tube', 'mesh', 'lathe'].includes(kind) ? T.DoubleSide : T.FrontSide,
  })
  const mesh = new T.Mesh(geometry, surface)
  if (map) ownedMaps.set(mesh, map)
  return mesh
}

function pose(object: T.Object3D, node: ForgeNode) {
  place(object, node)
  if (node.camera) object.lookAt(...node.camera.target)
  if (object instanceof T.DirectionalLight || object instanceof T.SpotLight) {
    object.lookAt(...node.light!.target)
    // glTF punctual lights point along local -Z. Three.js uses a target.
    object.target.position.set(0, 0, -1)
    if (object.target.parent !== object) object.add(object.target)
  }
}

function measure(object: T.Object3D): Measurement {
  const box = new T.Box3()
  let triangles = 0
  object.traverseVisible((child) => {
    if (!(child instanceof T.Mesh)) return
    const { index, attributes } = child.geometry
    triangles +=
      Math.floor((index?.count ?? attributes.position.count) / 3) *
      (child instanceof T.InstancedMesh ? child.count : 1)
    if (child instanceof T.InstancedMesh) {
      child.computeBoundingBox()
      box.union(child.boundingBox!.clone().applyMatrix4(child.matrixWorld))
    } else {
      const vertex = new T.Vector3()
      for (let i = 0; i < attributes.position.count; i++) {
        child.getVertexPosition(i, vertex)
        box.expandByPoint(vertex.applyMatrix4(child.matrixWorld))
      }
    }
  })
  return { box, triangles }
}

// An anti-aliased world grid. Derivatives keep line weight stable while
// orbiting, and the fade masks the finite plane near the horizon.
function makeGrid() {
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    uniforms: { stepSize: { value: 0.5 } },
    vertexShader: `
      varying vec3 world;
      void main() {
        world = (modelMatrix * vec4(position, 1.0)).xyz;
        gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
      }`,
    fragmentShader: `
      varying vec3 world;
      uniform float stepSize;
      void main() {
        vec2 uv = world.xz / stepSize;
        vec2 width = max(fwidth(uv), vec2(.00001));
        vec2 line = abs(fract(uv - .5) - .5) / width;
        float alpha = 1.0 - min(min(line.x, line.y), 1.0);
        alpha *= 1.0 - smoothstep(8., 35., distance(cameraPosition, world) / stepSize);
        gl_FragColor = vec4(vec3(.52, .61, .75), alpha * .28);
      }`,
  })
  const grid = new T.Mesh(new T.PlaneGeometry(1, 1), material)
  grid.rotation.x = -Math.PI / 2
  return grid
}

// Optional, on-demand screen-space contact shading. Render normals and depth
// separately so the main color image keeps native multisampling and tone mapping.
class ContactPass {
  private normals = new T.MeshNormalMaterial({ side: T.DoubleSide })
  private target = new T.WebGLRenderTarget(1, 1, {
    depthTexture: new T.DepthTexture(1, 1),
    minFilter: T.NearestFilter,
    magFilter: T.NearestFilter,
  })
  private shader = new T.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    transparent: true,
    uniforms: {
      normals: { value: this.target.texture },
      depths: { value: this.target.depthTexture },
      unproject: { value: new T.Matrix4() },
    },
    vertexShader: `
      varying vec2 tex;
      void main() { tex = uv; gl_Position = vec4(position, 1.); }`,
    fragmentShader: `
      uniform sampler2D normals;
      uniform sampler2D depths;
      uniform mat4 unproject;
      varying vec2 tex;
      vec3 viewPosition(vec2 uv) {
        // Reconstruct the position at the *sampled texel center*. The AO
        // target may be smaller than the drawing buffer on high-DPI screens.
        vec2 size = vec2(textureSize(depths, 0));
        uv = (clamp(floor(uv * size), vec2(0.), size - 1.) + .5) / size;
        float z = texture2D(depths, uv).r;
        vec4 v = unproject * vec4(2. * vec3(uv, z) - 1., 1.);
        return v.xyz / v.w;
      }
      void main() {
        if (texture2D(depths, tex).r >= 1.) discard;
        vec3 p = viewPosition(tex);
        vec3 n = normalize(texture2D(normals, tex).xyz * 2. - 1.);
        float radius = -p.z * unproject[1][1] * .095;
        float seed = fract(52.982 * fract(dot(gl_FragCoord.xy, vec2(.06711, .00584))));
        vec2 dir = vec2(cos(seed * 6.283), sin(seed * 6.283));
        vec2 stepUV = vec2(unproject[1][1] / unproject[0][0], 1.) * .0475;
        float sum = 0.;
        for (int i = 0; i < 20; i++) {
          float t = (float(i) + 1.) / 20.;
          vec3 v = viewPosition(tex + dir * stepUV * (.04 + .96 * t * t)) - p;
          float dist = max(length(v), 1e-8);
          float weight = max(0., 1. - dist / radius);
          sum += max(0., dot(n, v) / dist - .08) * weight;
          dir = mat2(-.73737, .67549, -.67549, -.73737) * dir;
        }
        gl_FragColor = vec4(0., 0., 0., min(.33, sum * .052));
      }`,
  })
  private quad = new FullScreenQuad(this.shader)

  draw(renderer: T.WebGLRenderer, scene: T.Scene, camera: T.PerspectiveCamera) {
    const { width, height } = renderer.domElement
    const scale = Math.min(1, 1280 / Math.max(width, height))
    this.target.setSize(Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale)))
    this.shader.uniforms.unproject.value.copy(camera.projectionMatrixInverse)
    try {
      renderer.setRenderTarget(this.target)
      renderer.shadowMap.enabled = false
      scene.overrideMaterial = this.normals
      renderer.render(scene, camera)
      renderer.setRenderTarget(null)
      renderer.autoClear = false
      this.quad.render(renderer)
    } finally {
      scene.overrideMaterial = null
      renderer.setRenderTarget(null)
      renderer.shadowMap.enabled = true
      renderer.autoClear = true
    }
  }

  dispose() {
    this.normals.dispose()
    this.target.dispose()
    this.shader.dispose()
    this.quad.dispose()
  }
}

export class Viewport {
  private readonly renderer = new T.WebGLRenderer({ antialias: true })
  private readonly scene = new T.Scene()
  private readonly content = new T.Group()
  private readonly camera = new T.PerspectiveCamera(38, 1, 0.001, 10000)
  private readonly transform: TransformControls
  private readonly orbit: OrbitControls
  private readonly observer: ResizeObserver
  private readonly environment: T.WebGLRenderTarget
  private readonly grid = makeGrid()
  private readonly floor = new T.Mesh(new T.PlaneGeometry(1, 1), new T.ShadowMaterial({ opacity: 0.36 }))
  private readonly selection = new T.Box3Helper(new T.Box3(), new T.Color('#6ce5ff'))
  private readonly studioLight = new T.DirectionalLight(0xfff6ec, 1.8)
  // WebGL allocates immutable texture storage on the first frame, potentially
  // before an asynchronous project load. Set the final dimensions up front.
  private readonly backdrop = new T.CanvasTexture(
    Object.assign(document.createElement('canvas'), {
      width: 256,
      height: 256,
    }),
  )
  private backdropColor?: string
  private entries = new Map<string, Entry>()
  private measurements = new Map<string, Measurement>()
  private total: Measurement = { box: new T.Box3(), triangles: 0 }
  private mode: Mode = 'select'
  private selected: string | null = null
  private cameraId: string | null = null
  private preset: string | null = null
  private top = 0
  private bottom = 0
  private availableHeight = 1
  private wireframe = false
  private contact?: ContactPass
  private orbiting = false
  private frame = 0
  private down?: T.Vector2
  private events = new AbortController()

  constructor(
    container: HTMLElement,
    onSelect: (id: string | null) => void,
    onTransform: (id: string, patch: Partial<ForgeNode>) => void,
  ) {
    const renderer = this.renderer,
      canvas = renderer.domElement
    renderer.setPixelRatio(Math.min(Math.max(window.devicePixelRatio, 1.4), 2))
    renderer.toneMapping = T.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.04
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = T.PCFShadowMap
    canvas.style.cssText = 'display:block;width:100%;height:100%;touch-action:none'
    container.append(canvas)

    const generator = new T.PMREMGenerator(renderer),
      studio = new RoomEnvironment()
    this.environment = generator.fromScene(studio, 0.04)
    studio.dispose()
    generator.dispose()
    this.scene.environment = this.environment.texture
    this.scene.environmentIntensity = 0.55
    this.backdrop.colorSpace = T.SRGBColorSpace
    this.setBackdrop('#262932')
    this.scene.background = this.backdrop
    this.floor.rotation.x = -Math.PI / 2
    this.floor.receiveShadow = true
    this.studioLight.position.set(4, 7, 5)
    this.selection.visible = false
    Object.assign(this.selection.material, { transparent: true, opacity: 0.56, depthWrite: false })
    this.camera.position.set(4, 2.7, 6)
    this.transform = new TransformControls(this.camera, canvas)
    this.transform.size = 0.77
    this.orbit = new OrbitControls(this.camera, canvas)
    this.orbit.target.set(0, 1.45, 0)
    this.orbit.update()
    this.scene.add(
      this.content,
      this.studioLight,
      this.floor,
      this.grid,
      this.selection,
      this.transform.getHelper(),
    )
    this.orbit.addEventListener('start', () => {
      this.cameraId = this.preset = null
      this.orbiting = true
    })
    this.orbit.addEventListener('end', () => {
      this.orbiting = false
      this.invalidate()
    })
    this.orbit.addEventListener('change', this.invalidate)
    this.transform.addEventListener('change', this.invalidate)
    this.transform.addEventListener('dragging-changed', ({ value }) => {
      this.orbit.enabled = !value
      if (value) this.selection.visible = false
    })
    this.transform.addEventListener('mouseUp', () => {
      const entry = this.entries.get(this.selected ?? '')
      if (!entry || entry.object !== this.transform.object) return
      const { object, node } = entry
      const patch =
        this.mode === 'rotate'
          ? { rotation: vector(new T.Vector3().setFromEuler(object.rotation).multiplyScalar(180 / Math.PI)) }
          : this.mode === 'scale'
            ? { scale: vector(object.scale) }
            : { position: vector(object.position) }
      // Keep the protocol authoritative, including when validation rejects a drag.
      pose(object, node)
      this.select(node.id)
      onTransform(node.id, patch)
    })
    const options = { signal: this.events.signal }
    canvas.addEventListener(
      'pointerdown',
      (event) => {
        this.down =
          event.button === 0 && event.isPrimary && !this.transform.dragging
            ? new T.Vector2(event.clientX, event.clientY)
            : undefined
      },
      options,
    )
    canvas.addEventListener(
      'pointerup',
      (event) => {
        if (!this.down || this.down.distanceTo(new T.Vector2(event.clientX, event.clientY)) > 4) return
        const rect = canvas.getBoundingClientRect()
        const hit = this.pick(
          (event.clientX - rect.left) / rect.width,
          (event.clientY - rect.top) / rect.height,
        )
        onSelect(hit?.id ?? null)
      },
      options,
    )
    canvas.addEventListener(
      'pointercancel',
      () => {
        this.down = undefined
        if (this.transform.dragging) {
          this.transform.reset()
          this.transform.dragging = false
          this.select(this.selected)
        }
      },
      options,
    )

    const resize = () => {
      const width = Math.max(1, container.clientWidth),
        height = Math.max(1, container.clientHeight)
      renderer.setSize(width, height, false)
      this.setInsets(this.top, this.bottom)
    }
    resize()
    this.observer = new ResizeObserver(resize)
    this.observer.observe(container)
  }

  private invalidate = () => {
    if (this.frame) return
    this.frame = requestAnimationFrame(() => {
      this.frame = 0
      const distance = this.camera.position.distanceTo(this.orbit.target)
      const step = 0.5 * 2 ** Math.round(Math.log2(Math.max(distance, 0.00001) / 7))
      this.grid.material.uniforms.stepSize.value = step
      this.grid.position.set(this.camera.position.x, -step * 0.001, this.camera.position.z)
      this.grid.scale.setScalar(step * 80)
      this.draw(this.camera)
    })
  }

  setAO(enabled: boolean) {
    if (enabled) this.contact ??= new ContactPass()
    else {
      this.contact?.dispose()
      this.contact = undefined
    }
    this.invalidate()
  }

  private draw(camera: T.PerspectiveCamera) {
    this.renderer.render(this.scene, camera)
    if (!this.contact || this.wireframe || this.orbiting || this.transform.dragging) return
    const overlays = [this.selection, this.grid, this.transform.getHelper()]
    const visible = overlays.map((x) => x.visible)
    try {
      overlays.forEach((x) => {
        x.visible = false
      })
      this.contact.draw(this.renderer, this.scene, camera)
    } finally {
      overlays.forEach((x, i) => {
        x.visible = visible[i]
      })
    }
  }

  private setBackdrop(hex: string) {
    if (this.backdropColor === hex) return
    const canvas = this.backdrop.image as HTMLCanvasElement
    const ctx = canvas.getContext('2d')!
    const gradient = ctx.createRadialGradient(128, 106, 0, 128, 106, 188)
    const color = new T.Color(hex)
    gradient.addColorStop(0, '#' + color.clone().multiplyScalar(1.45).getHexString())
    gradient.addColorStop(1, '#' + color.multiplyScalar(0.62).getHexString())
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, 256, 256)
    this.backdrop.needsUpdate = true
    this.backdropColor = hex
  }

  private spec?: AssemblySpec
  verify(spec = this.spec) {
    return inspectAssembly(this.content, spec)
  }

  sync(project: Project, selected: string | null) {
    const nodes = new Map(project.nodes.map((node) => [node.id, node]))
    const next = new Map<string, Entry>()
    const staged: Entry[] = []
    // Stage expensive or fallible work before detaching the active graph.
    // Preserve unchanged meshes, especially large GLBs and Boolean results.
    try {
      for (const node of project.nodes) {
        const { kind, geometry, material, asset, light, camera } = node
        const inputs = kind === 'boolean' ? [nodes.get(geometry!.left!), nodes.get(geometry!.right!)] : null
        const key = JSON.stringify([kind, geometry, material, asset, light, camera, inputs])
        const old = this.entries.get(node.id)
        const reuse = old?.key === key
        const object = reuse ? old.object : createObject(node, nodes)
        const entry = { object, node, key }
        if (!reuse) {
          staged.push(entry)
          object.traverse((child) => {
            if (child instanceof T.Mesh) {
              child.castShadow = child.receiveShadow = true
              const positions = child.geometry.attributes.position
              if (positions && !positions.array.every(Number.isFinite))
                throw new Error(`Invalid mesh coordinates: ${node.id}`)
            }
          })
        }
        next.set(node.id, entry)
      }
    } catch (error) {
      staged.forEach(disposeNode)
      throw error
    }

    this.transform.detach()
    for (const { object } of this.entries.values()) object.removeFromParent()
    for (const [id, entry] of this.entries) {
      if (entry.object !== next.get(id)?.object) disposeNode(entry)
    }
    this.spec = project.spec
    this.entries = next
    this.content.name = project.name
    for (const { object, node } of next.values()) {
      object.name = node.name
      object.visible = node.visible
      object.userData = { pilasComponentId: node.id, pilasKind: node.kind }
      pose(object, node)
      const parent = node.parent ? next.get(node.parent)!.object : this.content
      parent.add(object)
    }
    this.content.updateMatrixWorld(true)
    this.total = measure(this.content)
    this.measurements.clear()
    for (const [id, { object }] of next) this.measurements.set(id, measure(object))
    this.setBackdrop(project.background)
    this.setWireframe(this.wireframe)
    this.updateLighting()
    if (this.cameraId) {
      if (next.get(this.cameraId)?.node.camera) this.view(this.cameraId)
      else this.cameraId = null
    }
    this.select(selected)
  }

  private updateLighting() {
    const lamps = [...this.entries.values()].filter((e) => e.node.light)
    this.studioLight.visible = lamps.length === 0
    let key: T.DirectionalLight | undefined = this.studioLight.visible ? this.studioLight : undefined
    for (const { object } of lamps) {
      if (!(object instanceof T.DirectionalLight)) continue
      if (!key && object.visible && object.intensity > 0) key = object
      object.castShadow = object === key
    }
    this.floor.visible = !!key
    if (!key) return
    key.castShadow = true
    const size = Math.max(0.01, this.total.box.getSize(new T.Vector3()).length())
    const center = this.total.box.getCenter(new T.Vector3())
    this.floor.scale.setScalar(size * 10)
    this.floor.position.set(center.x, -size * 0.0002, center.z)
    const shadow = key.shadow,
      camera = shadow.camera
    shadow.mapSize.set(2048, 2048)
    shadow.radius = 3
    shadow.normalBias = size * 0.00055
    shadow.bias = -0.00012
    shadow.updateMatrices(key)
    const local = center.applyMatrix4(camera.matrixWorldInverse)
    camera.left = local.x - size
    camera.right = local.x + size
    camera.top = local.y + size
    camera.bottom = local.y - size
    camera.near = -local.z - size
    camera.far = -local.z + size
    camera.updateProjectionMatrix()
  }

  select(id: string | null) {
    this.selected = id
    this.transform.detach()
    this.selection.visible = false
    const entry = this.entries.get(id ?? '')
    if (entry && this.visible(entry.object)) {
      const { object, node } = entry
      this.selection.box.copy(this.measurements.get(node.id)!.box)
      if (this.selection.box.isEmpty()) {
        const width = this.orbit.getDistance() * 0.03
        this.selection.box.setFromCenterAndSize(
          object.getWorldPosition(new T.Vector3()),
          new T.Vector3().setScalar(width),
        )
      }
      this.selection.visible = true
      if (this.mode !== 'select' && (!(node.camera || node.light) || this.mode === 'translate')) {
        this.transform.setMode(this.mode)
        this.transform.attach(object)
      }
    }
    this.invalidate()
  }

  setMode(mode: Mode) {
    this.mode = mode
    this.select(this.selected)
  }

  setGrid(enabled: boolean) {
    this.grid.visible = enabled
    this.invalidate()
  }

  // Keep the canvas full-bleed. A shifted projection accounts for floating
  // toolbars in rendering, screenshots, TransformControls and raycasts.
  setInsets(top: number, bottom: number) {
    this.top = Math.max(0, top)
    this.bottom = Math.max(0, bottom)
    const { x: width, y: height } = this.renderer.getSize(new T.Vector2())
    const scale = Math.min(1, (height * 0.75) / Math.max(1, this.top + this.bottom))
    this.availableHeight = 1 - ((this.top + this.bottom) * scale) / height
    const offset = ((this.bottom - this.top) * scale) / 2
    this.camera.setViewOffset(width, height, 0, offset, width, height)
    if (this.preset) this.view(this.preset)
    this.invalidate()
  }

  setWireframe(enabled: boolean) {
    this.wireframe = enabled
    this.content.traverse((child) => {
      if (child instanceof T.Mesh) {
        for (const m of [child.material].flat()) m.wireframe = enabled
      }
    })
    this.invalidate()
  }

  private visible(object: T.Object3D) {
    for (let o: T.Object3D | null = object; o; o = o.parent) if (!o.visible) return false
    return true
  }

  private framing(id: string | null, direction: T.Vector3): View {
    const box = id ? this.measurements.get(id)?.box : this.total.box
    if (!box) throw new Error(`Unknown object: ${id}`)
    const target = box.getCenter(new T.Vector3())
    if (box.isEmpty() && id) this.entries.get(id)!.object.getWorldPosition(target)
    const fov = 38
    const forward = direction.normalize()
    const right = new T.Vector3().crossVectors(this.camera.up, forward).normalize()
    const up = new T.Vector3().crossVectors(forward, right)
    const tan = Math.tan(T.MathUtils.degToRad(fov / 2))
    const tanX = tan * this.camera.aspect * 0.87
    const tanY = tan * this.availableHeight * 0.89
    // In view coordinates each point imposes |x - offset| <= (d - z) * tanX.
    // Intersect the horizontal and vertical ranges to fit the silhouette and
    // center it without changing the chosen viewing direction.
    let x0 = Infinity,
      x1 = -Infinity,
      y0 = Infinity,
      y1 = -Infinity
    const point = new T.Vector3()
    const project = () => {
      point.sub(target)
      const x = right.dot(point),
        y = up.dot(point),
        z = forward.dot(point)
      x0 = Math.min(x0, x - z * tanX)
      x1 = Math.max(x1, x + z * tanX)
      y0 = Math.min(y0, y - z * tanY)
      y1 = Math.max(y1, y + z * tanY)
    }
    const part = id ? this.entries.get(id)!.object : this.content
    part.traverseVisible((object) => {
      if (!(object instanceof T.Mesh)) return
      if (object instanceof T.InstancedMesh) {
        const extents = new T.Box3().setFromObject(object)
        if (extents.isEmpty()) return
        for (let i = 0; i < 8; i++) {
          point.set(
            (i & 1 ? extents.max : extents.min).x,
            (i & 2 ? extents.max : extents.min).y,
            (i & 4 ? extents.max : extents.min).z,
          )
          project()
        }
      } else {
        for (let i = 0; i < object.geometry.attributes.position.count; i++) {
          object.getVertexPosition(i, point)
          point.applyMatrix4(object.matrixWorld)
          project()
        }
      }
    })
    let distance = 6
    if (x0 !== Infinity) {
      target.addScaledVector(right, (x0 + x1) / 2).addScaledVector(up, (y0 + y1) / 2)
      distance = Math.max(0.001, (x1 - x0) / (2 * tanX), (y1 - y0) / (2 * tanY))
    }
    return { eye: target.clone().addScaledVector(forward, distance), target, fov }
  }

  private viewpoint(preset: string): View {
    const dir = directions.get(preset)
    if (dir) return this.framing(null, new T.Vector3(...dir))
    const node = this.entries.get(preset)?.node
    if (!node?.camera) throw new Error(`Unknown camera or view: ${preset}`)
    return {
      eye: new T.Vector3(...node.position),
      target: new T.Vector3(...node.camera.target),
      fov: node.camera.fov,
    }
  }

  private configure(camera: T.PerspectiveCamera, { eye, target, fov }: View) {
    camera.position.copy(eye)
    camera.fov = fov
    camera.near = Math.max(0.000001, eye.distanceTo(target) / 1000)
    camera.far = Math.max(10000, eye.distanceTo(target) * 100)
    camera.lookAt(target)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
  }

  private useView(view: View) {
    this.configure(this.camera, view)
    this.orbit.target.copy(view.target)
    this.orbit.update()
    this.invalidate()
  }

  focus(id: string | null) {
    const direction = this.camera.position.clone().sub(this.orbit.target)
    this.useView(this.framing(id, direction))
    this.cameraId = this.preset = null
  }

  view(preset: string) {
    this.useView(this.viewpoint(preset))
    this.cameraId = directions.has(preset) ? null : preset
    this.preset = this.cameraId ? null : preset
  }

  pick(u: number, v: number) {
    if (!(u >= 0 && u <= 1 && v >= 0 && v <= 1)) return null
    this.camera.updateMatrixWorld()
    this.content.updateMatrixWorld()
    const ray = new T.Raycaster()
    ray.setFromCamera(new T.Vector2(u * 2 - 1, 1 - v * 2), this.camera)
    const candidates: T.Object3D[] = []
    this.content.traverseVisible((child) => {
      if (child instanceof T.Mesh) candidates.push(child)
    })
    const hit = ray.intersectObjects(candidates, false)[0]
    if (!hit) return null
    for (let obj: T.Object3D | null = hit.object; obj; obj = obj.parent) {
      const id: string = obj.userData.pilasComponentId
      if (this.entries.get(id)?.object !== obj) continue
      return { id, part: hit.object.name, point: vector(hit.point), face: hit.faceIndex }
    }
    return null
  }

  inspect() {
    return {
      bounds: bounds(this.total.box),
      triangles: this.total.triangles,
      camera: {
        position: vector(this.camera.position),
        target: vector(this.orbit.target),
        fov: this.camera.fov,
        aspect: this.camera.aspect,
      },
      nodes: [...this.entries.values()].map(({ node, object }) => {
        const { box, triangles } = this.measurements.get(node.id)!
        return {
          id: node.id,
          visible: this.visible(object),
          triangles,
          bounds: bounds(box),
          worldPosition: vector(object.getWorldPosition(new T.Vector3())),
        }
      }),
    }
  }

  capture(view = 'current'): string {
    const camera = this.camera.clone()
    if (view !== 'current') this.configure(camera, this.viewpoint(view))
    const canvas = document.createElement('canvas')
    const helper = this.transform.getHelper()
    const flags = [helper.visible, this.selection.visible, this.grid.visible]
    const wireframe = this.wireframe
    try {
      helper.visible = this.selection.visible = this.grid.visible = false
      if (wireframe) this.setWireframe(false)
      this.draw(camera)
      const source = this.renderer.domElement
      const ratio = Math.min(1, 960 / Math.max(source.width, source.height))
      canvas.width = Math.max(1, Math.round(source.width * ratio))
      canvas.height = Math.max(1, Math.round(source.height * ratio))
      canvas.getContext('2d')!.drawImage(source, 0, 0, canvas.width, canvas.height)
      return canvas.toDataURL('image/png')
    } finally {
      ;[helper.visible, this.selection.visible, this.grid.visible] = flags
      if (wireframe) this.setWireframe(true)
      this.invalidate()
    }
  }

  async glb(): Promise<ArrayBuffer> {
    const scene = new T.Scene()
    scene.name = this.content.name
    const copy = cloneHierarchy(this.content)
    scene.add(copy)
    copy.traverse((object) => {
      if (object instanceof T.AmbientLight) object.visible = false
      if (object instanceof T.Mesh && object.geometry.attributes.position.count === 0) object.visible = false
      if (object instanceof T.PerspectiveCamera) object.aspect = this.camera.aspect
      if (object instanceof T.DirectionalLight || object instanceof T.SpotLight) {
        const target = object.children.find((child) => child.position.equals(new T.Vector3(0, 0, -1)))
        if (target) object.target = target
      }
    })
    scene.updateMatrixWorld(true)
    const binary = await new GLTFExporter().parseAsync(scene, { binary: true, onlyVisible: true })
    if (!(binary instanceof ArrayBuffer)) throw new Error('Binary export failed')
    return binary
  }

  dispose() {
    this.events.abort()
    this.observer.disconnect()
    this.transform.detach()
    this.transform.dispose()
    this.orbit.dispose()
    cancelAnimationFrame(this.frame)
    for (const { object } of this.entries.values()) object.removeFromParent()
    this.entries.forEach(disposeNode)
    this.entries.clear()
    this.studioLight.dispose()
    this.environment.dispose()
    this.backdrop.dispose()
    this.selection.dispose()
    this.contact?.dispose()
    this.floor.geometry.dispose()
    this.floor.material.dispose()
    this.grid.geometry.dispose()
    this.grid.material.dispose()
    this.renderer.dispose()
    this.renderer.domElement.remove()
  }
}
