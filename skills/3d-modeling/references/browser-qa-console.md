# Browser QA Console — frontend-only integration

## Design goal

Provide useful GLB inspection without a user-installed application and without a Pilas-managed processing server. Static HTML/JS is served from an HTTPS static origin; the user's GLB bytes are read and inspected locally in the browser.

## Included prototype

`assets/qa-console/index.html` and `qa-console.js` implement:
- Three.js GLB preview with OrbitControls and scene tree;
- Khronos `gltf-validator` JavaScript API against original GLB bytes;
- mesh/node/material/texture/triangle/dimension statistics;
- finite position, sampled degenerate triangle, normal, and UV presence checks;
- optional `asset_spec.json` mapping stable component IDs to node names or glTF extras;
- `three-mesh-bvh` surface intersection and closest distance tests for declared component pairs;
- approximate `ground_contact` and `supports` tests using world-space bounding boxes;
- JSON report and PNG screenshot export.

## Why this is a browser tool

`three-mesh-bvh` implements a BVH on Three.js `BufferGeometry` and provides `intersectsGeometry` and `closestPointToGeometry`. Geometry and query transforms must be expressed in the BVH's coordinate frame; the prototype transforms geometry into world space before distance tests to avoid local/world scale mistakes. See upstream API: https://github.com/gkjohnson/three-mesh-bvh/blob/master/API.md.

Khronos glTF Validator exposes `validateBytes(Uint8Array)` in its browser package. See https://github.com/KhronosGroup/glTF-Validator/tree/main/node.

Khronos Asset Auditor supports browser frontends and JSON audit profiles; its official web tool runs locally in the browser. The included `furniture-profile.json` is a starter budget profile. The external UI is at https://www.khronos.org/gltf/gltf-asset-auditor/ and accepts a GLB plus a custom profile. The prototype links there rather than bundling the Auditor's full Babylon.js/webpack app; its browser example documents a webpack build and `fs`/`path` fallbacks.

## No user-managed server

The console is static and has no API server, database, worker process, GPU inference, or user-specific credentials. It needs to be delivered from an HTTPS origin so ES modules can load. A static hosting provider can serve the files; that is hosting of static assets, not a running backend. CDN imports retrieve library code only, not user model data.

This plugin package is currently skills-only. Packaging the console source does not register it as an interactive UI inside ChatGPT. That requires a supported ChatGPT App frontend integration, which is not included in this release. Do not claim automatic agent access to local browser results; until a file bridge exists, the report must be manually returned/uploaded to the conversation or consumed in a later App integration.

## Check semantics and known limitations

- Khronos validator confirms glTF 2.0 format/data conformance, not the semantic correctness of a chair or vehicle.
- BVH triangle tests are surface-based. They do not prove one mesh is not fully contained inside another, detect every self-intersection, or replace a full manifold/topology algorithm.
- `attached_to` checks minimum surface distance. `supports` and `ground_contact` use axis-aligned world-space bounds as heuristics. Better future checks should use explicit anchors/frames and component contact regions.
- A scene with independent screws, open upholstery surfaces, or hinge clearances is not automatically invalid.
- No automatic geometry repair is implemented in the browser console. It reports candidate issues; an editor/agent action must repair and revalidate.
- Large meshes can make browser memory and query time significant. The current prototype builds BVHs lazily for component relations.
- Tests not actually run must remain `NOT_TESTED`; an overall `INCOMPLETE` is not a failure and not a pass.
