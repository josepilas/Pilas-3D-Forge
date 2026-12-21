import {
  createIcons,
  Plus,
  Eye,
  EyeOff,
  Undo2,
  Redo2,
  FolderOpen,
  Folder,
  Download,
  Save,
  FilePlus2,
  Search,
  SlidersHorizontal,
  Layers,
  ArrowUpRight,
  ChevronRight,
  ChevronDown,
  Bot,
  Bone,
  Copy,
  Trash2,
  Video,
  Camera,
  Box,
  Grid3x3,
  Scan,
  MousePointer2,
  Rotate3d,
  Move,
  Scaling,
  Sparkles,
  ArrowUp,
  Braces,
  CloudCheck,
  PanelLeft,
  PanelRight,
  Sun,
  Lightbulb,
  Image,
  Pencil,
  Package,
  Cylinder,
  Cone,
  Circle,
  Triangle,
  Spline,
  Paintbrush,
  X,
  Upload,
  FileJson,
  ShieldCheck,
  Lamp,
  Blend,
  Focus,
  Check,
  Aperture,
  Diamond,
  Armchair,
  TableProperties,
  Link,
  Disc,
  Globe,
} from 'lucide'
import type { Kind } from './core'

const icons = {
  Plus,
  Eye,
  EyeOff,
  Undo2,
  Redo2,
  FolderOpen,
  Folder,
  Download,
  Save,
  FilePlus2,
  Search,
  SlidersHorizontal,
  Layers,
  ArrowUpRight,
  ChevronRight,
  ChevronDown,
  Bot,
  Bone,
  Copy,
  Trash2,
  Video,
  Camera,
  Box,
  Grid3x3,
  Scan,
  MousePointer2,
  Rotate3d,
  Move,
  Scaling,
  Sparkles,
  ArrowUp,
  Braces,
  CloudCheck,
  PanelLeft,
  PanelRight,
  Sun,
  Lightbulb,
  Image,
  Pencil,
  Package,
  Cylinder,
  Cone,
  Circle,
  Triangle,
  Spline,
  Paintbrush,
  X,
  Upload,
  FileJson,
  ShieldCheck,
  Lamp,
  Blend,
  Focus,
  Check,
  Aperture,
  Diamond,
  Armchair,
  TableProperties,
  Link,
  Disc,
  Globe,
}
export const labels: Record<Kind, [string, string]> = {
  box: ['Caixa', 'box'],
  sphere: ['Esfera', 'globe'],
  cylinder: ['Cilindro', 'cylinder'],
  cone: ['Cone', 'cone'],
  torus: ['Toro', 'circle'],
  capsule: ['Cápsula', 'disc'],
  plane: ['Plano', 'diamond'],
  group: ['Grupo', 'folder'],
  mesh: ['Malha', 'triangle'],
  model: ['Modelo GLB', 'package'],
  lathe: ['Revolução', 'rotate-3d'],
  tube: ['Tubo', 'spline'],
  extrude: ['Extrusão', 'layers'],
  boolean: ['Booleana', 'blend'],
  point: ['Luz pontual', 'lightbulb'],
  spot: ['Refletor', 'lamp'],
  ambient: ['Luz ambiente', 'sun'],
  directional: ['Luz direcional', 'sun'],
  camera: ['Câmera', 'video'],
}
export const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
export function refresh() {
  createIcons({ icons, attrs: { 'aria-hidden': 'true' } })
}
export const icon = (name: string) => '<i data-lucide="' + name + '"></i>'
export const esc = (v: unknown) =>
  String(v).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
export const dialog = $<HTMLDialogElement>('dialog')
const popup = $('menu')
let timer = 0
export function toast(msg: string, error = false) {
  clearTimeout(timer)
  const el = $('toast')
  el.textContent = msg
  el.classList.toggle('error', error)
  el.hidden = false
  timer = window.setTimeout(() => (el.hidden = true), error ? 6000 : 2900)
}
export function warn(error: unknown) {
  const msg = error instanceof Error ? error.message : String(error)
  if (dialog.open) $('error').textContent = msg
  else toast(msg, true)
}
export function run(fn: () => unknown) {
  try {
    Promise.resolve(fn()).catch(warn)
  } catch (e) {
    warn(e)
  }
}
export function click(id: string, fn: () => unknown) {
  $(id).onclick = () => run(fn)
}
export function modal(title: string, content: string, actions = '') {
  popup.hidePopover()
  dialog.innerHTML =
    '<div class="row"><h2>' +
    esc(title) +
    '</h2><div class="spacer"></div><button id="close" title="Fechar">' +
    icon('x') +
    '</button></div>' +
    content +
    '<div id="error" role="alert"></div><div class="row">' +
    actions +
    '</div>'
  click('close', () => dialog.close())
  refresh()
  if (!dialog.open) dialog.showModal()
}
export function action(id: string, label: string, primary = false) {
  return '<button id="' + id + '" class="' + (primary ? 'primary' : 'large') + '">' + esc(label) + '</button>'
}
export type Item = string | [string, string, () => unknown]
export function menu(id: string, items: Item[]) {
  const r = $(id).getBoundingClientRect()
  popup.innerHTML = items
    .map((item, i) =>
      typeof item === 'string'
        ? '<div class="eyebrow">' + esc(item) + '</div>'
        : '<button data-item="' + i + '">' + icon(item[1]) + '<span>' + esc(item[0]) + '</span></button>',
    )
    .join('')
  popup.querySelectorAll('button').forEach(
    (b) =>
      (b.onclick = () => {
        const item = items[Number(b.dataset.item)]
        popup.hidePopover()
        if (typeof item !== 'string') run(item[2])
      }),
  )
  refresh()
  popup.showPopover()
  popup.style.left = Math.max(5, Math.min(innerWidth - popup.offsetWidth - 9, r.x)) + 'px'
  popup.style.top = Math.min(innerHeight - popup.offsetHeight - 9, r.bottom + 5) + 'px'
}
export function download(name: string, data: Blob | string) {
  const a = document.createElement('a')
  a.href = typeof data === 'string' ? data : URL.createObjectURL(data)
  a.download = name
  a.click()
  if (data instanceof Blob) setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}
export function choose(accept: string, handler: (file: File) => Promise<void>) {
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = accept
  input.onchange = () => {
    const file = input.files?.[0]
    if (file) run(() => handler(file))
  }
  input.click()
}
