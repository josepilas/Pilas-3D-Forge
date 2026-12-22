import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { CallToolResultSchema } from '@modelcontextprotocol/sdk/types.js'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import test, { type TestContext } from 'node:test'
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { validateGlb } from '../src/assets.ts'

// Use the actual packaged entry point too when checking a release archive.
async function backgroundSession(t: TestContext) {
  const client = new Client({ name: 'delivery-test', version: '1' })
  t.after(() => client.close())
  const server = process.env.PILAS_PACKAGED_SERVER
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: server ? [resolve(server)] : ['--import', 'tsx', 'bridge/server.ts'],
      env: {
        ...(process.env as Record<string, string>),
        PILAS_OUTPUT_DIR: resolve('output/delivery-test'),
      },
    }),
  )
  return async function call(name: string, args: Record<string, unknown> = {}) {
    const result = CallToolResultSchema.parse(
      await client.callTool({ name: 'forge_' + name, arguments: args }),
    )
    const item = result.content[0]
    if (item.type === 'image') return item
    assert.equal(item.type, 'text')
    assert.ok(!result.isError, item.text)
    if (name === 'dsl_help') return item.text
    return JSON.parse(item.text)
  }
}

test(
  'prompt workflow: no editor, direct MCP inspection, blocker, repair, verified artifact',
  { timeout: 90000 },
  async (t) => {
    const call = await backgroundSession(t)
    const start = await call('start', { preset: 'chair' })
    assert.equal(start.revision, 0)
    assert.equal((await call('inspect', { id: 'seat' })).project.nodes[0].id, 'seat')
    assert.equal((await call('capture', { view: 'front' })).mimeType, 'image/png')
    const edit = (revision: number, width: number) =>
      call('apply', {
        revision,
        commands: [{ op: 'update', id: 'rail-front', patch: { geometry: { width } } }],
      })
    await edit(0, 0.55)
    const broken = await call('deliver', { revision: 1 })
    assert.equal(broken.model, null)
    assert.equal(broken.status, 'FAIL')
    assert.ok(broken.findings.some((c: { id: string }) => c.id === 'within_bounds'))
    await edit(1, 0.339)
    assert.equal((await call('verify')).overall_status, 'PASS')
    const result = await call('deliver', { revision: 2 })
    assert.equal(result.status, 'PASS')
    const bytes = await readFile(result.model)
    assert.equal((await validateGlb(new Uint8Array(bytes).buffer)).numErrors, 0)
    assert.equal((await readFile(result.preview)).subarray(1, 4).toString(), 'PNG')
    assert.ok(JSON.parse(await readFile(result.project, 'utf8')).project.spec)
    assert.equal(JSON.parse(await readFile(result.report, 'utf8')).overall_status, 'PASS')
  },
)

const source = `pilas 1
scene "Display" background #232833
param h = 100mm range 40mm 160mm
material oak color #f2c194 texture oak
box base size [0.6,$h,0.6] bevel 8mm at [0,$h/2,0] mat oak
sphere orb radius 0.1 color #abc123
snap orb bottom to base top
measure top orb max.y
directional key at [3,5,4] target [0,0,0] intensity 2
camera hero at [0.7,0.5,1] target [0,0.12,0] fov 38
view hero
require base
require orb
ground base tolerance 1mm
rests orb base gap 1mm`

test('Pilas DSL via MCP: dry run, camera, edit, undo and export', { timeout: 90000 }, async (t) => {
  const call = await backgroundSession(t)
  assert.match(await call('dsl_help'), /pilas 1/)
  const { revision } = await call('start', { preset: 'empty' })
  const before = await call('inspect')
  const parameters = { h: 0.12 }
  await assert.rejects(call('dsl', { source, revision, parameters: { h: 10 } }), /must be in/)
  const preview = await call('dsl', { source, revision, parameters, dryRun: true })
  assert.equal(preview.dryRun, true)
  assert.equal(preview.parameters[0].value, 0.12)
  assert.ok(Math.abs(preview.measurements[0].value - 0.32) < 1e-6)
  assert.equal(preview.nodes, 4)
  assert.deepEqual(await call('inspect'), before)

  const created = await call('dsl', { source, revision, parameters })
  assert.equal(created.mode, 'replace')
  assert.equal(created.revision, revision + 1)
  assert.equal(created.view, 'hero')
  const scene = await call('inspect')
  assert.equal(scene.metrics.camera.fov, 38)
  assert.equal((await call('verify')).overall_status, 'PASS')
  await assert.rejects(call('dsl', { source, revision }), /Stale revision/)

  const changed = await call('dsl', {
    source: 'pilas 1; move orb by [0,0.05,0]; set base color #446688',
    revision: created.revision,
  })
  assert.equal(changed.mode, 'edit')
  assert.equal(changed.revision, created.revision + 1)
  assert.equal((await call('verify')).overall_status, 'FAIL')
  const restored = await call('undo', { revision: changed.revision })
  assert.deepEqual((await call('inspect')).project, scene.project)
  assert.equal((await call('verify')).overall_status, 'PASS')

  const hero = await call('capture', { view: created.view })
  const result = await call('deliver', { revision: restored.revision })
  assert.equal(result.status, 'PASS')
  assert.equal(await readFile(result.source, 'utf8'), source.replace('100mm', '0.12'))
  assert.equal(
    (await readFile(result.preview)).toString('base64') === hero.data,
    true,
    'Default preview must preserve the authored camera',
  )
  const bytes = new Uint8Array(await readFile(result.model))
  assert.equal((await validateGlb(bytes.buffer)).numErrors, 0)
  assert.deepEqual(JSON.parse(await readFile(result.project, 'utf8')).project.spec, scene.project.spec)
})

test('CLI accepts UTF-8 .pl3f and JSON source jobs with a view override', { timeout: 90000 }, async () => {
  const root = resolve('output/delivery-test')
  await mkdir(root, { recursive: true })
  const dir = await mkdtemp(join(root, 'dsl-'))
  const packaged = process.env.PILAS_PACKAGED_SERVER
  const args = packaged ? [resolve(dirname(packaged), 'cli.mjs')] : ['--import', 'tsx', 'bridge/cli.ts']
  async function render(file: string, contents: string) {
    const path = join(dir, file)
    await writeFile(path, contents)
    const { stdout } = await promisify(execFile)(process.execPath, [...args, path, dir], {
      windowsHide: true,
      timeout: 40000,
    })
    return JSON.parse(stdout)
  }
  await assert.rejects(
    render('mixed.json', JSON.stringify({ source, commands: [] })),
    /Choose either source or commands/,
  )
  const direct = await render('display.pl3f', '\uFEFF' + source)
  assert.equal(direct.status, 'PASS')
  assert.ok(direct.project.endsWith('scene.pilas.json'))
  assert.ok(direct.source.endsWith('scene.pl3f'))
  assert.equal(await readFile(direct.source, 'utf8'), source)
  const fromJob = await render('job.json', JSON.stringify({ source, parameters: { h: 0.1 }, view: 'top' }))
  assert.ok(Math.abs(fromJob.measurements[0].value - 0.3) < 1e-6)
  assert.match(await readFile(fromJob.source, 'utf8'), /param h = 0\.1 range/)
  assert.equal(fromJob.status, 'PASS')
  assert.deepEqual(
    JSON.parse(await readFile(direct.project, 'utf8')).project,
    JSON.parse(await readFile(fromJob.project, 'utf8')).project,
  )
  assert.notDeepEqual(await readFile(direct.preview), await readFile(fromJob.preview))
})
