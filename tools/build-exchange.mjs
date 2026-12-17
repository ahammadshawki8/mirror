// Builds the MIRROR Exchange site into dist/exchange/ and dist/wrangler-exchange.json.
// The page reuses the hospital site's shell (layout, Kip, his panel, the intro) and adds
// its own views, network and actions.
//
// Usage: node tools/build-exchange.mjs [--local]
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { federation, loadConfig } from "./federation.mjs";
import { copyShared, inlineFavicon, writeAgentFacts, writeHeaders } from "./site-common.mjs";

const root = process.cwd();
const local = process.argv.includes("--local");
const { fed: fedCfg } = loadConfig();
const fed = await federation({ local });
const out = path.join(root, "dist", "exchange");
const vendor = path.join(root, "vendor/agentic-web/skills/agentify-website");
if (!existsSync(vendor)) throw new Error("run npm run vendor first");
mkdirSync(out, { recursive: true });
for (const name of readdirSync(out)) rmSync(path.join(out, name), { recursive: true, force: true });

// 1. the shared shell from the hospital site, then the Exchange's own files over it
const hsite = path.join(root, "apps/hospital/site");
for (const f of ["page.css", "kip.css", "intro.js", "site.js"]) cpSync(path.join(hsite, f), path.join(out, f));
mkdirSync(path.join(out, "js"), { recursive: true });
for (const f of ["kip.js", "pilot.js", "ui.js", "voice.js", "dialog.js", "tour.js"]) cpSync(path.join(hsite, "js", f), path.join(out, "js", f));
cpSync(path.join(root, "apps/exchange/site"), out, { recursive: true });
cpSync(path.join(root, "packages/mirror-arbiter/src"), path.join(out, "js/mirror-arbiter"), { recursive: true });

// 2. the network: one partner tool per hospital's policy desk, labelled by name
const hoconFile = path.join(out, "exchange_desk.hocon");
const labels = Object.fromEntries(fed.hospitals.map((h) => [h.policyNetwork, `${h.name} policy desk`]));
writeFileSync(
  hoconFile,
  readFileSync(hoconFile, "utf8")
    .replace("{{linkLabels}}", JSON.stringify(labels, null, 8).replace(/\n}$/, "\n    }"))
    .replace("{{partnerList}}", fed.hospitals.map((h) => `${h.code} (${h.name}) ${h.policyNetwork.split("/").pop()}`).join(", "))
    .replace("{{partnerTools}}", fed.hospitals.map((h) => `                ${JSON.stringify(h.policyNetwork)}`).join(",\n")),
);

inlineFavicon(root, path.join(out, "index.html"));
copyShared(root, vendor, out);

// 3. manifest
const sampleQueries = JSON.parse(/"sample_queries":\s*(\[[\s\S]*?\])/.exec(readFileSync(hoconFile, "utf8"))[1]);
const manifest = {
  brand: "MIRROR Exchange",
  publisher: "MIRROR (research prototype linking fictional hospitals)",
  networks: [
    {
      name: "exchange_desk",
      front_man: "exchange_coordinator",
      hocon: "./exchange_desk.network.json",
      description: "Runs MIRROR's kidney exchange rounds across hospitals: reads the round's plan, pre-screens offers with each receiving hospital's policy desk, re-plans around declines and proposes loops for every hospital to confirm.",
      tags: ["agentified-website", "mirror", "kidney-exchange", "exchange"],
      sample_queries: sampleQueries,
    },
  ],
  llm_router: { base_url: "https://api.otari.ai/api/v1", mock: false, byok_router: "https://api.otari.ai/api/v1" },
  allowed_peers: fed.hospitals.map((h) => h.origin),
  peer_policy: { mode: "closed", deny_origins: [], note: "The Exchange calls the policy desks of the hospitals in allowed_peers, each after the visitor agrees on a card." },
  agent_mcp: { protocol: "nsdeploy-agent-mcp/v1", network: "exchange_desk", front_man: "exchange_coordinator", available: false, reason: "No public MCP facade." },
  theme: { primary: "#ee7b5b" },
  linking: {
    protocol: "nsdeploy-link/v1",
    exports: [{ network: "exchange_desk", front_man: "exchange_coordinator", aliases: ["exchange_desk", "exchange_coordinator"], url: "exchange_desk" }],
    imports: [],
    link_updates: { mode: "browser-local" },
  },
  deployment: { mode: "static", self_contained_runtime: true, browser_mock: false, direct_byok: true, direct_mcp_requires_cors: true, public_mcp_facade: false },
  actions: { version: 1, module: "./site-actions.js", bridge: "./bridge/action-bridge.html", agentTools: ["read_round", "check_prescreen", "plan_round", "propose_loop"] },
  mirror: { role: "exchange", research_prototype: true, synthetic_data: true },
};
writeFileSync(path.join(out, "agent-manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
writeFileSync(path.join(out, "links.json"), JSON.stringify({ version: 1, networks: {} }, null, 2) + "\n");
writeAgentFacts(out, {
  id: "exchange",
  name: "mirror_exchange_kip",
  label: "MIRROR Exchange: Kip, the exchange coordinator",
  description: "The MIRROR Exchange finds kidney swap loops across independent hospital websites with private set intersection and a verifiable arbiter. Its agent asks each receiving hospital's policy agent before anyone is promised a kidney, re-plans around declines and proposes loops that every hospital confirms on its own site.",
  origin: fed.exchange.origin,
  networks: ["exchange_desk"],
  skills: [
    { id: "read_round", description: "Reads the latest matching round: loops, anonymised offers and pre-screen answers." },
    { id: "prescreen", description: "Asks each receiving hospital's policy agent whether it accepts an anonymised donor, and records the hospital's signed answer." },
    { id: "plan_round", description: "Re-plans the round deterministically around declined offers." },
    { id: "propose_loop", description: "Proposes a fully accepted loop to its hospitals for an all-or-nothing commit." },
  ],
});

execFileSync(process.execPath, [path.join(vendor, "scripts/build_network.mjs"), hoconFile, "--manifest", path.join(out, "agent-manifest.json"), "--runtime", path.join(out, "runtime")], { stdio: "inherit" });

writeHeaders(out, { publicFiles: ["/agent-manifest.json", "/exchange_desk.network.json", "/links.json", "/agent-mcp.json", "/.well-known/*", "/bridge/agent-manifest.json", "/api/federation", "/api/rounds/*", "/api/proposals"], local });

// 4. Worker config
const wrangler = {
  name: fedCfg.exchange.worker,
  main: "../apps/exchange/src/worker.mjs",
  compatibility_date: "2026-12-01",
  compatibility_flags: ["global_fetch_strictly_public"],
  assets: { directory: "./exchange", binding: "ASSETS", run_worker_first: ["/api/*"] },
  d1_databases: [{ binding: "DB", database_name: "mirror-exchange", database_id: fedCfg.exchange.d1 }],
  vars: { FEDERATION: JSON.stringify(fed) },
  observability: { enabled: true },
  ...(local ? { dev: { port: fedCfg.exchange.port } } : {}),
};
writeFileSync(path.join(root, "dist", "wrangler-exchange.json"), JSON.stringify(wrangler, null, 2) + "\n");
console.log(`built ${path.relative(root, out)} for MIRROR Exchange (${local ? "local" : "deployed"} origins)`);
