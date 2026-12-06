/**
 * Text primitives: sentence spans, tokens, a light stemmer, quantities, negation.
 * Everything here is deterministic and dependency-free so it runs the same in
 * Node (CLI, tests) and the browser (UI).
 */

export interface Span {
  text: string
  start: number
  end: number
}

// ---------------------------------------------------------------- sentences

const ABBREVIATIONS = new Set([
  'e.g', 'i.e', 'etc', 'vs', 'approx', 'mr', 'mrs', 'ms', 'dr', 'st',
  'inc', 'ltd', 'co', 'no', 'u.s', 'u.k', 'a.m', 'p.m',
])

const TERMINATORS = new Set(['.', '!', '?', ';'])

function endsWithAbbreviation(text: string, dot: number): boolean {
  const m = /([A-Za-z][A-Za-z.]*)$/.exec(text.slice(Math.max(0, dot - 12), dot))
  if (!m?.[1]) return false
  const word = m[1]
  return ABBREVIATIONS.has(word.toLowerCase()) || /^[A-Z]$/.test(word) // "J. Smith"
}

/**
 * Split text into sentence-like spans with character offsets into the original
 * string. Boundaries: line breaks, and . ! ? ; followed by whitespace or the end.
 * Decimals ("4.99"), abbreviations ("e.g.") and initials do not split.
 */
export function splitSentences(text: string): Span[] {
  const out: Span[] = []
  let start = 0

  const emit = (end: number) => {
    const raw = text.slice(start, end)
    const trimmed = raw.trim()
    if (/[\p{L}\p{N}]/u.test(trimmed)) {
      const s = start + (raw.length - raw.trimStart().length)
      out.push({ text: trimmed, start: s, end: s + trimmed.length })
    }
  }

  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!
    if (ch === '\n') {
      emit(i)
      start = i + 1
      continue
    }
    if (!TERMINATORS.has(ch)) continue

    let j = i + 1 // swallow "?!", "...", closing quotes and brackets
    while (j < text.length && /[.!?)\]"'’”]/.test(text[j]!)) j++
    if (j < text.length && !/\s/.test(text[j]!)) continue
    if (ch === '.' && endsWithAbbreviation(text, i)) continue

    emit(j)
    start = j
    i = j - 1
  }
  emit(text.length)
  return out
}

// ---------------------------------------------------------------- words

export function words(text: string): string[] {
  return text.toLowerCase().replace(/[‘’]/g, "'").match(/[a-z0-9]+(?:'[a-z]+)?/g) ?? []
}

const STOPWORDS = new Set(
  (
    // function words
    'a an the and or but if then so than that this these those there here ' +
    'of to in on at by for from with within into onto over under up down out off about as ' +
    'is are was were be been being am do does did done have has had having ' +
    'i me my we us our ours you your yours he him his she her it its they them their ' +
    'what which who whom whose when where why how all any both each every some such ' +
    'can could will would shall should may might must also just only very too more most ' +
    "it's that's there's we're we'll we've you're you'll you've they're i'm i'll let's " +
    'via per long once while after before until again further same own other ' +
    // negations are handled as polarity, not as content
    "not no nor never none neither without cannot can't won't don't doesn't didn't " +
    "isn't aren't wasn't weren't shouldn't wouldn't couldn't non " +
    // conversational filler common in support replies
    'thanks thank hi hello hey please sorry happy glad hope hopefully help helps ' +
    // ("free" is deliberately absent: "free shipping" is a classic invented perk)
    'reach reaching question questions assist know great sure absolutely ' +
    'certainly course definitely today anything else'
  ).split(/\s+/),
)

export const NEGATIONS = new Set([
  'not', 'no', 'never', 'none', 'nor', 'neither', 'without', 'cannot', 'non',
  "can't", "won't", "don't", "doesn't", "didn't", "isn't", "aren't",
  "wasn't", "weren't", "shouldn't", "wouldn't", "couldn't", 'ineligible', 'excluded',
])

/**
 * A deliberately small suffix stripper. It only needs to make inflections of the
 * same word collide (return/returns/returned, ship/shipping/shipped,
 * purchase/purchased); it does not need to produce real roots.
 */
export function stem(word: string): string {
  let w = word.replace(/'s$/, '')
  if (w.length <= 3 || /^\d/.test(w)) return w

  if (w.endsWith('ies') && w.length > 4) w = w.slice(0, -3) + 'y'
  else if (/(ss|x|ch|sh)es$/.test(w)) w = w.slice(0, -2)
  else if (w.endsWith('s') && !/(ss|us|is)$/.test(w)) w = w.slice(0, -1)

  if (w.endsWith('ied') && w.length > 4) w = w.slice(0, -3) + 'y'
  else if (w.endsWith('ing') && w.length > 5) w = w.slice(0, -3)
  else if (w.endsWith('ed') && w.length > 4) w = w.slice(0, -2)
  else if (w.endsWith('ly') && w.length > 4) w = w.slice(0, -2)

  if (/([b-df-hj-np-tv-z])\1$/.test(w) && !/(ll|ss|zz)$/.test(w)) w = w.slice(0, -1)
  if (w.endsWith('e') && w.length > 3) w = w.slice(0, -1)
  return w
}

export interface Term {
  stem: string
  surface: string
}

/** Content terms: no stopwords, no bare numbers (quantities are checked separately). */
export function contentTerms(text: string): Term[] {
  const seen = new Map<string, Term>()
  for (const w of words(normalizeNumberWords(text))) {
    if (STOPWORDS.has(w) || /^\d/.test(w) || w.length < 2) continue
    const s = stem(w)
    if (!seen.has(s)) seen.set(s, { stem: s, surface: w })
  }
  return [...seen.values()]
}

export function hasNegation(text: string): boolean {
  return words(text).some((w) => NEGATIONS.has(w) || /n't$/.test(w))
}

// ---------------------------------------------------------------- numbers

const SMALL: Record<string, number> = {
  two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16,
  seventeen: 17, eighteen: 18, nineteen: 19,
}
const TENS: Record<string, number> = {
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
}
const UNIT_WORDS = 'days?|weeks?|months?|years?|hours?|minutes?|business|working|calendar'

/**
 * "thirty" -> "30", "forty-five" -> "45", "two weeks" -> "2 weeks".
 * "one"/"a" become 1 only before a time unit, so "one of our agents" is left alone.
 */
export function normalizeNumberWords(text: string): string {
  const tens = Object.keys(TENS).join('|')
  const small = Object.keys(SMALL).join('|')
  return text
    .replace(new RegExp(`\\b(${tens})(?:[\\s-](one|${small}))?\\b`, 'gi'), (_, t: string, u?: string) => {
      const unit = u ? (u.toLowerCase() === 'one' ? 1 : SMALL[u.toLowerCase()]!) : 0
      return String(TENS[t.toLowerCase()]! + unit)
    })
    .replace(new RegExp(`\\b(${small})\\b`, 'gi'), (w: string) => String(SMALL[w.toLowerCase()]))
    .replace(new RegExp(`\\b(?:one|a|an)(?=[\\s-]+(?:${UNIT_WORDS})\\b)`, 'gi'), '1')
}

export interface Quantity {
  /** Canonical value, e.g. "2 weeks" -> 14 */
  value: number
  /** Canonical unit, e.g. "day", "business day", "percent", "usd", "item" */
  unit: string
  /** Text as written, for explanations */
  text: string
}

const UNITS: Record<string, [unit: string, factor: number]> = {
  day: ['day', 1], week: ['day', 7], month: ['month', 1], year: ['month', 12],
  hour: ['hour', 1], minute: ['minute', 1],
  percent: ['percent', 1], dollar: ['usd', 1], usd: ['usd', 1], euro: ['eur', 1],
  eur: ['eur', 1], pound: ['gbp', 1], gbp: ['gbp', 1], rupee: ['inr', 1], inr: ['inr', 1],
}
const CURRENCY: Record<string, string> = { $: 'usd', '€': 'eur', '£': 'gbp', '₹': 'inr' }

const QUANTITY_RE =
  /([$€£₹])?\s?(\d+(?:,\d{3})*(?:\.\d+)?)(\s?%|\s?per\s?cent\b)?(?:[\s-]+(business|working|calendar)?[\s-]*([a-z]+))?/gi

export function extractQuantities(text: string): Quantity[] {
  const out: Quantity[] = []
  for (const m of normalizeNumberWords(text).matchAll(QUANTITY_RE)) {
    const [whole, symbol, num, pct, qualifier, nextWord] = m
    const value = Number(num!.replace(/,/g, ''))
    let unit: string
    let factor = 1
    let keepsNextWord = true

    if (symbol) {
      unit = CURRENCY[symbol]!
      keepsNextWord = false
    } else if (pct) {
      unit = 'percent'
      keepsNextWord = false
    } else {
      const w = nextWord?.toLowerCase()
      const known = w ? UNITS[stem(w)] ?? UNITS[w] : undefined
      if (known) {
        ;[unit, factor] = known
        if (qualifier && unit === 'day' && !/calendar/i.test(qualifier)) unit = 'business day'
      } else if (w && !STOPWORDS.has(w)) {
        unit = stem(w) // "3 items" -> unit "item"
      } else {
        unit = '#'
        keepsNextWord = false
      }
    }
    const shown = keepsNextWord ? whole : (symbol ?? '') + num + (pct ?? '')
    out.push({ value: value * factor, unit, text: shown.trim() })
  }
  return out
}
