// What every MIRROR site build shares: the pinned runtime, the design system and its
// fonts, the inlined favicon, and the headers (CORS on public agent files only, a
// strict CSP on pages, a locked-down sandbox worker).
import { cpSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

export function copyShared(root, vendor, out) {
  cpSync(path.join(vendor, "runtime"), path.join(out, "runtime"), { recursive: true });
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
}

/** Inlines the favicon in a page, so no icon request lands during an agent action. */
export function inlineFavicon(root, file) {
  const icon = readFileSync(path.join(root, "design/favicon.svg"), "utf8").replace(/\s+/g, " ").trim();
  writeFileSync(file, readFileSync(file, "utf8").replace('href="favicon.svg"', `href="data:image/svg+xml,${encodeURIComponent(icon)}"`));
}

export function writeHeaders(out, { publicFiles, pages = ["/", "/index.html"], local = false }) {
  const cors = "  Access-Control-Allow-Origin: *";
  const csp = [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self'",
    `connect-src 'self' https:${local ? " http://127.0.0.1:*" : ""}`,
    `frame-src 'self' https:${local ? " http://127.0.0.1:*" : ""}`,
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
    ...pages.flatMap((p) => [p, `  Content-Security-Policy: ${csp}`, "  Referrer-Policy: strict-origin-when-cross-origin", "  X-Content-Type-Options: nosniff"]),
  ].join("\n");
  writeFileSync(path.join(out, "_headers"), headers + "\n");
}

/**
 * Writes the site's AgentFacts record (Project NANDA's agent metadata format,
 * github.com/projnanda/agentfacts-format) to /.well-known/agentfacts.json, so
 * registries and other agents can discover what this site's agents do and where they are.
 */
export function writeAgentFacts(out, { id, name, label, description, origin, skills, networks }) {
  const facts = {
    id: `mirrorswap:${id}`,
    agent_name: `urn:agent:mirrorswap:${name}`,
    label,
    description,
    version: "0.3.0",
    documentationUrl: `${origin}/agent-manifest.json`,
    jurisdiction: "Research prototype; fictional hospitals and synthetic patients",
    provider: { name: "MIRROR (open source)", url: origin },
    endpoints: { static: [origin, ...networks.map((n) => `${origin}/${n}.network.json`)] },
    capabilities: {
      modalities: ["text"],
      streaming: false,
      batch: false,
      authentication: { methods: ["none"], requiredScopes: [] },
    },
    skills: skills.map((s) => ({ id: s.id, description: s.description, inputModes: ["text"], outputModes: ["text"], supportedLanguages: ["en"] })),
    certification: { level: "self-declared", issuer: "Open Agentic Web Stage 1 conformance check (check_site.mjs)", issuanceDate: new Date().toISOString().slice(0, 10) + "T00:00:00Z" },
  };
  mkdirSync(path.join(out, ".well-known"), { recursive: true });
  writeFileSync(path.join(out, ".well-known", "agentfacts.json"), JSON.stringify(facts, null, 2) + "\n");
}
