/**
 * npm run check                                  run every example case, show pass/fail
 * npm run check -- --doc policy.md --answer "…"  check one answer (text or file path)
 *   --require "fact"   a fact the answer must mention (repeatable)
 *   --json             machine-readable report
 */
import { existsSync, readFileSync } from 'node:fs'
import { parseArgs, styleText } from 'node:util'
import { check, type Report, type Verdict } from './core/check.ts'
import { loadCases } from './cases.node.ts'

type Style = Parameters<typeof styleText>[0]
const paint = (style: Style, text: string) => styleText(style, text, { stream: process.stdout })

const VERDICT_STYLE: Record<Verdict, Style> = {
  supported: 'green',
  partial: 'yellow',
  unsupported: 'magenta',
  contradicted: ['red', 'bold'],
}

const readArg = (value: string) => (existsSync(value) ? readFileSync(value, 'utf8') : value)

function printReport(report: Report) {
  const { overall, claims, counts, required } = report
  const tally = Object.entries(counts)
    .filter(([, n]) => n > 0)
    .map(([v, n]) => `${n} ${v}`)
    .join(' · ')
  console.log(`\n${paint('bold', overall.toUpperCase().replace('-', ' '))}  ${paint('dim', tally)}\n`)

  for (const c of claims) {
    const label = paint(VERDICT_STYLE[c.verdict], c.verdict.toUpperCase().padEnd(12))
    const score = paint('dim', `${String(Math.floor(c.score * 100)).padStart(3)}%`)
    console.log(` ${String(c.id + 1).padStart(2)}  ${label} ${score}  ${c.text}`)
    console.log(paint('dim', `                       ${c.reason}`))
    if (c.evidence) console.log(paint('dim', `                       ↳ "${c.evidence.text.replace(/\s+/g, ' ')}"`))
  }
  for (const r of required) {
    const mark = r.covered ? paint('green', 'present') : paint('red', 'MISSING')
    console.log(` ${mark}  ${r.fact}`)
  }
  if (report.skipped.length) {
    console.log(paint('dim', `\n skipped (no factual content): ${report.skipped.map((s) => s.text).join(' | ')}`))
  }
  console.log()
}

function runCases(): number {
  const { reference, file } = loadCases()
  let unexpected = 0
  for (const c of file.cases) {
    const report = check(reference, c.answer, { required: c.required })
    const got = report.claims.map((x) => x.verdict)
    const pass =
      JSON.stringify(got) === JSON.stringify(c.expect.claims) &&
      report.overall === c.expect.overall &&
      (!c.expect.required || JSON.stringify(report.required.map((r) => r.covered)) === JSON.stringify(c.expect.required))

    const status = pass
      ? paint('green', 'pass ')
      : c.knownFailure
        ? paint('yellow', 'known')
        : paint(['red', 'bold'], 'FAIL ')
    if (!pass && !c.knownFailure) unexpected++

    console.log(`${status} ${c.title.padEnd(30)} ${paint('dim', `expected ${c.expect.claims.join(', ')}`)}`)
    if (!pass) console.log(paint('dim', `      got      ${got.join(', ')} (${report.overall})`))
  }
  console.log(
    unexpected === 0
      ? paint('green', `\nAll cases behave as documented (known misses are listed in README).`)
      : paint('red', `\n${unexpected} case(s) failed unexpectedly.`),
  )
  return unexpected === 0 ? 0 : 1
}

const { values } = parseArgs({
  options: {
    doc: { type: 'string' },
    answer: { type: 'string' },
    require: { type: 'string', multiple: true },
    json: { type: 'boolean', default: false },
    help: { type: 'boolean', short: 'h', default: false },
  },
})

if (values.help) {
  console.log('usage: npm run check [-- --doc <file|text> --answer <file|text> [--require <fact>]... [--json]]')
} else if (!values.doc && !values.answer) {
  process.exitCode = runCases()
} else if (!values.doc || !values.answer) {
  console.error('Both --doc and --answer are needed. Run with --help for usage.')
  process.exitCode = 2
} else {
  const report = check(readArg(values.doc), readArg(values.answer), { required: values.require })
  if (values.json) console.log(JSON.stringify(report, null, 2))
  else printReport(report)
}
