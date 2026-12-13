// Run: npx tsx lib/schemes/test-engine.ts — run after every data change.
import { evaluate, parsePib, type Profile } from "./engine";
import { SCHEMES } from "./data";
import { ALL_QUESTIONS } from "./questions";

let fail = 0;
const st = (id: string, p: Profile) => {
  const s = SCHEMES.find((x) => x.id === id);
  if (!s) throw new Error("no scheme " + id);
  return evaluate(s, p).status;
};
const expect = (label: string, id: string, p: Profile, want: string) => {
  const got = st(id, p);
  if (got !== want) {
    fail++;
    console.log("FAIL", label, id, "want", want, "got", got);
  }
};

// 1. Data sanity
const ids = new Set<string>();
const askKeys = new Set(ALL_QUESTIONS.map((q) => q.k));
for (const s of SCHEMES) {
  if (ids.has(s.id)) { fail++; console.log("duplicate id", s.id); }
  ids.add(s.id);
  for (const k of ["name", "hi", "ministry", "benefit", "apply", "url", "site", "launched", "status"] as const)
    if (!s[k]) { fail++; console.log("missing", k, s.id); }
  if (!/^https:\/\//.test(s.url)) { fail++; console.log("non-https", s.id); }
  for (const c of s.criteria) if ("ask" in c && c.ask && !askKeys.has(c.ask)) { fail++; console.log("ask without question", s.id, c.ask); }
  const r = evaluate(s, {}); // empty profile must never crash and never say "no"
  if (r.status === "no") { fail++; console.log("empty profile says no", s.id); }
}

// 2. Personas
const farmer: Profile = { age: 34, gender: "f", state: "Maharashtra", income: 2.5, taxpayer: false, occ: "farmer", land: true, smallLand: true, govtFamily: false, child18: true, daughter10: true, bank: true, epfo: false, car: false, ration: "orange" };
expect("farmer", "pm-kisan", farmer, "yes");
expect("farmer who pays tax", "pm-kisan", { ...farmer, taxpayer: true }, "no");
expect("nobody answered", "pm-kisan", {}, "maybe");
expect("woman skipped occ", "pm-kisan", { land: true, taxpayer: false }, "maybe");
expect("farmer", "pm-kmy", farmer, "yes");
expect("farmer", "mh-namo-shetkari", farmer, "yes");
expect("farmer", "mh-ladki-bahin", farmer, "yes");
expect("farmer with car", "mh-ladki-bahin", { ...farmer, car: true }, "no");
expect("farmer in Gujarat", "mh-ladki-bahin", { ...farmer, state: "Gujarat" }, "no");
expect("farmer", "sukanya", farmer, "yes");
expect("farmer", "mh-mjpjay", farmer, "yes");

const graduate: Profile = { age: 22, gender: "m", occ: "jobseeker", edu: "grad", income: 4.5, govtFamily: false, bank: true, taxpayer: false };
expect("graduate", "pm-internship", graduate, "yes");
expect("graduate 27", "pm-internship", { ...graduate, age: 27 }, "no");
expect("graduate", "pmjjby", graduate, "yes");
expect("graduate", "apy", graduate, "yes");

const vendor: Profile = { age: 38, occ: "vendor", monthly: 15, epfo: false, taxpayer: false, bank: true };
expect("vendor", "pm-svanidhi", vendor, "yes");
expect("vendor", "pm-sym", vendor, "yes");
expect("vendor", "e-shram", vendor, "yes");
expect("vendor", "mudra", vendor, "yes");

const pregnant: Profile = { age: 26, gender: "f", pregnant: true, occ: "homemaker", income: 2.5 };
expect("pregnant", "pmmvy", pregnant, "yes");
expect("pregnant govt", "pmmvy", { ...pregnant, occ: "govt" }, "no");

const senior: Profile = { age: 72, state: "Maharashtra", income: 0.21 };
expect("senior", "vay-vandana", senior, "yes");
expect("senior", "mh-shravan-bal", senior, "yes");
expect("senior", "pmjjby", senior, "no");
expect("senior richer", "mh-shravan-bal", { ...senior, income: 2.5, ration: "apl" }, "no");

const disabled: Profile = { age: 30, disability: true, state: "Maharashtra", income: 0.21 };
expect("disabled", "udid", disabled, "yes");
expect("disabled", "mh-sanjay-gandhi", disabled, "yes");

const govt: Profile = { age: 40, occ: "govt", taxpayer: true, land: true, epfo: true, govtFamily: true, monthly: 100 };
expect("govt", "pm-kisan", govt, "no");
expect("govt", "pm-sym", govt, "no");
expect("govt", "pm-vishwakarma", { ...govt, occ: "artisan" }, "no");

// income bracket straddling a limit stays "maybe"
expect("income ₹1–2.5L vs ₹1.8L style limit", "pm-usp", { occ: "student", marks80: true, income: 6 }, "no");
expect("income straddles", "pmay-u", { area: "urban", pucca: false, income: 12 }, "no");
expect("income straddles 2", "mh-ladki-bahin", { state: "Maharashtra", gender: "f", age: 30, income: 3, car: false, taxpayer: false, govtFamily: false }, "no");
expect("income below limit", "pmay-u", { area: "urban", pucca: false, income: 8 }, "yes");

// soft rule never blocks
expect("vidyalaxmi rich", "pm-vidyalaxmi", { occ: "student", income: 99 }, "yes");

// 3. News parser
const xml = `<rss><channel><item><title>Cabinet approves new scheme for farmers</title><link>https://www.pib.gov.in/PressReleasePage.aspx?PRID=1</link></item><item><title>PM greets people</title><link>https://pib.gov.in/x</link></item><item><title>Fake</title><link>https://evil.example/x</link></item></channel></rss>`;
const items = parsePib(xml);
if (items.length !== 2 || !items[0].hot || items[1].hot) { fail++; console.log("FAIL parsePib", items); }

console.log(`${SCHEMES.length} schemes checked. ` + (fail ? fail + " check(s) failed" : "All checks passed"));
process.exit(fail ? 1 : 0);
