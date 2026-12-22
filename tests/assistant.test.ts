import assert from 'node:assert/strict'
import { once } from 'node:events'
import { request } from 'node:http'
import test, { type TestContext } from 'node:test'
import { createStudio } from '../assistant/app.ts'

const body = JSON.stringify({
  prompt: 'Create a base',
  context: 'SCENE_LABEL',
  image:
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
})
const edit = { summary: 'Add a base.', commands: [{ op: 'add', node: { id: 'base', kind: 'box' } }] }
const reply = (data: unknown) =>
  Response.json({
    status: 'completed',
    output: [
      { type: 'reasoning' },
      { type: 'function_call', name: 'propose_edits', arguments: JSON.stringify(data) },
    ],
  })

// Use a small existing static tree as the build fixture. No key or network access to OpenAI.
async function fixture(t: TestContext, upstream: typeof fetch) {
  const server = await createStudio('assets/qa-console', {
    apiKey: 'dummy-secret',
    model: 'test-model',
    upstream,
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => {
    server.close()
  })
  const address = server.address()
  assert.ok(address && typeof address !== 'string')
  const origin = 'http://127.0.0.1:' + address.port
  const api = origin + '/api/forge'
  const post = (payload = body, from = origin, type = 'application/json') =>
    fetch(api, {
      method: 'POST',
      headers: { ...(from && { Origin: from }), 'Content-Type': type },
      body: payload,
    })
  return { origin, api, post }
}

test('GPT mode requires a server key and serves only the build snapshot to the local host', async (t) => {
  await assert.rejects(createStudio('.', { apiKey: '', model: 'test' }), /OPENAI_API_KEY/)
  const { origin, api, post } = await fixture(t, async () => {
    throw new Error('Unexpected provider call')
  })
  assert.deepEqual(await (await fetch(api)).json(), { enabled: true, model: 'test-model' })
  assert.match(await (await fetch(origin)).text(), /QA Console/)
  assert.equal((await fetch(origin + '/%2e%2e%2fpackage.json')).status, 404)
  assert.equal((await fetch(origin + '/.env')).status, 404)
  const wrongHost = request(api, { headers: { Host: 'example.invalid' } })
  wrongHost.end()
  const [response] = await once(wrongHost, 'response')
  response.resume()
  assert.equal(response.statusCode, 403)
  assert.equal((await post(body, '')).status, 403)
  assert.equal((await post(body, 'https://localhost:5173')).status, 403)
  assert.equal((await post(body, origin, 'text/plain')).status, 415)
  assert.equal((await post('invalid')).status, 400)
  assert.equal(
    (await post(JSON.stringify({ ...JSON.parse(body), image: 'https://example.invalid/x.jpg' }))).status,
    400,
  )
  assert.equal((await post('x'.repeat(5 * 1024 * 1024 + 1))).status, 413)
})

test('forced Responses image function call, no prompt interpolation, six requests per minute', async (t) => {
  let count = 0
  const { post } = await fixture(t, async (url, init) => {
    count++
    assert.equal(url, 'https://api.openai.com/v1/responses')
    assert.equal(new Headers(init?.headers).get('Authorization'), 'Bearer dummy-secret')
    assert.equal(init?.redirect, 'error')
    const payload = JSON.parse(String(init?.body))
    assert.equal(payload.store, false)
    assert.equal(payload.model, 'test-model')
    assert.deepEqual(payload.tool_choice, { type: 'function', name: 'propose_edits' })
    assert.equal(payload.parallel_tool_calls, false)
    assert.equal(payload.tools.length, 1)
    assert.equal(payload.tools[0].strict, false)
    assert.doesNotMatch(payload.instructions, /SCENE_LABEL|Create a base/)
    assert.equal(payload.input[0].role, 'user')
    const [context, image, prompt] = payload.input[0].content
    assert.match(context.text, /SCENE_LABEL/)
    assert.equal(image.image_url, JSON.parse(body).image)
    assert.match(prompt.text, /Create a base/)
    return reply(edit)
  })
  for (let i = 0; i < 6; i++) assert.deepEqual(await (await post()).json(), edit)
  assert.equal((await post()).status, 429)
  assert.equal(count, 6)
})

test('rejects invalid or incomplete tool results, redacts provider errors and does not retry', async (t) => {
  const replies = [
    new Response('dummy-secret', { status: 401 }),
    Response.json({ status: 'incomplete', output: [] }),
    reply({ summary: 'bad', commands: [{ op: 'eval', code: 'dummy-secret' }] }),
    Response.json({
      status: 'completed',
      output: [{ type: 'function_call', name: 'other', arguments: '{}' }],
    }),
  ]
  const { post } = await fixture(t, async () => replies.shift()!)
  for (let i = 0; i < 4; i++) {
    const response = await post()
    assert.equal(response.status, 502)
    assert.doesNotMatch(await response.text(), /dummy-secret/)
    assert.equal(replies.length, 3 - i)
  }
})
test('GPT can propose declarative .pl3f for review, rejects mixed formats and non-DSL source', async (t) => {
  const program = { summary: 'Create a sphere', source: '// Test\npilas 1\nsphere orb radius 15cm' }
  const replies = [
    reply(program),
    reply({ ...program, commands: [] }),
    reply({ ...program, source: 'alert(1)' }),
  ]
  const { post } = await fixture(t, async () => replies.shift()!)
  assert.deepEqual(await (await post()).json(), program)
  assert.equal((await post()).status, 502)
  assert.equal((await post()).status, 502)
})
