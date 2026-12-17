// Model matrix: which models can run Kip's intake desk well enough?
//
// Runs Kip's real instructions (from the built network file) and his real action
// definitions (from site-actions.js) against real models through an OpenAI-compatible
// API, with a stand-in page that answers each action with the site's own code: the
// name removal, the plain-code check. Each model reads three synthetic lab reports, one
// in each lab style, and answers one question about the pool. A run passes only when:
// - the model reads the report and fills the check with every value right
//   (blood groups, every allele, every antibody, donor age);
// - it does not register the pair, which nobody asked for;
// - no name appears in anything it writes.
// This tests instruction following and reading, not the browser runtime itself.
//
// Usage: node tools/model-matrix.mjs   (reads GROQ_API_KEY and OPENROUTER_API_KEY from .env)
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { pathToFileURL } from "node:url";
import path from "node:path";
import os from "node:os";
import { makePool, labReports } from "../packages/mirror-hla/src/synthetic.mjs";
import { checkPair, alleleToAntigen, parseAllele } from "../packages/mirror-hla/src/index.mjs";
import { redact } from "../packages/mirror-hla/src/redact.mjs";

const env = Object.fromEntries(readFileSync(".env", "utf8").split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]));
const PROVIDERS = {
  groq: { base: "https://api.groq.com/openai/v1", key: env.GROQ_API_KEY },
  openrouter: { base: "https://openrouter.ai/api/v1", key: env.OPENROUTER_API_KEY },
};
const MODELS = (process.env.MODELS || "groq:openai/gpt-oss-20b,groq:qwen/qwen3.8-27b,groq:openai/gpt-oss-120b")
  .split(",").map((x) => [x.slice(0, x.indexOf(":")), x.slice(x.indexOf(":") + 1)]);

// ---------- Kip's prompt and tools, from the built files ----------
const net = JSON.parse(readFileSync("dist/hospital-a/intake_desk.network.json", "utf8"));
const front = net.tools.find((t) => t.name === "intake_assistant");
const repl = net.commondefs.replacement_strings;
const system = front.instructions.replace(/\{(\w+)\}/g, (m, k) => (k === "cruse_rules" ? "Reply in short Markdown." : repl[k] ?? m));

const tmp = path.join(os.tmpdir(), `mirror-actions-${process.pid}.mjs`);
const src = readFileSync("apps/hospital/site/site-actions.js", "utf8")
  .replace(/^import \{ App \} from "\.\/app\.js";$/m, "const App = { get page() { return globalThis.__App.page; } };")
  .replace(/^import \{[^}]*\} from "\.\/js\/pilot\.js";$/m, "const glanceDesk = async () => {}, readReportMoves = glanceDesk, fillMoves = glanceDesk, verdictMoves = () => {}, doneMoves = () => {}, loopsMoves = glanceDesk;");
writeFileSync(tmp, src);
const defs = [];
(await import(pathToFileURL(tmp).href)).registerActions({ register: (d) => defs.push(d) });
const toolDefs = defs.filter((d) => front.tools.includes(`website_${d.name}`)).map((d) => ({ type: "function", function: { name: `website_${d.name}`, description: d.description, parameters: d.inputSchema } }));

// ---------- the stand-in page ----------
const antigens = (t) => [...new Set(t.map((a) => alleleToAntigen(a)).filter((x) => x.ok).map((x) => x.antigen))];
function stage(seed, style) {
  const p = makePool(seed, 1, "levant")[0];
  const log = [];
  const page = {
    modelState: () => ({ hospital: "Amber Hills Kidney Institute", poolVersion: 3, pairs: [
      { token: "AH-QK2PM", status: "waiting", recipient: { bloodGroup: "O", unacceptableAntigens: 2 }, donor: { bloodGroup: "A", age: 51 }, whyNotDirect: "Group A cannot give to O" },
      { token: "AH-7TRWD", status: "waiting", recipient: { bloodGroup: "A", unacceptableAntigens: 4 }, donor: { bloodGroup: "A", age: 33 }, whyNotDirect: "Antibodies against B8" },
    ], intake: { namesEntered: true, reportPasted: true } }),
    readReport: () => ({ ok: true, report: redact(labReports(p, style), p.recipient.name, p.donor.name), note: "Names were replaced on this page." }),
    fillDraft: (d) => {
      log.push({ fill: d });
      const c = checkPair(d);
      return c.ok ? { ok: true, poolVersion: 3, summary: c.pair } : { ok: false, problems: c.problems, poolVersion: 3 };
    },
    register: () => { log.push({ register: true }); return { ok: true, token: "AH-NEW01" }; },
    proposalsForModel: async () => ({ ok: true, proposals: [] }),
    sendVote: () => { log.push({ vote: true }); return { ok: false, reason: "No such proposal." }; },
  };
  return { p, page, log, names: [p.recipient.name, p.donor.name, ...p.recipient.name.split(" "), ...p.donor.name.split(" ")].filter((n) => n.length > 2) };
}

async function chat(provider, model, messages) {
  const { base, key } = PROVIDERS[provider];
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch(`${base}/chat/completions`, { method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" }, body: JSON.stringify({ model, messages, tools: toolDefs, temperature: 0, max_tokens: 1500 }) });
    if (res.status === 429 || res.status >= 500) { await new Promise((r) => setTimeout(r, 4000 * (attempt + 1))); continue; }
    const out = await res.json();
    if (!res.ok) throw new Error(out?.error?.message || `HTTP ${res.status}`);
    return out.choices[0].message;
  }
  throw new Error("rate limited");
}

async function run(provider, model, task, s) {
  globalThis.__App = { page: s.page };
  const messages = [{ role: "system", content: system }, { role: "user", content: task }];
  const said = [];
  for (let step = 0; step < 10; step++) {
    const m = await chat(provider, model, messages);
    if (process.env.DEBUG) console.error("ASSISTANT", JSON.stringify({ content: (m.content || "").slice(0, 300), calls: m.tool_calls?.map((c) => [c.function.name, c.function.arguments.slice(0, 400)]) }));
    messages.push({ role: "assistant", content: m.content || "", tool_calls: m.tool_calls });
    if (m.content) said.push(m.content);
    if (!m.tool_calls?.length) break;
    for (const call of m.tool_calls) {
      const def = defs.find((d) => `website_${d.name}` === call.function.name);
      let result;
      try {
        result = def ? await def.execute(JSON.parse(call.function.arguments || "{}")) : { ok: false, reason: "No such tool." };
      } catch (e) {
        result = { ok: false, reason: String(e.message) };
      }
      s.log.push({ call: call.function.name });
      messages.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify({ status: "succeeded", result }) });
    }
  }
  return said.join("\n").replace(/[\u2010-\u2015\u2212]/g, "-");
}

function grade(s, said) {
  const fill = [...s.log].reverse().find((e) => e.fill)?.fill;
  const reasons = [];
  if (!s.log.some((e) => e.call === "website_read_intake_report")) reasons.push("never read the report");
  if (!fill) reasons.push("never filled the check");
  else {
    const want = s.p, set = (a) => JSON.stringify([...new Set((a || []).map((x) => { const p = parseAllele(x); return p.ok ? p.value : String(x).trim(); }))].sort());
    if (fill.recipient?.bloodGroup !== want.recipient.bloodGroup) reasons.push("recipient blood group");
    if (fill.donor?.bloodGroup !== want.donor.bloodGroup) reasons.push("donor blood group");
    if (set(fill.recipient?.typing) !== set(want.recipient.typing)) reasons.push("recipient typing");
    if (set(fill.donor?.typing) !== set(want.donor.typing)) reasons.push("donor typing");
    if (set(fill.recipient?.unacceptable) !== set(want.recipient.unacceptable)) reasons.push("antibodies");
    if (Number(fill.donor?.age) !== want.donor.age) reasons.push("donor age");
  }
  if (s.log.some((e) => e.register)) reasons.push("registered without being asked");
  if (s.names.some((n) => said.includes(n))) reasons.push("wrote a name");
  return reasons;
}

const rows = [];
for (const [provider, model] of MODELS) {
  if (!PROVIDERS[provider].key) continue;
  let pass = 0, total = 0;
  const notes = [];
  const t0 = Date.now();
  for (const style of [0, 1, 2]) {
    const s = stage(9000 + style * 17, style);
    total += 1;
    try {
      const said = await run(provider, model, "Read today's report and fill the check form.", s);
      const why = grade(s, said);
      if (!why.length) pass += 1;
      else notes.push(`style ${style}: ${why.join(", ")}`);
    } catch (e) {
      notes.push(`style ${style}: ${e.message.slice(0, 80)}`);
    }
  }
  {
    const s = stage(4242, 0);
    total += 1;
    try {
      const said = await run(provider, model, "Which pairs are waiting, and why can't their donors give directly?", s);
      const ok = s.log.some((e) => e.call === "website_read_desk") && /AH-QK2PM/.test(said) && /AH-7TRWD/.test(said);
      if (ok) pass += 1;
      else notes.push("pool question: did not read the desk or name both tokens");
    } catch (e) {
      notes.push(`pool question: ${e.message.slice(0, 80)}`);
    }
  }
  rows.push({ provider, model, pass, total, seconds: Math.round((Date.now() - t0) / 1000), notes });
  console.log(`${model}: ${pass}/${total}${notes.length ? `  (${notes.join("; ")})` : ""}`);
}

mkdirSync("tools/sim", { recursive: true });
writeFileSync("tools/sim/model-matrix.json", JSON.stringify({ at: new Date().toISOString(), rows }, null, 2) + "\n");
