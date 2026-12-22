import { readFile } from 'node:fs/promises'
import { z } from 'zod'
import { assemblySchema } from '../src/spec.ts'
import { parametersSchema } from '../src/dsl-parameters.ts'
import type { runDSL } from '../src/dsl.ts'
import { HiddenStudio } from './headless.ts'

const jobSchema = z
  .strictObject({
    preset: z.enum(['empty', 'chair', 'rover', 'skeleton']).optional(),
    project: z.record(z.string(), z.unknown()).optional(),
    commands: z.array(z.unknown()).max(1024).optional(),
    source: z.string().min(1).max(262144).optional(),
    parameters: parametersSchema.optional(),
    spec: assemblySchema.optional(),
    view: z.string().max(64).optional(),
  })
  .refine((job) => !(job.preset && job.project), 'Choose a preset or a saved project.')
  .refine((job) => !job.parameters || !!job.source, 'Parameters require a PL3F source.')
  .refine(
    (job) => job.commands === undefined || job.source === undefined,
    'Choose either source or commands.',
  )
const studio = new HiddenStudio()
try {
  const [file, out] = process.argv.slice(2)
  if (!file) throw Error('Usage: npm run forge -- <scene.pl3f|job.json> [output-directory]')
  const text = (await readFile(file, 'utf8')).replace(/^\uFEFF/, '')
  if (!/\.(pl3f|json)$/i.test(file)) throw Error('Expected a .pl3f source or .json job.')
  const job = jobSchema.parse(/\.pl3f$/i.test(file) ? { source: text } : JSON.parse(text))
  let { revision } = (await studio.request({
    action: 'start',
    preset: job.preset ?? 'empty',
    project: job.project,
  })) as { revision: number }
  let view = job.view
  let details = {}
  if (job.source !== undefined) {
    const program = (await studio.request({
      action: 'dsl',
      source: job.source,
      parameters: job.parameters,
      revision,
    })) as ReturnType<typeof runDSL>
    revision = program.revision
    details = { parameters: program.parameters, measurements: program.measurements }
    view ??= program.view
  } else {
    const commands = job.commands ?? []
    for (let i = 0; i < commands.length; i += 128) {
      await studio.request({ action: 'apply', revision, commands: commands.slice(i, i + 128) })
      revision++
    }
  }
  const result = await studio.deliver({ revision, spec: job.spec, view }, out)
  console.log(JSON.stringify({ ...result, ...details }, null, 2))
  if (!result.model) process.exitCode = 2
} catch (err) {
  console.error(err instanceof Error ? err.message : String(err))
  process.exitCode = 1
} finally {
  await studio.close()
}
