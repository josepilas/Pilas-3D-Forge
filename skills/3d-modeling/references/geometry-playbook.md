# Pilas 3D Forge — geometry construction playbook

This reference describes repeatable construction patterns for high-quality models. It is a workflow guide, not a claim that a specific CAD or mesh API is currently connected.

## A. Tubular and skeletal structures

Use a path plus a cross-section rather than a chain of low-resolution cylinders.

1. Define a centerline curve with explicit endpoints and control points.
2. Select a circular, elliptical, square, or rounded-rectangle profile.
3. Set profile dimensions and orientation.
4. Sweep the profile along the path with controlled frame transport to prevent twisting.
5. Vary scale along the path only where needed.
6. Create end caps and joint interfaces.
7. Inspect the silhouette and transitions.

For a humanoid mechanical skeleton, use tubular sweeps for ribs/cables, rounded rectangular sweeps for structural limbs, custom lofts for pelvis/torso transitions, and separate joint housings with explicit pivots. Keep the visible skeleton mesh distinct from any animation rig.

## B. Rounded rectangular beams

Construct a rounded-rectangle 2D profile with controlled corner radius, then extrude or sweep it. Keep the corner radius smaller than half the narrow profile dimension. Use a separate bevel for edge highlights; do not use an oversized bevel that erases the intended section shape.

## C. Loft transitions

Use at least two ordered sections with matching orientation. Add intermediate sections when a transition must control bulge or taper. For circle-to-square transitions, introduce intermediate rounded-square sections to avoid abrupt pinching. Inspect for twisting, self-intersection, and uneven curvature.

## D. Mechanical joints

Build each joint as an assembly of independent parts: housing, axle, bearing/ring, cap, fasteners, and optional flexible boot. Define the pivot origin and axis explicitly. Geometry should have clearance appropriate to the scale and target (visual assembly versus 3D printing). Do not Boolean-union moving parts that must remain separate.

## E. Hard-surface edge treatment

Use controlled bevels on exposed edges. Preserve sharp edges where they define panel boundaries. Use support loops or crease/edge weights when subdivision is needed. Weighted normals can improve shading on planar faces but cannot fix bad geometry or faceted silhouettes.

## F. Surface detail distribution

Attach details to a surface using a local tangent frame. Define a region mask, minimum edge clearance, spacing, scale range, and deterministic seed. Check collisions with neighboring details and avoid placing fasteners across seams or thin walls.

## G. Quality tiers

Choose quality based on the asset's use:
- Preview: moderate tessellation, simple materials, fast iteration.
- Standard: smooth visible curves, controlled bevels, clean normals, optimized textures.
- Close-up/product: higher curvature sampling, carefully controlled topology, detailed PBR maps, decals, and more thorough inspection.
- Real-time: preserve silhouette while controlling triangles, draw calls, material count, and texture memory.

Do not optimize by blindly reducing polygon count. Protect silhouette-critical regions and use instances for repeated hardware.
