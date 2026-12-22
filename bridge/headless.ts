import { chromium, type Browser, type Page } from 'playwright-core'
import { mkdir, mkdtemp, readFile, writeFile, copyFile, access } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { tmpdir } from 'node:os'
import { resolve, join } from 'node:path'
import type { WorkerRequest, Delivery } from '../src/worker.ts'
import type { AssemblySpec } from '../src/spec.ts'

const dist = fileURLToPath(new URL('../dist/', import.meta.url))
const origin = 'https://pilas.invalid'
async function launch() {
  try {
    await access(join(dist, 'worker.html'))
  } catch {
    throw Error('Build the renderer first with npm run build in the plugin directory.')
  }
  for (const channel of [undefined, 'msedge', 'chrome']) {
    try {
      return await chromium.launch({ headless: true, channel, timeout: 15000 })
    } catch {
      /* Missing browser channel. Try the next locally available engine. */
    }
  }
  throw Error('No usable headless browser. Run npx playwright-core install chromium and retry.')
}

// One ephemeral, offline browser per MCP process or CLI job. Never attach to a
// personal browser profile or listen on a port. Allow only the built-in files.
export class HiddenStudio {
  private browser?: Browser
  private page?: Page
  private busy = false
  async close() {
    await this.browser?.close()
    this.page = undefined
    this.browser = undefined
  }
  private async open() {
    this.browser = await launch()
    try {
      const page = await this.browser.newPage({
        viewport: { width: 1040, height: 950 },
        serviceWorkers: 'block',
      })
      const errors: string[] = []
      page.on('pageerror', (e) => errors.push(e.message))
      await page.route('**/*', async (route) => {
        const url = new URL(route.request().url())
        if (
          url.origin !== origin ||
          !/^\/(worker\.html|assets\/[a-zA-Z0-9_-]+\.(?:js|css)|anatomy\/skeleton\.glb)$/.test(url.pathname)
        ) {
          await route.abort()
          return
        }
        await route.fulfill({ path: join(dist, url.pathname.slice(1)) })
      })
      await page.goto(origin + '/worker.html')
      if (!(await page.evaluate(() => typeof window.pilas === 'function'))) {
        throw Error('Renderer initialization failed. ' + errors.join(' '))
      }
      this.page = page
    } catch (err) {
      await this.close()
      throw err
    }
  }
  async request(r: WorkerRequest): Promise<unknown> {
    if (this.busy) throw Error('Wait for the current render command before sending another.')
    this.busy = true
    try {
      if (!this.page) {
        if (r.action !== 'start') throw Error('Use forge_start first.')
        await this.open()
      }
      return await this.page!.evaluate((r) => window.pilas(r), r)
    } finally {
      this.busy = false
    }
  }
  async deliver(
    args: { revision: number; spec?: AssemblySpec; view?: string },
    out = process.env.PILAS_OUTPUT_DIR || tmpdir(),
  ) {
    const data = (await this.request({ ...args, action: 'deliver' })) as Delivery
    const base = resolve(out)
    await mkdir(base, { recursive: true })
    const dir = await mkdtemp(join(base, 'pilas-'))
    const write = async (name: string, bytes: string | Buffer) => {
      const path = join(dir, name)
      await writeFile(path, bytes, { flag: 'wx' })
      return path
    }
    const report = await write(
      'qa.json',
      JSON.stringify({ revision: data.revision, ...data.report }, null, 2),
    )
    const project = await write('scene.pilas.json', JSON.stringify(data.project))
    const source = data.source ? await write('scene.pl3f', data.source) : null
    const preview = await write('preview.png', Buffer.from(data.preview.split(',')[1], 'base64'))
    const model = data.model ? await write('model.glb', Buffer.from(data.model, 'base64')) : null
    const credits: string[] = []
    if (data.project.project.nodes.some((n) => n.asset?.startsWith('bone-FMA'))) {
      for (const file of ['README.md', 'CC-BY-SA-4.0.txt']) {
        const target = join(dir, file)
        await copyFile(join(dist, 'anatomy', file), target)
        credits.push(target)
      }
    }
    return {
      model,
      preview,
      project,
      source,
      report,
      credits,
      revision: data.revision,
      status: data.report.overall_status,
      findings: data.report.checks.filter((c) => c.status !== 'PASS').slice(0, 16),
    }
  }
}
