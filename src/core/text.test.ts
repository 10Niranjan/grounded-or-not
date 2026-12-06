import { describe, expect, it } from 'vitest'
import { contentTerms, extractQuantities, hasNegation, normalizeNumberWords, splitSentences, stem } from './text.ts'

describe('splitSentences', () => {
  it('splits on terminators and line breaks, keeping offsets into the original', () => {
    const text = 'Refunds take 5 days. Exchanges are free!\n- Gift cards excluded'
    const spans = splitSentences(text)
    expect(spans.map((s) => s.text)).toEqual(['Refunds take 5 days.', 'Exchanges are free!', '- Gift cards excluded'])
    for (const s of spans) expect(text.slice(s.start, s.end)).toBe(s.text)
  })

  it('does not split decimals, abbreviations or initials', () => {
    const spans = splitSentences('A fee of $4.99 applies, e.g. for J. Smith in the U.S. office. Done.')
    expect(spans).toHaveLength(2)
  })

  it('treats semicolons as claim boundaries and drops empty fragments', () => {
    expect(splitSentences('Returns are free; exchanges are not. ...').map((s) => s.text)).toEqual([
      'Returns are free;',
      'exchanges are not.',
    ])
  })
})

describe('stem', () => {
  it.each([
    ['returns', 'returned'],
    ['shipping', 'shipped'],
    ['purchase', 'purchased'],
    ['refunds', 'refunded'],
    ['items', 'item'],
    ['policies', 'policy'],
  ])('%s ~ %s', (a, b) => expect(stem(a)).toBe(stem(b)))

  it('keeps words that only look plural', () => {
    expect(stem('business')).toBe('business')
  })
})

describe('contentTerms', () => {
  it('drops stopwords, filler and bare numbers but keeps "free"', () => {
    const terms = contentTerms('Thanks for reaching out! Shipping is free for 30 days.').map((t) => t.surface)
    expect(terms).toEqual(['shipping', 'free', 'days'])
  })
})

describe('quantities', () => {
  it('normalizes number words', () => {
    expect(normalizeNumberWords('thirty days, forty-five minutes, a week, one of us')).toBe(
      '30 days, 45 minutes, 1 week, one of us',
    )
  })

  it('canonicalizes units so equivalent amounts compare equal', () => {
    const [weeks] = extractQuantities('within two weeks')
    const [days] = extractQuantities('within 14 days')
    expect(weeks).toMatchObject({ value: 14, unit: 'day' })
    expect(days).toMatchObject({ value: 14, unit: 'day' })
  })

  it('distinguishes business days, percentages, currency and counted nouns', () => {
    expect(extractQuantities('5 business days, 10% fee, $4.99, up to 3 items').map((q) => [q.value, q.unit])).toEqual([
      [5, 'business day'],
      [10, 'percent'],
      [4.99, 'usd'],
      [3, 'item'],
    ])
  })
})

describe('hasNegation', () => {
  it.each([
    ['Gift cards are not eligible.', true],
    ["We can't refund that.", true],
    ['Non-refundable items.', true],
    ['Gift cards are eligible.', false],
  ])('%s -> %s', (text, expected) => expect(hasNegation(text)).toBe(expected))
})
