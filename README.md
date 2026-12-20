<div align="center">
  <img src="assets/logo.png" alt="Pilas 3D Forge logo" width="180" />
  <h1>Pilas 3D Forge</h1>
  <p><strong>Modelagem 3D conversacional com o GPT.</strong></p>
  <p><a href="https://chatgpt.com/plugins/plugins_6b285f42540481919de9a21cf6c2bbd7">Abrir no ChatGPT</a> · <a href="LICENSE">MPL-2.0</a></p>
  <p>Projeto criado e mantido por <strong>José Pilas</strong>.</p>
</div>

---

## Português

O **Pilas 3D Forge** é um fluxo de trabalho de modelagem 3D conduzido por conversa. Descreva o objeto; o GPT interpreta o pedido, planeja componentes, seleciona estratégias geométricas, trabalha materiais e prepara a entrega em GLB quando as ferramentas de execução necessárias estiverem disponíveis.

### O que você pode pedir

- Modelos 3D compostos por peças independentes e organizadas.
- Objetos mecânicos, móveis, produtos, estruturas, personagens e formas orgânicas.
- Geometria procedural com perfis, curvas, extrusões, Sweep, Loft, revolução e booleanas, conforme os recursos disponíveis.
- Materiais PBR e aplicação de imagens como texturas.
- Texturas criadas pelo gerador de imagens do ChatGPT e coordenadas pelo próprio GPT.
- Exportação de ativos em GLB.
- Inspeção de malhas, componentes, proporções, materiais e relações de montagem.

### Como usar

1. Acesse [Pilas 3D Forge no ChatGPT](https://chatgpt.com/plugins/plugins_6b285f42540481919de9a21cf6c2bbd7). O acesso depende das permissões configuradas para o plugin.
2. Descreva o objeto em linguagem natural.
3. Informe dimensões, materiais ou referências visuais quando forem importantes.
4. Peça componentes separados quando quiser editar partes individualmente.
5. Solicite a exportação GLB e um relatório de verificações.

### Qualidade e verificação

O projeto adota uma abordagem baseada em especificação: componentes obrigatórios, relações de montagem, inspeção geométrica, conferência de materiais e validação do GLB final.

O repositório inclui um **protótipo experimental de QA no navegador** em `assets/qa-console/`. Ele usa Three.js, `three-mesh-bvh` e o Khronos glTF Validator para inspeção local de GLB. É um utilitário estático separado: não está automaticamente embutido na interface do ChatGPT e não realiza reparação geométrica automática.

### Estado do projeto

O projeto está em desenvolvimento. Recursos que dependem de serviços de inferência neural, execução CAD nativa ou integração hospedada só devem ser considerados disponíveis quando estiverem efetivamente conectados e testados. Uma verificação não executada deve ser apresentada como não testada, nunca como aprovada.

### Licença e créditos

O código-fonte deste projeto é disponibilizado sob a **Mozilla Public License 2.0 (MPL-2.0)**. Consulte `LICENSE`. Bibliotecas e modelos de terceiros mantêm suas próprias licenças e avisos.

**Crédito do projeto: José Pilas.**

---

## English

**Pilas 3D Forge** is a conversational 3D modeling workflow for ChatGPT. Describe an asset in natural language; the GPT interprets the request, plans components, selects geometric strategies, works with materials, and prepares GLB delivery when the required execution capabilities are available.

Open [Pilas 3D Forge in ChatGPT](https://chatgpt.com/plugins/plugins_6b285f42540481919de9a21cf6c2bbd7) (access depends on the plugin's ChatGPT permissions). The repository includes the agent workflow, an experimental browser QA console, and project documentation. The console is not automatically embedded in ChatGPT and is not a hosted geometry backend.

Project source is licensed under **MPL-2.0**. Third-party libraries and model weights retain their own licenses. Project credit: **José Pilas**.


## Support and policies

- [Support](SUPPORT.md) — report issues and request help.
- [Privacy Policy](PRIVACY.md) — data flows and frontend-only architecture.
- [Terms of Use](TERMS.md) — project terms and limitations.
- [Source license](LICENSE) — Mozilla Public License 2.0.

The project has no proprietary backend, account system, database, or paid functionality. ChatGPT/OpenAI, GitHub, static hosting providers, and CDNs process data under their own policies; see the Privacy Policy for details.
