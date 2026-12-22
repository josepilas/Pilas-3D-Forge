import assert from 'node:assert/strict'
import { once } from 'node:events'
import test from 'node:test'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { CallToolResultSchema } from '@modelcontextprotocol/sdk/types.js'
import { WebSocket } from 'ws'
import { connectBridge, type Request } from '../src/bridge.ts'
import { Engine } from '../src/core.ts'
import { submitProgram } from '../src/dsl-source.ts'

test('invalid pairing codes do not open a socket', () => {
  const noop = async () => {}
  for (const value of ['bad', '99999:' + 'a'.repeat(64), '1024:short']) {
    assert.throws(() => connectBridge(value, noop, noop), /forge_pairing/)
  }
})

test('stdio MCP → authenticated editor → text and image results', { timeout: 15000 }, async (t) => {
  const client = new Client({ name: 'forge-test', version: '1.0.0' })
  t.after(() => client.close())
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: ['--import', 'tsx', 'bridge/server.ts'],
    }),
  )
  async function call(name: string, args: Record<string, unknown> = {}) {
    return CallToolResultSchema.parse(await client.callTool({ name: 'forge_' + name, arguments: args }))
  }
  async function pair() {
    const first = (await call('pairing')).content[0]
    assert.equal(first?.type, 'text')
    const code = first.text.match(/\d{4,5}:[a-f0-9]{64}/)?.[0]
    assert.ok(code)
    return code
  }
  const tools = (await client.listTools()).tools.map((tool) => tool.name)
  assert.ok(tools.includes('forge_apply') && tools.includes('forge_capture') && tools.includes('forge_dsl'))
  const help = (await call('dsl_help')).content[0]
  assert.equal(help.type, 'text')
  assert.match(help.text, /pilas 1/)
  assert.equal((await call('inspect')).isError, true)
  const stale = await pair()
  const code = await pair()
  const origin = 'http://127.0.0.1:5173'
  async function denied(value: string, from = origin, host?: string) {
    const [port, token] = value.split(':')
    const socket = new WebSocket(`ws://127.0.0.1:${port}/forge`, 'pilas.' + token!.slice(0, 32), {
      origin: from,
      headers: host ? { Host: host } : {},
    })
    await assert.rejects(once(socket, 'open'), /401/)
  }
  await denied(stale)
  await denied(code, 'https://localhost.invalid')
  await denied(code, origin, 'example.invalid')

  // Supply the Origin header that a browser adds automatically.
  const original = globalThis.WebSocket
  class LocalSocket extends WebSocket {
    constructor(url: string, protocol: string) {
      super(url, protocol, { origin })
    }
  }
  globalThis.WebSocket = LocalSocket as unknown as typeof original
  t.after(() => {
    globalThis.WebSocket = original
  })
  const requests: Request[] = []
  const engine = new Engine({ version: 1, name: 'Fixture', background: '#111111', nodes: [] })
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
  async function dispatch(request: Request) {
    requests.push(request)
    if (request.action === 'capture') return 'data:image/png;base64,' + png
    if (request.action === 'dsl')
      return submitProgram(engine, request.source, request.revision, request.dryRun, request.parameters)
    if (request.action === 'apply') engine.apply(request.commands, request.revision)
    if (request.action === 'inspect') {
      const nodes = engine.project.nodes.map(({ id }) => ({ id })).reverse()
      return { revision: engine.revision, project: engine.project, metrics: { nodes } }
    }
    return { revision: engine.revision }
  }
  let disconnect!: () => void
  await new Promise<void>((resolve, reject) => {
    disconnect = connectBridge(code, dispatch, (status) => {
      if (status === 'connected') resolve()
      if (status === 'error') reject(new Error('Pairing failed'))
    })
  })
  t.after(disconnect)
  await denied(code)
  async function inspect(args: Record<string, unknown> = {}) {
    const item = (await call('inspect', args)).content[0]
    assert.equal(item?.type, 'text')
    return JSON.parse(item.text)
  }
  const state = await inspect()
  assert.equal(state.revision, 0)
  assert.deepEqual(state.project, engine.project)
  const image = await call('capture', { view: 'front' })
  assert.deepEqual(image.content, [{ type: 'image', data: png, mimeType: 'image/png' }])
  const batch = { revision: 0, commands: [{ op: 'add', node: { kind: 'box', id: 'base' } }] }
  await call('apply', batch)
  assert.equal(engine.project.nodes[0]?.id, 'base')
  assert.deepEqual(requests, [
    { action: 'inspect' },
    { action: 'capture', view: 'front' },
    { action: 'apply', ...batch },
  ])
  const staleEdit = await call('apply', batch)
  assert.equal(staleEdit.isError, true)
  assert.match(JSON.stringify(staleEdit.content), /Stale revision/)
  assert.equal((await call('apply', { commands: batch.commands })).isError, true)
  assert.equal((await call('focus', { id: 'bad id' })).isError, true)
  assert.equal((await call('pick', { u: 0, v: 1.001 })).isError, true)
  assert.equal(requests.length, 4)
  assert.equal(engine.revision, 1)
  await call('apply', { revision: 1, commands: [{ op: 'add', node: { id: 'next', kind: 'box' } }] })
  const page = await inspect({ compact: true, limit: 1 })
  assert.deepEqual(page.page, { total: 2, count: 1, nextOffset: 1 })
  assert.deepEqual(page.metrics.nodes, [{ id: 'base' }])
  assert.equal(page.project.nodes[0].geometry, undefined)
  const last = await inspect({ offset: page.page.nextOffset })
  assert.equal(last.page.nextOffset, null)
  assert.deepEqual(last.project.nodes, [engine.project.nodes[1]])
  assert.deepEqual((await inspect({ id: 'base' })).project.nodes, [engine.project.nodes[0]])
  assert.equal((await call('inspect', { id: 'missing' })).isError, true)
  assert.equal((await call('verify', { spec: 'unparsed' })).isError, true)
  const spec = { components: [{ id: 'base' }], relationships: [{ type: 'ground_contact', source: 'base' }] }
  assert.equal((await call('verify', { spec: { ...spec, components: [{ id: 'other' }] } })).isError, true)
  await call('verify', { spec })
  assert.deepEqual(requests.at(-1), { action: 'verify', spec })
  const program = {
    revision: engine.revision,
    source: 'pilas 1; set base color #446688; move base by [1,0,0]',
  }
  const before = engine.project
  const count = requests.length
  assert.equal((await call('dsl', { source: program.source })).isError, true)
  assert.equal((await call('dsl', { ...program, source: 'x'.repeat(262145) })).isError, true)
  assert.equal((await call('dsl', { ...program, dryRun: 'true' })).isError, true)
  assert.equal(requests.length, count)
  const preview = await call('dsl', { ...program, dryRun: true })
  assert.ok(!preview.isError)
  assert.deepEqual(requests.at(-1), { action: 'dsl', ...program, dryRun: true })
  assert.equal(engine.project, before)
  assert.equal(engine.revision, program.revision)
  assert.ok(!(await call('dsl', program)).isError)
  assert.equal(engine.revision, program.revision + 1)
  assert.deepEqual(engine.project.nodes[0].position, [1, 0, 0])
  assert.equal(engine.project.nodes[0].material?.color, '#446688')
  assert.equal((await call('dsl', program)).isError, true)
  assert.equal(engine.revision, program.revision + 1)
  disconnect()
  await denied(code)
  assert.equal((await call('inspect')).isError, true)
})
