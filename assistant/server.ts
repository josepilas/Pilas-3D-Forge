import { fileURLToPath } from 'node:url'
import { createStudio } from './app.ts'

const server = await createStudio(fileURLToPath(new URL('../dist/', import.meta.url)), {
  apiKey: process.env.OPENAI_API_KEY ?? '',
  model: process.env.OPENAI_MODEL ?? 'gpt-5.4-mini',
})
server.listen(4174, '127.0.0.1', () => {
  console.log('Pilas 3D Forge · GPT mode at http://127.0.0.1:4174/ · OpenAI API usage may incur charges.')
})
