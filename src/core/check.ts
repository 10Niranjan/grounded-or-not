/**
 * Groundedness checker.
 *
 *   check(reference, answer) -> one verdict per claim in the answer.
 *
 * Pipeline, per claim (= sentence of the answer):
 *   1. Evidence: find the reference sentence (or adjacent pair) that covers the
 *      most of the claim's content words, weighting rare words higher (IDF over
 *      the reference, so words the reference never uses weigh the most).
 *   2. Quantities: every number in the claim must be found in the evidence with
 *      the same unit. Same unit, different value = contradiction.
 *   3. Polarity: a negation on one side only, on a well-matched sentence, is a
 *      contradiction ("gift cards can be returned" vs "...are not eligible").
 *   4. Verdict from coverage + the two checks above.
 *
 * It is lexical by design: no model, no API, fully explainable. See README for
 * where that breaks down.
 */
import {
  contentTerms,
  extractQuantities,
  hasNegation,
  splitSentences,
  type Quantity,
  type Span,
  type Term,
} from './text.ts'

export type Verdict = 'supported' | 'partial' | 'unsupported' | 'contradicted'
export type Overall =
  | 'grounded'
  | 'partially-grounded'
  | 'ungrounded'
  | 'contradicts'
  | 'off-topic'
  | 'empty'

export const VERDICTS: readonly Verdict[] = ['supported', 'partial', 'unsupported', 'contradicted']

/** Tuned on the cases in /cases; see README "Thresholds". */
export const THRESHOLDS = {
  /** coverage at or above this, with every number confirmed, is supported */
  supported: 0.75,
  /** coverage at or above this is at least partly supported */
  partial: 0.4,
  /** below this for every claim, the answer is about something else */
  offTopic: 0.2,
  /** a sentence must cover this much of a claim on its own to join an evidence pair */
  pairMember: 0.3,
  /** a required fact counts as present in the answer at this coverage */
  required: 0.6,
} as const

export interface Conflict {
  answer: string
  reference: string
}

export interface ClaimResult {
  id: number
  text: string
  start: number
  end: number
  verdict: Verdict
  /** Weighted share of the claim's content words found in the evidence, 0..1 */
  score: number
  /** Best-matching reference text; null when nothing overlaps */
  evidence: (Span & { sentenceIds: number[] }) | null
  /** Claim words the evidence does not contain, as written in the answer */
  missingTerms: string[]
  /** Numbers that disagree with the evidence */
  conflicts: Conflict[]
  /** Numbers the evidence does not state */
  unverifiedNumbers: string[]
  /** Negated on one side, not the other */
  negationMismatch: boolean
  /** One-line human explanation of the verdict */
  reason: string
}

export interface RequiredFactResult {
  fact: string
  covered: boolean
  score: number
}

export interface Report {
  overall: Overall
  claims: ClaimResult[]
  /** Answer sentences with no factual content ("Thanks for reaching out!") */
  skipped: Span[]
  referenceSentences: Span[]
  required: RequiredFactResult[]
  counts: Record<Verdict, number>
}

export interface CheckOptions {
  /** Facts the answer must mention; reported as covered or missing */
  required?: string[]
}

// ---------------------------------------------------------------- internals

interface Sentence extends Span {
  id: number
  stems: Set<string>
  quantities: Quantity[]
  negated: boolean
}

type Idf = (stem: string) => number

function buildIdf(sentences: Sentence[]): Idf {
  const df = new Map<string, number>()
  for (const s of sentences) for (const t of s.stems) df.set(t, (df.get(t) ?? 0) + 1)
  const n = sentences.length
  return (t) => Math.log((n + 1) / ((df.get(t) ?? 0) + 1)) + 1
}

function coverage(terms: Term[], stems: Set<string>, idf: Idf): number {
  let total = 0
  let hit = 0
  for (const t of terms) {
    const w = idf(t.stem)
    total += w
    if (stems.has(t.stem)) hit += w
  }
  return total === 0 ? 0 : hit / total
}

interface Evidence {
  sentences: Sentence[]
  stems: Set<string>
  score: number
}

function findEvidence(terms: Term[], ref: Sentence[], idf: Idf): Evidence | null {
  let best: Evidence | null = null
  const consider = (sentences: Sentence[]) => {
    const stems = new Set(sentences.flatMap((s) => [...s.stems]))
    const score = coverage(terms, stems, idf)
    if (!best || score > best.score + 1e-9) best = { sentences, stems, score }
  }
  ref.forEach((s, i) => {
    consider([s])
    // A claim often fuses two neighbouring policy sentences. Only allow the pair
    // when each half carries real weight on its own, so two unrelated sentences
    // cannot be stitched together into "support".
    const next = ref[i + 1]
    if (
      next &&
      coverage(terms, s.stems, idf) >= THRESHOLDS.pairMember &&
      coverage(terms, next.stems, idf) >= THRESHOLDS.pairMember
    ) {
      consider([s, next])
    }
  })
  return best
}

function sameQuantity(a: Quantity, b: Quantity): boolean {
  return a.unit === b.unit && Math.abs(a.value - b.value) < 1e-9
}

/** "5 business days" and "30 days" are the same kind of amount: comparable, never equal. */
const kind = (unit: string) => unit.replace(/^business /, '')

function checkQuantities(claim: Quantity[], evidence: Quantity[], wholeReference: Quantity[]) {
  const conflicts: Conflict[] = []
  const unverified: string[] = []
  for (const q of claim) {
    if (q.unit === '#') {
      if (!wholeReference.some((r) => r.value === q.value)) unverified.push(q.text)
      continue
    }
    if (evidence.some((e) => sameQuantity(e, q))) continue
    const rival = evidence.find((e) => kind(e.unit) === kind(q.unit))
    if (rival) conflicts.push({ answer: q.text, reference: rival.text })
    // Only the evidence counts. The same number elsewhere in the reference is about
    // something else ("30 days" is the return window, not the refund time).
    else unverified.push(q.text)
  }
  return { conflicts, unverified }
}

function explain(c: Omit<ClaimResult, 'reason' | 'id'>): string {
  const pct = `${Math.floor(c.score * 100)}%`
  switch (c.verdict) {
    case 'contradicted':
      if (c.conflicts.length) {
        const [first] = c.conflicts
        return `Answer says "${first!.answer}"; the reference says "${first!.reference}".`
      }
      return 'Matches a reference sentence but flips its negation.'
    case 'supported':
      return `Every content word and number is in the reference (${pct} match).`
    case 'partial': {
      const extras = [...c.unverifiedNumbers, ...c.missingTerms].slice(0, 4)
      return `Core claim is in the reference (${pct}), but not: ${extras.map((x) => `"${x}"`).join(', ')}.`
    }
    case 'unsupported':
      return c.score === 0
        ? 'Nothing in the reference matches this claim.'
        : `Only ${pct} of this claim appears in the reference.`
  }
}

/**
 * Quantities take part in matching as pseudo-terms for their kind ("#day"), so a
 * claim about "2 weeks" leans toward the sentence that talks about days. The value
 * itself is compared later; here only the kind of amount matters.
 */
const unitTerm = (q: Quantity): Term | null =>
  q.unit === '#' ? null : { stem: `#${kind(q.unit)}`, surface: q.text }

const termsOf = (text: string, quantities: Quantity[]): Term[] => [
  ...contentTerms(text),
  ...quantities.map(unitTerm).filter((t): t is Term => t !== null),
]

function prepare(text: string): Sentence[] {
  return splitSentences(text).map((s, id) => {
    const quantities = extractQuantities(s.text)
    return {
      ...s,
      id,
      stems: new Set(termsOf(s.text, quantities).map((t) => t.stem)),
      quantities,
      negated: hasNegation(s.text),
    }
  })
}

function overallVerdict(claims: ClaimResult[]): Overall {
  if (claims.length === 0) return 'empty'
  if (claims.some((c) => c.verdict === 'contradicted')) return 'contradicts'
  if (claims.every((c) => c.verdict === 'supported')) return 'grounded'
  if (claims.every((c) => c.score < THRESHOLDS.offTopic)) return 'off-topic'
  if (claims.every((c) => c.verdict === 'unsupported')) return 'ungrounded'
  return 'partially-grounded'
}

// ---------------------------------------------------------------- public

export function check(reference: string, answer: string, options: CheckOptions = {}): Report {
  const ref = prepare(reference)
  const idf = buildIdf(ref)
  const refQuantities = ref.flatMap((s) => s.quantities)

  const claims: ClaimResult[] = []
  const skipped: Span[] = []

  for (const sentence of splitSentences(answer)) {
    const quantities = extractQuantities(sentence.text)
    const terms = termsOf(sentence.text, quantities)
    if (terms.length === 0 && quantities.length === 0) {
      skipped.push(sentence)
      continue
    }

    const ev = findEvidence(terms, ref, idf)
    const score = ev?.score ?? 0
    const usable = ev && score > 0 ? ev : null

    // A number can only disagree with a sentence that is about the same thing.
    const onTopic = usable !== null && score >= THRESHOLDS.partial
    const { conflicts, unverified } = checkQuantities(
      quantities,
      onTopic ? usable.sentences.flatMap((s) => s.quantities) : [],
      refQuantities,
    )
    const negationMismatch = onTopic && hasNegation(sentence.text) !== usable.sentences.some((s) => s.negated)

    let verdict: Verdict
    if (conflicts.length > 0 || negationMismatch) verdict = 'contradicted'
    else if (score >= THRESHOLDS.supported && unverified.length === 0) verdict = 'supported'
    else if (score >= THRESHOLDS.partial) verdict = 'partial'
    else verdict = 'unsupported'

    const first = usable?.sentences[0]
    const last = usable?.sentences.at(-1)
    const result = {
      text: sentence.text,
      start: sentence.start,
      end: sentence.end,
      verdict,
      score,
      evidence:
        first && last
          ? {
              text: reference.slice(first.start, last.end),
              start: first.start,
              end: last.end,
              sentenceIds: usable!.sentences.map((s) => s.id),
            }
          : null,
      // Numbers get their own explanation (conflicts / unverifiedNumbers).
      missingTerms: terms.filter((t) => !t.stem.startsWith('#') && !usable?.stems.has(t.stem)).map((t) => t.surface),
      conflicts,
      unverifiedNumbers: unverified,
      negationMismatch,
    }
    claims.push({ id: claims.length, ...result, reason: explain(result) })
  }

  const answerStems = new Set(claims.flatMap((c) => termsOf(c.text, extractQuantities(c.text)).map((t) => t.stem)))
  const answerQuantities = extractQuantities(answer)
  const required = (options.required ?? [])
    .map((f) => f.trim())
    .filter(Boolean)
    .map((fact) => {
      const score = coverage(contentTerms(fact), answerStems, idf)
      const numbersPresent = extractQuantities(fact).every((q) =>
        answerQuantities.some((a) => sameQuantity(a, q)),
      )
      return { fact, score, covered: score >= THRESHOLDS.required && numbersPresent }
    })

  const counts = Object.fromEntries(VERDICTS.map((v) => [v, 0])) as Record<Verdict, number>
  for (const c of claims) counts[c.verdict]++

  return {
    overall: overallVerdict(claims),
    claims,
    skipped,
    referenceSentences: ref.map(({ text, start, end }) => ({ text, start, end })),
    required,
    counts,
  }
}
