import { useDeferredValue, useEffect, useMemo, useState } from 'react'
import { check } from '@/core/check.ts'
import type { Case, CaseFile } from '@/cases.ts'
import casesJson from '../cases/cases.json'
import policy from '../cases/policy.md?raw'
import BlurText from '@/components/reactbits/BlurText.tsx'
import Noise from '@/components/reactbits/Noise.tsx'
import { AnnotatedAnswer, Editor, Panel, ReferenceView } from '@/ui/Documents.tsx'
import { Ledger } from '@/ui/Ledger.tsx'
import { RequiredFacts } from '@/ui/RequiredFacts.tsx'
import { Summary } from '@/ui/Summary.tsx'

const { cases } = casesJson as CaseFile
const examples = cases.filter((c) => !c.knownFailure)
const knownMisses = cases.filter((c) => c.knownFailure)

/** Deep link: /#mixed opens that example. */
const initial = cases.find((c) => c.id === window.location.hash.slice(1)) ?? cases[0]!

export default function App() {
  const [caseId, setCaseId] = useState<string | null>(initial.id)
  const [reference, setReference] = useState(policy)
  const [answer, setAnswer] = useState(initial.answer)
  const [required, setRequired] = useState<string[]>(initial.required ?? [])
  const [editing, setEditing] = useState<'reference' | 'answer' | null>(null)
  const [hovered, setHovered] = useState<number | null>(null)
  const [pinned, setPinned] = useState<number | null>(null)

  // The checker is synchronous and fast, but deferring keeps typing smooth on long documents.
  // Views that draw claim offsets must render the deferred text too, or they slice the
  // new text with the previous report's offsets for a frame.
  const deferredReference = useDeferredValue(reference)
  const deferredAnswer = useDeferredValue(answer)
  const report = useMemo(
    () => check(deferredReference, deferredAnswer, { required }),
    [deferredReference, deferredAnswer, required],
  )

  const active = hovered ?? pinned
  const activeClaim = report.claims.find((c) => c.id === active) ?? null
  const current = cases.find((c) => c.id === caseId)

  const load = (c: Case) => {
    history.replaceState(null, '', `#${c.id}`)
    setCaseId(c.id)
    setReference(policy)
    setAnswer(c.answer)
    setRequired(c.required ?? [])
    setEditing(null)
    setPinned(null)
    setHovered(null)
  }
  const edit = <T,>(set: (v: T) => void) => (v: T) => {
    if (caseId) history.replaceState(null, '', window.location.pathname)
    set(v)
    setCaseId(null)
    setPinned(null)
  }
  const pin = (id: number) => setPinned((p) => (p === id ? null : id))

  // A deep link pasted into an already-open tab only changes the hash.
  useEffect(() => {
    const onHash = () => {
      const c = cases.find((x) => x.id === window.location.hash.slice(1))
      if (c) load(c)
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  return (
    <>
      <Noise fixed opacity={0.035} fps={0} blendMode="multiply" contrast={0.7} zIndex={60} />

      <div className="mx-auto max-w-[1240px] px-5 pb-24 sm:px-8 lg:px-12">
        {/* Masthead */}
        <header className="pt-7">
          <div className="flex items-baseline justify-between gap-6">
            <p className="label text-ink!">Grounded — or not</p>
            <p className="label hidden text-right sm:block">Deterministic · Runs in your browser · No model, no API</p>
          </div>
          <div className="double-rule mt-3" />
          <div className="grid gap-6 pt-10 pb-8 md:grid-cols-[1.4fr_1fr] md:items-end">
            <BlurText
              text="Does the policy actually say that?"
              trigger="load"
              delay={70}
              stepDuration={0.32}
              blur={8}
              distance={18}
              className="font-display text-[clamp(2.6rem,6.2vw,5.25rem)] leading-[0.98] tracking-[-0.02em]"
            />
            <p className="max-w-[42ch] font-serif text-lg leading-relaxed text-ink-soft md:pb-2">
              A support assistant answered a customer from a policy document. This splits the answer into claims and
              checks each one against the text. Every verdict shows the sentence it rests on.
            </p>
          </div>
        </header>

        {/* Examples */}
        <nav aria-label="Examples" className="border-t border-ink py-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-baseline lg:gap-8">
            <p className="label shrink-0 lg:w-28">Examples</p>
            <ul className="flex flex-wrap gap-x-5 gap-y-2">
              {examples.map((c, i) => (
                <CaseButton key={c.id} c={c} n={i + 1} active={c.id === caseId} onClick={() => load(c)} />
              ))}
            </ul>
          </div>
          <div className="mt-3 flex flex-col gap-3 lg:flex-row lg:items-baseline lg:gap-8">
            <p className="label shrink-0 lg:w-28">Where it fails</p>
            <ul className="flex flex-wrap gap-x-5 gap-y-2">
              {knownMisses.map((c, i) => (
                <CaseButton key={c.id} c={c} n={examples.length + i + 1} active={c.id === caseId} onClick={() => load(c)} />
              ))}
              {caseId === null && <li className="label self-center italic">Your own text</li>}
            </ul>
          </div>
        </nav>

        {current?.knownFailure && (
          <aside className="rise mb-2 border-l-2 border-unsupported bg-paper-deep/70 px-4 py-3 font-serif text-ink-soft">
            <span className="label mr-2 text-unsupported!">Known miss</span>
            {current.knownFailure} The right verdict here is <em>{current.expect.claims.join(', ')}</em>.
          </aside>
        )}

        <Summary report={report} />

        {/* The two documents, side by side */}
        <div className="grid gap-10 lg:grid-cols-[1.05fr_1fr] lg:gap-14">
          <Panel
            label="AI answer, marked up"
            meta={`${report.claims.length} ${report.claims.length === 1 ? 'claim' : 'claims'}`}
            editing={editing === 'answer'}
            onToggleEdit={() => setEditing(editing === 'answer' ? null : 'answer')}
          >
            {editing === 'answer' ? (
              <Editor label="AI answer" value={answer} onChange={edit(setAnswer)} />
            ) : (
              <AnnotatedAnswer
                text={deferredAnswer}
                claims={report.claims}
                skipped={report.skipped}
                active={active}
                onHover={setHovered}
                onPin={pin}
              />
            )}
            <Legend />
          </Panel>

          <Panel
            label="Reference document"
            meta={`${report.referenceSentences.length} sentences`}
            editing={editing === 'reference'}
            onToggleEdit={() => setEditing(editing === 'reference' ? null : 'reference')}
          >
            {editing === 'reference' ? (
              <Editor label="Reference document" value={reference} onChange={edit(setReference)} />
            ) : (
              <ReferenceView
                text={deferredReference}
                sentences={report.referenceSentences}
                claims={report.claims}
                active={activeClaim}
                onPin={pin}
              />
            )}
          </Panel>
        </div>

        <div className="mt-14 grid gap-14">
          <Ledger claims={report.claims} active={active} pinned={pinned} onHover={setHovered} onPin={pin} />
          <RequiredFacts results={report.required} onChange={edit(setRequired)} />
          <Method />
        </div>
      </div>
    </>
  )
}

function CaseButton(props: { c: Case; n: number; active: boolean; onClick: () => void }) {
  return (
    <li>
      <button
        type="button"
        onClick={props.onClick}
        aria-current={props.active}
        className={`group cursor-pointer font-serif text-[1.02rem] transition-colors ${props.active ? 'text-ink' : 'text-ink-soft hover:text-ink'}`}
      >
        <span className="mr-1.5 font-mono text-[0.68rem] text-ink-faint tabular-nums">{String(props.n).padStart(2, '0')}</span>
        <span
          className={`underline-offset-[6px] ${props.active ? 'underline decoration-ink decoration-[1.5px]' : 'decoration-rule group-hover:underline'}`}
        >
          {props.c.title}
        </span>
      </button>
    </li>
  )
}

function Legend() {
  const items = [
    ['mark-supported', 'Supported'],
    ['mark-partial', 'Partial'],
    ['mark-unsupported', 'Unsupported'],
    ['mark-contradicted', 'Contradicts'],
  ] as const
  return (
    <p className="mt-6 flex flex-wrap gap-x-5 gap-y-1 border-t border-rule pt-3 font-serif text-sm text-ink-soft">
      {items.map(([cls, label]) => (
        <span key={cls} className={`mark ${cls} cursor-default`}>
          {label}
        </span>
      ))}
      <span className="text-ink-faint">Grey text has no facts in it and is not checked.</span>
    </p>
  )
}

function Method() {
  const steps = [
    ['Split', 'The answer is cut into sentences. Pleasantries with no factual words are set aside.'],
    ['Match', 'Each claim is matched to the reference sentence, or pair of neighbouring sentences, sharing the most of its words. Rare words count for more.'],
    ['Check', 'Numbers must agree in value and unit (two weeks is 14 days). A negation on one side only is a contradiction.'],
    ['Decide', 'Supported at 75% match with every number confirmed, partial from 40%, unsupported below that.'],
  ]
  return (
    <section className="border-t border-ink pt-3">
      <h2 className="label text-ink!">How it decides</h2>
      <ol className="mt-5 grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
        {steps.map(([title, body], i) => (
          <li key={title}>
            <p className="font-display text-2xl">
              <span className="mr-2 font-mono text-xs text-ink-faint">{i + 1}</span>
              {title}
            </p>
            <p className="mt-2 font-serif text-[0.95rem] leading-relaxed text-ink-soft">{body}</p>
          </li>
        ))}
      </ol>
      <p className="mt-10 max-w-[70ch] font-serif text-[0.95rem] leading-relaxed text-ink-faint">
        It reads words, not meaning. A paraphrase with no shared words looks unsupported, and a single swapped noun in an
        otherwise copied sentence can still pass. The examples under “Where it fails” show both.
      </p>
    </section>
  )
}
