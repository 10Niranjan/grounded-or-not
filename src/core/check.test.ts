import { execFileSync } from 'node:child_process'
import { describe, expect, it } from 'vitest'
import { loadCases } from '../cases.node.ts'
import { check } from './check.ts'

const { reference, file } = loadCases()

const outcome = (answer: string, required?: string[]) => {
  const r = check(reference, answer, { required })
  return { claims: r.claims.map((c) => c.verdict), overall: r.overall, required: r.required.map((q) => q.covered) }
}

describe('example cases', () => {
  for (const c of file.cases) {
    const expected = {
      claims: c.expect.claims,
      overall: c.expect.overall,
      required: c.expect.required ?? [],
    }
    // Known misses are asserted to still fail: if a change fixes one, this test
    // flips red and the case should be promoted to a normal one.
    const test = c.knownFailure ? it.fails : it
    test(`${c.id}: ${c.title}`, () => {
      expect(outcome(c.answer, c.required)).toEqual(expected)
    })
  }
})

describe('explanations', () => {
  it('names both numbers when they conflict', () => {
    const [claim] = check(reference, 'Unused items can be returned within 2 weeks of delivery.').claims
    expect(claim!.verdict).toBe('contradicted')
    expect(claim!.conflicts).toEqual([{ answer: '2 weeks', reference: '30 days' }])
  })

  it('points at the evidence span in the reference', () => {
    const [claim] = check(reference, 'A restocking fee of 10% applies to opened electronics.').claims
    expect(claim!.verdict).toBe('supported')
    expect(reference.slice(claim!.evidence!.start, claim!.evidence!.end)).toBe(claim!.evidence!.text)
    expect(claim!.evidence!.text).toContain('restocking fee')
  })

  it('uses the kind of number to pick evidence', () => {
    // "arrive" alone would point at the return-shipping sentence ("arrived damaged").
    const [claim] = check(reference, 'Refunds arrive within 2 weeks.').claims
    expect(claim!.evidence!.text).toMatch(/^Refunds are issued/)
  })

  it('does not report a number conflict against an unrelated sentence', () => {
    const [claim] = check(reference, 'We will email you a 15% discount code.').claims
    expect(claim!.verdict).toBe('unsupported')
    expect(claim!.conflicts).toEqual([])
    expect(claim!.unverifiedNumbers).toEqual(['15%'])
  })

  it('checks a number against its evidence, not against the whole reference', () => {
    // "30 days" is in the policy, but as the return window. Refunds take 5 business days.
    const [claim] = check(reference, 'Refunds are issued to the original payment method within 30 days.').claims
    expect(claim!.verdict).toBe('contradicted')
    expect(claim!.conflicts).toEqual([{ answer: '30 days', reference: '5 business days' }])
  })

  it('lists the words the reference does not contain', () => {
    const [claim] = check(reference, 'Refunds are issued to the original payment method within 5 business days by courier pigeon.').claims
    expect(claim!.verdict).toBe('partial')
    expect(claim!.missingTerms).toEqual(['courier', 'pigeon'])
  })
})

describe('edge cases', () => {
  it('handles empty input', () => {
    expect(check('', '').overall).toBe('empty')
    expect(check(reference, '   ').claims).toEqual([])
    expect(check('', 'Refunds take 5 days.').claims[0]!.verdict).toBe('unsupported')
  })

  it('skips pleasantries instead of judging them', () => {
    const r = check(reference, 'Thanks for reaching out! Hope this helps.')
    expect(r.claims).toHaveLength(0)
    expect(r.skipped).toHaveLength(2)
  })

  it('is deterministic', () => {
    const answer = file.cases[5]!.answer
    expect(check(reference, answer)).toEqual(check(reference, answer))
  })
})

describe('CLI', () => {
  const run = (...args: string[]) =>
    execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'src/cli.ts', ...args], {
      encoding: 'utf8',
      env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0' },
    })

  it('runs every case with exit code 0', () => {
    expect(run()).toContain('All cases behave as documented')
  })

  it('emits a JSON report for a single answer', () => {
    const out = JSON.parse(run('--doc', 'cases/policy.md', '--answer', 'Gift cards can be returned.', '--json'))
    expect(out.overall).toBe('contradicts')
  })

  it('rejects a file path that does not exist instead of checking the path as text', () => {
    expect(() => run('--doc', 'no-such-policy.md', '--answer', 'Refunds take 5 days.')).toThrow(/File not found/)
  })
})
