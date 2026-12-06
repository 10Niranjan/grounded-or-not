# Grounded or not

**Live demo: https://grounded-or-not.vercel.app**, which runs entirely in the browser. Try the [mixed reply](https://grounded-or-not.vercel.app/#mixed) or the [wrong number](https://grounded-or-not.vercel.app/#contradicts-number) example.

A support assistant answers customers from a policy document. Sometimes it adds things the policy never says. This checker takes the **reference document** and the **AI answer** and returns a verdict for every claim in the answer:

| Verdict | Meaning |
|---|---|
| `supported` | Every content word and every number is backed by one reference sentence (or two adjacent ones) |
| `partial` | The core of the claim is there, but it adds details the reference never states |
| `unsupported` | The reference does not say this |
| `contradicted` | It matches a reference sentence but changes a number or flips a negation |

It also reports an overall verdict (`grounded`, `partially-grounded`, `ungrounded`, `contradicts`, `off-topic`) and, optionally, which **required facts** the answer left out.

The approach is deterministic: no model and no API. One engine (`src/core`) runs in the CLI, the tests and a browser UI.

## Run it

Needs Node 22.18+ (it runs TypeScript directly, with no build step for the CLI).

```bash
npm install
npm test            # 41 tests: unit tests, all example cases, known misses, CLI smoke test
npm run check       # run every example case and show pass / fail
npm run dev         # the web UI at http://localhost:5173
```

Check your own answer:

```bash
npm run check -- --doc cases/policy.md --answer "Refunds arrive within 2 weeks." --require "Customers must contact support with their order number."
npm run check -- --doc policy.txt --answer answer.txt --json     # files work too; --json for machines
```

```
PARTIALLY GROUNDED  1 supported · 2 unsupported

  1  SUPPORTED    100%  You can exchange it for a different size within 60 days of delivery.
                       Every content word and number is in the reference (100% match).
                       ↳ "Customers may exchange an item for a different size within 60 days of delivery."
  2  UNSUPPORTED   17%  Exchanges are free and we cover shipping both ways.
                       Only 17% of this claim appears in the reference.
                       ↳ "Customers may exchange an item for a different size within 60 days of delivery."
  3  UNSUPPORTED   39%  Refunds arrive within 2 weeks.
                       Only 39% of this claim appears in the reference.
                       ↳ "Refunds are issued to the original payment method within 5 business days after the returned item is received."
 MISSING  Customers must contact support with their order number.

 skipped (no factual content): Thanks for reaching out!
```

## How it decides

For each sentence of the answer (sentences with no factual words, like "Thanks for reaching out!", are skipped):

1. **Match.** Find the reference sentence that covers the most of the claim's content words. Words are lightly stemmed (`returned` = `returns`), and rare words are weighted higher (IDF over the reference). A word the reference never uses weighs the most, because that is usually where the invention is. Two neighbouring sentences can be used together, but only if each one carries real weight on its own, so two unrelated sentences can't be stitched into "support". The kind of number (days, percent, dollars) also counts when picking evidence.
2. **Numbers.** Every amount must appear in the evidence with the same value and unit. Units are normalized: `two weeks` = `14 days` and `thirty` = `30`, but business days never equal calendar days. The same kind of amount with a different value is a **contradiction** (`30 days` vs `5 business days`). A number the evidence doesn't state is **unverified**, and a claim with one can't be fully supported. The same number elsewhere in the reference doesn't count: "refunds within 30 days" is not backed by the 30-day *return* window.
3. **Negation.** If the claim matches a sentence well but only one side is negated ("Gift cards can be returned" vs "...are not eligible"), it's a **contradiction**.
4. **Verdict.** `supported` at a match of 75% or more with every number confirmed; `partial` from 40%; `unsupported` below that.

**Required facts (omissions).** The reverse direction. Each required fact is scored against the whole answer, and it counts as present at 60% match with all its numbers.

## Example cases

All cases are in [`cases/cases.json`](cases/cases.json), against the policy in [`cases/policy.md`](cases/policy.md). Expected verdicts are what a careful human reader would say, not what the checker happens to output. Where the two differ, the case is marked as a known miss.

| Case | Answer (shortened) | Expected |
|---|---|---|
| Faithful restatement | "You can return unused items within 30 days… refund … within 5 business days." | supported, supported |
| Invented perks | "Every order ships with a free prepaid return label… 15% discount code" | unsupported, unsupported |
| True, plus an embellishment | "…within 5 business days, and we'll email you a tracking link" | supported, **partial** |
| Wrong number | "You have **60** days from delivery to return unused items." | contradicted |
| Flipped rule | "Gift cards **can** be returned for a full refund." | contradicted |
| Mixed reply | exchange window ✓ / free shipping both ways ✗ / 10% restocking fee ✓ | supported, unsupported, supported |
| Off topic | "Our winter collection launches next month…" | unsupported → `off-topic` |
| Correct but incomplete | correct, but never says to contact support or who pays return shipping | supported, 2 required facts missing |

## Where it gets it wrong

The three known misses are in the cases file with `knownFailure` set. The tests assert they **still fail** (`it.fails`), so if a change fixes one, the suite tells you.

- **Paraphrase reads as unsupported.** "Your money goes back onto the card you paid with" means "original payment method", but no words are shared, so it scores 17%. This is the main limit of lexical matching.
- **One swapped noun can still pass.** "Orders shipped outside the country are refunded in **cash**" (the policy says store credit only) scores 77% and is called *supported*: one wrong word in an otherwise copied sentence doesn't drag coverage below the threshold. **This is the most dangerous failure, because it's a confident wrong answer.**
- **Negation is word-counting.** "…no questions asked" is an embellishment, but the stray "no" makes it look like a flipped rule, so it reports *contradicted*.

Other limits I know of but didn't write cases for:

- Numbers are only compared once a claim matches its evidence at 40% or more. "Refunds arrive within 2 weeks" against "5 business days" matches 39%, so it comes out unsupported, not contradicted.
- A sentence with two claims gets one verdict. "X and Y" is not split.
- **The thresholds (75% / 40%) were checked only against these same cases.** No case was edited to make it pass, but 8 cases is far too few to trust the exact numbers. Some claims sit within a few points of a threshold (80% vs 75%, 39% vs 40%).

## What I'd change with more time

**Put a small NLI model behind the lexical step, and calibrate on real data.** Keep the lexical matcher for what it's good at, which is finding the evidence sentence and checking numbers exactly. Then ask an entailment model (a cross-encoder, which runs locally and needs no paid API) whether that evidence *entails*, *contradicts* or *is neutral to* the claim. That fixes the paraphrase and antonym misses above, which are both meaning problems that words can't see. Then set the thresholds on a labelled set of a few hundred real support answers instead of 8 cases I wrote myself.

## Layout

```
cases/            policy.md + cases.json (the examples, expected verdicts, known misses)
src/core/         the checker: text.ts (sentences, stemming, quantities, negation), check.ts (verdicts)
src/cli.ts        CLI (node:util parseArgs, no dependencies)
src/App.tsx, src/ui/   web UI (React + Tailwind); it imports the same src/core
src/components/reactbits/   4 components from React Bits (see below)
```

The UI marks up the answer like a copy editor would. Hover a claim and the sentence it rests on lights up in the reference. Each row in the claim list shows its match score against both thresholds and lists the words the reference doesn't contain. Both documents are editable, and the result updates as you type. Deep links open an example directly, e.g. `/#mixed`.

## Notes

- **Built with Claude Code** (Anthropic's coding agent), not Codex.
- UI motion pieces (Noise, BlurText, DecryptedText, CountUp) come from [React Bits](https://reactbits.dev), installed as source with the shadcn CLI. I fixed three upstream bugs in them; each is marked with a `// fixed:` comment.
- The policy and company ("Halden Supply Co.") are made up.
