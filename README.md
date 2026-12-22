# Pilas 3D Forge

**[Open the 3D editor](https://josepilas.github.io/Pilas-3D-Forge/)** · [PL3F language reference](skills/3d-modeling/references/pl3f.md) · [Background generation](bridge/README.md)

<img src="./assets/logo.svg" width="88" alt="Pilas 3D Forge">

**A 3D studio for people and AI agents.** Build an editable scene from a conversation, inspect it from several angles, change individual components and check the exported GLB. Studio runs in a browser. A local agent can also drive the same engine without opening an editor window.

> “Make a wooden chair with a dark green seat. Keep the legs and rails separate. Check all four feet against the floor, show a three-quarter view and deliver the GLB with a report.”

An agent with execution tools can turn that request into a job, render the result, inspect measurements, correct individual parts and run the checks again. The [modeling skill](skills/3d-modeling/SKILL.md) guides this process. Available tools depend on the host. Installing the skill alone does not connect a chat to your computer.

![Studio with the editable Écorché skeleton, scene hierarchy and camera controls](./assets/studio.png)

[Generate a GLB in the background](#generate-a-glb-without-a-visible-editor) · [MCP tools](bridge/README.md) · [Anatomy asset credits](public/anatomy/README.md)

## PL3F v1

Open **PL3F** in the editor, choose [chair.pl3f](examples/chair.pl3f) and press **Validar**. Change the width with `largura`, use **Recalcular** and check the measured dimensions before applying. The chair uses reusable legs, conditional upholstery and explicit support checks. [twist.pl3f](examples/twist.pl3f) builds a sculpture from 57 elliptical sections per loft.

Describe a scene in a UTF-8 `.pl3f` file. The language supports parameterized construction, local edits, indexed mesh buffers, materials, lights, camera views and assembly requirements. Read the [language guide](skills/3d-modeling/references/pl3f.md) or request `forge_dsl_help` through MCP. See the [lamp](examples/lamp.pl3f) and [pavilion](examples/pavilion.pl3f) examples.

After installing and building, run `npm run forge -- examples/lamp.pl3f output`. The same program runs in the editor, through the `forge_dsl` MCP tool or through the packaged CLI. Use `pilas 1` as the first statement. Include `scene "Name"` immediately after the header to replace the scene or omit it to edit an existing one. Validate first. Each application is a single undo step.

Keep the source file to edit formulas and the JSON project to reopen the compiled scene. **Exportar → Código da cena · PL3F** and the background delivery provide standalone source when recompiling from scratch reproduces the current project. Manual editor changes do not rewrite the source.

## Run Studio

Use Node.js 22.13 or later, npm and a browser with WebGL 2. From the repository root, run

```sh
npm ci
npm run dev
```

Open the local address printed by Vite. Local modeling, inspection and export need no API key. The interface is in Brazilian Portuguese.

| Starting scene | Try this |
| --- | --- |
| **Esqueleto humano** · `skeleton` | Search for `elbow-E`, rotate the joint and watch the wrist and fingers follow. Inspect the named anatomical parts. |
| **Cadeira de madeira** · `chair` | Move a leg, click **Verificar** and inspect the failed support or ground checks. Undo the change and run the checks again. |
| **Atlas · Explorador** · `rover` | Change the `helmet` material, move a light and frame the head. |
| **Cena vazia** · `empty` | Press **A** to add a mesh, light, camera or group. Import a self-contained GLB from the project menu. |

Use **Q / W / E / R** to select, move, rotate or scale. Press **F** to frame the selection. Use **Salvar** to download an editable `.pilas.json` project. **Exportar** offers GLB, PNG and project JSON. The browser keeps one local autosave per site origin. Save a project file before switching computers, clearing site data or making major changes.

## Connect an AI agent

Choose a workflow based on where the model runs.

| Workflow | How it works |
| --- | --- |
| **Agent with local execution** | Give the agent the [modeling skill](skills/3d-modeling/SKILL.md) and access to this checkout. It can create a PL3F program or JSON job and run the headless command below. |
| **Isolated MCP session** | Build the editor and [configure the bridge](bridge/README.md). Ask the agent to use `forge_start` to create a scene, inspect and verify revisions, then use `forge_deliver` to write local files. This runs without pairing a visible editor. |
| **Live control with MCP** | [Configure the local bridge](bridge/README.md) in Codex or another stdio MCP client. Ask it to run `forge_pairing`, then enter the code under **Conectar IA**. The paired client can inspect, capture, edit and verify the active scene. Changes apply immediately. |
| **Direct GPT proposals** | Set `OPENAI_API_KEY` in the local server environment and run `npm run studio:gpt`. Confirm each submission and review the proposed commands before applying them. [Setup and data flow](assistant/README.md). OpenAI API charges may apply. |
| **Manual exchange** | Enter a request in Studio, copy the prepared prompt and attach the optional viewport PNG in your chat. Paste the reply into a PL3F draft and validate it. **Comandos** remains available for JSON batches. |

The [scene protocol](skills/3d-modeling/references/studio-protocol.md) documents stable IDs, units, commands, camera captures and examples. The engine validates a complete batch against the expected scene revision. A rejected edit leaves the current project unchanged. A successful batch is one undo step.

## Generate a GLB without a visible editor

Run `npm ci` and `npm run build` once after checkout. The runner uses a local Chromium-based browser. Install Chrome or Edge, or run `npx playwright-core install chromium`. Rebuild after editing the frontend.

An agent translates the natural-language request into a structured job. Save this example as `job.json` to try the same workflow manually.

```json
{
  "preset": "chair",
  "commands": [
    {
      "op": "update",
      "id": "seat",
      "patch": {
        "material": { "color": "#25483d", "texture": null, "roughness": 0.46 }
      }
    }
  ],
  "view": "portrait"
}
```

```sh
npm run forge -- job.json outputDir
```

Select a `preset` or put the contents of a saved project in `project`. The default is an empty scene. Optional fields include `commands`, `view` and an [assembly specification](src/spec.ts) in `spec`. The CLI accepts up to 1,024 commands, processed in batches of 128. Make sure each batch ends in a valid state. The local runner needs no OpenAI API key.

Each delivery creates a fresh `pilas-*` subdirectory containing `scene.pilas.json`, `preview.png`, `qa.json` and, when export succeeds, `model.glb`. Anatomy deliveries include license notices. Omitting the output directory uses `PILAS_OUTPUT_DIR` or the system temporary directory. The CLI prints paths and findings. An assembly failure withholds the GLB and returns exit code 2. Execution errors return code 1. Read the report even on success, since warnings and incomplete checks can accompany an export.

## Modeling and verification

- The [scene engine](src/core.ts) tracks named components, groups, local transforms, materials, revision history and undo. Distances use meters, Y is up and rotations are XYZ degrees.
- [Three.js](https://threejs.org/) renders the scene, imports GLB and exports glTF binary. Build with primitives, revolved profiles, extrusions, curved tubes, indexed meshes and [Boolean operations](https://github.com/gkjohnson/three-bvh-csg). Use procedural or imported image textures, physically based materials, perspective cameras and four light types.
- An agent can inspect dimensions and world-space bounds, pick a mesh under a viewport coordinate, request rendered views and edit specific IDs. The same command format powers the editor and agent workflows.
- **Verificar** checks the current scene. **Editar critérios de montagem** defines expected parts and relationships separately from the geometry. The [chair preset](src/chair.ts) includes a working specification. The [MCP guide](bridge/README.md) includes a smaller example.
- [Assembly checks](src/qa.ts) use world-space bounds and [three-mesh-bvh](https://github.com/gkjohnson/three-mesh-bvh) surface distances. Declare ground contact, attachments, supports, resting surfaces, minimum clearance, bounding faces and paths to the ground. A chair-specific check compares the projected seat center with the support polygon of grounded feet.
- Studio runs the [Khronos glTF Validator](https://github.com/KhronosGroup/glTF-Validator) on exported bytes, reopens the GLB and repeats applicable assembly checks. A separate [QA Console](assets/qa-console/README.md) remains available in the project menu for inspecting existing files.

**Interpret the report in context.** `PASS` covers executed criteria. Inspect `WARNING` and `FAIL` findings. Missing specifications and unsupported checks can yield `NOT_TESTED` and an `INCOMPLETE` result. Surface proximity alone cannot prove a joint is intentional or mechanically sound. Assembly checks do not simulate strength, balance under load or physical stability.

## Build and contribute

GitHub Pages serves the root of the separate [site branch](https://github.com/josepilas/Pilas-3D-Forge/tree/site). Run `npm run build:site` and publish just the contents of `output/site/` including `.nojekyll` to update it. The editor runs in the browser with local project storage. GPT proposals via the API and live MCP pairing are available in the locally served Studio.

Run `npm test` for automated checks, `npm run build` for type checking and a production build, and `npm run preview` to serve it locally. Run `npm run test:delivery` after building to exercise background delivery in a browser. The `dist/` folder can be served from a static HTTP(S) host. The local MCP bridge and GPT server have separate setup steps. Keep them on the local machine.

Run `npm run package:plugin` to create `output/pilas-3d-forge.zip` with the built frontend, skill and MCP runtime dependencies. Extract the archive before use. The packaged entry points are `node bridge/server.mjs` for stdio MCP and `node bridge/cli.mjs job.json outputDir` for direct jobs. The host still needs Node.js and a compatible Chromium-based browser.

## Credits and licenses

Maintained by **João Fabio Ribeiro Ferreira Cardoso** under the project credit **José Pilas**. Editor source is distributed under the [Mozilla Public License 2.0](LICENSE). Third-party libraries and assets retain their own terms.

The human skeleton adapts [Écorché by Charleeh](https://github.com/Charleeh/ecorche), based on BodyParts3D, © The Database Center for Life Science, CC BY 4.0, and Z-Anatomy by Gauthier Kervyn, CC BY-SA 4.0. The skeletal subset contains 198 bone meshes, 36 cartilage and disc meshes and 28 teeth. The Studio preset checks for the 262 expected meshes and flags surface gaps above 15 mm across 22 selected pairs. This is an asset-specific screening threshold. It uses approximate rigid joint pivots and has no clinical validation. Keep credits and the CC BY-SA 4.0 license with adapted meshes. See the [asset notices](public/anatomy/README.md).

[Support](SUPPORT.md) · [Privacy](PRIVACY.md) · [Terms of use](TERMS.md)
