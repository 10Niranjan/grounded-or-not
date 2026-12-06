import type { Overall, Verdict } from './core/check.ts'

export interface Case {
  id: string
  title: string
  answer: string
  required?: string[]
  /** Set on cases the checker is known to get wrong; the text says why. */
  knownFailure?: string
  expect: {
    claims: Verdict[]
    overall: Overall
    required?: boolean[]
  }
}

export interface CaseFile {
  /** Reference document, relative to the cases folder */
  reference: string
  cases: Case[]
}
