# allornothing

An all-or-nothing commit for a proposal that several independent parties must each accept, at their own pace. Built for MIRROR's kidney exchange loops: a loop goes ahead only if every hospital in it confirms.

```js
import { createProposal, applyVote, statusAt, viewFor } from "allornothing";

let p = createProposal({ id: "p-1", round: "r-1", loopKey: "C:A-1,B-2", members, deadline });
({ proposal: p } = applyVote(p, { hospital: "A", vote: "yes", key: "idempotency-key" }));
statusAt(p).status; // "open", "committed" or "released"
```

- Votes are final: the same vote with the same key is a no-op, a different vote is refused.
- One "no" releases the proposal for everyone; so does the deadline.
- The state is a plain object, so any server can store it and any reader can check it.

MIT licence.
