# Optional GPT proposals in the editor

With the extracted plugin ZIP, run `node assistant/server.mjs` from the plugin directory. The editor and server are already built. Steps 2, 3 and 5 below still apply. No API key is needed for MCP or the background CLI.

This mode runs a local Node.js server for the built editor and sends individual requests to OpenAI. **API usage may incur charges.** Use `npm run dev` for local editing without this API endpoint. For an existing MCP client, see [live editor control](../bridge/README.md).

1. Use Node.js 22.13 or later and run `npm ci` in the repository root.
2. Provide `OPENAI_API_KEY` in the server process environment using a secret manager or a session-only environment variable. Keep the key out of browser code, project files, prompts and version control. Never prefix it with `VITE_`.
3. Optionally set `OPENAI_MODEL` to a Responses-compatible model supporting image input and function calling. The default is [gpt-5.4-mini](https://developers.openai.com/api/docs/models/gpt-5.4-mini).
4. Run `npm run studio:gpt`, then open [http://127.0.0.1:4174/](http://127.0.0.1:4174/). The command builds a fresh copy of the frontend before serving it.
5. Request an edit such as “Give the selected object a satin blue finish. Add a warm light above it.” Press Enter and inspect the viewport preview. Click **Enviar à OpenAI** only if you agree to share the request. Review the proposal, then choose **Aplicar alterações** to commit it or close the dialog to discard it. Stop the server with Ctrl+C when finished.

## What leaves the machine

The editor submits a prompt, scene and command context, and a rendered [viewport image](https://developers.openai.com/api/docs/guides/images-vision). The image can reveal imported models, textures and text. Only use this mode with content you may share. The server sends one [Responses API function call request](https://developers.openai.com/api/docs/guides/function-calling) to OpenAI with `store: false`. [OpenAI data controls](https://developers.openai.com/api/docs/guides/your-data) explain retention, including abuse monitoring. The local server keeps no request history or model files.

The server binds only to `127.0.0.1`. Use a trusted computer. Other local software can issue requests, and the endpoint has no multi-user authentication. Do not expose this server through a tunnel, reverse proxy or shared network.

## Protocol and limits

- `GET /api/forge` returns the enabled flag and model name. The key stays in Node.js.
- `POST /api/forge` accepts same-origin JSON containing a prompt up to 8,000 characters, context up to 200,000 characters and a PNG or JPEG data URL up to 4 MiB. Total request size is limited to 5 MiB.
- The provider can propose one `propose_edits` call. Variable command shapes use `strict: false`. The server checks the returned summary and commands against the local schema. The editor still validates them against its current project and revision. An empty list can convey a clarification.
- The server allows one active proposal and six requests per rolling minute. Each request allows 8,192 output tokens and 90 seconds upstream. Billing can still apply if the request times out, is rejected locally or the user skips the proposal. There are no automatic retries.
- `node --import tsx --test tests/assistant.test.ts` runs with a local mock of the provider. It sends no paid requests.

The optional GPT adapter can also return a proposed `.pl3f` program in `source` instead of a JSON command list. The editor opens it as a new draft and validates it against the active scene. The program only changes the scene when applied. A `scene` declaration replaces the current project. The same language is available through MCP and the background CLI without this adapter.
