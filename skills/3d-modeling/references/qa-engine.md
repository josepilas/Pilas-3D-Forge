# Pilas 3D Forge — Quality Assurance Engine

## Goal

A model is not complete merely because export succeeded. QA must evaluate the original intent, component assembly, geometry, appearance, and the exact exported GLB. The QA Engine is a separate subsystem from generation and exposes normalized evidence to the GPT.

## Architecture

```text
GPT Quality Controller
        |
Pilas QA Core (Python orchestrator, policies, spec registry, report)
        |------------------|------------------|------------------|
   GLB adapter        Mesh adapter      Assembly adapter    Physics adapter
   Node.js             Python             Python/C++         Python/C++
   Khronos             Trimesh            FCL                PyBullet
   Validator +         Open3D             distance/collision gravity/contact
   Asset Auditor
        |
Normalized QA report + raw diagnostic artifacts
        |
Repair planner -> localized repair executor -> regression checks -> final GLB revalidation
```

The adapters are independent. Python coordinates the workflow; the Khronos tools can run in a Node.js worker/process. Avoid a monolith and avoid copying third-party source wholesale. Pin dependency versions and retain license notices.

## Project integration map

| Project | Integrate | Do not delegate to it |
|---|---|---|
| Khronos glTF Validator | GLB parsing/conformance, structural errors, invalid values, references, buffers, extensions | Whether a chair is assembled correctly |
| Khronos glTF Asset Auditor | JSON-driven quality rules for supported mesh, UV, material, dimensions, and asset-budget checks | Semantic understanding of the prompt or all assembly relations |
| Trimesh | GLB scene loading, node/transform extraction, bounds, component and mesh analysis | Robust semantic attachment interpretation by itself |
| Open3D | Connected triangle clustering and geometric/mesh inspection | Deciding whether a disconnected piece is intentional |
| FCL / python-fcl | Pairwise collision and distance queries on selected components | Determining whether a collision is semantically wrong |
| PyBullet | Optional rigid-body gravity/contact/stability experiments | Proof of structural strength or engineering safety |

The Asset Auditor and glTF Validator overlap: use the Auditor's integrated validator where practical, and invoke the standalone Validator on the final artifact or when its detailed report/coverage is required. Do not pay the runtime cost twice without a reason. Auditor feature compatibility with compressed geometry must be checked; run applicable auditing before Draco compression when necessary, then validate the final compressed GLB structurally.

## Implementation phases

### QA 0 — Contract and fixtures

1. Define the `AssetSpecification` schema and stable component IDs.
2. Define normalized `QAReport` and `CheckResult` schemas.
3. Create golden fixtures: valid chair; floating leg; missing leg; detached backrest; leg not reaching floor; intentional screw; intentional hinge clearance; disconnected accidental fragment; malformed GLB.
4. Add deterministic tests proving both defect detection and false-positive avoidance.

### QA 1 — Khronos validation

1. Add a Node.js adapter around the official Validator API/CLI.
2. Add Asset Auditor integration and author initial furniture profile JSON.
3. Capture tool versions, raw JSON, errors, warnings, and untested rules.
4. Validate the exact exported GLB after export.

### QA 2 — Mesh inspection

1. Load GLB scene with Trimesh and preserve node transforms/material associations.
2. Extract individual component meshes without flattening the scene prematurely.
3. Use Open3D selectively for connected-triangle clusters and mesh diagnostics.
4. Record finite-coordinate checks, degenerate triangles, bounds, normals, connected islands, and watertightness only when appropriate to the asset role.

### QA 3 — Assembly checks

1. Read expected component IDs and relationships from AssetSpecification.
2. Use explicit anchor points/frames for `attached_to` and `hinged_to` relationships.
3. Use FCL for distance and collision queries between the relevant component pairs.
4. Check `rests_on`/`supports` using contact regions, expected direction, and scale-aware tolerances.
5. Distinguish intentional overlap (fasteners, bonded joints) from forbidden collision and intentional clearance from accidental gaps.
6. Detect floating parts by testing expected support/attachment relations, not by rejecting every disconnected or spatially separate mesh.

FCL computes geometry proximity; the Pilas relationship graph determines whether the measured result violates intent. A generic nearest-distance threshold is insufficient for a reliable assembly verdict.

### QA 4 — Visual inspection

Render front, side, rear, perspective, and underside inspection views. Compare required components, silhouette, proportions, alignment, and visible defects with the AssetSpecification and user request. Record view coverage and unresolved ambiguity. Visual inspection supplements deterministic tests; it does not replace them.

### QA 5 — Selective physics

Create simplified collision proxies, not necessarily the render meshes. Run PyBullet only when ground contact, gravity, or rigid-body stability matters. Define mass, friction, collision shape, and simulation duration explicitly. A physics pass is a plausibility test, not certification or strength analysis.

### QA 6 — Repair and regression

1. Snapshot the scene and QA baseline.
2. Group findings by component and dependency.
3. Propose a localized repair using anchors/constraints.
4. Apply it to a candidate revision.
5. Re-run relevant tests plus regression tests for affected neighboring components.
6. Accept only if blockers decrease without introducing new blockers or violating protected dimensions/materials/relationships.
7. Keep rollback; default to at most three repair attempts per issue.
8. If unresolved, stop and report the blocker. Do not silently deliver as approved.

### QA 7 — Final artifact verification

Export GLB, reopen the exact file from disk/object storage, reconstruct node/component mapping, and rerun structural validation plus applicable asset/mesh checks. Confirm embedded images/materials and expected nodes. Report PASS only for checks actually executed; use `NOT_TESTED` and overall `INCOMPLETE` when required checks are unavailable.

## Asset Specification

The specification should contain:
- asset type, units, coordinate convention, dimensions, intended use;
- components with stable ID, semantic role, required flag, quantity, geometry/node mapping;
- anchors/connection frames and expected transforms;
- relationships: `attached_to`, `rests_on`, `supports`, `clearance_from`, `hinged_to`, `contains`, `decorative_offset`;
- symmetry and dimension constraints;
- intentional gaps, moving parts, expected intersections, and allowed clearances;
- material/texture requirements and export constraints.

Store the authoritative spec as a sidecar in the editable project. Where supported, write stable component IDs/roles into glTF node `extras` for round-trip mapping. Treat the sidecar as authoritative if the GLB exporter drops custom metadata.

## Policy severity

- **BLOCKER:** corrupt GLB; missing required component; invalid critical transform/geometry; violated mandatory connection/support; unintentional major floating structural component; missing required texture/resource.
- **WARNING:** suspicious intersection, tiny disconnected island, unexpected asymmetry, optional material omission, minor topology defect, or incomplete inspection.
- **PASS:** all required checks were executed and passed.
- **NOT_TESTED:** a tool or check was unavailable or unsupported. Never coerce this to PASS.

Do not require every mesh to be watertight or connected. A chair with screws, separate legs, open upholstery shells, or moving joints can be correct. Profiles must be role-aware and asset-specific.

## Normalized report example

```json
{
  "overall_status": "FAIL",
  "asset_id": "chair-001",
  "checks": [
    {
      "id": "assembly.front_left_leg_attachment",
      "category": "assembly",
      "status": "FAIL",
      "severity": "BLOCKER",
      "components": ["leg_front_left", "seat"],
      "measurement": {"gap_m": 0.028},
      "expected": {"relationship": "attached_to", "max_gap_m": 0.002},
      "evidence": "connection anchor separation exceeds scale-aware tolerance",
      "recommended_repair": "align_mount_anchor"
    }
  ],
  "limitations": [],
  "repairs": []
}
```

This is a report contract example, not a universal tolerance. Actual tolerances derive from model scale, units, connection design, and target use.

## Repository layout proposal

```text
backend/qa/
  schemas/asset_spec.py
  schemas/report.py
  orchestrator.py
  policies.py
  profiles/furniture.json
  adapters/khronos_validator.py
  adapters/asset_auditor.js
  adapters/trimesh_adapter.py
  adapters/open3d_adapter.py
  adapters/fcl_adapter.py
  adapters/pybullet_adapter.py
  visual/inspection_views.py
  repair/planner.py
  repair/executor.py
  repair/rollback.py
tests/qa/
  fixtures/{valid_chair,floating_leg,missing_component,detached_backrest,intentional_hardware,malformed_glb}/
  test_khronos.py
  test_mesh.py
  test_assembly.py
  test_false_positives.py
  test_repair_regression.py
```

This is a proposed backend repository layout. These files are not claimed to exist in the plugin package or as deployed services.

## Acceptance criteria

- A valid chair passes required structural and assembly checks.
- A floating leg is identified by component ID and expected relation.
- A missing leg is detected from the specification even if the GLB is technically valid.
- Intentional screws and moving-joint clearances are not flagged as blockers.
- A foot that misses the ground is detected when ground support is required.
- A repair is accepted only after regression checks.
- A final exported GLB is reopened and validated independently of the in-memory scene.
- Reports distinguish PASS, FAIL, WARNING, and NOT_TESTED and include evidence.
