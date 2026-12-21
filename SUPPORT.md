# Support — Pilas 3D Forge

Pilas 3D Forge is maintained as an open-source project by **José Pilas**. See the [setup guide](README.md) for the editor, agent workflows and headless runner. The project has no paid support tier.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| Studio fails to open | Use Node.js 22.13 or later. Run `npm ci`, then `npm run dev` and open the printed URL. Use a browser with WebGL 2 and graphics acceleration. Keep the full `dist/` directory together when hosting a build. |
| Anatomy fails to load | Check that the host serves `anatomy/skeleton.glb` from the site root of that build. Rebuild after updating the checkout. |
| Autosave seems missing | Browser storage is specific to the browser profile and origin, including port. Open the original URL or import your saved `.pilas.json` project. Use **Salvar** before clearing site data. |
| A GLB or texture fails to import | Use a self-contained GLB, or a PNG, JPEG or WebP texture. Check the 32 MiB per-file limit and 4,096-pixel maximum texture dimensions. Run the [QA Console](assets/qa-console/README.md) on the original GLB. |
| No browser for headless delivery | Run `npm run build` and check that `dist/worker.html` exists. Install Edge or Chrome, or run `npx playwright-core install chromium`. |
| The CLI produced a report but no GLB | Inspect `qa.json` and the exit code. A failed assembly can block delivery. Correct the named component, keep the design criteria and rerun the job. |
| A live MCP client cannot connect | Follow the [bridge setup](bridge/README.md). Use a local editor on the same machine. Generate a fresh single-use code from the same MCP client and enter it within five minutes. |
| An edit has a stale revision | Inspect the current scene again and reconcile the proposed change against the latest state. Avoid replaying a batch after a timeout until you know whether it ran. |
| GPT mode only offers copying | For direct proposals, follow the [optional GPT server setup](assistant/README.md). Open the address printed by `npm run studio:gpt`. Keep credentials in the server environment. |
| A check reports `NOT_TESTED` | Inspect the limitations in the report. Use **Verificar → Editar critérios de montagem** to define expected components and relationships. The chair preset includes a working example. |

## Report a problem

Check [existing GitHub issues](https://github.com/josepilas/Pilas-3D-Forge/issues) before posting. Include the commit or version, operating system, browser and Node.js versions, the workflow you used, the smallest steps to reproduce, expected and actual results, and a sanitized error or QA finding. A short job using a bundled preset is especially useful.

Issues and attachments can be public. **Never post API keys, pairing codes, passwords or confidential assets.** Project files can embed imported models and textures. Remove private paths, scene names, prompts and identifying details from logs, reports and screenshots.
