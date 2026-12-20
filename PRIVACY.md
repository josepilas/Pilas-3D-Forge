# Privacy Policy — Pilas 3D Forge

**Last updated:** 20 December 2026

Pilas 3D Forge is an open-source, frontend-only project created by **José Pilas**. The project does not operate its own application backend, API server, user-account system, database, file-storage service, analytics service, or telemetry collector.

This policy explains the data flows associated with the project itself. It does not replace the privacy policies of ChatGPT/OpenAI, GitHub, or third-party services used to load browser libraries.

## 1. Information handled by the project

### ChatGPT conversation

When you use Pilas 3D Forge through ChatGPT, your prompts, conversation content, and any files or images you provide are handled by the ChatGPT platform. OpenAI processes that information under its own terms and privacy policies. The project author does not operate the ChatGPT infrastructure and does not receive a separate copy of your conversations through a Pilas server.

### Browser-based QA Console

The experimental QA Console is a static browser frontend.

- A GLB selected through the file picker is read by the browser for local inspection.
- The GLB bytes are not uploaded to a Pilas 3D Forge server because the project has no such server.
- The console may request JavaScript modules from public content-delivery networks (CDNs) to load Three.js, three-mesh-bvh, and the Khronos glTF Validator. Those providers receive ordinary network-request metadata such as IP address, browser headers, and requested resource URLs under their own policies.
- A locally selected model and its inspection data remain in the browser session unless you explicitly export or share the resulting report yourself.

The static console may be hosted by a third-party static hosting provider. That provider may receive ordinary web request logs under its own privacy policy. Hosting does not create a Pilas application backend.

### GitHub

If you visit this repository, open an issue, or interact with project content on GitHub, GitHub processes information according to its own privacy statement and terms. Public issue content is visible to others. Do not post private files, passwords, API keys, personal data, or confidential information in public issues.

## 2. Collection, storage, and sharing by the project

Pilas 3D Forge does not independently collect, store, sell, rent, or share user prompts, GLB files, textures, reports, or account data because it does not operate a backend or user database.

The project does not include its own analytics or advertising tracker. This statement does not cover processing performed by ChatGPT/OpenAI, GitHub, a selected static host, or a CDN.

## 3. Retention and deletion

The project has no independent user-data store from which to retrieve or delete user records. Browser-console data remains subject to the browser session and any files you choose to save. Data held by ChatGPT, GitHub, a hosting provider, or a CDN is governed by that provider's retention and deletion controls and policies.

## 4. Children

Pilas 3D Forge is a general-purpose 3D modeling workflow and is not designed or marketed specifically for children under 13. Users must follow the applicable age requirements and terms of the ChatGPT platform and other services they use.

## 5. Security

Because the project has no backend, it does not maintain a separate server-side repository of user models. You should still treat downloaded files and third-party browser code carefully, use trusted versions, and avoid loading confidential models into services you do not trust.

## 6. Changes to this policy

Changes will be published in this repository with an updated date.

## 7. Contact

For project questions or privacy-policy corrections, use the public [GitHub Issues page](https://github.com/josepilas/Pilas-3D-Forge/issues). Do not include private or sensitive information in a public issue.

## 8. Third-party policies

- [OpenAI Privacy Policy](https://openai.com/policies/privacy-policy/)
- [GitHub Privacy Statement](https://docs.github.com/en/site-policy/privacy-policies/github-privacy-statement)
- [GitHub Terms of Service](https://docs.github.com/en/site-policy/github-terms/github-terms-of-service)
