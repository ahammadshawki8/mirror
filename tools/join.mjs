// Brings a new hospital into the MIRROR federation.
//
//   npm run join -- --code LU --name "Lumen Renal Institute" --city Lisbon \
//     --region iberia --accent "#7a4fb0" --language pt [--dry-run]
//
// It writes the hospital's config and secrets, adds it to the federation, and, unless
// --dry-run, creates its database on Cloudflare, loads the schema, uploads its secrets,
// and rebuilds and redeploys every site: each site's build bakes in every member's
// public signing key, so the federation learns about the newcomer in one pass.
// Needs CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID in the environment (or .env).
import { readFileSync, writeFileSync, existsSync, readdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";

const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const dry = args.includes("--dry-run");
const code = (opt("code") || "").toUpperCase();
const name = opt("name");
const city = opt("city");
const region = opt("region") || "levant";
const accent = opt("accent") || "#5b6cc4";
const language = opt("language") || "en";
const fail = (m) => { console.error(m); process.exit(1); };

if (!/^[A-Z]{2}$/.test(code)) fail("--code must be two letters, such as LU");
if (!name || !city) fail("--name and --city are required");
if (!/^#[0-9a-f]{6}$/i.test(accent)) fail("--accent must be a hex colour such as #5b6cc4");
const fedFile = "config/federation.json";
const fed = JSON.parse(readFileSync(fedFile, "utf8"));
const existing = fed.hospitals.map((id) => JSON.parse(readFileSync(`config/hospitals/${id}.json`, "utf8")));
if (existing.some((h) => h.code === code)) fail(`${code} is already in the federation`);
const slug = name.toLowerCase().replace(/\b(renal|kidney|institute|hospital|centre|center|of|the)\b/g, "").trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || code.toLowerCase();
if (existing.some((h) => h.worker === slug)) fail(`a site named ${slug} already exists`);
const used = new Set(readdirSync("config/hospitals").map((f) => f.replace(/\.json$/, "")));
const id = "abcdefghijklmnopqrstuvwxyz".split("").find((c) => !used.has(c));
const port = Math.max(...existing.map((h) => h.port)) + 1;

const cfg = {
  id, code, name, city, region, accent,
  seed: (Math.max(...existing.map((h) => h.seed)) + 1101) % 100000,
  worker: slug, d1name: `mirror-${slug}`, d1: "", port, language,
  policy: {
    public: `${name} accepts living kidney donor offers after reviewing the donor's age and kidney function.`,
    rules: [{ kind: "maxAge", value: 65, reason: "Donors over 65 are outside this hospital's criteria." }, { kind: "minEgfr", value: 80, reason: "This hospital needs a donor eGFR of at least 80." }],
    acceptReason: `Within ${name}'s donor criteria.`,
  },
};

const t0 = Date.now();
const env = { ...process.env };
if (existsSync(".env")) {
  for (const l of readFileSync(".env", "utf8").split(/\r?\n/)) {
    const m = /^([A-Z_]+)=(.*)$/.exec(l);
    if (m && !env[m[1]]) env[m[1]] = m[2].trim();
  }
}
const run = (cmd, a, opts = {}) => execFileSync(cmd, a, { env, encoding: "utf8", shell: cmd === "npx" && process.platform === "win32", ...opts });
const wrangler = (a, opts) => run("npx", ["wrangler", ...a], opts);

console.log(`Joining ${name} (${code}) from ${city} as hospital ${id}${dry ? ", dry run" : ""}`);
writeFileSync(`config/hospitals/${id}.json`, JSON.stringify(cfg, null, 2) + "\n");
fed.hospitals.push(id);
writeFileSync(fedFile, JSON.stringify(fed, null, 2) + "\n");
run(process.execPath, ["tools/secrets.mjs"], { stdio: "inherit" });

if (dry) {
  console.log(`Wrote config/hospitals/${id}.json and added it to ${fedFile}. Run again without --dry-run to deploy.`);
  process.exit(0);
}
if (!env.CLOUDFLARE_API_TOKEN || !env.CLOUDFLARE_ACCOUNT_ID) fail("Set CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID first.");

const created = wrangler(["d1", "create", cfg.d1name]);
cfg.d1 = /"database_id":\s*"([^"]+)"/.exec(created)?.[1] || fail("could not read the new database id");
writeFileSync(`config/hospitals/${id}.json`, JSON.stringify(cfg, null, 2) + "\n");
console.log(`Database ${cfg.d1name} created`);

// Every site is rebuilt: the federation's public keys are baked into each.
run(process.execPath, ["tools/build-exchange.mjs"], { stdio: "inherit" });
for (const h of fed.hospitals) run(process.execPath, ["tools/build-hospital.mjs", h], { stdio: "inherit" });
wrangler(["d1", "execute", cfg.d1name, "--remote", "--config", `dist/wrangler-${id}.json`, "--file", "apps/hospital/schema.sql"]);
for (const target of ["exchange", ...fed.hospitals]) wrangler(["deploy", "--config", `dist/wrangler-${target}.json`], { stdio: "inherit" });
const secrets = Object.fromEntries(readFileSync(`.secrets/hospital-${id}.env`, "utf8").split(/\r?\n/).filter((l) => l.includes("=")).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]));
for (const [k, v] of Object.entries(secrets)) wrangler(["secret", "put", k, "--config", `dist/wrangler-${id}.json`], { input: v });

const origin = `https://${slug}.${fed.subdomain}.workers.dev`;
console.log(`\n${name} is live at ${origin} and in the federation (${Math.round((Date.now() - t0) / 1000)} s).`);
console.log(`Its coordinator passphrase is in .secrets/hospital-${id}.env. Check it with: npm run check -- ${origin}/`);
