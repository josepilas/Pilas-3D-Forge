import { textures } from './assets'
import type { Project, Engine } from './core'
import { empty } from './demos'
import { compileDSL, runDSL, type DslResult } from './dsl'
import { bindParameters } from './dsl-parameters'
import { parseSource } from './dsl-syntax'

// Engine snapshots are immutable. Undo and redo restore their identity. A JSON
// edit creates a fresh snapshot and never inherits a stale source file.
const programs = new WeakMap<Project, string>()

export function submitProgram(
  engine: Engine,
  source: string,
  revision: number,
  dryRun = false,
  overrides?: Record<string, number>,
) {
  const before = engine.project
  const resolved = bindParameters(source, overrides)
  const result = runDSL(engine, resolved, revision, dryRun)
  rememberSource(before, engine.project, resolved, result)
  return result
}

export function rememberSource(before: Project, after: Project, source: string, result: DslResult) {
  if (result.dryRun) return
  const prior = result.mode === 'edit' ? programs.get(before) : undefined
  if (prior) {
    // Strip only the patch header. The parser handles BOMs, comments and
    // statements sharing a line. Recheck the combined program at delivery.
    const { line, column } = parseSource(source)[0].tokens[0]
    const lines = source
      .replace(/^\uFEFF/, '')
      .split(/\r\n?|\n/)
      .slice(line - 1)
    lines[0] = lines[0].slice(column - 1)
    source = prior + '\n\n' + lines.join('\n')
  }
  if (source.length <= 262144) programs.set(after, source)
}

export function standaloneSource(project: Project) {
  const source = programs.get(project)
  if (!source) return
  for (const node of project.nodes) {
    const map = node.material?.texture
    if (node.asset || (map && !Object.hasOwn(textures, map))) return
  }
  try {
    const replay = compileDSL(source, empty()).project
    if (JSON.stringify(replay) === JSON.stringify(project)) return source
  } catch {
    // Patches can legally reuse local variable names or rely on a preset.
    // The packed project remains the authoritative editable artifact.
  }
}
