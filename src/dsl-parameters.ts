import { z } from 'zod'
import { fail, parseSource, start, type Reader } from './dsl-syntax'

const key = /^[A-Za-z_][A-Za-z0-9_]{0,63}$/
const reserved = new Set(['__proto__', 'constructor', 'prototype'])
const limit = 32
export const parametersSchema = z
  .record(z.string().regex(key), z.number())
  .refine(
    (values) =>
      Object.keys(values).length <= limit && Object.keys(values).every((name) => !reserved.has(name)),
    'Expected at most 32 numeric parameters with safe variable names.',
  )
export type Parameter = { name: string; value: number; min?: number; max?: number }

export function parameter(r: Reader, params: Parameter[], name: string) {
  if (params.length >= limit || reserved.has(name))
    fail(r.head, 'Invalid parameter name or more than 32 parameters.')
  r.expect('=')
  const field: Parameter = { name, value: r.num() }
  if (r.match('range')) {
    field.min = r.num()
    field.max = r.num()
    if (field.min > field.max) fail(r.head, 'Minimum exceeds maximum for ' + name + '.')
    if (field.value < field.min || field.value > field.max)
      fail(r.head, name + ' must be in [' + field.min + ', ' + field.max + '].')
  }
  params.push(field)
  r.vars.set(name, field.value)
}

// Replace numeric defaults only, at the locations found by the actual parser.
// Comments, same-line statements, dependent expressions and literal strings
// are preserved. The new source itself must reproduce the configured model.
export function bindParameters(source: string, overrides?: Record<string, number>) {
  if (overrides === undefined) return source
  const parsed = parametersSchema.safeParse(overrides)
  if (!parsed.success || Object.keys(overrides).some((name) => reserved.has(name)))
    fail(start, 'Expected up to 32 named numeric parameters.')
  const pending = new Map(Object.entries(parsed.data))
  if (!pending.size) return source
  const body = parseSource(source)
  const normalized = source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  const offsets = [0]
  for (let i = 0; i < normalized.length; i++) if (normalized[i] === '\n') offsets.push(i + 1)
  let result = '',
    previous = 0
  for (const { tokens } of body) {
    const [op, id, equals, value] = tokens
    if (op.text !== 'param' || !id || !pending.has(id.text)) continue
    if (equals?.text !== '=' || !value) fail(op, 'Expected param name = value.')
    const from = offsets[value.line - 1] + value.column - 1
    result += normalized.slice(previous, from) + String(pending.get(id.text))
    previous = from + value.text.length
    pending.delete(id.text)
  }
  if (pending.size) fail(start, 'Unknown parameter ' + pending.keys().next().value + '.')
  return result + normalized.slice(previous)
}
