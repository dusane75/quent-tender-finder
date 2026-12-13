// Eligibility engine for the government Schemes section.
// Every rule answers true (meets it), false (definitely doesn't) or null (not answered yet),
// so an unanswered question never hides a scheme and never wrongly promises one.

export type Val = boolean | null;
export type Profile = Record<string, string | number | boolean | undefined>;

export type CheckRule = { t: string; f: (p: Profile) => Val; ask?: string; soft?: boolean };
export type InfoRule = { info: string };
export type Rule = CheckRule | InfoRule;

export type Scheme = {
  id: string;
  name: string;
  full: string;
  hi: string;
  ministry: string;
  cat: string[];
  launched: string; // YYYY-MM
  updated?: string; // YYYY-MM, last major change
  updateNote?: string;
  status: "live" | "announced" | "rolling";
  benefit: string;
  criteria: Rule[];
  apply: string;
  docs: string[];
  url: string;
  site: string;
  helpline?: string;
  state?: string; // set for state schemes
  universal?: boolean;
};

export type Row = { text: string; state: "yes" | "no" | "unknown" | "info"; soft?: boolean; ask?: string | null };
export type Result = { status: "yes" | "maybe" | "no"; rows: Row[]; yes: number; unknown: number; asks: string[] };

// Income brackets (family income per year, in ₹ lakh). The stored value is the bracket's upper limit.
export const INCOME = [
  { v: 0.21, label: "Below ₹21,000" },
  { v: 1, label: "₹21,000 – ₹1 lakh" },
  { v: 2.5, label: "₹1 – 2.5 lakh" },
  { v: 3, label: "₹2.5 – 3 lakh" },
  { v: 4.5, label: "₹3 – 4.5 lakh" },
  { v: 6, label: "₹4.5 – 6 lakh" },
  { v: 8, label: "₹6 – 8 lakh" },
  { v: 9, label: "₹8 – 9 lakh" },
  { v: 12, label: "₹9 – 12 lakh" },
  { v: 18, label: "₹12 – 18 lakh" },
  { v: 99, label: "Above ₹18 lakh" },
];

// Own monthly earnings, in ₹ thousand. Stored value is the upper limit.
export const MONTHLY = [
  { v: 15, label: "Up to ₹15,000" },
  { v: 30, label: "₹15,000 – 30,000" },
  { v: 100, label: "₹30,000 – 1 lakh" },
  { v: 999, label: "Above ₹1 lakh" },
];

function bracketLe(list: { v: number }[], value: unknown, limit: number): Val {
  if (typeof value !== "number") return null;
  const i = list.findIndex((b) => b.v === value);
  if (i < 0) return null;
  const upper = list[i].v;
  const lower = i === 0 ? 0 : list[i - 1].v;
  if (upper <= limit) return true;
  if (lower >= limit) return false;
  return null; // the bracket straddles the limit
}

export const known = (v: unknown) => v !== undefined && v !== null && v !== "";

export const H = {
  known,
  all(...v: Val[]): Val {
    if (v.some((x) => x === false)) return false;
    if (v.some((x) => x == null)) return null;
    return true;
  },
  any(...v: Val[]): Val {
    if (v.some((x) => x === true)) return true;
    if (v.some((x) => x == null)) return null;
    return false;
  },
  not(v: Val): Val {
    return v == null ? null : !v;
  },
  age(p: Profile, min: number, max?: number): Val {
    if (typeof p.age !== "number") return null;
    return p.age >= min && (max == null || p.age <= max);
  },
  yes(p: Profile, k: string): Val {
    return known(p[k]) ? p[k] === true : null;
  },
  no(p: Profile, k: string): Val {
    return known(p[k]) ? p[k] === false : null;
  },
  oneOf(p: Profile, k: string, list: string[]): Val {
    return known(p[k]) ? list.includes(String(p[k])) : null;
  },
  noneOf(p: Profile, k: string, list: string[]): Val {
    return known(p[k]) ? !list.includes(String(p[k])) : null;
  },
  incomeLe(p: Profile, lakh: number): Val {
    return bracketLe(INCOME, p.income, lakh);
  },
  monthlyLe(p: Profile, thousand: number): Val {
    return bracketLe(MONTHLY, p.monthly, thousand);
  },
  female(p: Profile): Val {
    return known(p.gender) ? p.gender === "f" : null;
  },
};

export function evaluate(scheme: Scheme, p: Profile): Result {
  const rows: Row[] = scheme.criteria.map((c) => {
    if ("info" in c) return { text: c.info, state: "info" };
    let r: Val = null;
    try {
      r = c.f(p);
    } catch {
      r = null; // a buggy rule never breaks the page
    }
    const state = r === true ? "yes" : r === false ? "no" : "unknown";
    return { text: c.t, state, soft: !!c.soft, ask: c.ask || null };
  });
  const hard = rows.filter((r) => r.state !== "info" && !r.soft);
  let status: Result["status"];
  if (hard.some((r) => r.state === "no")) status = "no";
  else if (hard.every((r) => r.state === "yes")) status = "yes";
  else status = "maybe";
  const yes = hard.filter((r) => r.state === "yes").length;
  const unknown = hard.filter((r) => r.state === "unknown").length;
  const asks = [...new Set(hard.filter((r) => r.state === "unknown" && r.ask).map((r) => r.ask as string))];
  return { status, rows, yes, unknown, asks };
}

export function freshness(s: Scheme) {
  return [s.launched, s.updated].filter(Boolean).sort().pop() || "";
}

export const NEW_SINCE = "2025-07";
export function isNew(s: Scheme, since = NEW_SINCE) {
  return freshness(s) >= since;
}

export function rank(schemes: Scheme[], p: Profile) {
  const order = { yes: 0, maybe: 1, no: 2 } as const;
  return schemes
    .map((s) => ({ s, r: evaluate(s, p) }))
    .sort(
      (a, b) =>
        order[a.r.status] - order[b.r.status] ||
        (a.s.universal ? 1 : 0) - (b.s.universal ? 1 : 0) ||
        a.r.unknown - b.r.unknown ||
        b.r.yes - a.r.yes ||
        freshness(b.s).localeCompare(freshness(a.s))
    );
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export function monthLabel(ym?: string) {
  if (!ym) return "";
  const [y, m] = ym.split("-");
  return `${MONTHS[Number(m) - 1] || ""} ${y}`.trim();
}

// "New · Feb 2026", "Updated · Jul 2026" or "Announced"
export function dateLabel(s: Scheme) {
  if (s.status === "announced") return "Announced";
  if (s.updated && s.updated > s.launched) return `Updated · ${monthLabel(s.updated)}`;
  return `New · ${monthLabel(s.launched)}`;
}

// ---- Government press releases (PIB) ----
export type PibItem = { title: string; link: string; hot: boolean };

export function parsePib(xml: string): PibItem[] {
  const items: { title: string; link: string }[] = [];
  const re = /<item>([\s\S]*?)<\/item>/g;
  const pick = (s: string, tag: string) => {
    const x = s.match(new RegExp("<" + tag + ">([\\s\\S]*?)</" + tag + ">"));
    return x ? x[1].replace(/<!\[CDATA\[|\]\]>/g, "").trim() : "";
  };
  const dec = (s: string) =>
    s
      .replace(/&amp;/g, "&")
      .replace(/&quot;/g, '"')
      .replace(/&#39;|&apos;/g, "'")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">");
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml))) {
    const title = dec(pick(m[1], "title"));
    const link = dec(pick(m[1], "link"));
    if (title && /^https:\/\/(www\.)?pib\.gov\.in\//.test(link)) items.push({ title, link }); // only real PIB links
  }
  const hot =
    /\b(yojana|yojna|scheme|schemes|mission|abhiyan|portal|launch(es|ed)?|cabinet approves|approves|beneficiar\w*|subsidy|pension|scholarship|loan|insurance|welfare|registration|enrol\w*|apply|incentive|assistance|cashless|stipend|card|tender|procurement|msme)\b/i;
  return items.map((it) => ({ ...it, hot: hot.test(it.title) }));
}
