// Builds one hospital's deployable site into dist/hospital-<id>/ from:
//   apps/hospital/site (our page, actions, network), the pinned reference runtime,
//   the design system, the mirror-hla package and config/hospitals/<id>.json.
// Then runs the agentify-website skill's build_network.mjs, so the published
// network file is exactly what the browser runtime loads.
//
// Usage: node tools/build-hospital.mjs <id> [--origin https://example.workers.dev]
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";

const id = process.argv[2];
if (!id) throw new Error("usage: node tools/build-hospital.mjs <id>");
const root = process.cwd();
const cfg = JSON.parse(readFileSync(path.join(root, "config/hospitals", `${id}.json`), "utf8"));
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
    else if (/\.(html|hocon)$/.test(name)) writeFileSync(b, render(readFileSync(a, "utf8")));
    else cpSync(a, b);
  }
};
copyTree(site, out);

// The favicon is inlined, so no icon request ever lands during an agent action.
{
  const ix = path.join(out, "index.html");
  const icon = readFileSync(path.join(root, "design/favicon.svg"), "utf8").replace(/\s+/g, " ").trim();
  writeFileSync(ix, readFileSync(ix, "utf8").replace('href="favicon.svg"', `href="data:image/svg+xml,${encodeURIComponent(icon)}"`));
}

// 2. the pinned reference runtime, unchanged (Apache-2.0, LICENSE.txt travels with it)
cpSync(path.join(vendor, "runtime"), path.join(out, "runtime"), { recursive: true });

// 3. design system and fonts
cpSync(path.join(root, "design/mirror.css"), path.join(out, "mirror.css"));
cpSync(path.join(root, "design/favicon.svg"), path.join(out, "favicon.svg"));
mkdirSync(path.join(out, "fonts"), { recursive: true });
const fonts = [
  ["@fontsource/atkinson-hyperlegible-next", ["200", "300", "400", "500", "600", "700"], "atkinson-hyperlegible-next"],
  ["@fontsource/atkinson-hyperlegible-mono", ["400", "500"], "atkinson-hyperlegible-mono"],
];
for (const [pkg, weights, stem] of fonts) {
  for (const w of weights) {
    const f = `${stem}-latin-${w}-normal.woff2`;
    cpSync(path.join(root, "node_modules", pkg, "files", f), path.join(out, "fonts", f));
  }
  cpSync(path.join(root, "node_modules", pkg, "LICENSE"), path.join(out, "fonts", `${stem}-OFL.txt`));
}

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
  ],
  llm_router: { base_url: "https://api.otari.ai/api/v1", mock: false, byok_router: "https://api.otari.ai/api/v1" },
  allowed_peers: [],
  peer_policy: { mode: "closed", deny_origins: [], note: "Page-local actions only in this release." },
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
    exports: [{ network: "intake_desk", front_man: "intake_assistant", aliases: ["intake_desk", "intake_assistant"], url: "intake_desk" }],
    imports: [],
    link_updates: { mode: "browser-local" },
  },
  deployment: { mode: "static", self_contained_runtime: true, browser_mock: false, direct_byok: true, direct_mcp_requires_cors: true, public_mcp_facade: false },
  actions: {
    version: 1,
    module: "./site-actions.js",
    bridge: "./bridge/action-bridge.html",
    agentTools: ["read_desk", "read_intake_report", "fill_pair_check", "register_pair"],
  },
  mirror: { role: "hospital", hospital: cfg.code, research_prototype: true, synthetic_data: true },
};
writeFileSync(path.join(out, "agent-manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
writeFileSync(path.join(out, "links.json"), JSON.stringify({ version: 1, networks: {} }, null, 2) + "\n");

// 6. publish the network with the skill's own builder
execFileSync(
  process.execPath,
  [
    path.join(vendor, "scripts/build_network.mjs"),
    path.join(out, "intake_desk.hocon"),
    "--manifest",
    path.join(out, "agent-manifest.json"),
    "--runtime",
    path.join(out, "runtime"),
  ],
  { stdio: "inherit" },
);

// 7. headers: CORS on public agent files only; strict CSP on pages; sandbox worker CSP
const cors = "  Access-Control-Allow-Origin: *";
const publicFiles = ["/agent-manifest.json", "/intake_desk.network.json", "/links.json", "/agent-mcp.json", "/.well-known/*", "/bridge/agent-manifest.json"];
const csp = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self' https:",
  "frame-src 'self' https:",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");
const headers = [
  "/*",
  "  Cache-Control: no-cache",
  ...publicFiles.flatMap((f) => [f, cors]),
  "/runtime/sandbox-worker.js",
  "  Content-Security-Policy: default-src 'none'; script-src blob:; connect-src 'none'; worker-src 'none'",
  "/",
  `  Content-Security-Policy: ${csp}`,
  "  Referrer-Policy: strict-origin-when-cross-origin",
  "  X-Content-Type-Options: nosniff",
  "/index.html",
  `  Content-Security-Policy: ${csp}`,
].join("\n");
writeFileSync(path.join(out, "_headers"), headers + "\n");

// 8. Worker config for this hospital (one codebase, one deployment per hospital)
const wrangler = {
  name: cfg.worker,
  main: "../apps/hospital/src/worker.mjs",
  compatibility_date: "2026-12-01",
  assets: { directory: `./hospital-${id}`, binding: "ASSETS", run_worker_first: ["/api/*"] },
  d1_databases: [{ binding: "DB", database_name: cfg.d1name || cfg.worker, database_id: cfg.d1 }],
  vars: { HOSPITAL: JSON.stringify({ id: cfg.id, code: cfg.code, name: cfg.name, city: cfg.city, region: cfg.region, seed: cfg.seed }) },
  observability: { enabled: true },
};
writeFileSync(path.join(root, "dist", `wrangler-${id}.json`), JSON.stringify(wrangler, null, 2) + "\n");

console.log(`built ${path.relative(root, out)} for ${cfg.name}`);
