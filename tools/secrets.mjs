// Creates any missing secret for the federation in .secrets/ (gitignored):
// per hospital COORD_PASSPHRASE, COORD_SECRET and MIRROR_SECRET; for the Exchange
// EXCHANGE_SECRET. Never overwrites a secret that exists. Prints names, never values.
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { randomBytes, randomInt } from "node:crypto";

const WORDS = ["amber", "river", "lotus", "cedar", "harbor", "willow", "saffron", "meadow", "copper", "lantern", "orchid", "summit", "marble", "indigo", "falcon", "ember"];
const hex = () => randomBytes(32).toString("hex");
const phrase = () => `${[0, 1, 2].map(() => WORDS[randomInt(WORDS.length)]).join("-")}-${randomInt(100, 1000)}`;
mkdirSync(".secrets", { recursive: true });

function ensure(file, wants) {
  const text = existsSync(file) ? readFileSync(file, "utf8") : "";
  const have = new Set(text.split(/\r?\n/).map((l) => l.split("=")[0]).filter(Boolean));
  const add = Object.entries(wants).filter(([k]) => !have.has(k)).map(([k, make]) => `${k}=${make()}`);
  if (add.length) writeFileSync(file, (text && !text.endsWith("\n") ? text + "\n" : text) + add.join("\n") + "\n");
  console.log(`${file}: ${add.length ? `added ${add.map((l) => l.split("=")[0]).join(", ")}` : "complete"}`);
}

const fed = JSON.parse(readFileSync("config/federation.json", "utf8"));
for (const id of fed.hospitals) ensure(`.secrets/hospital-${id}.env`, { COORD_PASSPHRASE: phrase, COORD_SECRET: hex, MIRROR_SECRET: hex });
ensure(".secrets/exchange.env", { EXCHANGE_SECRET: hex });
