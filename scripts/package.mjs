import { build } from 'esbuild'
import { zipSync, strToU8 } from 'fflate'
import { readFile, readdir, mkdir, writeFile, stat } from 'node:fs/promises'
import { relative } from 'node:path'

// Assemble from an allowlist. Never include local projects, logs, secrets,
// browser profiles, test outputs or arbitrary files under the project root.
const entries = {}
const put = (name, content) => (entries[name] = typeof content === 'string' ? strToU8(content) : content)
async function include(path) {
  if ((await stat(path)).isDirectory()) {
    for (const entry of await readdir(path)) await include(path + '/' + entry)
  } else put(path, await readFile(path))
}
for (const path of [
  'LICENSE',
  'TERMS.md',
  'SUPPORT.md',
  'README.md',
  'PRIVACY.md',
  'plugin.json',
  '.codex-plugin/plugin.json',
  'assets/logo.svg',
  'assets/studio.png',
  'assets/qa-console/README.md',
  'public/anatomy/README.md',
  'public/anatomy/CC-BY-SA-4.0.txt',
  'assistant/README.md',
  'src',
  'skills',
  'bridge/README.md',
  'examples',
  'dist',
  'node_modules/playwright-core',
]) {
  await include(path)
}
for (const path of ['mcp.json', '.mcp.json']) {
  const config = JSON.parse(await readFile(path, 'utf8'))
  config.mcpServers.pilas.args = ['${PLUGIN_ROOT}/bridge/server.mjs']
  put(path, JSON.stringify(config, null, 2))
}
const outdir = 'output/bundle'
const result = await build({
  entryPoints: ['bridge/server.ts', 'bridge/cli.ts', 'assistant/server.ts'],
  outdir,
  outbase: '.',
  chunkNames: 'bridge/[name]-[hash]',
  outExtension: { '.js': '.mjs' },
  bundle: true,
  write: false,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  external: ['playwright-core'],
  splitting: true,
  minify: true,
  metafile: true,
  legalComments: 'eof',
  banner: { js: "import {createRequire} from 'node:module';const require=createRequire(import.meta.url);" },
})
for (const file of result.outputFiles) put(relative(outdir, file.path).replaceAll('\\', '/'), file.contents)
const deps = new Set()
for (const input of Object.keys(result.metafile.inputs)) {
  const dir = input.match(/^node_modules\/(?:@[^/]+\/)?[^/]+/)?.[0]
  if (dir) deps.add(dir)
}
for (const dir of deps) {
  for (const name of await readdir(dir)) {
    if (/^(LICENSE|NOTICE|COPYING)/i.test(name))
      put('notices/' + dir.slice(13) + '/' + name, await readFile(dir + '/' + name))
  }
}
await mkdir('output', { recursive: true })
await writeFile('output/pilas-3d-forge.zip', zipSync(entries, { level: 6 }))
console.log('Created output/pilas-3d-forge.zip')
