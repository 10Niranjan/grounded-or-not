import type { Overall, Report, Verdict } from '@/core/check.ts'

export const VERDICT_META: Record<Verdict, { label: string; color: string; hint: string }> = {
  supported: { label: 'Supported', color: 'var(--color-supported)', hint: 'Every word and number is in the reference' },
  partial: { label: 'Partial', color: 'var(--color-partial)', hint: 'The core is there; some details are not' },
  unsupported: { label: 'Unsupported', color: 'var(--color-unsupported)', hint: 'The reference does not say this' },
  contradicted: { label: 'Contradicts', color: 'var(--color-contradicted)', hint: 'The reference says otherwise' },
}

export const OVERALL_LABEL: Record<Overall, string> = {
  grounded: 'Grounded.',
  'partially-grounded': 'Partly grounded.',
  ungrounded: 'Not grounded.',
  contradicts: 'Contradicts the source.',
  'off-topic': 'Off topic.',
  empty: 'Nothing to check yet.',
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

export function overallSentence(report: Report): string {
  const missing = report.required.filter((r) => !r.covered).length
  const sentence = claimSentence(report)
  return missing === 0 || report.overall === 'empty'
    ? sentence
    : `${sentence} It also leaves out ${missing} of ${plural(report.required.length, 'required fact')}.`
}

function claimSentence(report: Report): string {
  const n = report.claims.length
  const { supported, contradicted } = report.counts
  switch (report.overall) {
    case 'grounded':
      return n === 1 ? 'The one claim made is backed by the reference.' : `All ${n} claims are backed by the reference.`
    case 'partially-grounded':
      return `${supported} of ${plural(n, 'claim')} fully backed. The rest go beyond what the reference says.`
    case 'ungrounded':
      return 'The answer is on topic, but none of its claims are backed by the reference.'
    case 'contradicts':
      return `${plural(contradicted, 'claim')} ${contradicted === 1 ? 'states' : 'state'} the opposite of the reference.`
    case 'off-topic':
      return 'The answer talks about things the reference does not cover at all.'
    case 'empty':
      return 'Write or paste an answer to see each claim checked.'
  }
}
