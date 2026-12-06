import { THRESHOLDS, type ClaimResult } from '@/core/check.ts'
import { VERDICT_META } from './verdicts.ts'

/** Coverage bar with the two thresholds marked, so the verdict is visibly earned. */
function Meter({ claim }: { claim: ClaimResult }) {
  const pct = Math.floor(claim.score * 100)
  return (
    <div className="w-full" title={`${pct}% of the claim's weighted words appear in the evidence`}>
      <div className="relative h-1 rounded-full bg-rule">
        <div
          className="absolute inset-y-0 left-0 rounded-full transition-[width] duration-500"
          style={{ width: `${pct}%`, background: VERDICT_META[claim.verdict].color }}
        />
        {[THRESHOLDS.partial, THRESHOLDS.supported].map((t) => (
          <div key={t} className="absolute -top-1 h-3 w-px bg-ink-faint" style={{ left: `${t * 100}%` }} />
        ))}
      </div>
      <p className="mt-1.5 font-mono text-[0.7rem] text-ink-soft tabular-nums">{pct}% match</p>
    </div>
  )
}

export function Ledger(props: {
  claims: ClaimResult[]
  active: number | null
  pinned: number | null
  onHover: (id: number | null) => void
  onPin: (id: number) => void
}) {
  if (props.claims.length === 0) return null

  return (
    <section className="border-t border-ink pt-3">
      <div className="flex items-baseline justify-between">
        <h2 className="label text-ink!">Claim by claim</h2>
        <p className="label hidden sm:block">Ticks on each bar: partial at {THRESHOLDS.partial * 100}%, supported at {THRESHOLDS.supported * 100}%</p>
      </div>
      <ol className="mt-2">
        {props.claims.map((c, i) => {
          const meta = VERDICT_META[c.verdict]
          const extras = c.verdict === 'supported' ? [] : c.missingTerms
          return (
            <li
              key={`${c.id}-${c.text}`}
              role="button"
              tabIndex={0}
              aria-pressed={props.pinned === c.id}
              onMouseEnter={() => props.onHover(c.id)}
              onMouseLeave={() => props.onHover(null)}
              onClick={() => props.onPin(c.id)}
              onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), props.onPin(c.id))}
              className="rise grid cursor-pointer grid-cols-[2rem_1fr] gap-x-4 gap-y-3 border-b border-rule py-5 transition-colors md:grid-cols-[2.5rem_8.5rem_1fr_9rem]"
              style={{
                animationDelay: `${i * 60}ms`,
                background: props.active === c.id ? 'color-mix(in srgb, var(--color-paper-deep) 80%, transparent)' : undefined,
              }}
            >
              <span className="pl-1 font-mono text-sm text-ink-faint tabular-nums">{String(c.id + 1).padStart(2, '0')}</span>

              <span className="label self-start font-medium md:pt-1" style={{ color: meta.color }}>
                <span aria-hidden className="mr-1.5 inline-block size-2 rounded-full align-[0.05em]" style={{ background: meta.color }} />
                {meta.label}
              </span>

              <div className="col-span-2 min-w-0 md:col-span-1">
                <p className="font-serif text-[1.0625rem] leading-snug">{c.text}</p>
                <p className="mt-1.5 font-serif text-[0.95rem] text-ink-soft italic">{c.reason}</p>

                {(c.conflicts.length > 0 || extras.length > 0) && (
                  <p className="mt-2 flex flex-wrap gap-1.5">
                    {c.conflicts.map((x) => (
                      <span key={x.answer} className="rounded-sm px-1.5 py-0.5 font-mono text-[0.7rem]" style={{ background: 'color-mix(in srgb, var(--color-contradicted) 12%, transparent)', color: 'var(--color-contradicted)' }}>
                        {x.answer} ≠ {x.reference}
                      </span>
                    ))}
                    {extras.map((t) => (
                      <span key={t} className="rounded-sm bg-paper-deep px-1.5 py-0.5 font-mono text-[0.7rem] text-ink-soft line-through decoration-ink-faint">
                        {t}
                      </span>
                    ))}
                  </p>
                )}

                {c.evidence && c.verdict !== 'unsupported' && (
                  <blockquote className="mt-3 border-l-2 border-rule pl-3 font-serif text-[0.95rem] text-ink-soft">
                    <span className="label mr-2">Source</span>“{c.evidence.text.replace(/\s+/g, ' ')}”
                  </blockquote>
                )}
              </div>

              <div className="col-span-2 md:col-span-1 md:pt-2">
                <Meter claim={c} />
              </div>
            </li>
          )
        })}
      </ol>
    </section>
  )
}
