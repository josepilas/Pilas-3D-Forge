# Human skeleton · asset credits and license

[`skeleton.glb`](skeleton.glb) is a Pilas 3D Forge adaptation of [Écorché by Charleeh](https://github.com/Charleeh/ecorche/tree/320805e06aee51e2e6f6b22533eb2a59d43f2d4d). The source model and this adapted asset are licensed under [Creative Commons Attribution-ShareAlike 4.0 International](https://creativecommons.org/licenses/by-sa/4.0/). See the [full license](CC-BY-SA-4.0.txt) and [upstream credits and modifications](https://github.com/Charleeh/ecorche/blob/320805e06aee51e2e6f6b22533eb2a59d43f2d4d/ATTRIBUTION.md).

## Attribution

- [BodyParts3D](https://dbarchive.biosciencedbc.jp/en/bodyparts3d/), © The Database Center for Life Science licensed under CC Attribution 4.0 International. [Source notice](https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html) and [license](https://creativecommons.org/licenses/by/4.0/).
- [Z-Anatomy](https://www.z-anatomy.com/) by Gauthier Kervyn, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Écorché also credits [BodyExplorer](https://github.com/JohanBellander/BodyExplorer) for its Z-Anatomy export. All structures retained here carry BodyParts3D source tags.

When sharing the model or exported scenes containing its meshes, keep the attribution and license links, identify your changes and distribute adapted meshes under CC BY-SA 4.0. Each mesh carries a credit in its glTF extras. The asset license is separate from the editor source license.

## Changes and limitations

The source is [`model/ecorche.glb`](https://github.com/Charleeh/ecorche/blob/320805e06aee51e2e6f6b22533eb2a59d43f2d4d/model/ecorche.glb), SHA-256 `9744d3dffced835961104447d23a781ad469588289ce322d84d000e0d498326c`. Écorché adapted the original datasets with coordinate conversion, simplification, welding, recomputed normals, tissue colors and baked ambient occlusion.

Pilas 3D Forge selected the skeletal layer's 198 bone meshes, 28 teeth and 36 costal cartilage and intervertebral disc meshes. It omitted muscles, eyes, ears and nasal cartilage. The 262 retained components contain 246,960 triangles. Counts describe this dataset's meshes and grouping conventions. Some structures are absent, and some bones are represented by multiple components.

The conversion expanded quantized positions and normalized normals to floating point, retained indexed topology, vertex colors and FMA identifiers, added planar UVs, centered each part on its bounds, and translated the assembly to ground level. Units are meters, Y points up, and the figure faces +Z. Studio adds approximate rigid joint pivots, surface materials, lights and a camera when opening the preset.

This asset is supplied without warranty for visualization and modeling. It has no clinical validation or joint constraints. Do not use it for diagnosis or treatment.
