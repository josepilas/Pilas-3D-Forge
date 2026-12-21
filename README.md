# Pilas 3D Forge

![Pilas 3D Forge logo](./assets/logo.svg)

**Conversational 3D modeling for ChatGPT.**

Pilas 3D Forge is a conversation-driven workflow for planning, constructing, texturing, inspecting, and preparing 3D assets. Describe the object in natural language; the GPT interprets the request, plans components, selects geometric strategies, works with materials, and prepares GLB delivery when the required execution capabilities are available.

**Maintainer:** João Fabio Ribeiro Ferreira Cardoso  
**Project credit:** José Pilas  
**License:** Mozilla Public License 2.0 (MPL-2.0)

> The public ChatGPT directory listing is pending submission and review. The current development plugin may remain access-restricted until publication is approved.

## What you can ask for

- Detailed models built from separately named components.
- Furniture, mechanical objects, products, structures, characters, and organic forms.
- Procedural geometry planning using profiles, curves, extrusions, sweeps, lofts, revolutions, and Boolean operations where supported.
- PBR materials and image-based texturing.
- Textures created with ChatGPT's image generation tools and coordinated by the GPT.
- GLB asset export when file-generation tools are available.
- Inspection of meshes, components, proportions, materials, and assembly relationships.

## How to use it

1. Open Pilas 3D Forge in ChatGPT when the plugin is available to your account.
2. Describe the asset and its intended use.
3. Provide dimensions, materials, and visual references when they matter.
4. Request separately named components when you need an editable assembly.
5. Request a GLB export and a report that distinguishes completed checks from checks that were not run.

## Quality assurance

The project follows a specification-driven approach: required components, assembly relationships, geometric inspection, material checks, and validation of the final GLB. A disconnected or separated mesh is not automatically an error; checks must account for intentional joints, clearances, fasteners, and open surfaces.

The repository includes an **experimental browser QA console** in `assets/qa-console/`. It uses Three.js, `three-mesh-bvh`, and the Khronos glTF Validator to inspect a user-selected GLB locally in the browser. It is a separate static utility, not an interactive ChatGPT frontend, and it does not automatically repair geometry. Its checks are technical screening, not engineering certification.

## Architecture and privacy

Pilas 3D Forge is a skills-only, frontend-oriented project. It does not operate a proprietary application backend, API server, user-account system, database, file-storage service, analytics service, or telemetry collector. The QA console reads selected GLB files in the browser and loads third-party JavaScript libraries from public CDNs; it does not upload model bytes to a Pilas server.

ChatGPT/OpenAI, GitHub, static hosting providers, and CDNs process data under their own policies. See the [Privacy Policy](PRIVACY.md) for details.

## Project status and limitations

The project is under active development. The package provides agent workflows and a standalone QA prototype; it does not itself deploy a generative CAD engine, a GPU inference service, a hosted modeling backend, or an embedded ChatGPT app frontend. Actual generation and export depend on the tools available in the current ChatGPT environment. A check that was not executed must be reported as `NOT_TESTED`, never as `PASS`.

## License and third-party components

Project source is distributed under the **Mozilla Public License 2.0 (MPL-2.0)**; see [`LICENSE`](LICENSE). Third-party libraries, textures, assets, and model weights retain their own licenses and notices. Review their terms before redistribution or use.

## Support and policies

- [Support](SUPPORT.md) — report reproducible issues and request help.
- [Privacy Policy](PRIVACY.md) — data flows and frontend-only architecture.
- [Terms of Use](TERMS.md) — project terms and limitations.
- [Source license](LICENSE) — Mozilla Public License 2.0.

The project is intended for worldwide availability, subject to ChatGPT platform eligibility, local law, and directory availability.
