import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { CaseFile } from './cases.ts'

export const CASES_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'cases')

export function loadCases(): { reference: string; file: CaseFile } {
  const file = JSON.parse(readFileSync(join(CASES_DIR, 'cases.json'), 'utf8')) as CaseFile
  return { reference: readFileSync(join(CASES_DIR, file.reference), 'utf8'), file }
}
