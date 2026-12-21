import { readdir, readFile } from 'node:fs/promises'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { extname, join } from 'node:path'
import { input, propose, RequestError, type AssistantOptions } from './openai.ts'

const mime = new Map(
  Object.entries({
    '.html': 'text/html',
    '.css': 'text/css',
    '.js': 'text/javascript',
    '.json': 'application/json',
    '.md': 'text/plain',
    '.png': 'image/png',
    '.svg': 'image/svg+xml',
    '.jpg': 'image/jpeg',
    '.webp': 'image/webp',
    '.woff2': 'font/woff2',
    '.wasm': 'application/wasm',
    '.glb': 'model/gltf-binary',
    '.txt': 'text/plain',
  }),
)

// Snapshot the build at startup. Client-controlled strings never become filesystem paths.
async function staticFiles(root: string) {
  const files = new Map<string, { type: string; data: Buffer }>()
  async function visit(directory: string, prefix: string) {
    for (const file of await readdir(directory, { withFileTypes: true })) {
      if (file.name.startsWith('.')) continue
      const path = join(directory, file.name)
      const route = prefix + file.name
      if (file.isDirectory()) await visit(path, route + '/')
      const type = file.name === 'LICENSE' ? 'text/plain' : mime.get(extname(file.name))
      if (file.isFile() && type) files.set(route, { type, data: await readFile(path) })
    }
  }
  await visit(root, '/')
  if (!files.has('/index.html'))
    throw new Error('Build the editor with npm run build before starting GPT mode.')
  return files
}

function json(res: ServerResponse, status: number, data: unknown) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
  res.end(JSON.stringify(data))
}

async function readInput(req: IncomingMessage) {
  if (!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(req.headers['content-type'] ?? '')) {
    throw new RequestError(415, 'Expected application/json.')
  }
  const chunks: Buffer[] = []
  let bytes = 0
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    bytes += chunk.length
    if (bytes > 5 * 1024 * 1024) throw new RequestError(413, 'Request exceeds 5 MiB.')
    chunks.push(chunk)
  }
  try {
    return input.parse(JSON.parse(Buffer.concat(chunks).toString('utf8')))
  } catch {
    throw new RequestError(
      400,
      'Confira o pedido, os dados da cena e a imagem da vista. A cena ou a imagem pode exceder o limite.',
    )
  }
}

export async function createStudio(root: string, options: AssistantOptions) {
  if (!options.apiKey.trim())
    throw new Error('Set OPENAI_API_KEY in the server environment or run npm run dev for offline editing.')
  if (!/^[a-zA-Z0-9._:-]{1,120}$/.test(options.model)) throw new Error('Invalid OPENAI_MODEL.')
  const files = await staticFiles(root)
  const recent: number[] = []
  let busy = false
  return createServer({ requestTimeout: 30_000 }, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Content-Security-Policy', "frame-ancestors 'none'; base-uri 'none'; object-src 'none'")
    const host = '127.0.0.1:' + req.socket.localPort
    const origin = req.headers.origin
    if (
      req.headers.host !== host ||
      ((origin !== undefined || req.method === 'POST') && origin !== 'http://' + host)
    ) {
      return json(res, 403, { error: 'Only the local editor origin is allowed.' })
    }
    const route = req.url?.split('?')[0] ?? ''
    if (req.method === 'GET') {
      if (route === '/api/forge') return json(res, 200, { enabled: true, model: options.model })
      const file = files.get(route.endsWith('/') ? route + 'index.html' : route)
      if (!file) return json(res, 404, { error: 'File not found.' })
      res.writeHead(200, { 'Content-Type': file.type })
      res.end(file.data)
      return
    }
    if (req.method !== 'POST' || route !== '/api/forge')
      return json(res, 405, { error: 'Method not allowed.' })
    if (busy) return json(res, 429, { error: 'Aguarde a conclusão do pedido anterior.' })
    busy = true
    const controller = new AbortController()
    res.once('close', () => controller.abort())
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(90_000)])
    try {
      const data = await readInput(req)
      const now = Date.now()
      while (recent.length && recent[0]! <= now - 60_000) recent.shift()
      if (recent.length >= 6)
        throw new RequestError(429, 'Limite de seis pedidos por minuto. Aguarde um pouco.')
      recent.push(now)
      const result = await propose(data, options, signal)
      json(res, 200, result)
    } catch (error) {
      if (res.destroyed) return
      if (!req.complete) res.setHeader('Connection', 'close')
      if (error instanceof RequestError) json(res, error.status, { error: error.message })
      else if (signal.aborted)
        json(res, 504, { error: 'A OpenAI demorou mais de 90 segundos para responder.' })
      else json(res, 502, { error: 'Falha ao consultar a OpenAI. Confira a conexão do servidor.' })
    } finally {
      busy = false
    }
  })
}
