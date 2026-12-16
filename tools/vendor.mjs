// Fetches the pinned commit of the official Open Agentic Web repository into
// vendor/agentic-web. The runtime and the conformance check come from there.
// Bump PINNED only on purpose, then re-run every site's conformance check.
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";

const REPO = "https://github.com/cognizant-ai-labs/agentic-web.git";
const PINNED = "f4d6edb2d7228458b9423c65198fa4414b5c3af4";
const DIR = "vendor/agentic-web";

const git = (...args) => execFileSync("git", args, { stdio: "inherit" });

if (!existsSync(DIR)) {
  git("clone", "--quiet", REPO, DIR);
}
git("-C", DIR, "fetch", "--quiet", "origin", PINNED);
git("-C", DIR, "checkout", "--quiet", PINNED);
console.log(`vendor/agentic-web at ${PINNED}`);
