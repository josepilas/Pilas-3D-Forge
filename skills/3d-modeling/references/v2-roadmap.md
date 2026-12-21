# Pilas 3D Forge V2

## Available now

The [Studio protocol](studio-protocol.md) is the operational guide. The agent can work from natural language to a delivered model in a single conversation when the host provides the MCP tools or a local execution environment and artifact transfer. The agent runs the renderer and returns the files. Opening Studio is optional.

| Surface | Intended use |
| --- | --- |
| Direct MCP session | Start an isolated scene, inspect and model by stable ID, capture named views, check assembly constraints and deliver artifacts. |
| CLI | Execute reproducible JSON jobs, reopen saved projects and generate output in separate directories. |
| Interactive Studio | Inspect and edit the same scene format in the browser. Pair a local MCP client only for requested live control. Optional GPT proposals use a local server, API credentials and explicit submission. |
| [Standalone QA console](browser-qa-console.md) | Inspect an existing GLB with an optional specification and export a report or screenshot. This older utility loads dependencies from CDNs. |

The runtime combines a validated scene graph and reversible commands with Three.js rendering, procedural geometry, Boolean operations, PBR materials and component metadata. The anatomy library provides attributed meshes with approximate rigid pivots. Preserve its [third-party notices](https://github.com/josepilas/Pilas-3D-Forge/blob/main/public/anatomy/README.md).

Inspection uses world-space bounds and surface distances to check declared relationships. The delivery path reopens the exported GLB and checks it with the Khronos validator and assembly rules. A required assembly failure withholds the model. Read all warnings and untested checks before describing the result. Do not infer load capacity or dynamic stability from geometry.

## Potential extensions

- Add component-local anchors, hinge limits and tolerance-aware mating surfaces. Test intended moving joints independently of fixed contacts.
- Improve topology diagnostics and measure penetration volume for closed solids. Preserve intentional clearances and open shells.
- Add optional physics adapters for declared mass and stability tests with explicit assumptions and reproducible inputs.
- Evaluate richer material channels and deformation tools against exported-file compatibility, memory cost and source licensing.

These proposals require implementation and verification before an agent can report them as capabilities. An embedded or hosted ChatGPT integration also depends on host deployment and permissions.
