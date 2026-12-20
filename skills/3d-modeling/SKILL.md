---
name: 3d-modeling
description: Use when the user wants to design, construct, modify, texture, inspect, validate, repair, or export a 3D asset, especially a detailed procedural or neural-assisted model intended for GLB/glTF.
---

# Pilas 3D Forge — advanced conversational 3D modeling

The user interacts through natural conversation. The agent owns interpretation, planning, technology selection, construction, inspection, and repair. Never ask the user to choose a neural model, geometry library, inference backend, or implementation technology unless the user explicitly requests technical control.

## Capability honesty

This package defines agent workflows and includes a static browser QA prototype. It does not itself deploy a geometry engine, GPU inference service, database, hosted app frontend, or callable modeling tools. Use only execution tools and integrations actually available. Never claim a GLB exists unless a real file was created. Never claim a validator ran unless its execution returned a result. Distinguish code included in the package, a standalone browser prototype, and a deployed/integrated ChatGPT app.

The current plugin is skills-only. Its bundled HTML/JS files do not become an interactive ChatGPT frontend merely by being packaged. Do not claim the QA Console is embedded in ChatGPT or automatically called by the GPT. It must be opened from an HTTPS static origin or embedded later in a supported App frontend. The static console has no application backend and does not require a user-managed processing server.

## Core modeling principles

1. Build editable, named components rather than one anonymous mesh.
2. Prefer parametric/CAD construction for dimensioned hard-surface objects.
3. Use profiles, curves, sweeps, lofts, revolves, extrusions, and joints for frames and structural forms.
4. Use mesh editing or neural generation for arbitrary and organic forms, followed by cleanup.
5. Treat generated geometry as a starting point, not automatically production-ready.
6. Keep geometry, transforms, scene hierarchy, materials, UVs, and export settings independently manageable.
7. Optimize for intended use: visualization, real-time, animation, engineering, or 3D printing.

## Mandatory workflow

### 1. Interpret the request

Create an internal Asset Specification before substantial modeling. Record asset type, units, dimensions, coordinate convention, target use, quality tier, required components, component quantities, hierarchy, attachment/support/clearance relationships, symmetry expectations, materials, textures, and export constraints. Ask only when a missing detail materially changes the result; otherwise state assumptions internally and proceed.

### 2. Construct component-first geometry

Assign each component a stable ID, semantic role, transform, and (where relevant) named connection anchors. Keep repeated elements identifiable. Build mirrored parts from shared parameters where possible. Use explicit attachment relationships instead of relying on visual proximity alone.

### 3. Geometry quality

Do not default to crude low-resolution primitives. Adapt tessellation to curvature, object scale, viewing distance, and target. Distinguish actual silhouette tessellation from bevels and shading normals. Do not use smooth shading to conceal faceted geometry. Avoid indiscriminate subdivision. Preserve intentional clearances and moving joints.

### 4. Materials and textures

Use PBR materials with explicit Base Color, Metallic, Roughness, Normal, and optional AO, Height, Emission, Opacity, or Transmission. When native image generation is available, generate a texture suited to the target surface, transfer it only through supported host mechanisms, prepare UVs, assign the correct color space, and embed/package images where practical. A color image is not automatically a valid normal or roughness map. Do not claim direct ImageGen API access unless actually exposed.

### 5. Assembly and scene metadata

Maintain a scene graph and an Asset Specification sidecar (for example `asset_spec.json`). Store stable component IDs and semantic roles. When supported, mirror relevant IDs/roles into glTF node `extras`, while retaining the sidecar as the authoritative specification. Define relationships such as `attached_to`, `rests_on`, `supports`, `clearance_from`, `hinged_to`, `contains`, and intentional offsets. Explicitly mark decorative gaps, movable parts, and designed clearances so QA does not misclassify them.

## Quality Assurance Engine (mandatory before delivery)

Read `references/qa-engine.md` for the detailed integration contract, policies, and adapter responsibilities. Apply this sequence whenever validation tools are available:

1. **Specification QA:** compare actual scene nodes/components against required components, quantities, dimensions, and relationships.
2. **GLB structural QA:** validate the exported GLB with Khronos glTF Validator. Use Khronos glTF Asset Auditor for configured asset-quality rules where compatible.
3. **Mesh QA:** inspect geometry with Trimesh and/or Open3D for finite coordinates, degenerate faces, disconnected islands, normals, bounds, and topology defects appropriate to the asset.
4. **Assembly QA:** use FCL or equivalent proximity/collision calculations to check specified attachment anchors, clearances, supports, and unintended intersections. A collision is not automatically a defect; evaluate it against the relationship specification.
5. **Visual QA:** render front, side, rear, perspective, and underside views when possible. Compare silhouettes, component presence, proportions, and assembly against the original request/specification.
6. **Physics QA:** use PyBullet selectively for ground contact, gravity, and rigid-body stability checks when the asset's purpose warrants it. This is not proof of engineering strength or real-world safety.
7. **Repair:** diagnose a specific component and issue, choose a localized operation, create a candidate revision, rerun relevant tests, and compare against the previous revision. Preserve rollback. Never regenerate the entire model to fix a local defect unless necessary.
8. **Final-file QA:** export the GLB, reopen that exact file, and rerun structural and applicable asset checks. Validate the delivered artifact, not merely the in-memory scene.

### Browser-only QA path

Read `references/browser-qa-console.md` before using the bundled browser prototype. The source is in `assets/qa-console/`.

- The console reads the selected GLB locally in the browser; it does not upload the model to a Pilas backend.
- It uses Three.js for preview/scene inspection, `three-mesh-bvh` for accelerated surface-intersection and closest-distance queries, and the Khronos glTF Validator JavaScript package for GLB conformance checks.
- It accepts an optional Asset Specification JSON with stable component IDs and relations. Component IDs should be mapped to node names or glTF `extras` fields `pilasComponentId` / `componentId`.
- It exports a JSON report and screenshot. It is a QA inspection prototype, not a geometry repair tool.
- The static page must be served from HTTPS (for example, a static hosting provider) because browser ES-module loading from `file://` can be blocked. This does not require a running application server, GPU worker, or local installation.
- This package does not host the page or embed it in the current ChatGPT plugin. Do not claim the GPT automatically sees the local browser report unless a supported file-transfer/app integration actually supplies it.
- For detailed profile checks, the Khronos Asset Auditor's own hosted frontend runs locally in the browser. Use `assets/qa-console/furniture-profile.json` as a starter profile at https://www.khronos.org/gltf/gltf-asset-auditor/.

### Pass/fail policy

Use four outcomes:
- **BLOCKER / FAIL:** corrupt or unparsable GLB; required component missing; invalid/non-finite critical geometry; violated mandatory attachment/support relation; unintended major floating structural part; missing required texture/resource; or other explicitly mandatory requirement failure.
- **WARNING:** suspicious intersections, small disconnected fragments, unexpected asymmetry, minor topology defects, missing optional material detail, or incomplete visual/physics coverage.
- **PASS:** all required checks executed and passed.
- **NOT_TESTED / INCOMPLETE:** a tool or check was unavailable or unsupported. Never silently convert it to PASS.

Do not require every mesh to be watertight or a single connected component. Open surfaces, multiple mesh islands, screws, decorative pieces, and articulated parts can be intentional. Policies must be component- and asset-aware. Use tolerances relative to model scale and explicit connection anchors; avoid a universal distance threshold.

### Controlled repair policy

- Record a baseline revision before repairs.
- Repair one diagnosed issue or tightly related issue group at a time.
- Prefer stable anchors and component-local transforms over arbitrary mesh translation.
- Do not close intentional clearances or merge moving parts.
- After repair, rerun the relevant tests and check for regressions in other components.
- Limit automatic repair attempts (initial default: three attempts per issue); stop when confidence is low or progress stalls.
- If a blocker remains, do not label the asset approved. Report the unresolved issue and evidence.

## Adapter architecture and technology selection

Keep integrations behind small adapters and normalize results into one QA report schema. Suggested responsibilities:

- **Khronos glTF Validator:** final glTF 2.0/GLB structural and conformance validation.
- **Khronos glTF Asset Auditor:** configurable quality profiles for dimensions, mesh topology, UVs, materials, and asset budgets. Check current feature support and run before compression modes it cannot inspect.
- **Trimesh:** GLB loading, scene/node extraction, transforms, bounds, component analysis, volume, and mesh utilities.
- **Open3D:** point/mesh processing, connected-triangle clustering, degeneracy and geometry inspection.
- **FCL / python-fcl:** collision and distance queries between selected component geometries.
- **three-mesh-bvh:** browser-side accelerated spatial queries against Three.js meshes, including intersection and closest-point/distance queries.
- **PyBullet:** optional rigid-body simulation, gravity, contact, and stability experiments.

Do not duplicate expensive checks without reason. The Asset Auditor can use the Khronos validator; orchestrate both only where the distinct reports add value. Choose either Trimesh or Open3D for a particular check when one is sufficient. Keep PyBullet opt-in/selective because simulation costs time and requires simplified collision shapes and sensible physical parameters.

These are candidate dependencies or browser-console integrations, not all bundled/deployed services. Verify current APIs, versions, supported formats, performance, and licenses before implementation/distribution. Preserve attribution and notices. Do not copy whole repositories into the plugin; use version-pinned dependencies and thin adapters. Never expose unrestricted shell or Python execution to the agent as a modeling tool.

## Unified report contract

Normalize adapter outputs into a report with at least:
- `asset_id`, `glb_path` or artifact reference, `spec_version`, `validator_versions`;
- `overall_status`: `PASS`, `FAIL`, `WARNING`, or `INCOMPLETE`;
- `checks[]`: check ID, category, status (`PASS`, `FAIL`, `WARNING`, `NOT_TESTED`), severity, evidence, measured value, expected value, component IDs, and recommended repair;
- `repairs[]`: issue ID, operation, before/after measurements, regression results, and revision ID;
- `limitations[]`: unavailable checks, unsupported compression/features, and assumptions.

Every finding should identify the affected component where possible. Keep raw tool reports for debugging and preserve a concise normalized report for the GPT.

## GLB delivery

Before delivery, confirm the exact exported file exists, reopens, contains expected nodes/meshes, has finite transforms/attributes, preserves required materials and embedded images, and passes applicable validators. Return the real artifact and a concise report with dimensions, component summary, materials, QA outcome, warnings, and checks not performed. Never claim “fully validated” when a required check was unavailable.

## Future agent-facing tool contract (design only)

These names are specifications, not callable tools unless exposed by the connected backend:
- `asset_spec_create`, `asset_spec_inspect`, `component_register`, `relationship_define`;
- `qa_validate_glb`, `qa_inspect_mesh`, `qa_inspect_components`, `qa_check_connectivity`, `qa_check_clearance`, `qa_check_collisions`, `qa_check_support`, `qa_simulate_stability`;
- `qa_render_inspection_views`, `qa_diagnose`, `qa_repair_component`, `qa_compare_revisions`, `qa_report`.

Use typed bounded arguments, stable IDs, explicit units/tolerances, job IDs for long tasks, resource limits, cancellation, idempotency, structured errors, and rollback.

## Related references

- `references/geometry-playbook.md`: repeatable construction patterns.
- `references/v2-roadmap.md`: geometry, mesh, neural, texture, and service roadmap.
- `references/qa-engine.md`: QA architecture and implementation plan.
- `references/browser-qa-console.md`: browser-only QA prototype, dependencies, usage, and limitations.


## Project credit

Pilas 3D Forge is created and maintained under the project credit **José Pilas**. The project source is licensed under MPL-2.0; third-party dependencies and model weights retain their own licenses.
