import { expect, test } from 'claude-code/testing'
import { contextOf, costOf, ctxPercent, fmtCost, fmtTokens, isFable, usageTotal, windowOf, type Usage } from './usage'

/** One million of each token kind, so a cost reads off as the rate sum. */
const M: Usage = {
  input_tokens: 1_000_000,
  output_tokens: 1_000_000,
  cache_read_input_tokens: 1_000_000,
  cache_creation_input_tokens: 1_000_000,
}
const u = (i: number, o: number, r: number, w: number): Usage => ({
  input_tokens: i,
  output_tokens: o,
  cache_read_input_tokens: r,
  cache_creation_input_tokens: w,
})
const near = (a: number, b: number) => expect(Math.abs(a - b) < 1e-9).toBe(true)

test('usageTotal and contextOf sum the counts', () => {
  expect(usageTotal(u(1, 2, 3, 4))).toBe(10)
  expect(contextOf(u(1, 2, 3, 4))).toBe(10)
})

test('costOf prices each model family', () => {
  near(costOf('claude-fable-5-1', M), 10 + 50 + 0.25 + 20)
  near(costOf('claude-fable-5-0', M), 10 + 50 + 1 + 20)
  near(costOf('claude-mythos-5-1', M), 80.25)
  near(costOf('claude-opus-5-5', M), 4 + 20 + 0.2 + 8)
  near(costOf('claude-opus-4-1', M), 5 + 25 + 0.5 + 10)
  near(costOf('claude-sonnet-5-5', M), 2 + 10 + 0.1 + 4)
  near(costOf('claude-sonnet-5-0', M), 2 + 10 + 0.2 + 4)
  near(costOf('claude-sonnet-4-5', M), 3 + 15 + 0.3 + 6)
  near(costOf('claude-haiku-4-5', M), 1 + 5 + 0.1 + 2)
})

test('costOf lowercases the model id', () => {
  near(costOf('CLAUDE-SONNET-5-5', M), 16.1)
})

test('costOf switches Haiku 5.5 rates above a 100k prompt', () => {
  // prompt = 50k + 50k = 100k: not above, short rates
  near(costOf('claude-haiku-5-5', u(50_000, 1_000_000, 50_000, 0)), (50_000 * 0.1 + 1_000_000 * 0.5 + 50_000 * 0.01) / 1e6)
  // prompt = 100,001: long rates
  near(costOf('claude-haiku-5-5', u(100_001, 1_000_000, 0, 0)), (100_001 * 0.5 + 1_000_000 * 2.5) / 1e6)
  // cache write counts toward the prompt
  near(costOf('claude-haiku-5-5', u(0, 0, 0, 200_000)), (200_000 * 1) / 1e6)
})

test('costOf falls back to the Opus 5.5 row for an unknown model', () => {
  near(costOf('gpt-whatever', M), 32.2)
  near(costOf('', M), 32.2)
})

test('windowOf and ctxPercent', () => {
  expect(windowOf('claude-haiku-4-5')).toBe(200_000)
  expect(windowOf('claude-3-5-sonnet')).toBe(200_000)
  expect(windowOf('claude-opus-5-5')).toBe(1_000_000)
  expect(ctxPercent(100_000, 'claude-haiku-4-5')).toBe(50)
  expect(ctxPercent(100_000, 'claude-opus-5-5')).toBe(10)
  expect(ctxPercent(0, 'claude-opus-5-5')).toBe(0)
  expect(ctxPercent(5_000_000, 'claude-opus-5-5')).toBe(100)
  expect(ctxPercent(250_000, 'claude-haiku-4-5')).toBe(100)
})

test('isFable matches ids and display names', () => {
  expect(isFable('claude-fable-5-1')).toBe(true)
  expect(isFable('Fable 5.1')).toBe(true)
  expect(isFable('fable')).toBe(true)
  expect(isFable('Claude Mythos')).toBe(true)
  expect(isFable('claude-opus-5-5')).toBe(false)
  expect(isFable('')).toBe(false)
})

test('fmtTokens edges', () => {
  expect(fmtTokens(0)).toBe('0')
  expect(fmtTokens(999)).toBe('999')
  expect(fmtTokens(1000)).toBe('1k')
  expect(fmtTokens(41_400)).toBe('41k')
  expect(fmtTokens(999_499)).toBe('999k')
  expect(fmtTokens(999_500)).toBe('1.0M')
  expect(fmtTokens(1_000_000)).toBe('1.0M')
  expect(fmtTokens(1_200_000)).toBe('1.2M')
})

test('fmtCost edges', () => {
  expect(fmtCost(0)).toBe('$0.00')
  expect(fmtCost(0.0812)).toBe('$0.08')
  expect(fmtCost(9.99)).toBe('$9.99')
  expect(fmtCost(10)).toBe('$10.0')
  expect(fmtCost(12.34)).toBe('$12.3')
})
