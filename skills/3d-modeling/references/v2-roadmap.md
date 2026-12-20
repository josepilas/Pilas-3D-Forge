# Pilas 3D Forge V2

## Browser-first QA Console (prototype 0.1)

Added a static browser QA prototype under `assets/qa-console/`. It uses Three.js for GLB viewing, the Khronos `gltf-validator` browser package for format validation, and `three-mesh-bvh` for declared component distance/intersection checks. It supports an optional Asset Specification, summary metrics, JSON report export, and screenshot export. The Khronos Asset Auditor is linked as a separate browser tool with a starter furniture profile.

This is intentionally a no-backend/static approach: no user-managed server, Python installation, Blender, or GPU worker. It still requires an HTTPS static origin to load ES modules and public CDN dependencies. The current skills-only ChatGPT plugin does not embed the HTML automatically; a supported App frontend host would be needed for in-conversation UI integration. See `references/browser-qa-console.md`.
