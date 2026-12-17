# psi-bridge

Private set intersection cardinality between two parties, over X25519 in WebCrypto (browsers, Node 20+, Cloudflare Workers), with no dependencies. Built for MIRROR, where a recipient at one hospital is checked against a donor at another without either hospital seeing the other's HLA typing or antibodies.

```js
import { blindRecipients, blindDonors, reblindRecipients, matchDonors } from "psi-bridge";

const sets = await blindRecipients(ySecret, round, recipients); // at hospital Y
const donors = await blindDonors(xSecret, round, donorList);    // at hospital X
const re = await reblindRecipients(xSecret, round, sets);       // at X
const edges = await matchDonors(ySecret, round, re, donors);    // at Y: compatible donor to recipient pairs
```

- Items are hashed to curve points per round; each side raises them to its own per-round key; equal items meet as a·b·H(x).
- Sets are padded with random points to a multiple of 8 and shuffled, so only rough sizes and the per-pair count are revealed.
- `seal` and `open` sign and verify envelopes with Ed25519 keys derived from each party's secret.
- Model: honest but curious parties. Within one round, a party can see which of the other party's items repeat across its own sets.

MIT licence.
