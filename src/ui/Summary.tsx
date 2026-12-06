import { VERDICTS, type Report } from '@/core/check.ts'
import CountUp from '@/components/reactbits/CountUp.tsx'
import DecryptedText from '@/components/reactbits/DecryptedText.tsx'
import { OVERALL_LABEL, VERDICT_META, overallSentence } from './verdicts.ts'

export function Summary({ report }: { report: Report }) {
  const total = report.claims.length

  return (
    <section aria-live="polite" className="grid gap-8 py-8 md:grid-cols-[1.25fr_1fr] md:items-end">
      <div>
        <p className="label mb-2">Verdict</p>
        <h2 className="font-display text-[clamp(2.25rem,4.2vw,3.4rem)] leading-[1.02] tracking-[-0.01em]">
          <DecryptedText
            text={OVERALL_LABEL[report.overall]}
            animateOn="view"
            sequential
            speed={28}
            characters="abcdefghijklmnopqrstuvwxyz"
            encryptedClassName="text-ink-faint"
          />
        </h2>
        <p className="mt-3 max-w-[46ch] font-serif text-lg text-ink-soft">{overallSentence(report)}</p>
      </div>

      <div>
        <dl className="grid grid-cols-4 gap-4">
          {VERDICTS.map((v) => (
            <div key={v} className="border-t-2 pt-2" style={{ borderColor: VERDICT_META[v].color }}>
              <dt className="label whitespace-nowrap">{VERDICT_META[v].label}</dt>
              <dd className="font-display text-4xl leading-tight" style={{ color: report.counts[v] ? undefined : 'var(--color-ink-faint)' }}>
                <CountUp to={report.counts[v]} duration={0.6} trigger="load" />
              </dd>
            </div>
          ))}
        </dl>
        <div className="mt-4 flex h-1.5 overflow-hidden rounded-full bg-rule" role="img" aria-label="Share of claims per verdict">
          {total > 0 &&
            VERDICTS.map((v) => (
              <div
                key={v}
                className="h-full transition-[width] duration-500 ease-out"
                style={{ width: `${(report.counts[v] / total) * 100}%`, background: VERDICT_META[v].color }}
              />
            ))}
        </div>
      </div>
    </section>
  )
}
