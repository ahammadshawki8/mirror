# MIRROR demo video: script (v3, as built for render v1)

**Length:** exactly 1:59. The rules ask for less than two minutes, and judges are not required to watch past 2:00.
**One story:** the family from the first shot is the family the demo follows and the family the ending returns to. Every section ends on the question the next section answers.
**Voice:** one calm, warm narrator (the most natural Kokoro female voice), about 145 words per minute, about 250 words.
**Captions:** burned in; many judges watch muted.
**Demo frame:** every screen recording sits in a Mac-style window (traffic lights, rounded corners, soft shadow) on a navy-to-teal brand backdrop with padding, like Screen Studio. Smooth zooms follow the cursor.
**Sources:** every real clip and quote names its source on screen (for example "Mayo Clinic News Network"); full credits in the YouTube description.
**Music:** low under the voice; swells only in the hook and the reveal.

| Part | Time | Length | Ends on the question |
|---|---|---|---|
| 1. Hook | 0:00 to 0:16 | 16 s | Why can't she just give? |
| 2. The numbers | 0:16 to 0:31 | 15 s | Why doesn't the fix reach them? |
| 3. MIRROR reveal | 0:31 to 0:39 | 8 s | How does it work? |
| 4. Live demo, one family's path | 0:39 to 1:45 | 66 s | Can anyone trust it? |
| 5. Why MIRROR should win | 1:45 to 1:55 | 10 s | What does it mean for her? |
| 6. Ending | 1:55 to 1:59 | 4 s | (the answer) |

How to read each scene: **VO** is spoken, **On screen** is text we add, **Visual** is what the viewer sees, **Bridge** is how it hands over to the next scene.

---

## 1. Hook (0:00 to 0:12): real voices, no narration

- 0:00 Dialysis close-up (KMBC 9). Piano enters.
- 0:02 Roxanne Boyd Williams, kidney recipient, whose father was not a match (Associated Press): "It felt like somebody just pulled a chair from under me."
- 0:06 Ronald and Veronica Downing (UVA Health). He wanted to give his wife a kidney: "When I first found out that we weren't a match, your heart sinks."
- The frame drains to navy; the first number writes itself over it.

## 2. The numbers (0:16 to 0:31)

**Visual:** kinetic type over her frozen, darkened frame; each number with its source in small type. A loop of three couples forms as three linked dots, then one link snaps red.
**VO:**
> "They're not alone. One in four willing donors can't give to the one they love. Swapping donors fixes that. It won a Nobel Prize. Yet in America's national pilot, only eight in a hundred matches became transplants. And most countries have no exchange at all. Hospitals can't share genetic data."

**On screen:**
- "1 in 4 willing donors are incompatible" (PMC6287934)
- "Kidney exchange: Nobel Prize in Economics, 2012"
- "8 in 100 matches became transplants" with the red link snapping. "In half the failures, another hospital in the loop said no" (OPTN pilot, ATC conference abstract)
- World map dims except a handful of countries: "Most countries: no national exchange" (PMC10501157, PMC6613834)

**Bridge:** the red broken link stays on screen alone.

---

## 3. MIRROR reveal (0:31 to 0:39)

**Visual (Remotion):** the broken red link shatters into mirror shards; the shards fly into a ring of four hospital dots (Amman, Porto, Dhaka, Accra); teal threads draw between them; the ring flips like a mirror and becomes the MIRROR logo; Kip blinks awake beside it. "Where Every Match Finds Its Way." types in.
**VO:**
> "What if they never had to share? This is MIRROR. Each hospital runs its own agentic website, and their agents find and check swaps across hospital walls."

**Sound:** a glass chime on the shatter, a low hit on the logo.
**Bridge:** the logo slides into the corner and the Mac window rises from below, already on Amber Hills.

---

## 4. Live demo: one family's path (0:39 to 1:45)

Real browser recordings of the live sites in the Mac-style window. Sponsor technology appears as a highlighted chip in the lower left at the moment it's used (soft glow, 300 ms pop, so viewers notice it).

### 4a. Her hospital (0:39 to 0:45)

**Visual:** amber-hills.mirrorswap.workers.dev with its intro; Kip's welcome card in the centre.
**VO:** "Let's follow a family like theirs. Their hospital, Amber Hills in Amman, has its own site, and its own agent, Kip."
**Chips:** "Open Agentic Web site: agent-manifest.json" then "Neuro SAN HOCON network"
**Bridge:** the coordinator clicks "New pair".

### 4b. Registering the couple (0:45 to 0:59)

**Visual:** "Today's report" loads a messy lab report; the request to Kip "Read today's report and fill the check form"; Kip's own cursor flies across the page and types each value; the Mirror shows her blood group blocking him; "Ready to register"; the page asks "Register this pair with the exchange?"; confirm.
**VO:** "Kip reads their lab report, names removed, and fills the check. Code verifies every value, and the page asks before registering. Their names never leave this hospital."
**Chips:** "Bring your own key: Mozilla Otari" then "Irreversible action: the page asks"
**Bridge:** the Mirror's red "blood group blocks" line, then a hard cut to the Exchange ring.

### 4c. Finding a swap, privately (0:59 to 1:11)

**Visual:** exchange.mirrorswap.workers.dev; "Run a round"; the private-matching grid fills cell by cell; "37 steps, every answer signed by its hospital"; the ring draws loops through four hospitals; the bars: alone 4, together 10.
**VO:** "They join a swap across four hospitals, which compare tissue types privately: how many match, never who. Together, twice the transplants. But a match on paper isn't a transplant."
**Chips:** "Private set intersection" then "Signed answers from each hospital"
**Bridge:** zoom into one loop; a "?" pulses on its link to Amber Hills.

### 4d. Checking before promising (1:11 to 1:26)

**Visual:** to Kip on the Exchange: "Pre-screen the top loop"; consent card "Contact Amber Hills Kidney Institute policy desk on your behalf?"; Allow; "Contacting Amber Hills Policy"; the answer: "DECLINE: this hospital needs a donor eGFR of at least 80"; the loops page: "re-planned around 1 declined".
**VO:** "This is where pilots broke. So before anyone is promised a kidney, Kip asks each receiving hospital's own agent. Amber Hills declines one donor, and the exchange re-plans, before a family hears a word."
**Chips:** "Agent-to-agent partner call, with consent" then "Bridge action: prescreen_offer"
**Bridge:** the re-planned loop lights up and splits into three windows.

### 4e. Every hospital says yes (1:26 to 1:38)

**Visual:** three Mac windows side by side (Amber Hills, Shapla, Azulejo); each coordinator confirms on their own site; the last click turns all three teal: "Every hospital confirmed. Surgery day Wed 23 Dec". Then her family's page, in Arabic, right to left: "confirmed".
**VO:** "The swap goes ahead only when every hospital confirms, on its own site. And the family's private link, in Arabic, finally says: confirmed."
**Chips:** "All-or-nothing commit, signed votes" then "Family link in 4 languages"
**Bridge:** a judge's cursor moves to "Verify".

### 4f. Nothing to take on trust (1:38 to 1:45)

**Visual:** Verify, "Re-run": "Identical: this round checks out". A quick strip of five "Result: PASS" lines, one per site.
**VO:** "And anyone can re-run the decision and get the same answer."
**Chips:** "Stage 1: 5 of 5 sites PASS"
**Bridge:** the window shrinks back into the federation ring.

---

## 5. Why MIRROR should win (1:45 to 1:55)

**Visual:** four short cards around the pulsing ring, one per criterion, each appearing with its spoken line.
**VO:**
> "Five live agentic websites. Agents that work across hospitals and check before they promise. Twice the transplants, and two thirds more go ahead."

**On screen:**
- **Technology:** 5 live sites, agents across origins, private matching, verifiable arbiter
- **Design:** Kip, guided tours, family page in 4 languages
- **Impact:** 2.0x transplants; 67% more go ahead with the pre-screen (simulation, `npm run sim`)
- **Idea:** federation without sharing patient data

**Bridge:** the ring fades into her face from the opening.

---

## 6. Ending (1:55 to 1:59)

**Visual:** the couple from the hook, now together and smiling (real footage, source named); MIRROR logo and Kip's wave over it.
**Bite:** Veronica Downing (UVA Health): "This is a new chapter of my life."
**VO:** "MIRROR. Where every match finds its way."

---

## Production notes

- **Model key for the recording:** Groq's free tier (8,000 tokens per minute) stops the Exchange pre-screen part way. Use a key with higher limits, or record in takes and cut the waits.
- **Coordinator mode** for the three-hospital confirm, so each vote comes from its hospital's own server.
- **Clean state:** reset demos, fresh round, Kip's chat cleared on each site before recording.
- **Timing check:** the final render is 1:59.0, checked with ffprobe.

## Credits (for the YouTube description)

Footage and voices, used with credit:
- UVA Health, "Paired Donor Exchange: A Husband and Wife's Kidney Transplant Story", https://www.youtube.com/watch?v=cQxD_bpFZNI
- Associated Press, "Record-setting Kidney Swap Saves Lives", https://www.youtube.com/watch?v=mICkHO1_h5M
- KMBC 9, "20-Year-Old Spends Three Days A Week On Dialysis Waiting For A Life-Saving Kidney Transplant", https://www.youtube.com/watch?v=uagsjeKuAS0
- NBC 6 South Florida, "Couples EXCHANGE kidneys: Miami Transplant Institute performs 2-way paired exchange", https://www.youtube.com/watch?v=TFQ4RETBePA
- National Academy of Sciences, "The Matchmaker: An Economist Tackles Kidney Exchange" (Redglass Pictures), https://www.youtube.com/watch?v=TJio37Fo0BQ

Music (Pixabay Content License): "Documentary Piano" by leberch; "Emotional Cinematic" by atlasaudio.
Narration: Kokoro-82M (Apache 2.0).
Numbers: PMC6287934; OPTN kidney paired donation pilot (ATC conference abstract); nobelprize.org (2012, economics); MIRROR's simulator (`npm run sim`).
