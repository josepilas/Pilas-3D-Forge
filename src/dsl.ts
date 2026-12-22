import {
  commandSchema,
  executeDraft,
  kinds,
  projectSchema,
  type Engine,
  type ForgeNode,
  type Project,
  type Vec3,
} from './core'
import { defineMaterial, fields, MeshBuffer, type Materials } from './dsl-fields'
import { DslError, Reader, fail, parseSource, start, type Statement, type Token } from './dsl-syntax'
import type { AssemblySpec } from './spec'
import { LoftBuffer } from './dsl-loft'
import { SpatialSolver } from './dsl-spatial'
import { parameter, type Parameter } from './dsl-parameters'

export type DslResult = {
  revision: number
  mode: 'edit' | 'replace'
  view?: string
  ids: string[]
  nodes: number
  operations: number
  dryRun: boolean
  parameters: Parameter[]
  measurements: { name: string; value: number; id: string; field: string }[]
}
type Context = {
  vars: Map<string, number>
  materials: Materials
  parent: string | null
  mesh?: MeshBuffer | LoftBuffer
  instance?: string
  stack?: string[]
}
type Part = { args: string[]; content: Statement[]; vars: Map<string, number>; materials: Materials }
function local(ctx: Context) {
  return { ...ctx, vars: new Map(ctx.vars), materials: new Map(ctx.materials) }
}
function compare(r: Reader) {
  const left = r.num(),
    condition = r.take('comparison'),
    right = r.num()
  const tests = new Map([
    ['<', left < right],
    ['>', left > right],
    ['<=', left <= right],
    ['>=', left >= right],
    ['==', left === right],
    ['!=', left !== right],
  ])
  if (!tests.has(condition.text)) fail(condition, 'Expected <, <=, >, >=, == or !=.')
  return { ok: tests.get(condition.text)!, label: left + ' ' + condition.text + ' ' + right }
}
const views = ['perspective', 'front', 'back', 'top', 'bottom', 'side']
const rules = {
  ground: 'ground_contact',
  attach: 'attached_to',
  rests: 'rests_on',
  supports: 'supports',
  within: 'within_bounds',
  clearance: 'clearance_from',
} as const
type Relation = AssemblySpec['relationships'][number]
type Geo = NonNullable<ForgeNode['geometry']>
const arrays = {
  vertex: 'vertices',
  face: 'faces',
  texcoord: 'uv',
  pathpoint: 'path',
  profilepoint: 'profile',
} as const

function variable(r: Reader) {
  const t = r.take('variable')
  if (!/^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(t.text)) fail(t, 'Declare a variable name without $.')
  if (r.vars.has(t.text)) fail(t, 'Variable already defined: ' + t.text)
  return t.text
}

function readNumber(node: ForgeNode, t: Token) {
  const vectors: Record<string, Vec3> = { at: node.position, rotate: node.rotation, scale: node.scale }
  const match = /^(at|rotate|scale)\.([xyz])$/.exec(t.text)
  if (match) return vectors[match[1]]['xyz'.indexOf(match[2])]
  for (const group of [node.geometry, node.material, node.light, node.camera]) {
    if (group && Object.hasOwn(group, t.text)) {
      const value = Reflect.get(group, t.text)
      if (typeof value === 'number') return value
    }
  }
  fail(t, 'Expected a numeric property of ' + node.id + '.')
}

function editElement(node: ForgeNode, key: (typeof arrays)[keyof typeof arrays], r: Reader): Geo {
  const rows = node.geometry?.[key]
  if (!rows?.length) fail(r.head, 'No ' + key + ' on ' + node.id + '.')
  const index = r.integer(0, rows.length - 1)
  const delta = r.match('by')
  if (delta && key === 'faces') fail(r.head, 'Replace a face using three absolute indices.')
  const values = r.vector(rows[index].length)
  const next = rows.slice()
  next[index] = delta ? (values.map((v, i) => rows[index][i] + v) as typeof values) : values
  return { [key]: next }
}

function relation(r: Reader, op: keyof typeof rules): Relation {
  const rel: Relation = { type: rules[op], source: r.id() }
  if (op !== 'ground') rel.target = r.id()
  const seen = new Set<string>()
  while (r.more) {
    const t = r.take()
    if (seen.has(t.text)) fail(t, 'Duplicate option ' + t.text + '.')
    seen.add(t.text)
    switch (t.text) {
      case 'gap':
        rel.maxGap = r.num()
        break
      case 'min':
        rel.minGap = r.num()
        break
      case 'tolerance':
        rel.tolerance = r.num()
        break
      case 'y':
        rel.groundY = r.num()
        break
      case 'faces':
        rel.faces = r.take('faces').text.split(',') as Relation['faces']
        break
      case 'warning':
        rel.severity = 'WARNING'
        break
      default:
        fail(t, 'Unknown assembly option ' + t.text + '.')
    }
  }
  return rel
}

// Parse into bounded, declarative statements. Expand them against a copy-on-write
// scene. The core validates the final graph once, so forward references work and
// no intermediate mutations reach the viewport or the undo stack.
export function compileDSL(source: string, base: Project, selection: string | null = null) {
  const body = parseSource(source)
  const mode = body[0].tokens[0].text === 'scene' ? ('replace' as const) : ('edit' as const)
  const draft: Project =
    mode === 'replace'
      ? { version: 1, background: '#262932', name: 'Untitled', nodes: [] }
      : { ...base, nodes: base.nodes.slice() }
  if (draft.spec) draft.spec = structuredClone(draft.spec)
  const spatial = new SpatialSolver(draft)
  const parts = new Map<string, Part>()
  const parameters: Parameter[] = []
  const measurements: DslResult['measurements'] = []
  const origin = new Map<string, Token>()
  const componentLines = new Map<number, Token>(),
    relationLines = new Map<number, Token>()
  const changed = new Set<string>()
  let selected = mode === 'replace' ? null : selection
  let selectionLine: Token | undefined, viewLine: Token | undefined, view: string | undefined
  let operations = 0,
    budget = 2_000_000,
    last = body[0].tokens[0],
    assemblyLine: Token | undefined
  const spec = () => (draft.spec ??= { components: [], relationships: [], units: 'meters', upAxis: 'Y' })
  const get = (id: string, t: Token) => {
    const node = draft.nodes.find((n) => n.id === id)
    if (!node) fail(t, 'Unknown node ' + id + '.')
    return node
  }
  function emit(t: Token, input: unknown) {
    const result = commandSchema.safeParse(input)
    if (!result.success) {
      const issue = result.error.issues[0]
      fail(t, issue.path.join('.') + ' ' + issue.message)
    }
    const cmd = result.data
    const before = draft.nodes.length
    selected = executeDraft(draft, cmd, selected)
    if (draft.nodes.length > 1024) fail(t, 'Limit: 1024 nodes.')
    if (cmd.op === 'scene') return
    const ids =
      cmd.op === 'duplicate'
        ? draft.nodes.slice(before).map((n) => n.id)
        : [cmd.op === 'add' ? cmd.node.id : cmd.id]
    for (const id of ids) {
      origin.set(id, t)
      changed.add(id)
    }
  }
  function block(statements: Statement[], ctx: Context) {
    for (const statement of statements) {
      const { tokens, body: children } = statement
      const r = new Reader(tokens, ctx.vars, ctx.instance),
        t = (last = r.take()),
        op = t.text
      if (++operations > 16384) fail(t, 'Too many expanded statements.')
      for (const token of tokens) budget -= 1 + token.text.length
      if (budget < 0) fail(t, 'Expanded program exceeds budget.')
      if (children && !['repeat', 'mesh', 'group', 'part', 'if', 'loft'].includes(op))
        fail(t, 'Unexpected block after ' + op + '.')
      if (op === 'if') {
        const test = compare(r)
        r.done()
        if (!children?.length) fail(t, 'if needs a nonempty block.')
        if (test.ok) block(children, local(ctx))
        continue
      }
      if (op === 'repeat') {
        const key = variable(r),
          count = r.integer(1, 1024)
        r.done()
        if (!children?.length) fail(t, 'repeat needs a nonempty block.')
        for (let i = 0; i < count; i++) {
          block(children, { ...ctx, vars: new Map(ctx.vars).set(key, i), materials: new Map(ctx.materials) })
        }
        continue
      }
      if (op === 'let') {
        const key = variable(r)
        r.expect('=')
        const expr = r.take('expression')
        const parts = [expr.text]
        while (r.more) parts.push(r.take().text)
        ctx.vars.set(key, r.num({ ...expr, text: parts.join(' ') }))
        continue
      }
      if (ctx.mesh) {
        ctx.mesh.add(r, statement)
        continue
      }
      if (op === 'param') {
        if (statements !== body) fail(t, 'Declare parameters at the top level.')
        parameter(r, parameters, variable(r))
      } else if (op === 'part') {
        if (statements !== body || !children?.length) fail(t, 'part requires a nonempty top-level block.')
        const name = r.id(),
          args: string[] = []
        if (parts.has(name) || parts.size >= 64) fail(t, 'Duplicate part or more than 64 parts.')
        while (r.more) {
          const arg = variable(r)
          if (args.includes(arg) || args.length >= 16)
            fail(t, 'Duplicate argument or more than 16 arguments.')
          args.push(arg)
        }
        parts.set(name, {
          args,
          content: children,
          vars: new Map(ctx.vars),
          materials: new Map(ctx.materials),
        })
      } else if (op === 'place') {
        const name = r.id(),
          part = parts.get(name),
          stack = ctx.stack ?? []
        if (!part) fail(t, 'Unknown part ' + name + '. Declare it before use.')
        if (stack.includes(name) || stack.length >= 8)
          fail(t, 'Recursive part or more than 8 nested placements.')
        r.expect('as')
        const id = r.id()
        const args = r.match('with') ? r.numbers() : []
        if (args.length !== part.args.length)
          fail(t, 'Expected ' + part.args.length + ' arguments for ' + name + '.')
        const data = fields(r, 'group', ctx.materials)
        emit(t, { op: 'add', node: { id, kind: 'group', parent: ctx.parent, ...data } })
        const vars = new Map(part.vars)
        part.args.forEach((arg, i) => vars.set(arg, args[i]))
        block(part.content, {
          vars,
          materials: new Map(part.materials),
          instance: id,
          stack: [...stack, name],
          parent: id,
        })
      } else if (op === 'loft') {
        if (!children?.length) fail(t, 'loft needs a block of rings.')
        const id = r.id(),
          count = r.match('segments') ? r.integer(3, 128) : 32
        let caps = true
        if (r.match('caps')) {
          if (r.match('false')) caps = false
          else r.expect('true')
        }
        const data = fields(r, 'mesh', ctx.materials)
        if (data.geometry) fail(t, 'Use segments and caps before the loft transform and material.')
        const loft = new LoftBuffer(count, caps)
        block(children, { ...local(ctx), mesh: loft })
        const geometry = loft.build(t)
        budget -= (geometry.vertices!.length + geometry.faces!.length) * 3
        if (budget < 0) fail(t, 'Loft exceeds expansion budget.')
        emit(t, { op: 'add', node: { id, kind: 'mesh', parent: ctx.parent, ...data, geometry } })
      } else if (op === 'scene') {
        if (statement !== body[0]) fail(t, 'scene must immediately follow pilas 1.')
        draft.name = r.string()
        if (r.match('background')) draft.background = r.color()
      } else if (op === 'background') {
        emit(t, { op: 'scene', background: r.color() })
      } else if (op === 'material') {
        defineMaterial(r, ctx.materials)
      } else if (op === 'read') {
        const key = variable(r)
        const node = get(r.id(), t)
        ctx.vars.set(key, readNumber(node, r.take('field')))
      } else if (op === 'measure') {
        const name = variable(r)
        const id = r.id(r.here)
        const value = spatial.measure(r)
        ctx.vars.set(name, value)
        if (measurements.length < 64) measurements.push({ name, value, id, field: tokens[3].text })
      } else if (op === 'snap') {
        emit(t, spatial.snap(r))
      } else if (op === 'assert') {
        const condition = compare(r)
        const hint = r.more ? r.string() : 'Assertion failed'
        if (!condition.ok) fail(t, hint + ' (' + condition.label + ')')
      } else if (op === 'assembly') {
        if (assemblyLine || draft.spec?.assetType) fail(t, 'Assembly type already defined.')
        assemblyLine = t
        spec().assetType = r.id()
        if (r.match('tolerance')) spec().tolerance = r.num()
      } else if (op === 'require') {
        const id = r.id(),
          s = spec()
        if (s.components.some((c) => c.id === id)) fail(t, 'Component already specified: ' + id + '.')
        const role = r.match('role') ? r.id() : undefined
        componentLines.set(s.components.length, t)
        s.components.push({ id, role, required: true, requireGrounded: r.match('grounded') })
      } else if (Object.hasOwn(rules, op)) {
        const s = spec()
        relationLines.set(s.relationships.length, t)
        s.relationships.push(relation(r, op as keyof typeof rules))
      } else if (op === 'select') {
        selected = r.match('none') ? null : r.id()
        if (selected !== null) get(selected, t)
        selectionLine = t
      } else if (op === 'view') {
        view = r.id()
        viewLine = t
      } else if (op === 'remove') {
        emit(t, { op: 'remove', id: r.id() })
      } else if (op === 'copy') {
        const id = r.id()
        r.expect('as')
        const newId = r.id()
        emit(t, { op: 'duplicate', id, newId, offset: r.match('by') ? r.vector(3) : [0, 0, 0] })
      } else if (['move', 'set', 'hide', 'show'].includes(op) || Object.hasOwn(arrays, op)) {
        const id = r.id(),
          node = get(id, t)
        let patch: object
        if (op === 'move') {
          r.expect('by')
          patch = { position: r.vector(3).map((n, i) => n + node.position[i]) }
        } else if (op === 'set') patch = fields(r, node.kind, ctx.materials)
        else if (op === 'hide' || op === 'show') patch = { visible: op === 'show' }
        else {
          const key = arrays[op as keyof typeof arrays]
          budget -= (node.geometry?.[key]?.length ?? 0) * 3
          if (budget < 0) fail(t, 'Indexed edit exceeds budget.')
          patch = { geometry: editElement(node, key, r) }
        }
        emit(t, { op: 'update', id, patch })
      } else {
        const kind = kinds.safeParse(op)
        if (!kind.success) fail(t, 'Unknown instruction ' + op.slice(0, 64) + '.')
        const id = r.id()
        const data = fields(r, kind.data, ctx.materials)
        if (ctx.parent && data.parent === undefined) data.parent = ctx.parent
        if (op === 'mesh' && children) {
          if (data.geometry) fail(t, 'Choose a mesh block or inline arrays.')
          const mesh = new MeshBuffer()
          block(children, { ...ctx, vars: new Map(ctx.vars), mesh })
          data.geometry = mesh.build(t)
        }
        emit(t, { op: 'add', node: { id, kind: op, ...data } })
        if (op === 'group' && children) block(children, { ...local(ctx), parent: id })
      }
      r.done()
    }
  }
  try {
    block(body, { vars: new Map(), materials: new Map(), parent: null })
    if (view && !views.includes(view) && get(view, viewLine!).kind !== 'camera')
      fail(viewLine!, 'View needs a camera or preset.')
    if (selected && !draft.nodes.some((n) => n.id === selected))
      fail(selectionLine ?? last, 'Missing selection.')
    let size = 0
    for (const node of draft.nodes) {
      size += JSON.stringify(node).length
      if (size > 4194304) fail(origin.get(node.id) ?? last, 'Project exceeds 4 MiB.')
    }
    const validated = projectSchema.safeParse(draft)
    if (!validated.success) {
      const issue = validated.error.issues[0],
        [area, index, k] = issue.path
      const nodeId = area === 'nodes' ? draft.nodes[Number(index)]?.id : issue.message.split(':')[0]
      const token =
        area === 'spec'
          ? ((index === 'relationships' ? relationLines.get(Number(k)) : componentLines.get(Number(k))) ??
            assemblyLine)
          : origin.get(nodeId)
      fail(token ?? last, [issue.path.join('.'), issue.message].filter(Boolean).join(' '))
    }
    if (JSON.stringify(validated.data).length > 4194304) fail(last, 'Project exceeds 4 MiB.')
    return {
      project: validated.data,
      selected,
      view,
      mode,
      operations,
      ids: [...changed],
      parameters,
      measurements,
    }
  } catch (err) {
    if (err instanceof DslError) throw err
    fail(last, err instanceof Error ? err.message : String(err))
  }
}

export function runDSL(engine: Engine, source: string, revision: number, dryRun = false): DslResult {
  if (engine.revision !== revision)
    fail(start, 'Stale revision. Inspect the scene at revision ' + engine.revision + '.')
  const { project, selected, ...result } = compileDSL(source, engine.project, engine.selected)
  if (!dryRun) engine.replace(project, selected)
  return { ...result, nodes: project.nodes.length, revision: engine.revision, dryRun }
}
