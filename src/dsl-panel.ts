import type { Engine } from './core'
import lamp from '../examples/lamp.pl3f?raw'
import pavilion from '../examples/pavilion.pl3f?raw'
import chair from '../examples/chair.pl3f?raw'
import twist from '../examples/twist.pl3f?raw'
import type { DslResult } from './dsl'
import { bindParameters } from './dsl-parameters'
import { submitProgram } from './dsl-source'
import { $, action, choose, click, dialog, download, esc, icon, modal, toast } from './ui'

const example = `pilas 1
scene "Orbe de cobre" background #242932

param raio = 90mm range 25mm 125mm
material cobre color #c57948 metalness 0.86 roughness 0.24
material pedra color #3d485b roughness 0.58
box base size [0.34,0.04,0.34] bevel 9mm at [0,0.02,0] mat pedra
sphere orbe radius $raio mat cobre
snap orbe bottom to base top
measure altura orbe max.y

directional luz at [3,5,4] target [0,0,0] intensity 2
camera detalhe at [0.4,0.33,0.54] target [0,0.1,0] fov 38
view detalhe

// Verificar encaixe e apoio
require base
require orbe
ground base tolerance 1mm
rests orbe base gap 1mm`

const maxLength = 262144
const lineHeight = 21

// A plain textarea owns input, undo and selection. The colored layer underneath
// only renders escaped tokens and is skipped for exceptionally large scripts.
function highlight(source: string) {
  const token =
    /\/\/.*|"(?:[^"\\\n]|\\.)*"|#[\da-f]{6}\b|\$[\w-]+|-?\d+(?:\.\d+)?(?:mm|cm|m|deg)?|(?:^|;)[ \t]*[a-z]+/gim
  let result = '',
    start = 0
  for (const match of source.matchAll(token)) {
    const word = match[0]
    const style = word.startsWith('//')
      ? 'comment'
      : /^["#]/.test(word)
        ? 'string'
        : /^[-\d$]/.test(word)
          ? 'value'
          : 'command'
    result += esc(source.slice(start, match.index)) + '<span class="' + style + '">' + esc(word) + '</span>'
    start = match.index + word.length
  }
  return result + esc(source.slice(start))
}

export function setupDSL(engine: Engine, onApply: (result: DslResult) => void) {
  // Per-tab drafts survive closing the dialog, never leave the browser and
  // are independent of undoing a transaction on the scene.
  const drafts = new Map([
    ['orbe.pl3f', example],
    ['chair.pl3f', chair],
    ['twist.pl3f', twist],
    ['lamp.pl3f', lamp],
    ['pavilion.pl3f', pavilion],
  ])
  let active = 'orbe.pl3f'
  click('dsl', () => {
    const id = engine.selected
    if (id) {
      const file = 'editar-' + id + '.pl3f'
      if (!drafts.has(file))
        drafts.set(
          file,
          `pilas 1\n\n// Mover a seleção 1 cm no eixo X\nmove ${id} by [10mm,0,0]\nselect ${id}`,
        )
    }
    modal(
      'Editor PL3F · v1',
      `<div id="dsl-panel" role="group" aria-label="Editor de scripts PL3F">
         <div class="dsl-tools">
           <select id="dsl-draft" aria-label="Rascunho ou exemplo"></select>
           <div class="spacer"></div>
           <button id="dsl-open" title="Abrir arquivo .pl3f" aria-label="Abrir arquivo .pl3f">${icon('folder-open')}<span>Abrir</span></button>
           <button id="dsl-save" title="Salvar arquivo .pl3f (Ctrl S)" aria-label="Salvar arquivo .pl3f">${icon('download')}<span>Salvar .pl3f</span></button>
         </div>
         <div id="dsl-editor">
           <div id="dsl-lines" aria-hidden="true"></div>
           <div id="dsl-colors" aria-hidden="true"></div>
        <textarea id="dsl-input" aria-label="Código PL3F" aria-describedby="dsl-effect error"
             autofocus spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off" wrap="off"></textarea>
         </div>
         <div id="dsl-insights"></div>
         <div class="dsl-meta"><span id="dsl-effect"></span><span id="dsl-cursor" aria-hidden="true"></span></div>
         <div id="dsl-status" role="status"></div>
       </div>`,
      '<span class="dsl-tip">Ctrl + Enter para validar</span>' +
        action('dsl-check', 'Validar') +
        action('dsl-apply', 'Aplicar', true),
    )
    const editor = $<HTMLTextAreaElement>('dsl-input')
    const picker = $<HTMLSelectElement>('dsl-draft')
    const apply = $<HTMLButtonElement>('dsl-apply')
    const insights = $('dsl-insights')
    const save = $<HTMLButtonElement>('dsl-save')
    const check = $<HTMLButtonElement>('dsl-check')
    const colors = $('dsl-colors'),
      gutter = $('dsl-lines'),
      error = $('error')
    const status = $('dsl-status'),
      effect = $('dsl-effect'),
      caret = $('dsl-cursor')
    let revision = engine.revision
    let validated: DslResult | undefined
    let lines: string[] = []

    function scroll() {
      const first = Math.floor(editor.scrollTop / lineHeight)
      const count = Math.min(64, lines.length - first)
      gutter.textContent = Array.from({ length: count }, (_, i) => first + i + 1).join('\n')
      gutter.style.transform = `translateY(-${editor.scrollTop % lineHeight}px)`
      colors.scrollTop = editor.scrollTop
      colors.scrollLeft = editor.scrollLeft
    }
    function cursor() {
      const before = editor.value.slice(0, editor.selectionStart)
      caret.textContent = `Ln ${before.split('\n').length} · Col ${before.length - before.lastIndexOf('\n')}`
    }
    function preview() {
      const replace = validated
        ? validated.mode === 'replace'
        : /^\s*scene\b/.test(
            editor.value
              .replace(/\/\/.*/g, '')
              .split(/[;\n]/)
              .filter((s) => s.trim())[1] ?? '',
          )
      effect.textContent = (replace ? 'Substitui' : 'Edita') + ' “' + engine.project.name + '” · r' + revision
      effect.classList.toggle('replace', replace)
      apply.textContent = replace ? 'Substituir cena' : 'Aplicar edição'
      apply.disabled = !validated
    }
    function invalidate() {
      insights.replaceChildren()
      save.disabled = false
      check.textContent = 'Validar'
      validated = undefined
      status.textContent = 'Valide o código sem alterar a cena.'
      status.classList.remove('valid')
      error.textContent = ''
      editor.removeAttribute('aria-invalid')
      preview()
    }
    function controls(result: DslResult) {
      insights.replaceChildren()
      for (const p of result.parameters) {
        const label = document.createElement('label')
        label.textContent = p.name
        const field = document.createElement('input')
        field.type = 'number'
        field.step = 'any'
        field.required = true
        field.name = p.name
        field.value = field.defaultValue = String(p.value)
        if (p.min !== undefined) field.min = String(p.min)
        if (p.max !== undefined) field.max = String(p.max)
        field.title =
          'Valor em unidades da cena (m, graus ou número)' +
          (p.min === undefined ? '' : ' · ' + p.min + ' a ' + p.max)
        field.oninput = () => {
          validated = undefined
          save.disabled = apply.disabled = true
          status.classList.remove('valid')
          status.textContent = 'Recalcule para atualizar os valores no código. Use metros, graus ou números.'
          check.textContent = 'Recalcular'
          insights.querySelectorAll('output').forEach((o) => o.remove())
        }
        label.append(field)
        insights.append(label)
      }
      for (const m of result.measurements) {
        const out = document.createElement('output')
        out.title = m.id + ' · ' + m.field
        out.textContent = m.name + ' ≈ ' + Number(m.value.toPrecision(6)) + ' m'
        insights.append(out)
      }
    }
    function input() {
      const value = editor.value
      drafts.set(active, value)
      lines = value.split('\n')
      const colored = value.length <= 48000
      colors.innerHTML = colored ? highlight(value) + '\n' : ''
      editor.classList.toggle('colored', colored)
      invalidate()
      scroll()
      cursor()
    }
    function load(file: string) {
      active = file
      picker.replaceChildren()
      for (const name of drafts.keys()) {
        const label =
          name === 'orbe.pl3f'
            ? 'Exemplo · Orbe de cobre'
            : name === 'editar-' + id + '.pl3f'
              ? 'Editar seleção · ' + id
              : name
        picker.add(new Option(label, name))
      }
      picker.add(new Option('+ Novo rascunho', ''))
      picker.value = active
      editor.value = drafts.get(active)!
      editor.setSelectionRange(0, 0)
      editor.scrollTop = editor.scrollLeft = 0
      input()
      editor.focus()
    }
    function execute(dryRun: boolean) {
      if (!dryRun && !validated) return
      if (engine.revision !== revision) {
        revision = engine.revision
        invalidate()
        error.textContent = 'A cena mudou. Confira os objetos e valide novamente na revisão ' + revision + '.'
        return
      }
      let result: DslResult
      try {
        if (dryRun && save.disabled) {
          const values: Record<string, number> = {}
          for (const field of insights.querySelectorAll('input')) {
            if (!field.reportValidity()) return
            if (field.value !== field.defaultValue) values[field.name] = field.valueAsNumber
          }
          editor.value = bindParameters(editor.value, values)
          input()
        }
        result = submitProgram(engine, editor.value, revision, dryRun)
      } catch (err) {
        invalidate()
        status.textContent = ''
        const message = err instanceof Error ? err.message : String(err)
        error.textContent = message
        const location = /^L(\d+):(\d+)/.exec(message)
        if (location) {
          const row = Number(location[1]) - 1
          const offset = lines.slice(0, row).reduce((n, s) => n + s.length + 1, Number(location[2]) - 1)
          editor.setAttribute('aria-invalid', 'true')
          editor.focus()
          editor.setSelectionRange(offset, offset + 1)
          editor.scrollTop = row * lineHeight - editor.clientHeight / 2
          cursor()
        }
        return
      }
      if (dryRun) {
        validated = result
        controls(result)
        preview()
        status.classList.add('valid')
        const edits = result.operations === 1 ? '1 operação' : result.operations + ' operações'
        const objects = result.nodes === 1 ? '1 objeto' : result.nodes + ' objetos'
        status.textContent = `Código válido · ${edits} · ${objects} na cena final. Ctrl + Z desfaz a aplicação.`
      } else {
        dialog.close()
        onApply(result)
        toast('PL3F aplicado · Ctrl + Z para desfazer')
      }
    }

    editor.oninput = input
    editor.onscroll = scroll
    editor.addEventListener('selectionchange', cursor)
    function newDraft(file: string, source: string) {
      let name = file
      for (let n = 2; drafts.has(name); n++) name = file.replace(/\.pl3f$/i, '') + '-' + n + '.pl3f'
      drafts.set(name, source)
      load(name)
    }
    picker.onchange = () => (picker.value ? load(picker.value) : newDraft('rascunho.pl3f', 'pilas 1\n\n'))
    click('dsl-open', () =>
      choose('.pl3f', async (file) => {
        if (!/\.pl3f$/i.test(file.name)) throw Error('Selecione um arquivo .pl3f.')
        if (file.size > maxLength * 4) throw Error('O arquivo excede o limite de 262.144 caracteres.')
        const text = await file.text()
        if (!editor.isConnected || !dialog.open) return
        if (text.length > maxLength) throw Error('O arquivo excede o limite de 262.144 caracteres.')
        newDraft(file.name, text)
      }),
    )
    click('dsl-save', () => download(active, new Blob([editor.value], { type: 'text/plain;charset=utf-8' })))
    click('dsl-check', () => execute(true))
    click('dsl-apply', () => execute(false))
    apply.title = 'Aplicar após validar (Ctrl Shift Enter)'
    const keys = (event: KeyboardEvent) => {
      if (event.isComposing || !(event.ctrlKey || event.metaKey)) return
      if (event.key === 'Enter') {
        event.preventDefault()
        $(event.shiftKey ? 'dsl-apply' : 'dsl-check').click()
      } else if (event.key.toLowerCase() === 's') {
        event.preventDefault()
        $('dsl-save').click()
      }
    }
    dialog.addEventListener('keydown', keys)
    dialog.addEventListener('close', () => dialog.removeEventListener('keydown', keys), { once: true })
    load(active)
  })
  return (source: string) => {
    let n = 1
    while (drafts.has('gpt-' + n + '.pl3f')) n++
    active = 'gpt-' + n + '.pl3f'
    drafts.set(active, source)
    $('dsl').click()
    if (source) $('dsl-check').click()
  }
}
