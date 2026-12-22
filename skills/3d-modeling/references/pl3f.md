# PL3F v1 · modeling reference for agents

A `.pl3f` file is UTF-8 source for Pilas 3D Forge. It describes geometry, operations on existing nodes, the view to inspect, and the assembly intent. The scene graph is still editable after compilation. Keep the source for parameter changes and the JSON project for the exact resulting state.

## Start with a small complete scene

```text
pilas 1
scene "Reading light" background #252831
let r = 90mm
let h = 30mm
material brass color #bf8650 metalness 0.85 roughness 0.34
box base size [34cm,$h,34cm] at [0,$h/2,0] bevel 6mm mat brass
sphere diffuser radius $r at [0,$h+$r,0] color #fff1db emissive #c48d65 segments 64
directional key at [3,4,2] target [0,0,0] intensity 2.5
camera hero at [.4,.33,.54] target [0,.1,0] fov 38
view hero

assembly light tolerance 1mm
require base grounded
require diffuser grounded
ground base
rests diffuser base gap 1mm
```

1. Begin every program with `pilas 1`. Separate statements by newline or semicolon. Write comments with `//` outside expressions. Use JSON double quotes for literal names and messages. The language is case-sensitive.
2. **New model**. The second statement `scene "Name" background #rrggbb` replaces the entire scene. Background is optional. Only use this when starting over intentionally. Without `scene` the program edits the current revision. Use `background #rrggbb` to change just the backdrop.
3. In MCP use `forge_start` for a new background job, then `forge_inspect`. Send `forge_dsl` the full source, current `revision` and `dryRun:true`. Check mode, IDs and view. Run the same call with `dryRun:false` once. Inspect the result with `forge_capture` and `forge_verify`. Call `forge_deliver` with the new revision. The preview uses the current camera unless you specify a different `view`. Repair blockers and repeat. Return the model, preview and report using the host's file tools. These calls run without opening the editor.
4. A dry run checks parsing, expressions and the resulting document. Rendering, asset loading, geometric contacts and GLB checks happen separately. A commit is one undo step. After a conflict inspect the new revision before retrying. Errors such as `L7:14` point to a source line and column, starting at 1.
5. When proposing edits through the optional GPT API adapter, return a summary and the plain program in `source`. Omit Markdown fences from the field. The editor validates proposals before the user applies them.

## Coordinates, expressions and scoped repetition

- +Y up, +Z front. Geometry and XYZ position use meters. Append `mm`, `cm` or `m` to literals or parenthesized expressions. Rotation is XYZ Euler in degrees. Use `deg` or `rad` to convert. Unit suffixes multiply plain numbers.
- Use `let span = 120cm + 2 * 8mm` and refer to `$span`. Use `read depth seat depth` to bind a scalar from an earlier node. Valid sources are numeric geometry, material, camera or light properties and `at.x`, `rotate.y`, `scale.z` or their other axes. Reads use local coordinates. They capture a value once.
- Use `+ - * / % ^`, parentheses, `pi tau`, `abs sqrt min max clamp sin cos tan atan2 floor ceil round`. Trigonometry uses degrees and `atan2(y,x)` returns degrees. Separate fields with spaces. A scalar field expression with spaces needs parentheses. Vectors and nested arrays use brackets and commas.
- `assert $span >= 50cm "Insufficient span"` stops compilation on a failed comparison. Operators are `< <= > >= == !=`. For float equality prefer `assert abs($x-$y) <= 0.1mm`.
- `repeat i 4 { ... }` runs with `$i` from 0 through 3. Use `post_$i` in identifiers to name distinct parts. Nested blocks inherit variables and materials. Local definitions end at the closing brace. Use unique variable names in scope. Quoted names are literal.
- `if $count > 1 { ... }` runs a nonempty block only when the numeric comparison succeeds. Use the same operators as `assert`. Write a second `if` with the complementary condition for an alternative.

```text
pilas 1
scene "Round stand"
group frame at [0,0,0] {
  repeat i 4 {
    let a = 45 + 90 * $i
    cylinder leg_$i radius 16mm radiusTop 16mm height 42cm at [.2*cos($a),.21,.2*sin($a)]
    require leg_$i role support_leg grounded
    ground leg_$i tolerance 1mm
    supports leg_$i top_plate gap 1mm
  }
  cylinder top_plate radius 26cm radiusTop 26cm height 4cm at [0,.44,0]
}
require top_plate grounded
view perspective
```

## Parameters and reusable parts

- Declare up to 32 top-level inputs such as `param height = 30cm range 20cm 50cm`. The inclusive range is optional. Use `$height` in expressions and parenthesize defaults or bounds containing spaces. Names start with a letter or underscore and contain up to 64 ASCII letters, digits or underscores. Avoid `constructor`, `prototype` and `__proto__`.
- Send `"parameters":{"height":0.42}` alongside `source` in MCP `forge_dsl` or a CLI JSON job. Use finite numbers in meters or degrees. Unknown names and out-of-range values fail. Dry-run first, inspect the returned `parameters` and `measurements`, then commit with the same overrides. Saved standalone source includes the resolved defaults.
- Define `part foot h { ... }` at top level before use. It captures variables and materials in scope at definition. `place foot as front with [12cm] at [0,0,1]` creates a group called `front` and expands the part with `$h` bound to 0.12. Omit `with` for zero arguments. Each placement takes group fields after its positional arguments.
- Inside that placement, `@` names the instance group and `@-leg` or `@_leg` expand to `front-leg` or `front_leg`. Use those IDs consistently in geometry, edits and QA. Unprefixed IDs remain global. Limits are 64 part definitions, 16 numeric arguments per part and eight nested placements. Recursive calls fail.

## Nodes and geometry

Write `kind id key value key value`. Fields are optional where the editor has defaults. IDs use 1–64 ASCII letters, digits, underscores and hyphens, beginning with a letter or digit. IDs remain stable when names change. Use `name "Display name"`, `at [x,y,z]`, `rotate [x,y,z]`, `scale [x,y,z]`, `in groupId` and `visible false`. Scale must be positive. A group origin is its pivot. `group id { ... }` sets the default parent inside. `in root` clears a parent. Reparenting preserves local numbers, so world coordinates may change.

| Kind | Fields and conventions |
| --- | --- |
| `box` | `size [width,height,depth]` or individual dimensions, `bevel` strictly less than half the shortest dimension |
| `plane` | `size [width,height]` in XY, rotate by `[-90,0,0]` for a floor |
| `sphere` | `radius` |
| `cylinder` | `radius` at bottom, `radiusTop` at top, `height` along Y. Set both radii for a straight shaft |
| `cone`, `capsule` | `radius height`. Capsule height includes both caps and must exceed the diameter |
| `torus` | `radius tube` in XY. Tube radius must be smaller than ring radius |
| `lathe` | `profile [[radius,y],...]` around Y. Trace from bottom to top, end both sides at radius zero for a closed solid |
| `extrude` | `profile [[x,y],...] depth 2cm bevel 2mm` along Z, centered at Z=0. Use a simple polygon without a repeated endpoint |
| `tube` | `path [[x,y,z],...] radius 5mm` along a Catmull–Rom curve with open ends |
| `loft` | `loft body segments 32 caps true mat paint { ... }` joins elliptical rings into an indexed mesh with UVs |
| `mesh` | `vertices [[x,y,z],...] faces [[i,j,k],...] uv [[u,v],...]` or a mesh block, UVs optional |
| `boolean` | `operation subtract left stock right tool`. Also `union` and `intersect`. Use two distinct closed primitives in the same local frame. Local transforms are baked into the result. Hide both inputs explicitly |
| `model` | `asset id` resolves a registered GLB in the current project. File paths and URLs cannot load resources |

Curved kinds accept `segments` from 3 to 128, capped at 64 for Boolean inputs. Profiles and paths have at most 64 points. Use `material paint color #387fb0 metalness .2 roughness .4` then `mat paint` on a mesh. Inline fields override the template. Materials are copied at application time. Additional fields include `emissive #rrggbb`, `opacity 0.9`, `repeat 3` and `texture oak`. Built-ins are `oak brushed marble check weave bone`. Use a registered image ID or `texture none` to remove a map.

### Loft sections

Write at least two `ring y [rx,rz]` statements in strictly increasing Y order at float32 precision. Use positive X and Z radii. Optional `center [x,z]` offsets each ring and `twist 30deg` sets its absolute angle about +Y, turning +X toward −Z. Both default to zero. Use intermediate rings for large twists and inspect the silhouette and seams.

Place optional `segments` (3–128, default 32) then `caps` (default true) before transforms and material. Use `caps false` for an open surface. A loft with R rings and S segments uses `(R+2)*(S+1)` vertices and `2*S*R` triangles when capped, or `R*(S+1)` vertices and `2*S*(R-1)` triangles when open. Mesh limits apply. Both loft and mesh blocks allow `let`, `repeat` and `if`.

## Indexed modeling and editing

```text
pilas 1
scene "Panel"
mesh panel color #8ab1c5 {
  v [0,0,0] uv [0,0]
  v [1,0,0] uv [1,0]
  v [1,1,0] uv [1,1]
  v [0,1,0] uv [0,1]
  quad [0,1,2,3]
}
vertex panel 2 by [0,0,25mm]
texcoord panel 3 [0,.95]
select panel
```

Vertices start at index 0. `f [0,1,2]` creates one triangle in counterclockwise order. `quad [a,b,c,d]` creates `[a,b,c]` and `[a,c,d]`. Supply UVs on every vertex or omit them for planar fallback. Duplicate a shared position where UVs must differ. Mesh blocks also support `let` and `repeat`. Each mesh allows up to 4096 vertices and 8192 triangles.

To edit a single element, use `vertex id index [x,y,z]`, `face id index [a,b,c]`, `texcoord id index [u,v]`, `profilepoint id index [a,b]` or `pathpoint id index [x,y,z]`. Insert `by` before the vector for relative changes except on faces. Use `set` for whole arrays.

```text
pilas 1
read h base height
set base color #c67937 roughness 0.28
move diffuser by [0,5mm,0]
copy diffuser as spare by [.25,0,0]
hide spare
select base
```

A patch uses `set id` and the same fields as creation, including absolute transforms. `move id by [x,y,z]` adds in parent coordinates. `show id` restores visibility. `copy id as newId` duplicates a subtree, with zero offset unless `by` is supplied. `remove id` deletes a subtree. `select none` clears selection. Avoid destructive edits until the target IDs and dependencies are known.

## World measurements and alignment

- `measure h post max.y` binds `$h` to a world-space bounding value at that statement. Combine `min`, `max`, `center` or `size` with `.x`, `.y` or `.z`. Remeasure after edits. Results expose the first 64 measurements.
- `snap post bottom to slab top offset [0,2mm,0] axes y` translates the first component. Each anchor is `center` or a bounding face center named `left right bottom top back front` along −X, +X, −Y, +Y, −Z, +Z. Offset defaults to zero. Axes default to `xyz` and can be any subset without duplicates. Both use world coordinates even under rotated or scaled parents.
- Queries use transformed vertices and visible descendants. Hidden targets, empty groups, Boolean results, imported models, lights and cameras are unsupported. Snap between independent nodes. A group and its descendants cannot snap to each other. Each compilation allows up to 1,024 spatial queries within a shared budget of 2 million work units. Reuse measurements of unchanged parts.

## Lighting and views

Cameras and lights sit at root. Use `at` and `target` in world coordinates. `camera hero at [1,2,3] target [0,.5,0] fov 38` creates a perspective camera. `view hero` requests its framing while preserving the stored camera pose. Built-in views are `perspective front back side top bottom`. Avoid those names for camera IDs.

Light kinds are `ambient point directional spot` with `color` and `intensity`. Directional and spot use `target`. Point and spot support `distance` where 0 is unlimited. Spot also supports `angle` in degrees. At most eight lights are allowed.

## Assembly intent

Declare expected parts separately so a missing one can still fail QA. Use `assembly chair tolerance 1mm` to specify an asset type and default tolerance. Each participant needs `require id`. Optional fields follow in order, e.g. `require leg_0 role support_leg grounded`. A grounded component must connect through verified relationships to a declared floor contact. The chair profile uses roles `seat` and `support_leg` to screen the support polygon.

| Statement | Intent |
| --- | --- |
| `ground foot y 0 tolerance 1mm` | Lowest point touches the ground plane |
| `attach a b gap 2mm` | Maximum surface distance |
| `rests top base gap 1mm` | First part rests on second |
| `supports base top gap 1mm` | First part supports second |
| `clearance door frame min 4mm` | Minimum separation |
| `within rail leg faces x+,x- tolerance 1mm` | Constrain specified world bounding faces. Omit faces for all six. Use comma-separated signs without spaces |

Append `warning` to a relation to report a nonblocking finding. A snapped bounding face can still leave a gap between curved surfaces. Verify contacts with `rests` or `attach`, declare required clearance, and inspect multiple views. Keep the intended tolerances through repairs. Check the exported GLB again and report missing coverage. Stability under load and clinical accuracy require independent review.

## Budgets and recovery

When delivery returns a `source` path, include that editable `.pl3f` alongside the GLB. The renderer recompiles the combined program on an empty scene and compares it to the delivered project before writing it. A null path means there is no verified standalone program. Keep the packed project and any dependent patches. A preview override changes only the PNG.

Maximum 262144 source characters, 12 nested blocks, 1–1024 iterations per loop, 16384 expanded statements and a separate expansion budget. Expressions allow 1024 characters, 256 tokens and 32 nested operations. Projects allow 1024 nodes, four Booleans, an estimated 1.5 million procedural triangles and a 4 MiB JSON budget. Assembly specs support 512 components and 512 relationships. Split long jobs into coherent revisions. Never repeat a committed program on a newer revision without checking current IDs.

Use [the protocol guide](studio-protocol.md) for host-specific delivery. [lamp.pl3f](../../../examples/lamp.pl3f) builds a custom shade from indexed geometry. [pavilion.pl3f](../../../examples/pavilion.pl3f) uses repeated architecture, lights, furniture and independent QA rules.

## Example · adjustable display stand

See [chair.pl3f](../../../examples/chair.pl3f) for reusable legs and an optional cushion, and [twist.pl3f](../../../examples/twist.pl3f) for a twisted ceramic body with brass inlays. This smaller example accepts `"parameters":{"height":0.18}`.

```text
pilas 1
scene "Display stand"
param height = 14cm range 8cm 22cm
assembly stand tolerance 1mm
box base size [24cm,2cm,20cm] at [0,1cm,0] bevel 3mm texture oak
require base grounded
ground base
part spindle h {
  loft @-body segments 32 color #bd844e metalness .75 {
    ring 0 [32mm,22mm]
    ring $h [18mm,15mm] twist 20deg
  }
  snap @-body bottom to base top
  require @-body grounded
  rests @-body base
}
place spindle as post with [$height-2cm]
measure total post max.y
assert abs($total-$height) < 0.01mm
view perspective
```
