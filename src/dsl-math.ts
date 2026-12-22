// All values are ordinary numbers. Unit suffixes convert a single primary
// expression to meters or degrees and do not change the rest of the formula.
const units = new Map([
  ['mm', 0.001],
  ['cm', 0.01],
  ['m', 1],
  ['deg', 1],
  ['rad', 180 / Math.PI],
])
const precedence = new Map([
  ['+', 1],
  ['-', 1],
  ['*', 2],
  ['/', 2],
  ['%', 2],
  ['^', 4],
])

function finite(value: number, source: string) {
  if (!Number.isFinite(value)) throw new Error(`Non-finite value in ${source}. Check the range and domain.`)
  return value
}

function call(name: string, args: number[]) {
  const [x, y, z] = args
  const arity = (n: number) => {
    if (args.length !== n) throw new Error(`${name} expects ${n} argument(s), received ${args.length}.`)
  }
  switch (name) {
    case 'min':
    case 'max':
      if (!args.length) throw new Error(`${name} expects at least one argument.`)
      return name === 'min' ? Math.min(...args) : Math.max(...args)
    case 'clamp':
      arity(3)
      if (y > z) throw new Error('clamp requires the lower bound to be at most the upper bound.')
      return Math.max(y, Math.min(x, z))
    case 'atan2':
      arity(2)
      if (x === 0 && y === 0) throw new Error('atan2 is undefined at the origin.')
      return Math.atan2(x, y) * (180 / Math.PI)
    case 'sqrt':
      arity(1)
      if (x < 0) throw new Error('sqrt requires a nonnegative argument.')
      return Math.sqrt(x)
    case 'abs':
    case 'ceil':
    case 'floor':
    case 'round':
      arity(1)
      return Math[name](x)
    case 'sin':
    case 'cos':
    case 'tan': {
      arity(1)
      const angle = x % 360
      // Handle exact quarter turns before introducing rounding in radians.
      if (Math.abs(angle % 180) === 90) {
        if (name === 'tan') throw new Error('tan is undefined at odd multiples of 90 degrees.')
        if (name === 'cos') return 0
      } else if (angle % 180 === 0 && name !== 'cos') return 0
      return Math[name](angle * (Math.PI / 180))
    }
    default:
      throw new Error(`Unknown function '${name}'.`)
  }
}

function binary(op: string, left: number, right: number) {
  switch (op) {
    case '+':
      return left + right
    case '-':
      return left - right
    case '*':
      return left * right
    case '/':
    case '%':
      if (right === 0) throw new Error('Division or remainder by zero.')
      return op === '/' ? left / right : left % right
    case '^':
      return left ** right
    default:
      throw new Error(`Unknown operator '${op}'.`)
  }
}

/** Parse a single bounded numeric formula. Variable keys omit the leading $. */
export function evaluate(expression: string, variables: ReadonlyMap<string, number>): number {
  if (expression.length > 1024) throw new Error('Expression exceeds 1024 characters.')
  const pattern = /(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?|\$?[A-Za-z_][A-Za-z0-9_]*|[()+*/%^,\-]/y
  const tokens: string[] = []
  for (let i = 0; i < expression.length;) {
    if (/\s/.test(expression[i])) {
      i++
      continue
    }
    pattern.lastIndex = i
    const match = pattern.exec(expression)
    if (!match) throw new Error(`Unexpected character '${expression[i]}'.`)
    if (tokens.length >= 256) throw new Error('Expression exceeds 256 tokens.')
    tokens.push(match[0])
    i = pattern.lastIndex
  }
  let cursor = 0
  function take(symbol: string) {
    if (tokens[cursor] !== symbol) return false
    cursor++
    return true
  }
  function close() {
    if (!take(')')) throw new Error("Expected ')' after expression or function arguments.")
  }
  function primary(depth: number): number {
    const token = tokens[cursor++]
    if (!token) throw new Error('Expected a number, variable or expression.')
    if (token === '(') {
      const value = parse(1, depth + 1)
      close()
      return value
    }
    if (token.startsWith('$')) {
      const value = variables.get(token.slice(1))
      if (value === undefined) throw new Error(`Unknown variable '${token}'.`)
      return finite(value, token)
    }
    if (/^[.0-9]/.test(token)) return finite(Number(token), token)
    if (token === 'pi') return Math.PI
    if (token === 'tau') return 2 * Math.PI
    if (!/^[A-Za-z_]/.test(token)) throw new Error(`Expected a value, found '${token}'.`)
    if (!take('(')) throw new Error(`Unknown name '${token}'. Prefix variables with $.`)
    const args: number[] = []
    if (!take(')')) {
      do {
        args.push(parse(1, depth + 1))
      } while (take(','))
      close()
    }
    return finite(call(token, args), token)
  }

  function parse(min: number, depth: number): number {
    if (depth > 32) throw new Error('Expression nesting exceeds 32 levels.')
    let value: number
    if (take('+')) value = parse(3, depth + 1)
    else if (take('-')) value = -parse(3, depth + 1)
    else {
      value = primary(depth)
      const factor = units.get(tokens[cursor])
      if (factor !== undefined) value = finite(value * factor, tokens[cursor++])
    }
    while (true) {
      const op = tokens[cursor]
      const rank = precedence.get(op)
      if (rank === undefined || rank < min) return value
      cursor++
      // Exponentiation groups right to left and binds tighter than unary signs.
      const rhs = parse(op === '^' ? rank : rank + 1, depth + 1)
      value = finite(binary(op, value, rhs), `operator '${op}'`)
    }
  }
  const result = parse(1, 0)
  if (cursor !== tokens.length) throw new Error(`Unexpected token '${tokens[cursor]}'. Expected an operator.`)
  return result
}
