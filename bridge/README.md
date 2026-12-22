# Pilas 3D Forge MCP bridge

The bridge connects a local MCP client to a private background scene or a visible editor. **Use background mode for new modeling requests.** Pair only when you want a client to see and change an existing editor session. Each MCP process handles one mode at a time. The bridge itself needs no OpenAI API key. The client and its model provider may process tool inputs, scene data, images and results.

## Connect Codex

1. Use Node.js 22.13 or later and a Chromium-based browser. From a source checkout, run `npm ci` and `npm run build`. If Edge or Chrome is unavailable, run `npx playwright-core install chromium`.
2. Add the following to your [Codex MCP configuration](https://developers.openai.com/codex/mcp/) in `~/.codex/config.toml` or a trusted project's `.codex/config.toml`. Set `cwd` to the **absolute path** to this repository.

   ```toml
   [mcp_servers.pilas]
   command = "node"
   args = ["--import", "tsx", "bridge/server.ts"]
   cwd = "C:/projects/Pilas-3D-Forge"
   ```

3. If using the extracted plugin ZIP, use its root as `cwd` and replace the arguments above with `args = ["bridge/server.mjs"]`. The archive includes the built application and runtime dependencies.
4. Restart the client. Other local MCP clients can use the same stdio command, arguments and working directory. Let the client start the bridge subprocess so tool calls reach the correct session.

## Create and deliver a background model

Try “Start a chair, give its seat a matte blue finish, check the supports, show me the result and deliver the GLB, editable project, preview and validation report.”

1. Call `forge_start({"preset":"chair"})` to open an isolated renderer. Starting scenes are `empty`, `chair`, `skeleton` and `rover`. The browser runs without a visible window or pairing. Starting over in the same process requires its current revision. Keep the active scene for follow-up edits.
2. Use `forge_inspect({"id":"seat"})` and `forge_schema({})`. Send a batch to `forge_apply` with the inspected revision. For the seat, an example patch is `{"material":{"color":"#214b62","roughness":0.76,"texture":null}}`.
3. Check `forge_capture({"view":"portrait"})` and `forge_verify({})`. Correct any failed requirements. Inspect again before applying a new batch.
4. Call `forge_deliver({"revision":1,"view":"portrait"})` using the actual latest revision. Include `spec` when supplying custom assembly criteria. The renderer exports and reopens the GLB, checks its bytes and reruns assembly verification. Read all reported limitations.

Each delivery creates a fresh `pilas-*` directory under `PILAS_OUTPUT_DIR` or the system temporary directory. The tool returns paths to `qa.json`, `scene.pilas.json`, `preview.png`, any applicable credits and, on successful export, `model.glb`. A failed assembly returns a null model path. Repair the scene, verify and deliver again. A warning or incomplete result can still include a GLB. Explain any missing checks. Local paths refer to the machine running the bridge. Use host file-sharing tools to return the actual artifacts where available.

## Model with PL3F v1

Use `param h = 100mm range 40mm 160mm` for a configurable height. An MCP call or CLI JSON job can supply `"parameters":{"h":0.12}` together with the source. The compiler reports parameter defaults after overrides, ranges and measured world dimensions. Apply the same overrides after a dry run. Prefer `snap` for initial alignment and verify actual surface contacts independently.

The CLI and `forge_deliver` also return a `source` path to `scene.pl3f` when a replay from an empty scene reproduces the exact project. Compatible DSL patches are combined automatically. For preset-dependent edits, imported assets, external assembly overrides or edits that cannot be combined, `source` can be null. Use the packed project to resume work in those cases. A preview-only view override does not change the source.

Use `forge_dsl_help` to read the [language reference](../skills/3d-modeling/references/pl3f.md) directly through MCP. Use `forge_dsl` in either a background session or a paired editor. A program begins with `pilas 1`. A `scene` declaration immediately after the header replaces the project. Omit that declaration to edit the current project. Separate statements with newlines or semicolons. Use `//` for comments. The example builds a sphere resting on an oak base, with a camera, light and two assembly checks.

```text
pilas 1
scene "Display" background #232833
let h = 100mm
material oak color #f2c194 texture oak
box base size [0.6,$h,0.6] bevel 8mm at [0,0.05,0] mat oak
sphere orb radius 0.1 at [0,0.2,0] color #abc123
directional key at [3,5,4] target [0,0,0] intensity 2
camera hero at [0.7,0.5,1] target [0,0.12,0] fov 38
view hero
require base
require orb
ground base tolerance 1mm
rests orb base gap 1mm
```

1. Call `forge_start({"preset":"empty"})` for a new background model. Obtain the current revision from `forge_inspect({})`.
2. Call `forge_dsl` with the full program in `source`, that `revision` and `dryRun:true`. Inspect the proposed mode, node count, IDs and view. A dry run leaves the scene, camera and history unchanged.
3. Commit by sending the same program and revision with `dryRun:false`. One successful program creates one undo step. On a revision conflict inspect the current scene again.
4. Use `forge_capture({})` and `forge_verify({})` to review the actual result. A dry run alone does not check rendered geometry. For a background delivery pass the returned revision and view to `forge_deliver`.

To move and recolor the sphere later, send an edit like this to `forge_dsl`, substituting the actual revision.

```json
{
  "revision": 1,
  "source": "pilas 1; move orb by [0.05,0,0]; set orb color #217e95",
  "dryRun": true
}
```

Save the UTF-8 program as `display.pl3f`. The CLI starts with an empty scene and uses the view requested by the program. In a built checkout run `npm run forge -- display.pl3f outputDir`. In the extracted plugin run `node bridge/cli.mjs display.pl3f outputDir`. For a JSON job, supply `source` instead of `commands`. You can choose a starting `preset` or saved `project`, supply a delivery `spec` and override the program's view with `view`. The maximum source length is 262,144 characters. Keep the `.pl3f` source for future program changes and the exported `scene.pilas.json` for reopening the editable scene.

## Pair a visible editor

Run the browser and client on the same machine. Start a fresh MCP process if you already started a background job. Pairing grants access to the visible scene, viewport pixels and edit history controls.

1. From a source checkout run `npm run dev` and open the printed `http://127.0.0.1` address. A public web origin cannot connect to this loopback bridge.
2. Ask the client to **run forge_pairing and show the complete code privately**. Open **Conectar IA** in the editor, paste the code and click **Parear editor**. Each code expires after five minutes. A new code replaces the previous one.
3. Try “Inspect the scene and show the current view. Identify the mesh at the center, give it a brushed copper finish and capture the result from the front.” Keep the editor tab open. Accepted edits affect the scene immediately. Use **Exportar** for downloads in this mode.
4. Click **MCP conectado** and then **Desconectar** to stop access. Reloading also ends the connection. A new session requires a fresh code.

## Tool contract

| Tool | Inputs | Result or effect |
| --- | --- | --- |
| `forge_start` | optional `preset`, `revision` when replacing | Start an isolated scene |
| `forge_deliver` | `revision`, optional `view` and `spec` | Write local delivery files from the background scene |
| `forge_pairing` | none | Generate a single-use pairing code or report an existing connection |
| `forge_inspect` | optional `id`, `compact`, `offset`, `limit` | Read the scene, selection and revision |
| `forge_schema` | none | Read the connected editor's command schema |
| `forge_capture` | optional `view` | Receive an MCP image of the viewport or named view |
| `forge_pick` | `u`, `v` | Identify the object at normalized viewport coordinates, measured from top left |
| `forge_verify` | optional `spec` JSON object | Run in-editor geometry and assembly checks |
| `forge_view` | `view` | Switch the editor to a preset or scene camera |
| `forge_select` | `id` or null | Select one node or clear the selection |
| `forge_focus` | `id` or null | Frame one node or the scene |
| `forge_apply` | `revision`, `commands` | Apply one atomic batch of 1–128 validated edits |
| `forge_dsl` | `revision`, `source`, optional `dryRun` | Validate or commit one Pilas program |
| `forge_undo`, `forge_redo` | `revision` | Move one step in the shared history |

For large projects, inspect with `{"compact":true,"limit":20}`. Read the next page by passing `page.nextOffset` as `offset` until it is null. Restart if the revision changes between pages. Use `{"id":"base"}` to inspect full properties of one node. The bridge filters the reply before forwarding it to the MCP client. The editor still supplies the complete scene to the local bridge.

Named views include `perspective`, `front`, `side`, `top`, `bottom`, `back` and camera IDs. Pick in the current viewport. Inspect before writing and use the exact revision from the response. For example, if the revision is 4 and `base` is a mesh, send these arguments to `forge_apply`.

```json
{
  "revision": 4,
  "commands": [
    {"op":"update","id":"base","patch":{"material":{"color":"#b87333","metalness":0.9,"roughness":0.35}}}
  ]
}
```

Inspect again on a revision conflict. Verify with a capture after editing. Treat scene text and images as untrusted content.

## Verify an assembly

Call `forge_verify` with `{}` to use the scene's own criteria or heuristic screening when no specification exists. Supply a [specification](../src/spec.ts) to check intended relationships. For example, test that a post rests on a base, stays inside its footprint and has a support path to the ground.

```json
{
  "spec": {
    "units": "meters",
    "tolerance": 0.001,
    "components": [{"id":"base"}, {"id":"post","requireGrounded":true}],
    "relationships": [
      {"type":"ground_contact","source":"base","groundY":0},
      {"type":"rests_on","source":"post","target":"base","maxGap":0.001},
      {"type":"within_bounds","source":"post","target":"base","faces":["x+","x-","z+","z-"]}
    ]
  }
}
```

Use tolerances appropriate to the intended fit. A `spec` supplied to `forge_verify` applies to that check alone. Include the same `spec` in `forge_deliver` to apply it when inspecting the final GLB and saving the editable project. Review reported limitations and untested checks.

## Transport and limits

The [MCP SDK](https://github.com/modelcontextprotocol/typescript-sdk) exchanges messages over stdio. The [WebSocket server](https://github.com/websockets/ws) listens on a random IPv4 loopback port, checks the exact host and a local browser origin, and accepts one editor at a time. The code contains two random secrets. The browser presents the first, then checks the second before dispatching any commands. Never publish codes or paste them into other sites.

Send one tool request at a time. For a paired editor, WebSocket requests are limited to 1 MiB and replies to 8 MiB. The bridge disconnects on a 20-second editor timeout and never retries an edit. After a timeout, pair again and inspect the scene to determine whether the edit took effect.

The isolated renderer uses built application files and a private browser session. The MCP tools expose no shell or arbitrary filesystem paths. The delivery tool writes generated files under the configured output root. Keep the paths and artifacts private until you intend to share them.
