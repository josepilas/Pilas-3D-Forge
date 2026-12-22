// The hidden renderer has no autosave, chat integration, pairing or UI state.
import { Engine, commandJsonSchema } from './core'
import { submitProgram, standaloneSource } from './dsl-source'
import { Viewport } from './viewport'
import { checkAssets, pack, unpack } from './assets'
import { inspectExport } from './report'
import { assemblySchema, type AssemblySpec } from './spec'
import { skeleton } from './anatomy'
import { empty, rover } from './demos'
import { chair } from './chair'
import type { Request } from './bridge'

export type WorkerRequest =
  | Request
  | {
      action: 'start'
      preset: 'empty' | 'rover' | 'chair' | 'skeleton'
      project?: unknown
      revision?: number
    }
  | { action: 'deliver'; revision: number; spec?: AssemblySpec; view?: string }
export type Delivery = {
  revision: number
  report: ReturnType<Viewport['verify']>
  preview: string
  model?: string
  source?: string
  project: ReturnType<typeof pack>
}
const v = new Viewport(
  document.querySelector('main')!,
  () => {},
  () => {},
)
v.setGrid(false)
v.setAO(true)
const sync: NonNullable<ConstructorParameters<typeof Engine>[1]> = (p, id) => {
  checkAssets(p)
  v.sync(p, id)
}
let state: Engine | undefined
function encode(bytes: ArrayBuffer) {
  const arr = new Uint8Array(bytes)
  let result = ''
  for (let i = 0; i < arr.length; i += 24576)
    result += btoa(String.fromCharCode(...arr.subarray(i, i + 24576)))
  return result
}

async function run(r: WorkerRequest) {
  if (r.action === 'start') {
    if (state && state.revision !== r.revision)
      throw Error('To replace the current session provide its latest revision.')
    const p = r.project ? await unpack(r.project) : await { empty, rover, chair, skeleton }[r.preset]()
    if (!state) {
      const e = new Engine(p, sync)
      sync(e.project, null)
      state = e
    } else state.replace(p)
    v.view('perspective')
    return { revision: state.revision, name: p.name, nodes: p.nodes.length }
  }
  const e = state
  if (!e) throw Error('Start an isolated scene with forge_start first.')
  if ('revision' in r && r.revision !== e.revision) throw Error('Stale revision. Inspect before retrying.')
  switch (r.action) {
    case 'dsl': {
      const first = !v.inspect().triangles
      const result = submitProgram(e, r.source, r.revision, r.dryRun, r.parameters)
      if (!result.dryRun) {
        if (result.view) v.view(result.view)
        else if (result.mode === 'replace' || first) v.view('perspective')
      }
      return result
    }
    case 'apply': {
      const first = !v.inspect().triangles
      e.apply(r.commands, r.revision)
      if (first) v.view('perspective')
      break
    }
    case 'inspect':
      return { revision: e.revision, selected: e.selected, project: e.project, metrics: v.inspect() }
    case 'capture':
      return v.capture(r.view)
    case 'pick':
      return v.pick(r.u, r.v)
    case 'view':
      v.view(r.view)
      break
    case 'focus':
      v.focus(r.id)
      break
    case 'select':
      e.select(r.id)
      v.select(r.id)
      break
    case 'schema':
      return commandJsonSchema
    case 'undo':
    case 'redo':
      e[r.action]()
      break
    case 'verify':
      return v.verify(r.spec ? assemblySchema.parse(r.spec) : undefined)
    case 'deliver': {
      if (!v.inspect().triangles) throw Error('No visible geometry to export.')
      const project = r.spec ? { ...e.project, spec: assemblySchema.parse(r.spec) } : e.project
      const bytes = await v.glb()
      const report = await inspectExport(bytes, project)
      const result: Delivery = {
        revision: e.revision,
        report,
        preview: v.capture(r.view),
        source: standaloneSource(project),
        project: pack(project),
      }
      if (report.overall_status !== 'FAIL') result.model = encode(bytes)
      return result
    }
  }
  return { revision: e.revision, selected: e.selected }
}

declare global {
  interface Window {
    pilas: (r: WorkerRequest) => Promise<unknown>
  }
}
window.pilas = run
