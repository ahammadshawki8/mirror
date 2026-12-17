# MIRROR

**Where Every Match Finds Its Way.**

MIRROR's hospital agents coordinate donor acceptance and surgery logistics, while privacy-preserving matching connects kidney exchanges across hospitals, helping patients find a path to transplant.

More than 1 in 4 people who are willing to give a kidney to someone they love cannot, because their blood group or tissue type does not fit ([source](https://pmc.ncbi.nlm.nih.gov/articles/PMC6287934)). Paired exchange solves this: two or three such pairs swap donors. But exchange pools are small and split by hospital and by country, and even when a swap is found most fail: in the US pilot only 8% of matches became transplants, and in 52% of the failures one hospital in the loop refused a donor its partner had already accepted ([conference abstract](https://atcmeetingabstracts.com/abstract/reasons-for-match-offer-refusals-and-efforts-to-reduce-them-in-the-optnunos-kidney-paired-donation-pilot-program-kpdpp/)).

MIRROR lets independent hospitals pool their pairs without pooling their patients' data, asks each hospital's own rules before anyone is promised a kidney, and only goes ahead when every hospital in a loop confirms.

> Research prototype, not a medical device. Every hospital is fictional and every patient is synthetic.

## Try it in 60 seconds

No sign-in and no key needed.

1. Open **[MIRROR Exchange](https://exchange.mirrorswap.workers.dev)** and press **Run a round**. Four hospitals match their pools privately, step by step: watch the grid fill, then the loops appear on the ring.
2. Go to **Loops**, press **Pre-screen every offer**. Each receiving hospital's own server answers with its own criteria; Amber Hills declines two donors. Press **Re-plan**, then **Propose** a loop.
3. Open each hospital in the loop (from **Hospitals**) and answer on its **Loops** page. The loop turns green only when every hospital confirms, then gets one surgery day and a plan for each kidney's journey.
4. On a hospital site, open **Pairs**, pick a pair and press **Family link**: the family's own status page, in English, Arabic, Portuguese or Bangla.
5. On **Verify**, re-run the round's arbiter in your own browser: the same input gives the same loops and the same SHA-256 hash.

To talk to **Kip**, the assistant on every site, connect your own model with the gear in his panel (Otari, OpenRouter, Groq, OpenAI, Anthropic, Gemini). Kip reads lab reports with the names removed, fills the check, pre-screens offers with each hospital's policy desk, and acts each step out on screen with his own cursor. Every irreversible step waits for your confirmation.

| Site | Address |
|---|---|
| MIRROR Exchange | https://exchange.mirrorswap.workers.dev |
| Amber Hills Kidney Institute, Amman | https://amber-hills.mirrorswap.workers.dev |
| Azulejo Renal Centre, Porto | https://azulejo.mirrorswap.workers.dev |
| Shapla Kidney Hospital, Dhaka | https://shapla.mirrorswap.workers.dev |
| Kente Renal Centre, Accra | https://kente.mirrorswap.workers.dev |

Every site passes the Open Agentic Web Stage 1 check (`check_site.mjs`) with zero warnings.

## How it works

```mermaid
flowchart LR
  subgraph Browser["Visitor's browser"]
    K["Kip on a hospital site<br/>intake network, page actions"]
    E["Kip on the Exchange<br/>exchange network"]
  end
  subgraph H1["Hospital A origin"]
    W1["Worker + D1<br/>names, typing, antibodies,<br/>private criteria, signing key"]
    P1["policy desk network<br/>bridge read prescreen_offer"]
  end
  subgraph H2["Hospitals B, C, D"]
    W2["same code, own data, own keys"]
  end
  X["Exchange Worker + D1<br/>tokens, signed edges, rounds,<br/>proposals and votes"]
  K -- "site actions, same origin" --> W1
  E -- "partner call after a consent card" --> P1
  P1 -- "hidden frame on A's origin" --> W1
  X <-- "signed PSI steps" --> W1
  X <-- "signed PSI steps" --> W2
  W1 -- "signed votes" --> X
```

1. **Intake.** A coordinator drops a lab report (PDF or text). The page replaces every name before Kip's model reads it; Kip fills the form; plain code checks every allele, antibody and blood group; the coordinator confirms registration in the page's own dialog.
2. **Private matching.** For each pair of hospitals, the Exchange relays a private set intersection (X25519 in WebCrypto): each side blinds its own items with a per-round key, the other re-blinds them, and the recipients' hospital counts, for each of its recipients and each foreign donor, how many items they share. Zero shared items means compatible. No typing or antibody list ever leaves a hospital; sets are padded and shuffled; every message is signed, and a hospital re-blinds only sets its peer signed.
3. **Arbiter.** A deterministic solver (cycles up to 3, exact branch and bound over its own LP relaxation, failure-aware weights) picks the loops. Its input is published, so anyone can re-run it.
4. **Pre-screen.** Before anyone is promised, each receiving hospital judges each anonymised donor offer (age, eGFR, renal arteries, BMI) by its own private criteria, through its policy desk: a public network whose bridge read asks the hospital's own server. Declines are removed and the arbiter re-plans.
5. **All-hospitals commit.** Each hospital's coordinator answers on their own site; the answer leaves signed with the hospital's key. Answers are final and idempotent; one decline or the deadline releases the loop; a vote the Exchange does not acknowledge is kept as "outcome unknown" and can be resent safely.
6. **Scheduling.** A committed loop gets one surgery day for every operation (each hospital's server shares only its free theatre days) and a plan for each kidney's journey.
7. **Family.** Each pair gets a private link that shows only its own progress, in four languages.

### What never leaves a hospital

| Data | Where it stays |
|---|---|
| Names and relation | the hospital's page and its server |
| HLA typing and antibodies | the hospital's server; only blinded, padded sets cross |
| Acceptance criteria | the hospital's server; only accept or decline, with a reason |
| Report text | the coordinator's chosen model sees it with names replaced, from the coordinator's browser |
| What other hospitals and the Exchange see | pair tokens, compatible yes or no, anonymised donor profiles for offers, signed answers |

Each hospital's **Privacy** page lists exactly what left it and when.

## The numbers

Reproducible with fixed seeds: `npm run sim` and `npm run matrix`. Synthetic data, labelled as such.

| Number | Result |
|---|---|
| Federation gain | 8.58 transplants per round when each of 4 hospitals matches alone, 17.27 when they match together: 2.0x (60 seeds, 8 pairs each, blood groups from each country's published shares) |
| Pre-screen gain | without a pre-screen, 50.3% of proposed loops break at commit; with it, 67% more transplants go ahead |
| Commit safety | 20,000 proposals with 15,651 lost-and-resent votes and 20,335 duplicate deliveries: 0 violations of the all-or-nothing rules |
| Minimum model for Kip's intake | gpt-oss-20b and gpt-oss-120b passed 4 of 4 (three lab styles and a pool question: every value right, no unasked registration, no names) |

## Run it yourself

Node 20 or later.

```shell
npm install
npm run vendor            # the pinned reference runtime and conformance check
npm test                  # 31 tests: HLA rules, redaction, arbiter, PSI, commit
npm run secrets           # per-site secrets in .secrets/ (gitignored)
node tools/build-exchange.mjs --local
node tools/build-hospital.mjs a --local    # and b, c, d
```

Each site is one Cloudflare Worker serving its static site and its private API on the same origin, with its own D1 database. Locally, run each with `npx wrangler dev --config dist/wrangler-<id>.json --persist-to dist/.state-<id>` and pass its secrets with `--var NAME:value`; the Exchange listens on port 8780 and the hospitals on 8781 to 8784. To deploy, set `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`, build without `--local` and run `wrangler deploy` for each site.

### Join in 10 minutes

```shell
npm run join -- --code LU --name "Lumen Renal Institute" --city Lisbon --region iberia --accent "#7a4fb0" --language pt
```

This writes the hospital's config and secrets, creates its database, and redeploys every site so the whole federation knows the newcomer's signing key. In a test it took under two minutes, and the next round included the new hospital. Edit its criteria in `config/hospitals/<id>.json`.

## Repository

| Path | What it is |
|---|---|
| `packages/mirror-hla` | allele and antigen rules, ABO, virtual crossmatch, name redaction, synthetic pairs and lab reports |
| `packages/mirror-arbiter` | the deterministic, verifiable arbiter |
| `packages/psi-bridge` | private set intersection cardinality and signed envelopes |
| `packages/allornothing` | the all-hospitals commit |
| `apps/hospital` | the hospital site and Worker (intake, policy desk, loops, family page) |
| `apps/exchange` | the Exchange site and Worker |
| `tools` | builds, secrets, join, simulator, model matrix |
| `config` | the federation and each fictional hospital |

Built on the [Open Agentic Web](https://github.com/cognizant-ai-labs/agentic-web) MVP Profile 0.3 reference runtime, pinned at `f4d6edb`.

## Licences

- MIRROR's code: MIT (`LICENSE`).
- The reference runtime under `runtime/` in each site: Apache-2.0, its `LICENSE.txt` travels with it.
- Atkinson Hyperlegible Next and Mono fonts: SIL Open Font License, shipped with the fonts.
- pdf.js: Apache-2.0, shipped with it.
- HLA nomenclature: MIRROR uses antigen names and allele syntax only and ships no IPD-IMGT/HLA data files.
