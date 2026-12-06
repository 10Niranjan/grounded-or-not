import { useState } from 'react'
import type { RequiredFactResult } from '@/core/check.ts'

export function RequiredFacts(props: {
  results: RequiredFactResult[]
  onChange: (facts: string[]) => void
}) {
  const [draft, setDraft] = useState('')
  const facts = props.results.map((r) => r.fact)
  const missing = props.results.filter((r) => !r.covered).length

  const add = () => {
    const fact = draft.trim()
    if (!fact || facts.includes(fact)) return
    props.onChange([...facts, fact])
    setDraft('')
  }

  return (
    <section className="border-t border-ink pt-3">
      <div className="flex items-baseline justify-between gap-4">
        <h2 className="label text-ink!">Must mention</h2>
        <p className="label">
          {props.results.length === 0
            ? 'Optional'
            : missing === 0
              ? 'Nothing left out'
              : `${missing} of ${props.results.length} left out`}
        </p>
      </div>
      <p className="mt-2 max-w-[62ch] font-serif text-[0.95rem] text-ink-soft">
        A grounded answer can still be incomplete. List the facts a good reply has to include and the checker looks for each one in the answer.
      </p>

      {props.results.length > 0 && (
        <ul className="mt-4">
          {props.results.map((r) => (
            <li key={r.fact} className="group flex items-baseline gap-3 border-b border-rule py-2.5">
              <span
                className="label w-16 shrink-0 font-medium"
                style={{ color: r.covered ? 'var(--color-supported)' : 'var(--color-unsupported)' }}
              >
                {r.covered ? 'Present' : 'Missing'}
              </span>
              <span className={`flex-1 font-serif ${r.covered ? 'text-ink-soft' : ''}`}>{r.fact}</span>
              <span className="font-mono text-[0.7rem] text-ink-faint tabular-nums">{Math.floor(r.score * 100)}%</span>
              <button
                type="button"
                aria-label={`Remove "${r.fact}"`}
                onClick={() => props.onChange(facts.filter((f) => f !== r.fact))}
                className="cursor-pointer px-1 font-mono text-sm text-ink-faint opacity-60 transition-opacity group-hover:opacity-100 hover:text-ink"
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}

      <form
        className="mt-3 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          add()
        }}
      >
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="e.g. Customers must contact support with their order number."
          aria-label="Add a fact the answer must mention"
          className="min-w-0 flex-1 border-b border-rule bg-transparent py-2 font-serif text-[0.95rem] outline-none placeholder:text-ink-faint focus:border-ink"
        />
        <button type="submit" className="label cursor-pointer border border-ink px-3 text-ink! transition-colors hover:bg-ink hover:text-paper!">
          Add
        </button>
      </form>
    </section>
  )
}
