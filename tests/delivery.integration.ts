import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { CallToolResultSchema } from '@modelcontextprotocol/sdk/types.js'
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { validateGlb } from '../src/assets.ts'

// Use the actual packaged entry point too when checking a release archive.
test(
  'prompt workflow: no editor, direct MCP inspection, blocker, repair, verified artifact',
  { timeout: 90000 },
  async (t) => {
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
    async function call(name: string, args: Record<string, unknown> = {}) {
      const result = CallToolResultSchema.parse(
        await client.callTool({ name: 'forge_' + name, arguments: args }),
      )
      const item = result.content[0]
      if (item.type === 'image') return item
      assert.equal(item.type, 'text')
      assert.ok(!result.isError, item.text)
      return JSON.parse(item.text)
    }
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
