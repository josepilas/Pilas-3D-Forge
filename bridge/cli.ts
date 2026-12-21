import { readFile } from 'node:fs/promises'
import { z } from 'zod'
import { assemblySchema } from '../src/spec.ts'
import { HiddenStudio } from './headless.ts'

const jobSchema = z
  .strictObject({
    preset: z.enum(['empty', 'chair', 'rover', 'skeleton']).optional(),
    project: z.record(z.string(), z.unknown()).optional(),
    commands: z.array(z.unknown()).max(1024).default([]),
    spec: assemblySchema.optional(),
    view: z.string().max(64).optional(),
  })
  .refine((job) => !(job.preset && job.project), 'Choose a preset or a saved project.')
const studio = new HiddenStudio()
try {
  const [source, out] = process.argv.slice(2)
  if (!source) throw Error('Usage: npm run forge -- job.json [output-directory]')
  const job = jobSchema.parse(JSON.parse(await readFile(source, 'utf8')))
  let { revision } = (await studio.request({
    action: 'start',
    preset: job.preset ?? 'empty',
    project: job.project,
  })) as { revision: number }
  for (let i = 0; i < job.commands.length; i += 128) {
    await studio.request({ action: 'apply', revision, commands: job.commands.slice(i, i + 128) })
    revision++
  }
  const result = await studio.deliver({ revision, spec: job.spec, view: job.view }, out)
  console.log(JSON.stringify(result, null, 2))
  if (!result.model) process.exitCode = 2
} catch (err) {
  console.error(err instanceof Error ? err.message : String(err))
  process.exitCode = 1
} finally {
  await studio.close()
}
