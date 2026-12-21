import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { inspectAssembly, type Report } from './qa'
import { assemblySchema } from './spec'
import { validateGlb } from './assets'
import { chair } from './chair'
import { Engine } from './core'
import { $, action, click, dialog, download, esc, modal, toast } from './ui'

// Reopen the exact bytes being downloaded and rerun assembly checks on them.
export async function inspectExport(bytes: ArrayBuffer, project: Engine['project']) {
  const issues = await validateGlb(bytes)
  if (issues.numErrors)
    throw Error('O GLB falhou na validação. ' + issues.messages.find((m) => m.severity === 0)?.message)
  const { scene } = await new GLTFLoader().parseAsync(bytes, '')
  const report = inspectAssembly(scene, project.spec)
  report.checks.unshift({
    id: 'Khronos',
    components: [],
    status: issues.numWarnings ? 'WARNING' : 'PASS',
    evidence: '0 erros e ' + issues.numWarnings + ' avisos na validação glTF.',
  })
  if (issues.numWarnings && report.overall_status === 'PASS') report.overall_status = 'WARNING'
  return report
}

export function showReport(
  e: Engine,
  report: Report,
  select: (id: string) => void,
  changed: () => void,
  glb?: ArrayBuffer,
) {
  const rev = e.revision,
    project = e.project
  const label = {
    FAIL: 'Falha',
    PASS: 'Aprovado',
    WARNING: 'Alerta',
    INCOMPLETE: 'Incompleto',
    NOT_TESTED: 'Não testado',
  }
  const items = report.checks.filter((c) => c.status !== 'PASS')
  const errors = items
    .map((c) => {
      const choices = c.components
        .map((id) =>
          project.nodes.some((n) => n.id === id)
            ? '<button data-select="' + esc(id) + '">' + esc(id) + '</button>'
            : '<code>' + esc(id) + '</code>',
        )
        .join(' ')
      return (
        '<li class="' +
        c.status +
        '"><b>' +
        label[c.status] +
        '</b> ' +
        choices +
        '<br>' +
        esc(c.evidence) +
        '</li>'
      )
    })
    .join('')
  modal(
    glb ? 'Verificação do GLB exportado' : 'Verificação de montagem',
    '<p><strong class="' +
      report.overall_status +
      '">' +
      label[report.overall_status] +
      '</strong> · ' +
      (report.checks.length - items.length) +
      ' de ' +
      report.checks.length +
      ' verificações passaram · r' +
      rev +
      '</p>' +
      (errors
        ? '<ul class="issues">' + errors + '</ul>'
        : '<p>As verificações declaradas não encontraram problemas.</p>') +
      '<p>' +
      report.limitations.map(esc).join(' ') +
      '</p>',
    action('report', 'Baixar relatório JSON') +
      (glb
        ? action('exportChecked', 'Baixar GLB mesmo assim', true)
        : action('spec', 'Editar critérios de montagem') +
          action('askFix', 'Preparar pedido de correção', true)),
  )
  dialog.querySelectorAll<HTMLButtonElement>('[data-select]').forEach(
    (b) =>
      (b.onclick = () => {
        dialog.close()
        if (e.revision === rev) select(b.dataset.select!)
        else toast('A cena mudou. Execute Verificar de novo.')
      }),
  )
  click('report', () =>
    download(
      'verificacao.json',
      new Blob(
        [
          JSON.stringify(
            { name: project.name, revision: rev, source: glb ? 'GLB' : 'editor', ...report },
            null,
            2,
          ),
        ],
        { type: 'application/json' },
      ),
    ),
  )
  if (glb) {
    click('exportChecked', () => {
      download('pilas.glb', new Blob([glb], { type: 'model/gltf-binary' }))
      dialog.close()
    })
    return
  }
  $<HTMLButtonElement>('askFix').disabled = !items.some((c) => c.status === 'WARNING' || c.status === 'FAIL')
  click('askFix', () => {
    dialog.close()
    const input = $<HTMLInputElement>('ask')
    input.value = 'Corrija os problemas de montagem medidos, preservando os encaixes e as peças corretas.'
    input.focus()
  })
  click('spec', () => {
    modal(
      'Critérios de montagem',
      '<p>Defina as peças esperadas e as relações em metros. Use IDs estáveis. O exemplo requer os IDs da cena de cadeira. Deixe vazio para remover os critérios.</p><textarea id="criteria" spellcheck="false" rows="14"></textarea>',
      action('sample', 'Carregar exemplo da cadeira') + action('commitSpec', 'Salvar e verificar', true),
    )
    const area = $<HTMLTextAreaElement>('criteria')
    area.value = project.spec ? JSON.stringify(project.spec, null, 2) : ''
    click('sample', () => {
      area.value = JSON.stringify(chair().spec, null, 2)
    })
    click('commitSpec', () => {
      if (rev !== e.revision) throw Error('Revise a versão mais recente da cena.')
      const spec = area.value.trim() ? assemblySchema.parse(JSON.parse(area.value)) : undefined
      e.replace({ ...project, spec })
      changed()
      dialog.close()
      $('qa').click()
    })
  })
}
