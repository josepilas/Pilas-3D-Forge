import { type Engine, type ForgeNode } from './core'
import { $, action, choose, click, dialog, esc, icon, labels, modal, run } from './ui'
import { importAsset, textures } from './assets'

const fields: Record<string, string> = {
  width: 'Largura',
  height: 'Altura',
  depth: 'Profundidade',
  bevel: 'Chanfro',
  segments: 'Segmentos',
  radius: 'Raio',
  radiusTop: 'Raio superior',
  tube: 'Espessura',
  profile: 'Perfil',
  path: 'Caminho',
  vertices: 'Vértices',
  faces: 'Faces',
  uv: 'UVs',
  operation: 'Operação',
  left: 'Sólido A',
  right: 'Sólido B',
}
export const operands = (e: Engine) =>
  e.project.nodes.filter((n) => n.geometry && !['plane', 'tube', 'boolean', 'mesh'].includes(n.kind))
function options(list: [string, string][], value: unknown) {
  return list
    .map(
      ([id, label]) =>
        '<option value="' +
        esc(id) +
        '" ' +
        (value === id ? 'selected' : '') +
        '>' +
        esc(label) +
        '</option>',
    )
    .join('')
}
export function picker(path: string, list: [string, string][], value: unknown) {
  return (
    '<select aria-label="' + esc(path) + '" data-path="' + path + '">' + options(list, value) + '</select>'
  )
}
const prop = (name: string, controls: string) =>
  '<div class="prop"><span>' + esc(name) + '</span><div class="row">' + controls + '</div></div>'
const number = (path: string, value: number, step = 0.01) =>
  '<input aria-label="' +
  path +
  '" data-path="' +
  path +
  '" type="number" value="' +
  Number(value.toFixed(6)) +
  '" step="' +
  step +
  '">'
const color = (name: string, path: string, value: string) =>
  prop(
    name,
    '<input aria-label="' +
      path +
      '" data-path="' +
      path +
      '" type="color" value="' +
      value +
      '"><input aria-label="' +
      path +
      ' hex" data-path="' +
      path +
      '" value="' +
      value +
      '" maxlength="7">',
  )
const scalar = (name: string, path: string, value: number) =>
  prop(
    name,
    '<input aria-label="' +
      path +
      '" data-path="' +
      path +
      '" type="range" min="0" max="1" step=".01" value="' +
      value +
      '">' +
      number(path, value),
  )
function vector(name: string, path: string, a: number[]) {
  return (
    '<div class="vec"><span>' +
    name +
    '</span><div class="row">' +
    a
      .map(
        (v, i) =>
          '<label><b>' +
          'XYZ'[i] +
          '</b>' +
          number(path + '.' + i, v, path === 'rotation' ? 1 : 0.01) +
          '</label>',
      )
      .join('') +
    '</div></div>'
  )
}
const folded = new Set<string>()
function section(name: string, symbol: string, body: string) {
  return (
    '<details data-name="' +
    name +
    '" ' +
    (folded.has(name) ? '' : 'open') +
    '><summary>' +
    icon(symbol) +
    name +
    icon('chevron-down') +
    '</summary>' +
    body +
    '</details>'
  )
}
const groupChoices = (e: Engine, n: ForgeNode): [string, string][] => [
  ['', 'Raiz da cena'],
  ...e.project.nodes
    .filter((x) => x.kind === 'group' && x.id !== n.id)
    .map((x) => [x.id, x.name] as [string, string]),
]
export function inspector(
  e: Engine,
  update: (id: string, patch: object) => void,
  scene: (background: string) => void,
  view: (id: string) => void,
  pose: () => void,
) {
  const host = $('inspector')
  const n = e.project.nodes.find((n) => n.id === e.selected)
  const scroll = host.dataset.node === (n?.id ?? '') ? host.scrollTop : 0
  host.dataset.node = n?.id ?? ''
  for (const id of ['delete', 'copy']) $<HTMLButtonElement>(id).disabled = !n
  let body = ''
  if (n) {
    const [label, glyph] = labels[n.kind]
    body =
      '<div class="identity"><div class="row">' +
      icon(glyph) +
      '<input aria-label="Nome" data-path="name" value="' +
      esc(n.name) +
      '"></div><small>' +
      label +
      ' · ' +
      esc(n.id) +
      '</small></div>'
    if (n.kind !== 'ambient')
      body += section(
        'Transformação',
        'move',
        vector('Posição', 'position', n.position) +
          (n.light || n.camera
            ? ''
            : vector('Rotação (°)', 'rotation', n.rotation) +
              vector('Escala', 'scale', n.scale) +
              prop('Grupo', picker('parent', groupChoices(e, n), n.parent ?? ''))),
      )
    const g = n.geometry,
      m = n.material,
      c = n.camera,
      l = n.light
    if (n.kind === 'model' && !m)
      body += section('Material PBR', 'paintbrush', action('override', 'Editar material do modelo'))
    if (m) {
      const maps: [string, string][] = [['', 'Nenhuma'], ...Object.entries(textures)]
      if (m.texture && !Object.hasOwn(textures, m.texture)) maps.push([m.texture, 'Personalizada'])
      body += section(
        'Material PBR',
        'paintbrush',
        color('Cor base', 'material.color', m.color) +
          scalar('Metálico', 'material.metalness', m.metalness) +
          scalar('Rugosidade', 'material.roughness', m.roughness) +
          prop(
            'Textura',
            picker('material.texture', maps, m.texture ?? '') +
              '<button title="Aplicar imagem" id="texture">' +
              icon('upload') +
              '</button>',
          ) +
          (m.texture ? prop('Repetição', number('material.repeat', m.repeat ?? 1, 0.1)) : '') +
          color('Emissão', 'material.emissive', m.emissive) +
          scalar('Opacidade', 'material.opacity', m.opacity),
      )
    }
    if (g)
      body += section(
        'Geometria',
        'box',
        Object.entries(g)
          .map(([k, v]) => {
            const key = 'geometry.' + k
            if (Array.isArray(v))
              return (
                '<button class="large" data-array="' +
                k +
                '">' +
                icon('pencil') +
                fields[k] +
                ' (' +
                v.length +
                ')</button>'
              )
            if (k === 'operation')
              return prop(
                fields[k],
                picker(
                  key,
                  [
                    ['subtract', 'Diferença'],
                    ['union', 'União'],
                    ['intersect', 'Interseção'],
                  ],
                  v,
                ),
              )
            if (typeof v === 'string')
              return prop(
                fields[k],
                picker(
                  key,
                  operands(e).map((n) => [n.id, n.name]),
                  v,
                ),
              )
            return prop(fields[k], number(key, Number(v), k === 'segments' ? 1 : 0.01))
          })
          .join(''),
      )
    if (l)
      body += section(
        'Iluminação',
        'sun',
        color('Cor', 'light.color', l.color) +
          prop('Intensidade', number('light.intensity', l.intensity, 0.1)) +
          (['directional', 'spot'].includes(n.kind) ? vector('Alvo', 'light.target', l.target) : '') +
          (['point', 'spot'].includes(n.kind)
            ? prop('Alcance', number('light.distance', l.distance, 0.1))
            : '') +
          (n.kind === 'spot' ? prop('Ângulo (°)', number('light.angle', l.angle, 1)) : ''),
      )
    if (c)
      body += section(
        'Câmera',
        'video',
        vector('Alvo', 'camera.target', c.target) +
          prop('Campo (°)', number('camera.fov', c.fov, 1)) +
          action('look', 'Ver pela câmera') +
          action('align', 'Usar posição da vista atual'),
      )
  } else
    body =
      '<div class="identity muted">Selecione uma peça na cena para editar a geometria, a pose ou o material.</div>'
  body += section('Ambiente', 'globe', color('Fundo', 'background', e.project.background))
  host.innerHTML = body
  host.scrollTop = scroll
  host.querySelectorAll('details').forEach(
    (d) =>
      (d.ontoggle = () => {
        if (d.isConnected) {
          if (d.open) folded.delete(d.dataset.name!)
          else folded.add(d.dataset.name!)
        }
      }),
  )
  if (n?.kind === 'model' && !n.material)
    click('override', () => update(n.id, { material: { color: '#ffffff' } }))
  if (n?.camera) {
    click('look', () => view(n.id))
    click('align', pose)
  }
  if (n?.material)
    click('texture', () =>
      choose('image/png,image/webp,image/jpeg', async (f) => {
        const rev = e.revision
        const key = await importAsset(f, false)
        if (rev !== e.revision) throw Error('Cena alterada durante a leitura.')
        update(n.id, { material: { texture: key, color: '#ffffff' } })
      }),
    )
  host.querySelectorAll<HTMLButtonElement>('[data-array]').forEach(
    (b) =>
      (b.onclick = () => {
        const k = b.dataset.array! as keyof NonNullable<ForgeNode['geometry']>
        const rev = e.revision
        modal(
          'Editar ' + fields[k],
          '<p>Use coordenadas JSON. Cada face triangular usa índices a partir de zero.</p><textarea id="points" rows="12"></textarea>',
          action('edit', 'Atualizar', true),
        )
        $<HTMLTextAreaElement>('points').value = JSON.stringify(n!.geometry![k]).replaceAll('],[', '],\n[')
        click('edit', () => {
          if (e.revision !== rev) throw Error('A cena mudou. Abra a edição novamente.')
          update(n!.id, { geometry: { [k]: JSON.parse($<HTMLTextAreaElement>('points').value) } })
          dialog.close()
        })
      }),
  )
  host.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-path]').forEach((input) => {
    if (input.type === 'range')
      input.oninput = () => {
        ;(input.nextElementSibling as HTMLInputElement).value = input.value
      }
    input.onchange = () =>
      run(() => {
        const [field, k] = input.dataset.path!.split('.')
        if (field === 'background') return scene(input.value)
        const v =
          input.type === 'number' || input.type === 'range'
            ? (input as HTMLInputElement).valueAsNumber
            : input.value || null
        const old = n![field as keyof ForgeNode]
        const val = Array.isArray(old) ? old.map((x, i) => (i === Number(k) ? v : x)) : k ? { [k]: v } : v
        update(n!.id, { [field]: val })
      })
  })
}
