import { evaluate } from './dsl-math'

export type Token = { text: string; line: number; column: number }
export type Statement = { tokens: Token[]; body?: Statement[] }
export class DslError extends Error {
  constructor(
    public token: Token,
    message: string,
  ) {
    super('L' + token.line + ':' + token.column + ' ' + message)
    this.name = 'DslError'
  }
}
export function fail(t: Token, message: string): never {
  throw new DslError(t, message)
}
export const start: Token = { text: '', line: 1, column: 1 }

// Spaces separate fields, except inside a quoted name, expression or vector.
// Braces introduce nested statements, never executable JavaScript.
export function parseSource(source: string): Statement[] {
  if (typeof source !== 'string' || source.length > 262144)
    fail(start, 'Expected up to 262144 source characters.')
  const src = source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  let i = 0,
    line = 1,
    column = 1
  const root: Statement[] = [],
    levels = [root]
  const open: Token[] = []
  let tokens: Token[] = []
  function end(block = false) {
    if (!tokens.length) {
      if (block) fail({ text: '{', line, column }, 'Expected a statement before {.')
      return
    }
    const entry: Statement = { tokens }
    levels.at(-1)!.push(entry)
    if (block) {
      if (levels.length > 12) fail(tokens[0], 'Maximum block depth is 12.')
      open.push(tokens[0])
      levels.push((entry.body = []))
    }
    tokens = []
  }
  function advance() {
    const ch = src[i++]
    if (ch === '\n') {
      line++
      column = 1
    } else column++
  }
  while (i < src.length) {
    const ch = src[i]
    if (ch === '/' && src[i + 1] === '/') {
      while (i < src.length && src[i] !== '\n') advance()
    } else if (ch === ';' || ch === '\n') {
      end()
      advance()
    } else if (/\s/.test(ch)) advance()
    else if (ch === '{') {
      end(true)
      advance()
    } else if (ch === '}') {
      end()
      if (levels.length === 1) fail({ line, column, text: ch }, 'Unexpected }.')
      levels.pop()
      open.pop()
      advance()
    } else {
      const begin = i,
        t = { line, column, text: '' }
      if (ch === '"') {
        advance()
        while (i < src.length && src[i] !== '"') {
          if (src[i] === '\\') advance()
          if (i >= src.length || src[i] === '\n') fail(t, 'Unclosed string.')
          advance()
        }
        if (i >= src.length) fail(t, 'Unclosed string.')
        advance()
      } else {
        const stack: string[] = []
        while (i < src.length) {
          const c = src[i]
          if (!stack.length && (/[\s;{}]/.test(c) || src.startsWith('//', i))) break
          if (c === '[' || c === '(') stack.push(c === '[' ? ']' : ')')
          if ((c === ']' || c === ')') && stack.pop() !== c)
            fail({ line, column, text: c }, 'Unmatched ' + c + '.')
          if (stack.length > 36) fail(t, 'Expression too deeply nested.')
          advance()
        }
        if (stack.length) fail(t, 'Expected ' + stack.at(-1) + '.')
      }
      t.text = src.slice(begin, i)
      tokens.push(t)
    }
  }
  end()
  if (open.length) fail(open.at(-1)!, 'Unclosed block. Expected }.')
  const [header, ...body] = root
  const first = header?.tokens[0] ?? start
  if (header?.body || header?.tokens.length !== 2 || first.text !== 'pilas' || header.tokens[1].text !== '1')
    fail(first, 'Start the program with pilas 1.')
  if (!body.length) fail(first, 'Empty program.')
  return body
}

function items(t: Token): Token[] {
  const s = t.text
  if (!s.startsWith('[') || !s.endsWith(']')) fail(t, 'Expected a comma-separated list in [ ].')
  const result: Token[] = []
  let depth = 0,
    begin = 1,
    line = t.line,
    col = t.column + 1
  let firstLine = line,
    firstCol = col
  for (let i = 1; i < s.length; i++) {
    const c = s[i]
    if (depth === 0 && (c === ',' || i === s.length - 1)) {
      const part = { text: s.slice(begin, i).trim(), line: firstLine, column: firstCol }
      if (!part.text) fail(part, 'Missing list element.')
      result.push(part)
      begin = i + 1
    } else if (c === '[' || c === '(') depth++
    else if (c === ']' || c === ')') depth--
    if (c === '\n') {
      line++
      col = 1
    } else col++
    if (i < begin || (i === begin && /\s/.test(c))) {
      begin = i + 1
      firstLine = line
      firstCol = col
    }
  }
  return result
}

type Vector = { 2: [number, number]; 3: [number, number, number]; 4: [number, number, number, number] }
export class Reader {
  private index = 0
  constructor(
    public tokens: Token[],
    public vars: Map<string, number>,
    public instance?: string,
  ) {}
  get head() {
    return this.tokens[0]
  }
  get more() {
    return this.index < this.tokens.length
  }
  get here() {
    return this.tokens[this.index] ?? this.tokens.at(-1)!
  }
  take(label = 'value') {
    if (!this.more) fail(this.here, 'Missing ' + label + '.')
    return this.tokens[this.index++]
  }
  match(text: string) {
    if (this.more && this.here.text === text) {
      this.take()
      return true
    }
    return false
  }
  expect(text: string) {
    if (!this.match(text)) fail(this.here, 'Expected ' + text + '.')
  }
  done() {
    if (this.more) fail(this.here, 'Unexpected token ' + this.here.text.slice(0, 60) + '.')
  }
  num(t = this.take('number')): number {
    try {
      return evaluate(t.text, this.vars)
    } catch (err) {
      fail(t, err instanceof Error ? err.message : String(err))
    }
  }
  integer(min: number, max: number) {
    const t = this.here,
      value = this.num()
    if (!Number.isInteger(value) || value < min || value > max)
      fail(t, 'Expected an integer from ' + min + ' to ' + max + '.')
    return value
  }
  vector<N extends 2 | 3 | 4>(length: N, t = this.take('vector')): Vector[N] {
    const values = items(t)
    if (values.length !== length) fail(t, 'Expected ' + length + ' components.')
    return values.map((v) => this.num(v)) as Vector[N]
  }
  list(length: 2 | 3) {
    return items(this.take('array')).map((row) => this.vector(length, row))
  }
  numbers() {
    return items(this.take('argument list')).map((t) => this.num(t))
  }
  string(t = this.take('quoted name')): string {
    if (!t.text.startsWith('"')) fail(t, 'Expected a double-quoted string.')
    try {
      return JSON.parse(t.text)
    } catch {
      fail(t, 'Invalid string escape.')
    }
  }
  id(t = this.take('identifier')): string {
    const raw = this.instance ? t.text.replace(/^@(?=$|[-_])/, this.instance) : t.text
    const value = raw.replace(/\$([A-Za-z_]\w*)/g, (_, key: string) => {
      if (!this.vars.has(key)) fail(t, 'Unknown variable $' + key + '.')
      return String(this.vars.get(key))
    })
    if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(value))
      fail(t, 'Invalid identifier ' + value.slice(0, 65) + '.')
    return value
  }
  color() {
    const t = this.take('color')
    if (!/^#[0-9a-f]{6}$/i.test(t.text)) fail(t, 'Use #rrggbb for colors.')
    return t.text
  }
}
