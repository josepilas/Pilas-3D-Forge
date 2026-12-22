import './style.css'
import { setupDSL } from './dsl-panel'
import type { DslResult } from './dsl'
import { submitProgram, standaloneSource } from './dsl-source'
import { chair } from './chair'
import { showReport, inspectExport } from './report'
import { Engine, commandJsonSchema, makeNode, type Kind, type Project, type ForgeNode } from './core'
import { Viewport } from './viewport'
import { empty, rover } from './demos'
import { skeleton, isBone } from './anatomy'
import { autosave, checkAssets, importAsset, pack, unpack } from './assets'
import { setupAI } from './ai'
import type { Request } from './bridge'
import { inspector, operands, picker } from './inspector'
import {
  $,
  action,
  choose,
  click,
  dialog,
  download,
  esc,
  icon,
  labels,
  menu,
  modal,
  refresh,
  run,
  toast,
  warn,
  type Item,
} from './ui'
import { assemblySchema } from './spec'

const opened = new Set(['skeleton'])
const search = $<HTMLInputElement>('search')
const namedViews: Record<string, string> = {
  perspective: 'Perspectiva',
  front: 'Frontal',
  side: 'Lateral',
  top: 'Superior',
  back: 'Traseira',
  bottom: 'Inferior',
}
const viewText = document.querySelector('#views span')!
const find = (id: string | null) => engine.project.nodes.find((n) => n.id === id)
let engine: Engine, viewport: Viewport
let saving = 0
const show = (id: string) => {
  viewport.view(id)
  viewText.textContent = Object.hasOwn(namedViews, id) ? namedViews[id] : find(id)!.name
}
function focus(id: string | null) {
  viewport.focus(id)
  viewText.textContent = 'Vista livre'
}
function expand(id: string | null) {
  let n = find(id)
  while (n?.parent) {
    opened.add(n.parent)
    n = find(n.parent)
  }
}
function tree() {
  const root = $('tree'),
    q = search.value.trim().toLowerCase()
  const byParent = new Map<string | null, ForgeNode[]>()
  for (const n of engine.project.nodes) {
    if (!byParent.has(n.parent)) byParent.set(n.parent, [])
    byParent.get(n.parent)!.push(n)
  }
  function entry(n: ForgeNode, depth: number): string {
    const group = n.kind === 'group'
    const reveal = opened.has(n.id) && !q
    const [label, glyph] = labels[n.kind]
    const children = byParent.get(n.id) ?? []
    return (
      '<div class="node ' +
      (engine.selected === n.id ? 'selected ' : '') +
      (n.visible ? '' : 'off') +
      '" data-id="' +
      n.id +
      '" style="padding-left:' +
      Math.min(depth * 13 + 2, 74) +
      'px">' +
      (group && !q
        ? '<button class="expand" title="Grupo">' +
          icon(reveal ? 'chevron-down' : 'chevron-right') +
          '</button>'
        : '<span style="width:17px"></span>') +
      '<button class="label" title="' +
      esc(n.name + ' · ' + label + ' · ' + n.id) +
      '">' +
      icon(reveal ? 'folder-open' : n.asset && isBone(n.asset) ? 'bone' : glyph) +
      '<span>' +
      esc(n.name) +
      '</span></button>' +
      '<button class="eye" title="' +
      (n.visible ? 'Ocultar' : 'Mostrar') +
      '">' +
      icon(n.visible ? 'eye' : 'eye-off') +
      '</button></div>' +
      (reveal ? children.map((x) => entry(x, depth + 1)).join('') : '')
    )
  }
  const matches = q
    ? engine.project.nodes.filter((n) =>
        [n.name, n.id, labels[n.kind][0]].join(' ').toLowerCase().includes(q),
      )
    : (byParent.get(null) ?? [])
  root.innerHTML =
    matches.map((n) => entry(n, 0)).join('') ||
    '<div class="identity muted">' + (q ? 'Sem resultados' : 'Use + para adicionar uma peça.') + '</div>'
  $('count').textContent = String(engine.project.nodes.length)
}
$('tree').onclick = (event) =>
  run(() => {
    const b = (event.target as Element).closest('button')
    if (!b) return
    const id = b.parentElement!.dataset.id!
    if (b.classList.contains('eye')) return update(id, { visible: !find(id)!.visible })
    if (b.classList.contains('expand')) {
      if (opened.has(id)) opened.delete(id)
      else opened.add(id)
      tree()
      refresh()
    } else select(id)
  })
search.oninput = () => {
  tree()
  refresh()
}
function panels() {
  tree()
  inspector(
    engine,
    update,
    (background) => apply([{ op: 'scene', background }]),
    show,
    () => {
      const { position, target, fov } = viewport.inspect().camera
      update(engine.selected!, { position, camera: { target, fov } })
    },
  )
  refresh()
}
function select(id: string | null) {
  engine.select(id)
  viewport.select(id)
  expand(id)
  panels()
  $('tree').querySelector('.selected')?.scrollIntoView({ block: 'nearest' })
}
function changed(persist = true) {
  $('name').textContent = engine.project.name
  $('rev').textContent = 'r' + engine.revision
  $('credit').hidden = !engine.project.nodes.some((n) => n.asset && isBone(n.asset))
  $('stats').textContent = viewport.inspect().triangles.toLocaleString('pt-BR') + ' triângulos'
  $<HTMLButtonElement>('undo').disabled = !engine.canUndo
  $<HTMLButtonElement>('redo').disabled = !engine.canRedo
  expand(engine.selected)
  panels()
  if (persist) {
    const id = ++saving
    $('saved').textContent = 'Salvando…'
    autosave(engine.project)
      .then(() => {
        if (id === saving) $('saved').textContent = 'Salvo localmente'
      })
      .catch(() => {
        $('saved').textContent = 'Use Salvar para manter as alterações'
      })
  }
}
function apply(commands: unknown, revision = engine.revision) {
  engine.apply(commands, revision)
  changed()
}
function update(id: string, patch: object) {
  try {
    apply([{ op: 'update', id, patch }])
  } catch (e) {
    viewport.sync(engine.project, engine.selected)
    panels()
    throw e
  }
}
function afterDSL(result: DslResult) {
  if (result.mode === 'replace') {
    search.value = ''
    opened.clear()
    mode('select')
  }
  if (result.view) show(result.view)
  else if (result.mode === 'replace') show('perspective')
  changed()
}

async function handle(r: Request): Promise<unknown> {
  switch (r.action) {
    case 'dsl': {
      const result = submitProgram(engine, r.source, r.revision, r.dryRun, r.parameters)
      if (!result.dryRun) afterDSL(result)
      return result
    }
    case 'inspect':
      return {
        revision: engine.revision,
        selected: engine.selected,
        project: engine.project,
        metrics: viewport.inspect(),
      }
    case 'schema':
      return commandJsonSchema
    case 'capture':
      return viewport.capture(r.view)
    case 'pick':
      return viewport.pick(r.u, r.v)
    case 'view':
      show(r.view)
      break
    case 'focus':
      focus(r.id)
      break
    case 'select':
      select(r.id)
      break
    case 'apply':
      if (!Number.isInteger(r.revision)) throw Error('Indique a revisão da cena.')
      apply(r.commands, r.revision)
      toast('Alterações aplicadas · r' + engine.revision)
      break
    case 'undo':
    case 'redo':
      if (engine.revision !== r.revision) throw Error('A cena mudou. Confira a revisão atual.')
      engine[r.action]()
      changed()
      break
    case 'verify':
      return viewport.verify(r.spec === undefined ? undefined : assemblySchema.parse(r.spec))
    default:
      throw Error('Comando desconhecido.')
  }
  return { revision: engine.revision, selected: engine.selected }
}
function replace(project: Project) {
  engine.replace(project)
  search.value = ''
  opened.clear()
  opened.add('skeleton')
  changed()
  show('perspective')
  $('left').classList.remove('show')
  toast('Cena aberta · Ctrl Z para voltar')
}
function nextID(prefix: string) {
  let i = 1
  while (find(prefix + '-' + i)) i++
  return prefix + '-' + i
}
function add(kind: Kind) {
  const id = nextID(kind)
  const node = makeNode(kind, id, labels[kind][0] + ' ' + id.split('-')[1])
  if (kind === 'model')
    return choose('.glb', async (file) => {
      const rev = engine.revision
      toast('Validando e carregando GLB…')
      node.asset = await importAsset(file, true)
      node.name = file.name.slice(0, 96)
      apply([{ op: 'add', node }], rev)
      focus(id)
    })
  if (kind === 'boolean') {
    const items = operands(engine).map((n) => [n.id, n.name] as [string, string])
    if (items.length < 2) throw Error('Crie dois sólidos para combinar.')
    const rev = engine.revision
    modal(
      'Operação booleana',
      '<p>Use dois sólidos no mesmo grupo. Os originais ficarão ocultos e editáveis.</p>' +
        propSelect('Sólido A', picker('left', items, engine.selected ?? items[0][0])) +
        propSelect(
          'Operação',
          picker(
            'operation',
            [
              ['subtract', 'Subtrair B de A'],
              ['union', 'União'],
              ['intersect', 'Interseção'],
            ],
            'subtract',
          ),
        ) +
        propSelect(
          'Sólido B',
          picker(
            'right',
            items,
            items.find(
              (i) => i[0] !== (items.some((i) => i[0] === engine.selected) ? engine.selected : items[0][0]),
            )![0],
          ),
        ),
      action('combine', 'Combinar', true),
    )
    click('combine', () => {
      const [a, op, b] = dialog.querySelectorAll('select')
      if (find(a.value)?.parent !== find(b.value)?.parent) throw Error('Coloque os sólidos no mesmo grupo.')
      node.parent = find(a.value)!.parent
      node.geometry = {
        operation: op.value as 'union' | 'subtract' | 'intersect',
        left: a.value,
        right: b.value,
      }
      apply(
        [
          { op: 'update', id: a.value, patch: { visible: false } },
          { op: 'update', id: b.value, patch: { visible: false } },
          { op: 'add', node },
        ],
        rev,
      )
      dialog.close()
    })
    return
  }
  if (kind === 'mesh')
    node.geometry = {
      vertices: [
        [-0.5, 0, 0.33],
        [0.5, 0, 0.33],
        [0, 0, -0.52],
        [0, 0.86, 0],
      ],
      faces: [
        [0, 1, 3],
        [1, 2, 3],
        [2, 0, 3],
        [0, 2, 1],
      ],
    }
  if (node.geometry && kind !== 'mesh') node.position = [0, 0.5, 0]
  if (node.camera) {
    const { position, target, fov } = viewport.inspect().camera
    Object.assign(node, { position, camera: { target, fov } })
  }
  apply([{ op: 'add', node }])
  if (!node.camera && !node.light) mode('translate')
  if (engine.project.nodes.filter((n) => n.geometry || n.asset).length === 1 && node.geometry)
    show('perspective')
}
function propSelect(label: string, control: string) {
  return '<p>' + esc(label) + control + '</p>'
}
function addMenu(id: string) {
  const items = (...kinds: Kind[]) => kinds.map((k) => [...labels[k], () => add(k)] as Item)
  menu(id, [
    'Objetos',
    ...items('box', 'sphere', 'cylinder', 'cone', 'capsule', 'torus', 'plane', 'group', 'model'),
    'Modelagem',
    ...items('extrude', 'lathe', 'tube', 'mesh', 'boolean'),
    'Cena',
    ...items('camera', 'point', 'spot', 'directional', 'ambient'),
  ])
}
function mode(m: Parameters<Viewport['setMode']>[0]) {
  viewport.setMode(m)
  document
    .querySelectorAll<HTMLElement>('[data-mode]')
    .forEach((b) => b.classList.toggle('on', b.dataset.mode === m))
}
function save() {
  download(
    'projeto.pilas.json',
    new Blob([JSON.stringify(pack(engine.project))], { type: 'application/json' }),
  )
}
function image() {
  download('vista.png', viewport.capture())
}
async function exportModel() {
  if (!viewport.inspect().triangles) throw Error('A cena precisa de pelo menos uma malha visível.')
  toast('Gerando e verificando o GLB…')
  const project = engine.project,
    rev = engine.revision
  const bytes = await viewport.glb()
  const report = await inspectExport(bytes, project)
  if (engine.revision !== rev) throw Error('Cena alterada durante a exportação. Tente outra vez.')
  if (
    report.overall_status === 'FAIL' ||
    report.checks.some((c) => c.status === 'WARNING') ||
    (project.spec && report.overall_status !== 'PASS')
  ) {
    $('toast').hidden = true
    return showReport(engine, report, select, changed, bytes)
  }
  download('pilas.glb', new Blob([bytes], { type: 'model/gltf-binary' }))
  toast('GLB reaberto · Khronos sem erros · Montagem ' + (project.spec ? 'verificada' : 'sem especificação'))
}
function open() {
  choose('.json', async (f) => {
    if (f.size > 110_000_000) throw Error('Projeto muito grande.')
    const start = engine.revision
    const p = await unpack(JSON.parse(await f.text()))
    if (engine.revision !== start) throw Error('Cena alterada durante a leitura.')
    replace(p)
  })
}
function rename() {
  modal(
    'Renomear projeto',
    '<p><input id="projectName" maxlength="96" value="' + esc(engine.project.name) + '"></p>',
    action('rename', 'Renomear', true),
  )
  click('rename', () => {
    apply([{ op: 'scene', name: $<HTMLInputElement>('projectName').value }])
    dialog.close()
  })
}
function bind() {
  click('file', () =>
    menu('file', [
      ['Nova cena', 'file-plus-2', () => replace(empty())],
      ['Abrir projeto JSON', 'folder-open', open],
      [
        'Abrir código PL3F',
        'braces',
        () => {
          $('dsl').click()
          $('dsl-open').click()
        },
      ],
      ['Importar GLB', 'package', () => add('model')],
      ['Renomear projeto', 'pencil', rename],
      ['Salvar projeto', 'save', save],
      [
        'Console de QA de GLB',
        'shield-check',
        () => window.open('./assets/qa-console/index.html', '_blank', 'noopener'),
      ],
    ]),
  )
  click('export', () =>
    menu('export', [
      ['Modelo 3D · GLB', 'box', exportModel],
      [
        'Código da cena · PL3F',
        'braces',
        () => {
          const source = standaloneSource(engine.project)
          if (!source)
            throw Error(
              'Sem código PL3F independente para esta revisão. Salve o projeto completo ou um rascunho pelo editor PL3F.',
            )
          download('scene.pl3f', new Blob([source], { type: 'text/plain;charset=utf-8' }))
        },
      ],
      ['Imagem · PNG', 'image', image],
      ['Projeto · JSON', 'file-json', save],
    ]),
  )
  click('save', save)
  click('png', image)
  click('undo', () => handle({ action: 'undo', revision: engine.revision }))
  click('redo', () => handle({ action: 'redo', revision: engine.revision }))
  click('delete', () => {
    if (engine.selected) apply([{ op: 'remove', id: engine.selected }])
  })
  click('copy', () => {
    if (engine.selected) apply([{ op: 'duplicate', id: engine.selected, newId: nextID('copy') }])
  })
  click('new', () => replace(empty()))
  click('rover', () => replace(rover()))
  click('chair', () => replace(chair()))
  click('qa', () => showReport(engine, viewport.verify(), select, changed))
  click('skeleton', async () => replace(await skeleton()))
  for (const id of ['add', 'quickAdd']) click(id, () => addMenu(id))
  click('views', () =>
    menu('views', [
      ...Object.entries(namedViews).map(([k, label]) => [label, 'box', () => show(k)] as Item),
      'Câmeras',
      ...engine.project.nodes.filter((n) => n.camera).map((n) => [n.name, 'video', () => show(n.id)] as Item),
      ['Criar da vista atual', 'plus', () => add('camera')],
    ]),
  )
  click('grid', () => viewport.setGrid($('grid').classList.toggle('on')))
  click('ao', () => viewport.setAO($('ao').classList.toggle('on')))
  click('wire', () => viewport.setWireframe($('wire').classList.toggle('on')))
  click('frame', () => focus(engine.selected))
  $('viewport').addEventListener('pointermove', (e) => {
    if (e.buttons) viewText.textContent = 'Vista livre'
  })
  document
    .querySelectorAll<HTMLButtonElement>('[data-mode]')
    .forEach((b) => (b.onclick = () => mode(b.dataset.mode as Parameters<Viewport['setMode']>[0])))
  for (const id of ['left', 'right'])
    click(id + 'Toggle', () => {
      $(id).classList.toggle('show')
      $(id === 'left' ? 'right' : 'left').classList.remove('show')
    })
  $('viewport').addEventListener('pointerdown', () => {
    for (const id of ['left', 'right']) $(id).classList.remove('show')
  })
  document.addEventListener('keydown', (event) => {
    if (dialog.open || event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement)
      return
    const k = event.key.toLowerCase(),
      ctrl = event.ctrlKey || event.metaKey
    const shortcuts: Record<string, string> = ctrl
      ? { z: event.shiftKey ? 'redo' : 'undo', y: 'redo', s: 'save', d: 'copy' }
      : { delete: 'delete', a: 'quickAdd', f: 'frame' }
    if (Object.hasOwn(shortcuts, k)) {
      event.preventDefault()
      $(shortcuts[k]).click()
    }
    if (!ctrl && !event.altKey && k.length === 1 && 'qwer'.includes(k))
      document.querySelectorAll<HTMLButtonElement>('[data-mode]')['qwer'.indexOf(k)].click()
  })
  const reviewDSL = setupDSL(engine, afterDSL)
  setupAI(engine, viewport, handle, reviewDSL)
}

async function start() {
  refresh()
  $('studio').inert = true
  toast('Abrindo o estúdio 3D…')
  viewport = new Viewport($('viewport'), select, (id, patch) => run(() => update(id, patch)))
  viewport.setInsets(47, 115)
  let initial: Project | undefined
  let issue = ''
  try {
    const saved = await autosave()
    if (saved) initial = await unpack(saved)
  } catch (err) {
    issue = 'Falha ao restaurar o projeto local. ' + String(err)
  }
  if (!initial) {
    try {
      initial = await skeleton()
    } catch (err) {
      initial = rover()
      issue = 'Falha ao carregar o esqueleto. ' + String(err)
    }
  }
  engine = new Engine(initial, (p, id) => {
    checkAssets(p)
    viewport.sync(p, id)
  })
  engine.select(initial.nodes.find((n) => n.camera)?.id ?? null)
  viewport.sync(engine.project, engine.selected)
  show('perspective')
  bind()
  changed(false)
  $('studio').inert = false
  $('toast').hidden = true
  if (issue) toast(issue, true)
}
start().catch((err) => {
  console.error(err)
  modal(
    'Não foi possível iniciar o estúdio',
    '<p>Use um navegador com WebGL 2 e aceleração gráfica. Abra o editor pelo servidor local ou por HTTPS.</p><pre>' +
      esc(err) +
      '</pre>',
  )
})
