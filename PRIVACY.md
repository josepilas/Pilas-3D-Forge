# Privacy Policy — Pilas 3D Forge

Updated 21 December 2026

Pilas 3D Forge is an open-source 3D modeling project by **José Pilas**. The maintainer does not operate a central model store, user-account service, analytics system or advertising tracker. Data flows depend on which features you enable and which providers you use.

## Browser editor and project storage

The editor reads selected GLB files, images and project JSON on your device. It loads the bundled anatomical model from the same site when needed. A local or static web server receives ordinary requests for the application and its resources. Opening a file in Studio does not send that file to the project maintainer.

Studio autosaves one current project per browser origin in IndexedDB, including referenced imported files. This data can outlast the tab and may be available to other people using the same browser profile. Undo history is kept in memory. Downloaded projects can contain embedded models and images. GLB files, previews and reports can expose names, object IDs, geometry, textures, measurements and other metadata.

To remove the autosave, close Studio and clear site data for the editor's origin in your browser. This can also remove other data stored by that origin. Delete exported files, backups and clipboard contents separately. Save any projects you need before clearing site data.

## Optional data sharing and automation

| Workflow | Data handled |
| --- | --- |
| Manual chat | Preparing a prompt builds a local scene description and viewport image. Copying uses the system clipboard. Your chat provider receives content that you paste or attach according to its own policies. |
| Live MCP | Pairing authorizes a local client to read and edit the scene, capture rendered views and run checks. The local bridge receives the scene during inspection and can return all or part of it to the client. Its provider may process tool calls, scene data, rendered images and results. Use **Desconectar** or close the editor to revoke live access. |
| Headless CLI or MCP | An isolated browser processes structured jobs using the built application. The runner writes previews, editable projects, reports, eligible GLB files and applicable credits to a local directory. The invoking client can receive output paths, measurements and findings. Delete saved jobs and delivery folders when no longer needed. |
| Optional GPT server | With `npm run studio:gpt`, choosing **Enviar à OpenAI** sends the prompt, scene and command context, QA information and a rendered view through a local Node.js server to the OpenAI API. The scene may include hidden component names or custom vertex data. The image may reveal confidential models or textures. Reviewing or discarding a returned proposal takes place after the request has been sent. |

The [optional GPT server](assistant/README.md) reads its API key from the server environment and sends requests with `store: false`. It keeps no request history of its own. Provider retention policies, including abuse monitoring, can still apply. See [OpenAI API data controls](https://developers.openai.com/api/docs/guides/your-data) and the [OpenAI Privacy Policy](https://openai.com/policies/privacy-policy/). A connected client or chat service may keep its own records. Manage those with the relevant provider.

## Hosting, dependencies and public issues

- The separate [browser QA Console](assets/qa-console/README.md) inspects selected GLBs locally and loads third-party JavaScript libraries from public CDNs. CDNs and static hosts can receive IP addresses, requested URLs and browser headers. External code runs in the browser, so use trusted providers and avoid opening sensitive files on untrusted sites.
- Installing dependencies and downloading a browser may contact package registries, browser distributors or mirrors.
- GitHub processes repository visits, issues and contributions under its [Privacy Statement](https://docs.github.com/en/site-policy/privacy-policies/github-privacy-statement) and [Terms of Service](https://docs.github.com/en/site-policy/github-terms/github-terms-of-service). Issues and attachments can be public. Remove private files, credentials, API keys, pairing codes, personal information and confidential scene details.

## Security and eligibility

Use trusted clients and local software. Keep the optional servers on the loopback interface. Keep pairing codes private and API keys out of browser code, prompts, project files and version control. Pairing gives a client live editing capabilities. Disconnect when finished and stop local servers when they are no longer in use.

The project is a general-purpose modeling tool. It is not directed to children under 13. Follow the age and eligibility requirements of any connected service.

## Changes and contact

Updates will be posted here with a revised date. For privacy-policy corrections or general questions, use [GitHub Issues](https://github.com/josepilas/Pilas-3D-Forge/issues) with a sanitized description.
