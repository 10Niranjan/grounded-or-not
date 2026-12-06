import type { ReactNode } from 'react'
import type { ClaimResult } from '@/core/check.ts'
import type { Span } from '@/core/text.ts'
import { VERDICT_META } from './verdicts.ts'

/** Cut `text` into the given spans plus the untouched gaps between them. */
function interleave<T extends Pick<Span, 'start' | 'end'>>(
  text: string,
  spans: T[],
  render: (span: T, slice: string) => ReactNode,
): ReactNode[] {
  const out: ReactNode[] = []
  let cursor = 0
  for (const span of [...spans].sort((a, b) => a.start - b.start)) {
    if (span.start > cursor) out.push(text.slice(cursor, span.start))
    out.push(render(span, text.slice(span.start, span.end)))
    cursor = span.end
  }
  if (cursor < text.length) out.push(text.slice(cursor))
  return out
}

export function Panel(props: {
  label: string
  meta?: ReactNode
  editing: boolean
  onToggleEdit: () => void
  children: ReactNode
}) {
  return (
    <section className="flex min-w-0 flex-col border-t border-ink">
      <header className="flex items-baseline justify-between gap-4 py-3">
        <h2 className="label text-ink!">{props.label}</h2>
        <div className="flex items-baseline gap-4">
          {props.meta && <span className="label">{props.meta}</span>}
          <button
            type="button"
            onClick={props.onToggleEdit}
            className="label cursor-pointer underline decoration-rule underline-offset-4 transition-colors hover:text-ink hover:decoration-ink"
          >
            {props.editing ? 'Done' : 'Edit'}
          </button>
        </div>
      </header>
      {props.children}
    </section>
  )
}

export function Editor(props: { value: string; onChange: (v: string) => void; label: string }) {
  return (
    <textarea
      aria-label={props.label}
      autoFocus
      value={props.value}
      onChange={(e) => props.onChange(e.target.value)}
      spellCheck={false}
      className="min-h-64 w-full resize-y rounded-sm border border-rule bg-paper-deep/60 p-4 font-serif text-[1.0625rem] leading-relaxed text-ink outline-none focus:border-ink [field-sizing:content]"
    />
  )
}

export function AnnotatedAnswer(props: {
  text: string
  claims: ClaimResult[]
  skipped: Span[]
  active: number | null
  onHover: (id: number | null) => void
  onPin: (id: number) => void
}) {
  type Piece = (ClaimResult & { kind: 'claim' }) | (Span & { kind: 'skip' })
  const pieces: Piece[] = [
    ...props.claims.map((c) => ({ ...c, kind: 'claim' as const })),
    ...props.skipped.map((s) => ({ ...s, kind: 'skip' as const })),
  ]

  if (!props.text.trim()) {
    return <p className="font-serif text-lg text-ink-faint italic">No answer yet. Choose Edit to write one.</p>
  }

  return (
    <p className="font-serif text-[1.1875rem] leading-[1.85] whitespace-pre-wrap">
      {interleave(props.text, pieces, (p, slice) =>
        p.kind === 'skip' ? (
          <span key={`s${p.start}`} className="text-ink-faint" title="No factual content, not checked">
            {slice}
          </span>
        ) : (
          <span
            key={`c${p.id}`}
            role="button"
            tabIndex={0}
            aria-label={`Claim ${p.id + 1}: ${VERDICT_META[p.verdict].label}`}
            data-active={props.active === p.id}
            className={`mark mark-${p.verdict}`}
            onMouseEnter={() => props.onHover(p.id)}
            onMouseLeave={() => props.onHover(null)}
            onFocus={() => props.onHover(p.id)}
            onBlur={() => props.onHover(null)}
            onClick={() => props.onPin(p.id)}
            onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), props.onPin(p.id))}
          >
            {slice}
            <sup className="ml-0.5 font-mono text-[0.6rem] font-medium" style={{ color: VERDICT_META[p.verdict].color }}>
              {p.id + 1}
            </sup>
          </span>
        ),
      )}
    </p>
  )
}

export function ReferenceView(props: {
  text: string
  sentences: Span[]
  claims: ClaimResult[]
  active: ClaimResult | null
  onPin: (id: number) => void
}) {
  const citations = (i: number) => props.claims.filter((c) => c.evidence?.sentenceIds.includes(i))
  const sentences = props.sentences.map((s, i) => ({ ...s, i }))
  const focus = props.active?.evidence?.sentenceIds ?? null

  if (!props.text.trim()) {
    return <p className="font-serif text-lg text-ink-faint italic">No reference yet. Choose Edit to paste one.</p>
  }

  return (
    <div className="font-serif text-[1.0625rem] leading-[1.8] whitespace-pre-wrap text-ink">
      {interleave(props.text, sentences, (s, slice) => {
        const heading = /^#+\s*/.exec(slice)
        const lit = focus?.includes(s.i) ?? false
        const color = lit && props.active ? VERDICT_META[props.active.verdict].color : undefined
        return (
          <span
            key={s.i}
            id={`ref-${s.i}`}
            className="rounded-[2px] transition-[opacity,background-color] duration-200"
            style={{
              opacity: focus && !lit ? 0.38 : 1,
              background: color ? `color-mix(in srgb, ${color} 13%, transparent)` : undefined,
              boxShadow: color ? `-3px 0 0 ${color}` : undefined,
            }}
          >
            {heading ? (
              <span className="font-display text-[1.65rem] leading-tight">{slice.slice(heading[0].length)}</span>
            ) : (
              slice
            )}
            {citations(s.i).map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => props.onPin(c.id)}
                title={`Cited by claim ${c.id + 1}`}
                className="ml-1 cursor-pointer align-super font-mono text-[0.6rem] font-medium hover:underline"
                style={{ color: VERDICT_META[c.verdict].color }}
              >
                [{c.id + 1}]
              </button>
            ))}
          </span>
        )
      })}
    </div>
  )
}
