import { defineConfig } from 'vite'
import { cpSync, writeFileSync } from 'node:fs'

export default defineConfig(({ mode }) => {
  const site = mode === 'site'
  const outDir = site ? 'output/site' : 'dist'
  return {
    base: './',
    publicDir: site ? false : 'public',
    build: {
      outDir,
      rolldownOptions: { input: site ? ['index.html'] : ['index.html', 'worker.html'] },
      license: { fileName: 'THIRD_PARTY_LICENSES.md' },
    },
    plugins: [
      {
        name: 'pilas-static-tools',
        writeBundle() {
          if (site) {
            // Only public editor dependencies and their notices belong on Pages.
            for (const name of ['skeleton.glb', 'README.md', 'CC-BY-SA-4.0.txt'])
              cpSync('public/anatomy/' + name, outDir + '/anatomy/' + name)
            for (const name of ['index.html', 'qa-console.js'])
              cpSync('assets/qa-console/' + name, outDir + '/assets/qa-console/' + name)
            writeFileSync(outDir + '/.nojekyll', '')
          } else cpSync('assets/qa-console', outDir + '/assets/qa-console', { recursive: true })
          cpSync('LICENSE', outDir + '/LICENSE')
        },
      },
    ],
  }
})
