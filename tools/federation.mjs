// The federation as every server sees it: who is in it, at which origin, with which
// public signing key. Public keys are derived from the secrets in .secrets/, so the
// builds can bake them in and no server has to fetch another's key at run time.
import { readFileSync } from "node:fs";
import { signingKey } from "../packages/psi-bridge/src/index.mjs";

export function readSecrets(file) {
  return Object.fromEntries(
    readFileSync(file, "utf8").split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]),
  );
}

export function loadConfig() {
  const fed = JSON.parse(readFileSync("config/federation.json", "utf8"));
  const hospitals = fed.hospitals.map((id) => JSON.parse(readFileSync(`config/hospitals/${id}.json`, "utf8")));
  return { fed, hospitals };
}

export function originOf(worker, port, local, subdomain) {
  return local ? `http://127.0.0.1:${port}` : `https://${worker}.${subdomain}.workers.dev`;
}

/** The public federation description, for one build mode (local or deployed). */
export async function federation({ local = false } = {}) {
  const { fed, hospitals } = loadConfig();
  const ex = readSecrets(".secrets/exchange.env");
  return {
    exchange: { code: fed.exchange.code, name: fed.exchange.name, origin: originOf(fed.exchange.worker, fed.exchange.port, local, fed.subdomain), publicKey: (await signingKey(ex.EXCHANGE_SECRET)).publicKey },
    hospitals: await Promise.all(hospitals.map(async (h) => ({
      id: h.id, code: h.code, name: h.name, city: h.city, region: h.region, accent: h.accent,
      origin: originOf(h.worker, h.port, local, fed.subdomain),
      policyNetwork: `${originOf(h.worker, h.port, local, fed.subdomain)}/${h.worker.replace(/-/g, "_")}_policy`,
      publicKey: (await signingKey(readSecrets(`.secrets/hospital-${h.id}.env`).MIRROR_SECRET)).publicKey,
    }))),
  };
}
