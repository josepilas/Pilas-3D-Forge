import assert from 'node:assert/strict'
import test from 'node:test'
import { evaluate } from '../src/dsl-math.ts'

const variables = new Map([
  ['width', 0.45],
  ['_gap2', 0.01],
  ['pi', 4],
])
const calc = (source: string) => evaluate(source, variables)
const near = (actual: number, expected: number) =>
  assert.ok(Math.abs(actual - expected) < 1e-12, String(actual))

test('precedence includes right-associative powers and signed exponents', () => {
  assert.equal(calc('7 + 5 * (2 + 1) / 3 - 5 % 3'), 10)
  assert.equal(calc('8 / 4 / 2'), 1)
  assert.equal(calc('2 ^ 3 ^ 2'), 512)
  assert.equal(calc('-2^2'), -4)
  assert.equal(calc('(-2)^2'), 4)
  assert.equal(calc('2^-2'), 0.25)
  assert.equal(calc('2 * -(-3 + +1)'), 4)
  assert.equal(calc(' -8 % 3 '), -2)
})

test('each unit suffix acts locally and variables are read by exact name', () => {
  near(calc('($width - 2 * $_gap2) / 2'), 0.215)
  near(calc('.2m + 25mm + 1e-3 + 2.5E+1 cm'), 0.476)
  near(calc('($pi)mm + 1.'), 1.004)
  near(calc('(pi / 2)rad + 30deg'), 120)
  near(calc('tau / pi'), 2)
  near(calc('3cm^2'), 0.0009)
  assert.equal(calc('1mm + 1'), 1.001)
  assert.equal(calc('$pi'), 4)
  assert.throws(() => calc('$Width'), /Unknown variable.*Width/)
  assert.throws(() => calc('$widthmm'), /Unknown variable/)
})

test('trigonometry takes degrees and atan2 returns degrees across quadrants', () => {
  near(calc('sin(30)'), 0.5)
  near(calc('cos((pi/3)rad)'), 0.5)
  near(calc('tan(-45deg)'), -1)
  near(calc('atan2(1,-1)'), 135)
  near(calc('atan2(-1,-1)'), -135)
  assert.equal(calc('cos(450)'), 0)
  assert.equal(calc('sin(-180)'), 0)
  assert.equal(calc('tan(360)'), 0)
})

test('only supported functions with valid arguments are callable', () => {
  assert.equal(calc('min(10, max(2,3,4), sqrt(abs(-25)))'), 4)
  assert.equal(calc('clamp(8,1,6)'), 6)
  assert.equal(calc('clamp(-8,1,6)'), 1)
  assert.equal(calc('round(2.6) + floor(-1.1) + ceil(2.01)'), 4)
  for (const expression of ['min()', 'max()', 'abs()', 'sin(1, 2)', 'atan2(1)', 'clamp(0,1)']) {
    assert.throws(() => calc(expression), /argument/)
  }
  assert.throws(() => calc('clamp(1,3,2)'), /bound/)
  assert.throws(() => calc('constructor(1)'), /Unknown function/)
})

test('domain errors and overflow cannot be hidden by subsequent operations', () => {
  for (const s of ['1/0', '3 % -0', '2/cos(90)']) assert.throws(() => calc(s), /zero/)
  for (const s of ['1e999', '1e308rad', '1e308 * 2 / 2', 'min(1,10^500)', '(-1)^.5', '0^-1']) {
    assert.throws(() => calc(s), /Non-finite/)
  }
  for (const s of ['sqrt(-1)', 'tan(-270)', 'atan2(0,0)']) assert.throws(() => calc(s), /requires|undefined/)
  for (const value of [NaN, Infinity, -Infinity]) {
    assert.throws(() => evaluate('$bad', new Map([['bad', value]])), /Non-finite/)
  }
})

test('reject malformed input, implicit multiplication, arbitrary code and excessive complexity', () => {
  for (const s of [
    '',
    '  ',
    '.',
    '1..2',
    '2e-',
    '3E',
    '1e2.5',
    '0x10',
    '$',
    '$3x',
    'pi()',
    '2pi',
    '3 4',
    '1mmcm',
    '1 m cm',
    '2kg',
    '1,2',
    '1 +',
    '()',
    '(2',
    '2)',
    '2(4)',
    'min(,1)',
    'max(1,)',
    'NaN',
    'Infinity',
    'Math.sin(1)',
    'alert(1)',
    '1;2',
    '1=2',
    '2**4',
    '2//3',
    '$width[0]',
  ])
    assert.throws(() => calc(s), JSON.stringify(s))
  assert.throws(() => calc(' '.repeat(1024) + '1'), /characters/)
  assert.throws(() => calc('1+'.repeat(128) + '1'), /tokens/)
  for (const s of ['('.repeat(33) + '1' + ')'.repeat(33), '-'.repeat(33) + '1', '1^'.repeat(33) + '1']) {
    assert.throws(() => calc(s), /nesting/)
  }
  assert.equal(calc('1+'.repeat(127) + '1'), 128)
})
