# Pilas 3D Forge — Browser QA Console (prototype 0.1)

A browser-only QA workbench prototype. The selected GLB is read locally; it is not uploaded to a Pilas server.

## Implemented in this prototype

- Three.js viewport with orbit controls and scene tree.
- Khronos glTF Validator via its browser-compatible JavaScript package.
- Basic scene statistics: nodes, meshes, triangles, materials, textures, dimensions.
- Mesh checks: finite positions, sampled degenerate triangles, missing normals, and textured meshes without UVs.
- Optional `asset_spec.json` for mandatory component presence and semantic relationships.
- `three-mesh-bvh` for accelerated surface-intersection and closest-distance queries for declared component pairs.
- Approximate support and ground-contact checks using transformed world-space bounds.
- JSON report and viewport screenshot export.
- Link to the Khronos Asset Auditor, which also runs locally in the browser and accepts a custom quality profile. A starter furniture profile is included.

## No installation and no user-managed server

No Blender, Python, npm installation, or GPU server is required to use this page once it is served from a static HTTPS origin. It uses pinned ES modules from public CDNs. The static page can be hosted by any static-file host; it has no application backend and performs the model checks in the browser.

Opening `index.html` directly through `file://` may fail because browsers can block ES-module imports from an opaque file origin. This package is source intended for static HTTPS hosting or future embedding in a supported ChatGPT App frontend. A static host is not a running model server; the GLB bytes remain local to the browser.

The browser fetches JavaScript dependencies from public CDNs. It does not send the GLB bytes to those CDNs. To eliminate CDN access too, vendor the libraries into the static bundle, preserving their licenses and notices.

## Integration limits — read before treating as production

- The current Pilas 3D Forge account plugin is a skills-only plugin. Plugin Creator can store this console source, but cannot make an HTML file render inside ChatGPT by itself. Embedding it in ChatGPT requires a supported App frontend/host integration. No such App/Sites integration is created by this package update.
- The console is a local QA utility, not a hosted tool that the GPT can call automatically. It does not repair geometry; it reports issues. An agent-facing automatic repair loop needs a connected execution tool or app action.
- `asset_spec.json` must map component IDs to GLB node names or `pilasComponentId` / `componentId` extras. The exporter must preserve those IDs for precise relationship checks.
- `attached_to` checks minimum surface distance; `supports` and `ground_contact` use bounding-box approximations. These are screening tests, not engineering analysis.
- BVH triangle intersection checks surface intersections only. They do not detect every containment, self-intersection, topology, or manifold defect.
- Large scenes can consume substantial browser memory. BVHs are created for relationship pairs as needed; test practical limits in target browsers.
- The full Khronos Asset Auditor is linked as a hosted browser tool rather than bundled into this prototype, because its browser example uses a webpack build with Babylon.js and browser-specific `fs`/`path` fallbacks. Use it with `furniture-profile.json` when detailed topology/UV/asset budget checks are needed.

## Quick use

1. Open the console from an HTTPS static host.
2. Select a `.glb` file.
3. Optionally select `asset-spec.example.json` (or a specification matching the node names in your GLB).
4. Run QA and inspect the report.
5. For additional Khronos asset profile checks, open https://www.khronos.org/gltf/gltf-asset-auditor/, upload the same GLB and `furniture-profile.json`.
6. Export the JSON report. A `NOT_TESTED` result is not a pass.

## Libraries and licenses

- Three.js — MIT: https://github.com/mrdoob/three.js
- three-mesh-bvh — MIT: https://github.com/gkjohnson/three-mesh-bvh
- Khronos glTF Validator — Apache-2.0: https://github.com/KhronosGroup/glTF-Validator
- Khronos glTF Asset Auditor — Apache-2.0: https://github.com/KhronosGroup/gltf-asset-auditor (linked browser tool, not bundled in this console)
