# mirror-arbiter

A deterministic, verifiable kidney-exchange arbiter with no dependencies. Input: opaque pair tokens and directed edges ("the donor of X can give to the recipient of Y", with a success probability). Output: the cycles (and chains from altruistic donors) that maximise expected transplants, plus a SHA-256 hash of the canonical input.

```js
import { arbitrate, verify } from "mirror-arbiter";

const published = await arbitrate({ pairs, edges, options: { maxCycle: 3, maxChain: 0 } });
(await verify(input, published)).ok; // anyone can re-run a round and compare
```

Exact branch and bound over its own LP relaxation (dense simplex with Bland's rule). Inputs are canonicalised and ties broken by structure key, so the same input gives the same output on any JavaScript engine.

MIT licence.
