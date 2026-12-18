# MIRROR: Where Every Match Finds Its Way

**MIRROR helps kidney patients whose loved one cannot donate to them find a swap with another family, across hospitals and borders, without any hospital handing over its patients.**

MIRROR is a federation of five open agentic websites: one for each of four hospitals, in Amman, Porto, Dhaka and Accra, plus a shared Exchange. Each hospital keeps its patients, tissue types and acceptance rules on its own server, and has its own AI agent, Kip, who does the paperwork and talks to the other hospitals. Hospitals find swaps together by private set intersection. Before anyone is promised a kidney, the Exchange's agent asks each receiving hospital's own policy agent whether it accepts the donor. A swap goes ahead only when every hospital confirms on its own site. It is built on Cognizant's Open Agentic Web MVP Profile 0.3 and Neuro SAN networks, with bring-your-own-key models through Mozilla's Otari, and every agent described in a Project NANDA AgentFacts record.

**Where Every Match Finds Its Way.**

- **Live Exchange:** https://exchange.mirrorswap.workers.dev
- **Live hospitals:** [Amber Hills, Amman](https://amber-hills.mirrorswap.workers.dev), [Azulejo, Porto](https://azulejo.mirrorswap.workers.dev), [Shapla, Dhaka](https://shapla.mirrorswap.workers.dev), [Kente, Accra](https://kente.mirrorswap.workers.dev)
- **Code:** https://github.com/ahammadshawki8/mirror (MIT)
- **Video:** https://youtu.be/byIZXGpAmoQ
- **Built on:** Open Agentic Web MVP Profile 0.3 reference runtime, Neuro SAN HOCON networks, Mozilla Otari, Project NANDA AgentFacts
- **Conformance:** all five sites pass the official Stage 1 check (`check_site.mjs`) with zero warnings

> **Try it in 60 seconds.** No sign-in and no key needed: every step also works from the page's own buttons.
> 1. Open the **[MIRROR Exchange](https://exchange.mirrorswap.workers.dev)** and press **Run a round**. Four hospitals match their pools privately: watch the grid fill and the loops appear on the ring.
> 2. Open **Loops** and press **Pre-screen every offer**. Each receiving hospital's own server answers; Amber Hills declines donors below its kidney-function rule. Press **Re-plan**, then **Propose** a loop.
> 3. Open each hospital in the loop from **Hospitals** and answer on its **Loops** page. The loop turns green only when every hospital confirms, and gets one surgery day.
> 4. On a hospital site, open **Pairs**, pick a pair and press **Family link**: the family's own page, in English, Arabic, Portuguese or Bangla.
> 5. On **Verify**, re-run the round in your own browser: same input, same loops, same SHA-256 hash.
>
> To talk to Kip, press the gear in his panel and connect your own model (Otari first, or OpenRouter, Groq, OpenAI, Anthropic, Gemini).

---

## "It felt like somebody just pulled a chair from under me"

Roxanne Boyd-Williams was 30, a mother of three in Washington, D.C., and she needed a second kidney. Her sister had given her the first one, in 2005. This time her father was ready to give. Then the tests came back. He was not a match. "My father called me and said it wasn't going to work," she told the [Associated Press](https://www.youtube.com/watch?v=mICkHO1_h5M).

Halfway across the country, outside St. Louis, Tom Otten wanted to give a kidney to his wife Irene. Neither he nor anyone in their large family was a match either.

Two families, each with a willing donor who could not give to the person they loved. Georgetown University Hospital's transplant team did something remarkable: they built a swap. Tom's kidney went to Roxanne, almost a perfect match. Roxanne's father's kidney went to a stranger. And Irene found her match through the same exchange.

But the swap had started with 16 pairs. During six days of surgery, one recipient had to pull out, and the AP describes what followed as "a domino effect that unraveled part of the exchange". Three pairs were lost.

That is the fragile thing at the heart of kidney exchange. Every swap is a chain of promises between strangers and between hospitals, and if one link says no, the families on either side fall with it.

**We built MIRROR for the Roxannes and Irenes waiting today, and for the coordinators trying to find them a match across walls that were never designed to be crossed.**

---

## Inspiration

Kidney paired exchange is one of medicine's great ideas. When a donor cannot give to their own loved one, two or three such pairs swap donors, so every patient gets a compatible kidney. The economics of it [won the 2012 Nobel Prize](https://www.nobelprize.org/prizes/economic-sciences/2012/summary/). Yet it reaches a small fraction of the patients it could help.

- **The need is huge.** About [14.5 million people](https://networks.sustainablehealthcare.org.uk/sites/default/files/2026-07/2025%20-%20The%20potential%20of%20kidney%20transplantation%20to%20reduce%20mortality%20from%20chronic%20kidney%20disease-%20a%20global%2C%20cross-sectional%2C%20modelling%20study.pdf) are projected to develop kidney failure by 2030, and [143,982 adults](https://srtr.hrsa.gov/adr/2024/Kidney/) were on the US kidney waiting list in 2024 alone.
- **Love is often not enough.** [More than 1 in 4](https://pmc.ncbi.nlm.nih.gov/articles/PMC6287934) willing living donors are incompatible with the person they want to give to.
- **Matches die between the match and the operating table.** In America's national kidney-exchange pilot, [only 8% of matches became transplants](https://atcmeetingabstracts.com/abstract/reasons-for-match-offer-refusals-and-efforts-to-reduce-them-in-the-optnunos-kidney-paired-donation-pilot-program-kpdpp/) (conference abstract). In **52%** of the failures, the patient's own hospital had accepted, but another hospital in the same swap refused.
- **Hospitals' rules are private and different.** At the largest US registry, the top reason for declining an offer was ["donor not acceptable"](https://pubmed.ncbi.nlm.nih.gov/25606799/) to the receiving hospital, in 50% of 454 declined offers. Across eight national exchange programmes there are ["large variations in the data recorded"](https://jmir.org/2022/10/e37236), so no shared database schema can hold every hospital's rules.
- **Pools are trapped inside hospitals and borders.** India practises only single-centre exchange, with registries ["not sufficient due to small registry sizes"](https://pmc.ncbi.nlm.nih.gov/articles/PMC10501157), and [European cooperation has been limited](https://pmc.ncbi.nlm.nih.gov/articles/PMC6613834). Tissue types are genetic data, a [special category under GDPR](https://www.genome.gov/sites/default/files/media/files/2020-11/GDSPolicy_Mitchell_Nov2020.pdf), so hospitals cannot simply upload their patients to someone else's server.
- **Other fields solved this decades ago.** Stem-cell registries federated long ago: about [43 million donors are searchable across 57 countries](https://www.wmda.info). Kidney exchange never did.

So we asked a different question. Not "how do we build one big central database?", but: **what if every hospital kept its own patients and its own rules, and its own agent spoke for it?**

That is what an open agentic website is for. Each hospital publishes an agent that can be asked, in plain words and with consent, "would you accept this donor?", while the answer comes from the hospital's own code, behind its own wall. Cognizant AI Lab's Babak Hodjat describes agent negotiation as ["more than price"](https://www.cognizant.com/us/en/ai-lab/blog/ai-agent-negotiation-open-agentic-web), with multiple conditions and participants and deterministic code deciding. A kidney swap is exactly that.

### The need in numbers

![Poster: 1 in 4 willing donors are incompatible; 8 in 100 matches in the US national pilot became transplants; in 52% of failures another hospital in the swap said no; 43 million stem-cell donors are searchable across 57 countries, while kidney exchange never federated](https://ahammadshawki8.github.io/panaroma/files/6f5fd380-b9a8-4aed-a348-b809c31322cb.png)
*The problem is not finding swaps on paper. It is that swaps break between hospitals, and pools never meet.*

---

## What it does

### Meet Kip, the agent on every MIRROR site

Before the walkthrough, meet the helper you will see in every step.

![Animated Meet Kip poster: Kip, a small teal kidney bean, waves, hops, thinks and points while he says "Hi, I'm Kip. I read lab reports with the names removed, and I never register a pair until you say yes." On a hospital site he reads lab reports, fills the check form and answers questions about waiting pairs; on the Exchange he runs the round, asks each receiving hospital's agent about a donor and re-plans around a no; he flies his own cursor so you see every click; he runs on your own model and never decides. Below, five of his moods: reading a report, listening, no model yet, showing the way, pair registered](https://ahammadshawki8.github.io/panaroma/files/a5706183-802e-49c9-bdc9-1e7c9c03d4bd.gif)
*Kip: a small kidney bean who does the paperwork, asks the other hospitals, and shows every step he takes.*

**Kip is the AI agent that lives on every MIRROR website.** Technically, he is the front agent of each site's Neuro SAN network, running in the visitor's browser on the visitor's own model. For the people using MIRROR, he is a colleague who takes the tedious, error-prone work off their hands:

- **For a hospital's transplant coordinator,** Kip reads the messy lab report, fills the check form value by value, and answers questions like "which pairs are waiting, and why can't their donors give directly?"
- **On the shared Exchange,** Kip coordinates the round: he asks each receiving hospital's own policy agent whether it accepts a donor, re-plans around a no, and proposes the loops that survive.
- **For everyone watching,** Kip acts in plain sight. A floating Kip with his own cursor flies across the page, presses the buttons and types the values, so nothing happens behind your back. His face tells you his state: thinking while he reads, listening to your voice, worried when no model is connected, happy when a pair is registered.
- **For patients,** Kip never decides. He never sees a name, every value he writes is checked by plain code, and every irreversible step waits for a person to say yes.

Each hospital also has a second, quieter agent: its **policy agent**, a public desk that answers other hospitals' questions about donors on the hospital's behalf. Kip talks to these agents; the hospitals' own servers give the binding answers.

### The journey

MIRROR follows one couple from registration to surgery day, in four steps, across five websites.

![Poster: one couple's path to a transplant in four steps: register on the couple's own hospital site, find swaps on the shared Exchange, agents check with each receiving hospital, every hospital confirms on its own site](https://ahammadshawki8.github.io/panaroma/files/be0f08b5-99c2-4d1e-b480-e9a831226c09.png)
*Agents read, ask and explain. Plain code decides. People confirm.*

### Step 1: A coordinator registers a couple

At Amber Hills Kidney Institute in Amman, a coordinator drops in a messy lab report, as a PDF or text. The page replaces every name with a placeholder before Kip's model sees a single character. Kip reads the report and fills the check form, acting each step out on screen with his own cursor so the coordinator can watch. Plain code then checks every allele, antibody and blood group.

The signature view, **the Mirror**, draws the recipient and donor facing each other across an axis: blood groups on top, the recipient's antibodies as rings, the donor's antigens as dots, and a red thread wherever an antibody meets a donor antigen. It shows at a glance why this donor cannot give to this person.

Registering is irreversible, so the page itself asks the coordinator to confirm. The names never leave the hospital.

![Kip reads a lab report with the names removed, fills the form value by value, the Mirror shows the blood group blocking the donor, and the page asks before registering](https://ahammadshawki8.github.io/panaroma/files/68ada833-4f70-4022-be34-32f48414f595.gif)
*Kip reads, fills and explains. Code checks every value. The coordinator confirms.*

![Left: the Amber Hills overview with every waiting pair on one ring. Right: the New pair page with Kip's view of the report and the Mirror showing why the donor is blocked](https://ahammadshawki8.github.io/panaroma/files/f289ecb9-8ae8-4f45-baef-fe4b33d32303.png)
*The hospital's own site: its pool on one ring, and the Mirror explaining each pair.*

### Step 2: The Exchange finds swaps, privately

On the MIRROR Exchange, a round starts. For every pair of hospitals, the Exchange relays a **private set intersection**: each hospital blinds its own items with a per-round key, the other re-blinds them, and the recipient's hospital learns only how many items a foreign donor shares with its recipient. Zero means compatible. No tissue type or antibody list ever leaves a hospital, sets are padded and shuffled, and every message is signed. A live grid fills step by step: 37 steps for four hospitals, every answer signed by its hospital.

Then the **arbiter**, an exact deterministic solver, picks the loops. In the round below, four hospitals matching alone could do 4 transplants; together, 10.

![The Exchange runs a round: the private matching grid fills cell by cell, then loops draw across the federation ring and the bars show 4 transplants alone against 10 together](https://ahammadshawki8.github.io/panaroma/files/33bdec42-6ede-4afd-b6ec-526c807f008e.gif)
*Hospitals compare tissue types privately: how many match, never who.*

### Step 3: Agents check before anyone is promised

This is the step where the national pilot lost most of its matches, and the step that needs agents.

Kip, now the Exchange's coordinator, takes each offer in a loop to the receiving hospital's own **policy agent**, a public Neuro SAN network on that hospital's site. Each call is a partner call: the visitor sees a consent card naming the hospital and the exact request, and nothing is sent until they allow it. The request carries only an anonymised donor profile: age, kidney function (eGFR), number of renal arteries and BMI.

The policy agent answers through a **bridge read** on its own origin: `prescreen_offer` asks the hospital's own server, which applies its private acceptance rules and signs the answer. Amber Hills declines a donor because "this hospital needs a donor eGFR of at least 80". The Exchange records only the hospital server's signed answer, so no agent's words can change an outcome, and the arbiter re-plans around the decline before a single family hears a word.

![Kip asks Amber Hills' policy agent after a consent card, Amber Hills declines one donor on kidney function, and the Exchange re-plans the round](https://ahammadshawki8.github.io/panaroma/files/39450485-bb2d-4ad4-abf7-b63c510c3755.gif)
*Agent to agent, with consent: the receiving hospital's own rules decide before anyone is promised.*

![Left: the consent card asking to contact Amber Hills Kidney Institute's policy desk. Right: the Loops page showing "AH declines: this hospital needs a donor eGFR of at least 80"](https://ahammadshawki8.github.io/panaroma/files/eb8544aa-fc48-4fc0-a89c-0f7547441022.png)
*The visitor allows each partner call. The answer comes back signed by the hospital's server.*

### Step 4: Every hospital confirms, and the family hears it

The surviving loop is proposed to every hospital in it. Each coordinator confirms on their **own** site, and the vote leaves signed with that hospital's key. The loop goes ahead only when every hospital says yes; one no, or the deadline, releases it and the Exchange solves again.

When the last hospital confirms, the Exchange asks each hospital's server for its free theatre days, picks one surgery day for every operation in the loop, and plans each kidney's journey (Dhaka to Porto, about 17 hours; Porto to Amman, about 9).

Then the family's private link updates, in their own language. It shows their own progress and never another family.

![Amber Hills and Azulejo coordinators confirm the loop on their own sites, and every hospital's card turns green with one surgery day](https://ahammadshawki8.github.io/panaroma/files/f10b16a1-79ec-4208-a248-c2a5086b2b95.gif)
*All hospitals confirm, or nobody is promised. One surgery day for the whole loop.*

![Left: Azulejo's Loops page, every hospital confirmed, surgery day Wednesday 23 December, each kidney's journey. Right: the family's page in Arabic, right to left, saying their loop is confirmed](https://ahammadshawki8.github.io/panaroma/files/02cf5080-dba3-4dea-9dc5-b23349908e96.png)
*Every hospital confirmed. The family reads it in Arabic, on a page that shows only them.*

### Nothing to take on trust

Anyone can open **Verify** on the Exchange and re-run the round's decision in their own browser. The arbiter is a pure function of its published input, so the same input gives the same loops and the same SHA-256 hash.

![The Verify page: the Exchange's published round with its input hash, and the visitor's own re-run in 2 milliseconds: identical, same hash, same loops, 10 transplants](https://ahammadshawki8.github.io/panaroma/files/52c5e5d8-e4e5-4dd3-a680-f5c18f38839c.png)
*Every hospital can check the Exchange's decision for itself.*

---

## A real run

One live round on the deployed sites, across five Cloudflare Workers:

1. **Private matching.** 32 pairs across four hospitals. The Exchange relayed 37 signed steps and found 188 compatible links without seeing any tissue type, in about 16 seconds from the page.
2. **The arbiter.** Matching alone, the four hospitals could do 4 transplants. Together: 10, in 4 loops, all of them across hospital walls.
3. **The agents' check.** Amber Hills' policy desk declined offers whose donor eGFR was below its threshold of 80. The arbiter re-planned around them before any proposal went out.
4. **The commit.** Amber Hills, Shapla and Azulejo each confirmed on their own site. The loop turned green with one surgery day, Wednesday 23 December, and a travel plan for each kidney.
5. **The family.** The family's page, in Arabic, read "your loop is confirmed".
6. **Verify.** A re-run in the browser took 2 ms and matched: same hash, same loops, 10 transplants.

With a real model connected (gpt-oss-120b through the visitor's own key), Kip read a lab report, filled every value correctly, passed the check and registered pair AH-6TH4D after the page's dialog. On the Exchange, Amber Hills' policy agent answered "DECLINE" for a donor with eGFR 73 against its rule of 80, and Azulejo's answered "ACCEPT" for another.

---

## How MIRROR follows the open agentic web specification

MIRROR is built on the [Minimum Viable Specification for a Worldwide Agentic Web](https://github.com/cognizant-ai-labs/agentic-web/blob/main/docs/worldwide_agentic_web_mvp_spec.md) (MVP Profile 0.3) and its reference runtime, and it uses the part of the spec most entries leave out: **independent websites loading and running each other's agents.** Every claim below can be checked on the live sites.

**Conformance.** All five sites pass the official Stage 1 check, `node conformance/check_site.mjs <url>`, from the latest repository, with zero warnings. When the updated check flagged that the Exchange's Hospitals page contacted other origins before consent, we moved that read to the Exchange's own server the same day.

### Tenet One: a common multi-agent representation (spec section 2)

- **Neuro SAN HOCON networks, published as resolved JSON.** Each hospital publishes two networks: `intake_desk` (Kip, for its own coordinators) and `<hospital>_policy` (a public policy officer other sites may call). The Exchange publishes `exchange_desk`. Each has a network name, a description, a front agent, function descriptions and instructions, with HOCON as the source and JSON for the browser. See [exchange_desk.network.json](https://exchange.mirrorswap.workers.dev/exchange_desk.network.json) and [amber_hills_policy.network.json](https://amber-hills.mirrorswap.workers.dev/amber_hills_policy.network.json).
- **Declarative data only** (section 2.2). No coded-tool bundles. Confidential capabilities stay on each hospital's server and are reached through its own website actions.
- **Private context is deny-by-default** (section 2.1). No network forwards any private-context field to another site, and agent requests carry opaque pair tokens, never patient details.

### Tenet Two: browser execution and site composition (spec section 3)

- **The reference runtime** (section 3.1), vendored at a pinned commit and verified identical to the latest repository, parses, validates and runs every network in the visitor's browser, with bounded steps.
- **Website actions** (section 3.1). A hospital registers `read_desk`, `read_intake_report`, `fill_pair_check`, `register_pair`, `read_proposals`, `confirm_exchange` and `prescreen_offer`; the Exchange registers `read_round`, `check_prescreen`, `plan_round` and `propose_loop`. Each declares its effect: reads run freely, and every irreversible action (`register_pair`, `confirm_exchange`, `propose_loop`) is confirmed by the page, never by the model. Actions refuse with a reason instead of throwing.
- **Unknown outcomes are reported as unknown** (section 3.1). When a hospital's vote reaches the Exchange but no acknowledgement comes back, the vote is kept as "outcome unknown" and resent only with the same idempotency key, never repeated blindly.
- **Peer agent sites** (section 3.2). The Exchange's front agent references each hospital's policy network by its full URL, for example `https://amber-hills.mirrorswap.workers.dev/amber_hills_policy`. The runtime fetches that hospital's `agent-manifest.json`, selects the exactly named network, and runs it in the caller's browser on the caller's model.
- **Consent before contact** (sections 3.2 and 5). Every contact with a hospital's origin opens a consent card naming the hospital, its origin and the exact request. The Exchange's manifest uses a closed `peer_policy` with the four hospitals as `allowed_peers`.
- **Public files with CORS** (sections 3.3 and 3.4). Every site serves [agent-manifest.json](https://exchange.mirrorswap.workers.dev/agent-manifest.json), its network JSON and `links.json`, with `Access-Control-Allow-Origin: *` on those public artifacts only. Private APIs and action handlers stay on their own origin, and the hospital's binding answer comes through an origin-validated bridge read in a hidden frame on the hospital's own origin.

### Tenet Three: pluggable inference (spec section 4)

- **Bring your own key, Otari first.** Every manifest's `llm_router` points at Mozilla's Otari, and Otari is the first provider in Kip's key settings. Visitors can also choose OpenRouter, Groq, OpenAI, Anthropic or Gemini.
- **The key never leaves the visitor's browser.** It is sent only to the chosen router. A hospital's policy network, loaded by the Exchange, inherits the caller's router and never sees the key.
- **A restrictive Content-Security-Policy and no third-party scripts** on any page, as the spec's threat boundary recommends: fonts, icons and pdf.js are self-hosted.

### Security and privacy (spec section 5)

- **Peer instructions are untrusted.** A hospital's policy agent runs on the caller's model, so its words are advisory. The Exchange records only the answer signed by the hospital's own server, so no agent's text can change an outcome.
- **User-owned writes.** The page, not the model, asks before every irreversible step.
- **Observable execution.** Each chat shows the connected website actions and every consent decision, and each hospital's Privacy page lists exactly what left it, and when.

### Beyond the minimum (spec section 7, extensions)

Every site also publishes a Project NANDA [AgentFacts record](https://exchange.mirrorswap.workers.dev/.well-known/agentfacts.json) under `.well-known/`, the location the spec sets aside for optional discovery metadata (section 3.3). The Exchange discovers each hospital's agents from those records.

---

## How we built it

![Architecture poster: the visitor's browser runs Kip on a hospital site and on the Exchange with their own model; four hospital origins each run a site, a policy agent, a Worker and a D1 database where names, tissue types and rules stay; the Exchange relays blinded sets, runs the arbiter and gathers signed votes](https://ahammadshawki8.github.io/panaroma/files/89820db7-544f-4a93-a9f7-cbdbe137cbed.png)
*Five open agentic websites. Each hospital is its own origin with its own server, data, keys and agents.*

Each site is one Cloudflare Worker that serves its static site and its private API on the same origin, with its own D1 database. A hospital is built from a short config file, so the federation is the same code deployed four times with four sets of secrets.

### Neuro SAN networks, small on purpose

Every network has one front agent, a short list of website actions and short instructions, so it runs on small open-weight models. Plain code decides; models only read, ask and explain. Kip's instructions forbid names, internal fields and unasked registrations. Our model matrix runs Kip's real instructions and actions against real models: openai/gpt-oss-20b and gpt-oss-120b each passed 4 of 4 tasks (three lab report styles plus a pool question, every value right, no unasked registration, no names).

### Mozilla Otari: bring your own key

Every site's `llm_router` points at Otari, and Otari is the first provider in Kip's key settings. A coordinator's key stays in their own browser and calls go straight from it, so lab values reach only the model the hospital chose. Through Otari, a hospital can use its own provider keys (we run Groq's gpt-oss models this way) behind one endpoint. The same panel also takes OpenRouter, Groq, OpenAI, Anthropic and Gemini keys.

### Project NANDA AgentFacts

Every MIRROR site publishes a Project NANDA [AgentFacts](https://github.com/projnanda/agentfacts-format) record at `/.well-known/agentfacts.json`: agent name, skills, endpoints, authentication and certification. All five validate against NANDA's schema. The builds generate them, so a hospital that joins gets one automatically, and the Exchange's Hospitals page discovers each hospital's agents live from those records.

### Private matching: `psi-bridge`

Private set intersection cardinality over X25519 in WebCrypto, with no dependencies. Each side blinds its items with a per-round key derived from its secret; sets are padded to multiples of 8 and shuffled; every envelope is signed with Ed25519, and a hospital re-blinds only sets its peer signed. Five tests include a cross-check against the plain crossmatch.

### The arbiter: `mirror-arbiter`

Cycles of up to three pairs and chains from altruistic donors, solved exactly by branch and bound over our own LP relaxation (a Bland's-rule simplex), with failure-aware weights and fixed tie-breaks. Zero dependencies. It solves 150 pairs in about 0.2 seconds, matches brute force on 260 random pools, and hashes its sorted input with SHA-256, so the same bundle that runs in the Exchange Worker re-runs in any browser.

### The commit: `allornothing`

Proposals, final and idempotent signed votes, one-no release, and a deadline. If the Exchange does not acknowledge a vote, the hospital keeps it as "outcome unknown" and resends the same key safely. We hammered it with 20,000 simulated proposals, 15,651 lost-and-resent votes and 20,335 duplicate deliveries: **zero** violations of the all-or-nothing rules.

### Privacy by construction

![Privacy poster: names and relation, HLA typing and antibodies, private acceptance rules, clinical notes and the signing key stay inside the hospital; only pair tokens, compatible yes or no, anonymised donor offers and signed answers cross the wall](https://ahammadshawki8.github.io/panaroma/files/9795cc06-8c39-4973-961c-d6531fbe30b1.png)
*The hospital wall stays up. Each hospital's Privacy page lists exactly what left it, and when.*

- Names never reach any model: the page strips them before Kip reads, tested on 200 generated reports.
- Agent requests carry opaque tokens, never patient details.
- No third-party scripts run on any MIRROR page: fonts, icons and pdf.js are self-hosted behind a strict Content-Security-Policy.
- Every site says it plainly: research prototype, fictional hospitals, synthetic patients.

### Design

A calm clinical tool with its own identity: deep navy, teal and coral, Atkinson Hyperlegible type (designed for low-vision readers), and Kip, a small kidney-bean agent with nine moods who acts out every step. Guided tours on every site, a command palette, report upload with PDF reading, CSV and PDF export, a family page in four languages including right-to-left Arabic, and phone layouts. Lighthouse: Accessibility 100, Best Practices 100, SEO 100.

---

## Challenges we ran into

- **Agents that must not decide.** A partner agent runs on the caller's model, so its words cannot be trusted with a medical decision. We split every check in two: the agent asks and explains in plain words; the hospital's own server decides and signs. The Exchange records only the signature.
- **Commit across origins.** A browser tab cannot hold a transaction across five sites. We moved durable state into each Worker, made every vote final and idempotent, and added an "outcome unknown" state, then proved it with 20,000 simulated proposals and zero violations.
- **A race only production could show.** Locally, round steps were fast enough that parallel writes never collided; live, they overwrote each other's progress. We moved step progress to one database row per step, and a round now resumes cleanly from the page.
- **Private matching within a Worker's CPU budget.** We chose X25519 in WebCrypto over a heavier curve library, so each step runs natively and stays inside the budget, with zero dependencies.
- **Agents without names.** Lab reports are full of names in every format. The redactor replaces them before any model read, and was tested on 200 generated reports in three lab styles.

---

## Accomplishments that we're proud of

- **Five live open agentic websites** in four countries' contexts, all passing the official Stage 1 check with zero warnings.
- **2.0x transplants** when four hospitals match together instead of alone (8.58 against 17.27 per round), and **67% more transplants going ahead** with the agents' check (14.07 against 8.42), over 60 fixed simulation seeds.
- **Zero** all-or-nothing violations in 20,000 proposals with lost and duplicate votes.
- **Small models work:** open-weight gpt-oss-20b passed 4 of 4 of Kip's intake tasks.
- **Four reusable, dependency-free libraries** (`mirror-hla`, `mirror-arbiter`, `psi-bridge`, `allornothing`), 31 automated tests.
- **Join in 10 minutes:** one command brought a fifth hospital (Lisbon) online in 111 seconds, and the next round included it.
- **A family page in English, Arabic, Portuguese and Bangla.**

![Results poster: 2.0x transplants per round when four hospitals match together; 67% more transplants go ahead with the agents' check; 0 commit violations in 20,000 proposals; 5 of 5 sites pass Stage 1; 4 of 4 intake tests on gpt-oss-20b; 31 automated tests](https://ahammadshawki8.github.io/panaroma/files/618a2b0a-d7a1-4371-8d72-7ba43ab952fd.png)
*Synthetic and reproducible: `npm run sim`, with blood groups from each country's published shares.*

---

## What we learned

- **Agents are best where schemas fail.** Hospitals' acceptance rules are unwritten and different everywhere. An agent that can be asked in plain words, backed by the hospital's own code, carries those rules across a wall that no shared database ever crossed.
- **Consent is a feature.** A consent card for every partner call sounded like friction. In a medical setting it became the point: the person sees exactly which hospital is asked and what is sent.
- **Determinism builds trust between rivals.** Hospitals do not need to trust the Exchange if they can re-run its decision and get the same hash.
- **Small, single-purpose agents beat one big one.** One to three tools per agent made Kip reliable on small open-weight models.

---

## What's next

- **A clinical pilot:** a transplant coordinator review, then a pilot between two hospitals that already exchange informally.
- **Chains from altruistic donors** across the federation; the arbiter already supports them.
- **Cross-border exchange:** start where pools are smallest, such as single-centre programmes in South Asia, and connect them without moving their data.
- **Listing every hospital's agents** in Project NANDA's registry, and publishing the four libraries on npm for other exchanges to reuse.
- **Logistics agents:** each hospital's agent negotiating theatre time and kidney transport with its partners, on top of today's shared surgery day.

---

## Why MIRROR deserves first place

- **Technological Implementation:** five live origins with their own servers and keys, cross-origin private matching, agent-to-agent partner calls with consent, bridge reads that keep decisions on each hospital's own server, an all-or-nothing commit, and a verifiable arbiter; Stage 1 PASS on every site.
- **Design:** a complete product, not a proof of concept: Kip acting out each step, the Mirror, guided tours, a family page in four languages, accessibility scores of 100.
- **Potential Impact:** a specific case for a documented failure (8% of pilot matches became transplants), 2.0x transplants from federation and 67% more going ahead with the check, plus four dependency-free libraries shared with the community.
- **Quality of the Idea:** the non-obvious insight that kidney swaps die in coordination between hospitals' unwritten rules, which agents can carry and schemas cannot, turned into a federation where every hospital's agent speaks for it.

## What makes MIRROR different

- **Not a chatbot.** Agents never decide. They read, ask and explain; code decides; people confirm.
- **Not one website.** Five independent origins that discover, call and verify each other, which is what an open agentic web is for.
- **Not a central database.** Hospitals keep their patients. Only tokens, yes-or-no answers and signatures cross.
- **Not a demo of one model call.** Every flow works on small open-weight models, and every flow also works from the page's own buttons without a key.

---

## Research and sources

**Problem**
- Associated Press, "Record-setting Kidney Swap Saves Lives": https://www.youtube.com/watch?v=mICkHO1_h5M
- UVA Health, "Paired Donor Exchange: A Husband and Wife's Kidney Transplant Story": https://www.youtube.com/watch?v=cQxD_bpFZNI
- Incompatible living donors, more than 1 in 4: https://pmc.ncbi.nlm.nih.gov/articles/PMC6287934
- OPTN/UNOS Kidney Paired Donation Pilot, match offer refusals (American Transplant Congress abstract): https://atcmeetingabstracts.com/abstract/reasons-for-match-offer-refusals-and-efforts-to-reduce-them-in-the-optnunos-kidney-paired-donation-pilot-program-kpdpp/
- Declined offers at the National Kidney Registry: https://pubmed.ncbi.nlm.nih.gov/25606799/
- Data recorded by European kidney exchange programmes: https://jmir.org/2022/10/e37236
- Kidney exchange in India: https://pmc.ncbi.nlm.nih.gov/articles/PMC10501157
- European kidney exchange cooperation survey: https://pmc.ncbi.nlm.nih.gov/articles/PMC6613834
- Kidney failure projections to 2030: https://networks.sustainablehealthcare.org.uk/sites/default/files/2026-07/2025%20-%20The%20potential%20of%20kidney%20transplantation%20to%20reduce%20mortality%20from%20chronic%20kidney%20disease-%20a%20global%2C%20cross-sectional%2C%20modelling%20study.pdf
- OPTN/SRTR 2024 Annual Data Report, Kidney: https://srtr.hrsa.gov/adr/2024/Kidney/
- World Marrow Donor Association: https://www.wmda.info
- Genetic data under GDPR: https://www.genome.gov/sites/default/files/media/files/2020-11/GDSPolicy_Mitchell_Nov2020.pdf
- The Sveriges Riksbank Prize in Economic Sciences 2012: https://www.nobelprize.org/prizes/economic-sciences/2012/summary/
- Babak Hodjat, AI agent negotiation on the open agentic web: https://www.cognizant.com/us/en/ai-lab/blog/ai-agent-negotiation-open-agentic-web

**Prior work we build on**
- Failure-aware kidney exchange (Dickerson, Procaccia and Sandholm) for the failure-aware weights.
- Privacy-preserving kidney exchange research (SPIKE): https://pmc.ncbi.nlm.nih.gov/articles/PMC9502669

**Blood group shares** used by the simulator for Jordan, Portugal, Bangladesh and Ghana are cited in `packages/mirror-hla/src/synthetic.mjs`.

**Open-source foundations:** Cognizant AI Lab's [Open Agentic Web](https://github.com/cognizant-ai-labs/agentic-web) reference runtime and conformance check (Apache-2.0), Neuro SAN, Project NANDA's [AgentFacts format](https://github.com/projnanda/agentfacts-format), pdf.js (Apache-2.0), Atkinson Hyperlegible Next and Mono (SIL Open Font License), Cloudflare Workers and D1. MIRROR uses HLA antigen names and allele syntax only and ships no IPD-IMGT/HLA data files.

---

## Built with

open-agentic-web, neuro-san, hocon, otari, project-nanda, agentfacts, javascript, node.js, cloudflare-workers, cloudflare-d1, webcrypto, x25519, ed25519, private-set-intersection, linear-programming, html, css, pdf.js, groq, gpt-oss

## Team

- **Nourin Richi (team lead):** the idea, project plan and architecture, brand, Kip, frontend design, end-to-end testing, documentation and the video edit.
- **Ahammad Shawki:** engineering: the open agentic websites, agents, private matching, arbiter, commit, scheduling, simulator and deployment.

**MIRROR. Where Every Match Finds Its Way.**

---
---

# Other Devpost fields

**Elevator pitch (tagline field):**
MIRROR's hospital agents coordinate donor acceptance and surgery logistics, while privacy-preserving matching connects kidney exchanges across hospitals, helping patients find a path to transplant.

**Try it out links:**
- https://exchange.mirrorswap.workers.dev
- https://amber-hills.mirrorswap.workers.dev
- https://github.com/ahammadshawki8/mirror

**Video:** https://youtu.be/byIZXGpAmoQ

**Public site URLs (for the Stage 1 check):**
- https://exchange.mirrorswap.workers.dev/
- https://amber-hills.mirrorswap.workers.dev/
- https://azulejo.mirrorswap.workers.dev/
- https://shapla.mirrorswap.workers.dev/
- https://kente.mirrorswap.workers.dev/

**How MIRROR uses the open agentic web (main technology requirement):**
- Every site publishes `agent-manifest.json`, Neuro SAN HOCON networks and website actions, on the pinned reference runtime; all five pass `check_site.mjs` with zero warnings.
- Each hospital publishes a public policy network that the Exchange's agent calls as a partner, after a consent card per hospital; the binding answer comes from a bridge read (`prescreen_offer`) on the hospital's own origin.
- Irreversible actions (`register_pair`, `confirm_exchange`, `propose_loop`) are asked by the page every time.
- Bring your own key, with Mozilla Otari as the first-listed provider and the default router.
- Each site publishes a Project NANDA AgentFacts record at `/.well-known/agentfacts.json`.

**Testing instructions:**
1. Use a current Chrome, Edge or Firefox on a desktop. No sign-in and no key are needed.
2. Open https://exchange.mirrorswap.workers.dev and press **Run a round** (about 16 seconds).
3. Open **Loops**, press **Pre-screen every offer**, then **Re-plan**, then **Propose** on a loop.
4. From **Hospitals**, open each hospital in that loop and answer on its **Loops** page (demo visitors may vote; the page says so).
5. On a hospital site, open **Pairs**, choose a pair, press **Family link** and switch languages.
6. On the Exchange, open **Verify** and press **Re-run in this browser**.
7. Optional: press the gear in Kip's panel, connect your own model (Otari, OpenRouter, Groq, OpenAI, Anthropic or Gemini), then ask Kip on Amber Hills "Read today's report and fill the check form", and on the Exchange "Pre-screen the top loop". gpt-oss-20b or larger works.
8. Every site offers a **Guided tour** in its top bar.

**Otari account email:** [your Otari account email]

**Otari feedback:** Using our own provider keys through one OpenAI-compatible endpoint made it free to run open-weight models in every hospital's browser; a per-key model allow-list and spend cap would make it even easier to share a demo key with judges safely.
