import { defineConfig } from 'vite'
import { cpSync } from 'node:fs'

export default defineConfig({
  base: './',
  build: {
    rolldownOptions: { input: ['index.html', 'worker.html'] },
    license: { fileName: 'THIRD_PARTY_LICENSES.md' },
  },
  plugins: [
    {
      name: 'pilas-static-tools',
      writeBundle() {
        cpSync('assets/qa-console', 'dist/assets/qa-console', { recursive: true })
        cpSync('LICENSE', 'dist/LICENSE')
      },
    },
  ],
})
