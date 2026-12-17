// Builds one hospital's deployable site into dist/hospital-<id>/ from:
//   apps/hospital/site (our page, actions, network), the pinned reference runtime,
//   the design system, the mirror-hla package and config/hospitals/<id>.json.
// Then runs the agentify-website skill's build_network.mjs, so the published
// network file is exactly what the browser runtime loads.
//
// Usage: node tools/build-hospital.mjs <id> [--local]
//   --local: the federation's origins point at 127.0.0.1 ports, for wrangler dev.
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { federation } from "./federation.mjs";
import { copyShared, inlineFavicon, writeAgentFacts, writeHeaders } from "./site-common.mjs";

const id = process.argv[2];
if (!id) throw new Error("usage: node tools/build-hospital.mjs <id>");
const root = process.cwd();
const local = process.argv.includes("--local");
const cfg = JSON.parse(readFileSync(path.join(root, "config/hospitals", `${id}.json`), "utf8"));
const fed = await federation({ local });
cfg.policyPublic = cfg.policy?.public || "";
cfg.exchangeOrigin = fed.exchange.origin;
cfg.callersJson = JSON.stringify([fed.exchange.origin]);
// Each hospital's policy network has its own name, so a caller's tools stay distinct
// (the partner tool is named after the URL path).
const POLICY_NET = `${cfg.worker.replace(/-/g, "_")}_policy`;
const out = path.join(root, "dist", `hospital-${id}`);
const vendor = path.join(root, "vendor/agentic-web/skills/agentify-website");
if (!existsSync(vendor)) throw new Error("run npm run vendor first");

// Empty the folder rather than delete it, so a running wrangler dev keeps watching it.
mkdirSync(out, { recursive: true });
for (const name of readdirSync(out)) rmSync(path.join(out, name), { recursive: true, force: true });

const render = (text) => text.replace(/\{\{(\w+)\}\}/g, (_, k) => (k in cfg ? String(cfg[k]) : `{{${k}}}`));

// 1. our site files, with {{placeholders}} filled in html and hocon
const site = path.join(root, "apps/hospital/site");
const copyTree = (from, to) => {
  mkdirSync(to, { recursive: true });
  for (const name of readdirSync(from)) {
    const a = path.join(from, name);
    const b = path.join(to, name);
    if (statSync(a).isDirectory()) copyTree(a, b);
    else if (/\.(html|hocon)$/.test(name) || name === "bridge-actions.js") writeFileSync(b, render(readFileSync(a, "utf8")));
    else cpSync(a, b);
  }
};
copyTree(site, out);
cpSync(path.join(out, "policy_desk.hocon"), path.join(out, `${POLICY_NET}.hocon`));
rmSync(path.join(out, "policy_desk.hocon"));

// The favicon is inlined, so no icon request ever lands during an agent action.
inlineFavicon(root, path.join(out, "index.html"));
inlineFavicon(root, path.join(out, "family.html"));

// 2 and 3. the pinned reference runtime (Apache-2.0, LICENSE.txt travels with it), design system and fonts
copyShared(root, vendor, out);

// 4. shared code the page imports
mkdirSync(path.join(out, "js/pdfjs"), { recursive: true });
for (const f of ["pdf.min.mjs", "pdf.worker.min.mjs"]) cpSync(path.join(root, "node_modules/pdfjs-dist/build", f), path.join(out, "js/pdfjs", f));
cpSync(path.join(root, "node_modules/pdfjs-dist/LICENSE"), path.join(out, "js/pdfjs/LICENSE"));
cpSync(path.join(root, "packages/mirror-hla/src"), path.join(out, "js/mirror-hla"), { recursive: true });

// 5. manifest and links
const hoconText = readFileSync(path.join(out, "intake_desk.hocon"), "utf8");
const sampleQueries = JSON.parse(/"sample_queries":\s*(\[[\s\S]*?\])/.exec(hoconText)[1]);
const manifest = {
  brand: `${cfg.name} intake desk`,
  publisher: `${cfg.name} (fictional hospital on MIRROR)`,
  networks: [
    {
      name: "intake_desk",
      front_man: "intake_assistant",
      hocon: "./intake_desk.network.json",
      description: `Registers incompatible kidney donor and recipient pairs at ${cfg.name}: reads lab reports with names removed and checks every value in plain code.`,
      tags: ["agentified-website", "mirror", "kidney-exchange"],
      sample_queries: sampleQueries,
    },
    {
      name: POLICY_NET,
      front_man: "policy_officer",
      hocon: `./${POLICY_NET}.network.json`,
      description: `Answers anonymised kidney donor offers for ${cfg.name}: accept or decline for one of its waiting recipients, by the hospital's own criteria.`,
      tags: ["agentified-website", "mirror", "kidney-exchange", "policy"],
      sample_queries: JSON.parse(/"sample_queries":\s*(\[[\s\S]*?\])/.exec(readFileSync(path.join(out, `${POLICY_NET}.hocon`), "utf8"))[1]),
    },
  ],
  llm_router: { base_url: "https://api.otari.ai/api/v1", mock: false, byok_router: "https://api.otari.ai/api/v1" },
  allowed_peers: [],
  peer_policy: { mode: "closed", deny_origins: [], note: "This site calls no partner sites. Its policy desk answers the MIRROR Exchange, whose bridge read is limited to the Exchange's origin." },
  agent_mcp: {
    protocol: "nsdeploy-agent-mcp/v1",
    network: "intake_desk",
    front_man: "intake_assistant",
    available: false,
    reason: "No public MCP facade: this hospital's data stays on its own server.",
  },
  theme: { primary: cfg.accent },
  linking: {
    protocol: "nsdeploy-link/v1",
    exports: [
      { network: "intake_desk", front_man: "intake_assistant", aliases: ["intake_desk", "intake_assistant"], url: "intake_desk" },
      { network: POLICY_NET, front_man: "policy_officer", aliases: [POLICY_NET, "policy_officer"], url: POLICY_NET },
    ],
    imports: [],
    link_updates: { mode: "browser-local" },
  },
  deployment: { mode: "static", self_contained_runtime: true, browser_mock: false, direct_byok: true, direct_mcp_requires_cors: true, public_mcp_facade: false },
  actions: {
    version: 1,
    module: "./site-actions.js",
    bridge: "./bridge/action-bridge.html",
    agentTools: ["read_desk", "read_intake_report", "fill_pair_check", "register_pair", "read_proposals", "confirm_exchange", "prescreen_offer"],
  },
  mirror: { role: "hospital", hospital: cfg.code, research_prototype: true, synthetic_data: true },
};
writeFileSync(path.join(out, "agent-manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
writeFileSync(path.join(out, "links.json"), JSON.stringify({ version: 1, networks: {} }, null, 2) + "\n");
writeAgentFacts(out, {
  id: `${cfg.worker}`,
  name: `${cfg.worker.replace(/-/g, "_")}_kip`,
  label: `${cfg.name}: Kip and the policy desk`,
  description: `${cfg.name} (${cfg.city}), a fictional hospital in the MIRROR kidney exchange. Its intake agent reads lab reports and registers incompatible pairs; its public policy agent tells the MIRROR Exchange whether this hospital accepts an anonymised donor. Patients' names and tissue types never leave this site.`,
  origin: fed.hospitals.find((h) => h.code === cfg.code).origin,
  networks: ["intake_desk", POLICY_NET],
  skills: [
    { id: "intake", description: "Reads a lab report with the names removed, fills the pair check, and registers the pair after the coordinator confirms." },
    { id: "prescreen_offer", description: "Answers accept or decline for an anonymised donor profile (age, eGFR, renal arteries, BMI) under this hospital's own rules." },
    { id: "confirm_loop", description: "Shows exchange proposals for this hospital's coordinator to confirm or decline." },
  ],
});

// 6. publish both networks with the skill's own builder. Each network is checked
// against the actions its own agents use; policy_desk goes last because the bridge it
// writes serves the policy desk's shared read.
const NET_TOOLS = {
  intake_desk: ["read_desk", "read_intake_report", "fill_pair_check", "register_pair", "read_proposals", "confirm_exchange"],
  [POLICY_NET]: ["prescreen_offer"],
};
for (const [net, tools] of Object.entries(NET_TOOLS)) {
  const tmp = path.join(out, `agent-manifest.${net}.json`);
  const first = manifest.networks.find((n) => n.name === net);
  const view = {
    ...manifest,
    networks: [first, ...manifest.networks.filter((n) => n !== first)],
    agent_mcp: { ...manifest.agent_mcp, network: net, front_man: first.front_man },
    actions: { ...manifest.actions, agentTools: tools },
  };
  writeFileSync(tmp, JSON.stringify(view, null, 2) + "\n");
  try {
    execFileSync(
      process.execPath,
      [path.join(vendor, "scripts/build_network.mjs"), path.join(out, `${net}.hocon`), "--manifest", tmp, "--runtime", path.join(out, "runtime")],
      { stdio: "inherit" },
    );
  } finally {
    rmSync(tmp, { force: true });
  }
}

// 7. headers: CORS on public agent files only; strict CSP on pages; sandbox worker CSP
writeHeaders(out, {
  publicFiles: ["/agent-manifest.json", "/intake_desk.network.json", `/${POLICY_NET}.network.json`, "/links.json", "/agent-mcp.json", "/.well-known/*", "/bridge/agent-manifest.json"],
  pages: ["/", "/index.html", "/family.html"],
  local,
});

// 8. Worker config for this hospital (one codebase, one deployment per hospital)
const wrangler = {
  name: cfg.worker,
  main: "../apps/hospital/src/worker.mjs",
  compatibility_date: "2026-12-01",
  compatibility_flags: ["global_fetch_strictly_public"],
  assets: { directory: `./hospital-${id}`, binding: "ASSETS", run_worker_first: ["/api/*"] },
  d1_databases: [{ binding: "DB", database_name: cfg.d1name || cfg.worker, database_id: cfg.d1 }],
  vars: {
    HOSPITAL: JSON.stringify({ id: cfg.id, code: cfg.code, name: cfg.name, city: cfg.city, region: cfg.region, seed: cfg.seed, language: cfg.language }),
    FEDERATION: JSON.stringify(fed),
    POLICY: JSON.stringify({ rules: cfg.policy?.rules || [], acceptReason: cfg.policy?.acceptReason }),
    DEMO_VOTES: "on",
  },
  observability: { enabled: true },
  ...(local ? { dev: { port: cfg.port } } : {}),
};
writeFileSync(path.join(root, "dist", `wrangler-${id}.json`), JSON.stringify(wrangler, null, 2) + "\n");

console.log(`built ${path.relative(root, out)} for ${cfg.name}`);
