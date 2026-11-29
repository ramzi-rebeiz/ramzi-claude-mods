/** The engine's per-request token usage. */
export type Usage = {
  input_tokens: number
  output_tokens: number
  cache_read_input_tokens: number
  cache_creation_input_tokens: number
  model?: string
}

/** All four counts summed. */
export const usageTotal = (u: Usage): number =>
  u.input_tokens + u.output_tokens + u.cache_read_input_tokens + u.cache_creation_input_tokens

/** USD per million tokens: input, output, cache read, cache write. */
type Rates = readonly [number, number, number, number]

// These are list prices, so a figure built from them is an estimate, not a bill.
const RATES: readonly [RegExp, Rates][] = [
  [/(fable|mythos)-5-1/, [10, 50, 0.25, 20]],
  [/fable|mythos/, [10, 50, 1, 20]],
  [/opus-5-5/, [4, 20, 0.2, 8]],
  [/opus/, [5, 25, 0.5, 10]],
  [/sonnet-5-5/, [2, 10, 0.1, 4]],
  [/sonnet-5/, [2, 10, 0.2, 4]],
  [/sonnet/, [3, 15, 0.3, 6]],
  [/haiku-5-5/, [0.1, 0.5, 0.01, 0.2]],
  [/haiku/, [1, 5, 0.1, 2]],
]

const OPUS_5_5: Rates = [4, 20, 0.2, 8]
const HAIKU_5_5_LONG: Rates = [0.5, 2.5, 0.05, 1]
const HAIKU_LONG_PROMPT = 100_000

/** The request's cost in USD. */
export function costOf(model: string, u: Usage): number {
  const id = model.toLowerCase()
  let rates: Rates = RATES.find(([re]) => re.test(id))?.[1] ?? OPUS_5_5
  const prompt = u.input_tokens + u.cache_read_input_tokens + u.cache_creation_input_tokens
  if (/haiku-5-5/.test(id) && prompt > HAIKU_LONG_PROMPT) rates = HAIKU_5_5_LONG
  const [inp, out, read, write] = rates
  return (
    (u.input_tokens * inp +
      u.output_tokens * out +
      u.cache_read_input_tokens * read +
      u.cache_creation_input_tokens * write) /
    1_000_000
  )
}

/** The request's context size: the next request re-sends all of it. */
export const contextOf = (u: Usage): number =>
  u.input_tokens + u.cache_read_input_tokens + u.cache_creation_input_tokens + u.output_tokens

/** The model's context window in tokens. */
export const windowOf = (model: string): number => (/haiku-4|claude-3/i.test(model) ? 200_000 : 1_000_000)

/** Whole percent of the model's window, capped at 100. */
export const ctxPercent = (tokens: number, model: string): number =>
  Math.min(100, Math.round((tokens / windowOf(model)) * 100))

/** True for a model id or display name of the Fable or Mythos family. */
export const isFable = (model: string): boolean => /fable|mythos/i.test(model)

/** "999", "41k", "1.2M". */
export function fmtTokens(n: number): string {
  if (n < 1000) return String(Math.round(n))
  const k = Math.round(n / 1000)
  return k < 1000 ? `${k}k` : `${(n / 1_000_000).toFixed(1)}M`
}

/** "$0.08" below $10, "$12.3" from $10. */
export function fmtCost(usd: number): string {
  return usd >= 10 || usd.toFixed(2) === '10.00' ? `$${usd.toFixed(1)}` : `$${usd.toFixed(2)}`
}
