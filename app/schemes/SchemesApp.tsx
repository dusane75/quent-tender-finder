"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { dateLabel, evaluate, freshness, isNew, rank, type PibItem, type Profile, type Result, type Scheme } from "@/lib/schemes/engine";
import { CATEGORIES, SCHEMES } from "@/lib/schemes/data";
import { DEMO_PROFILE, STEPS, questionLabel, type Question } from "@/lib/schemes/questions";

const KEY = "tf.schemes.v1";
type Tab = "you" | "new" | "all" | "news";
type Scope = "mine" | "central" | "states";

function load(): Profile {
  try {
    return JSON.parse(localStorage.getItem(KEY) || "{}") || {};
  } catch {
    return {};
  }
}
function save(p: Profile) {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    /* storage can be blocked; answers then last for this visit only */
  }
}

const STATUS_TEXT = { yes: "You qualify", maybe: "You might qualify", no: "Not for you" } as const;
const STATUS_PILL = { yes: "green", maybe: "amber", no: "grey" } as const;

export default function SchemesApp({ checked }: { checked: string }) {
  const [profile, setProfile] = useState<Profile>({});
  const [ready, setReady] = useState(false);
  const [tab, setTab] = useState<Tab>("you");
  const [openId, setOpenId] = useState<string | null>(null);
  const [quiz, setQuiz] = useState<{ step: number; only?: string[] } | null>(null);
  const [query, setQuery] = useState("");
  const [cat, setCat] = useState<string | null>(null);
  const [scope, setScope] = useState<Scope>("mine");
  const [showNo, setShowNo] = useState(false);
  const pushed = useRef(false);

  useEffect(() => {
    const demo = new URLSearchParams(window.location.search).get("demo") === "1";
    setProfile(demo ? DEMO_PROFILE : load());
    setReady(true);
  }, []);

  const update = useCallback((k: string, v: Profile[string]) => {
    setProfile((prev) => {
      const next = { ...prev };
      if (v === undefined || v === "" || v === null) delete next[k];
      else next[k] = v;
      save(next);
      return next;
    });
  }, []);

  // Phone back button closes an open sheet instead of leaving the page
  const sheetOpen = !!openId || !!quiz;
  useEffect(() => {
    if (sheetOpen && !pushed.current) {
      history.pushState({ sfSheet: 1 }, "");
      pushed.current = true;
    }
    if (!sheetOpen && pushed.current) {
      pushed.current = false;
      if (history.state?.sfSheet) history.back();
    }
  }, [sheetOpen]);
  useEffect(() => {
    const onPop = () => {
      pushed.current = false;
      setOpenId(null);
      setQuiz(null);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  useEffect(() => {
    document.body.style.overflow = sheetOpen ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [sheetOpen]);

  const answered = Object.keys(profile).length;
  const visible = useCallback((s: Scheme) => !s.state || s.state === profile.state, [profile.state]);
  const ranked = useMemo(() => rank(SCHEMES.filter(visible), profile), [profile, visible]);
  const yesCount = ranked.filter((x) => x.r.status === "yes").length;
  const maybeCount = ranked.filter((x) => x.r.status === "maybe").length;

  const newList = useMemo(
    () =>
      SCHEMES.filter((s) => visible(s) && isNew(s))
        .sort((a, b) => freshness(b).localeCompare(freshness(a)))
        .map((s) => ({ s, r: evaluate(s, profile) })),
    [profile, visible]
  );

  const allList = useMemo(() => {
    const q = query.trim().toLowerCase();
    return SCHEMES.filter((s) => {
      if (scope === "central" && s.state) return false;
      if (scope === "mine" && s.state && s.state !== profile.state) return false;
      if (scope === "states" && !s.state) return false;
      if (cat && !s.cat.includes(cat)) return false;
      if (!q) return true;
      return [s.name, s.full, s.hi, s.ministry, s.benefit, s.state || "", s.cat.join(" ")].join(" ").toLowerCase().includes(q);
    }).map((s) => ({ s, r: evaluate(s, profile) }));
  }, [query, cat, scope, profile]);

  const open = openId ? SCHEMES.find((s) => s.id === openId) || null : null;

  return (
    <div className="wrap sf" style={{ paddingTop: 24 }}>
      <section className="sf-hero">
        <span className="pill">New · Government schemes</span>
        <h1 style={{ marginTop: 12 }}>
          Find government schemes you qualify for.
          <br />
          <span style={{ color: "var(--accent)" }}>सरकारी योजना, तुमच्यासाठी.</span>
        </h1>
        <p className="lead">
          Central and Maharashtra schemes in one place — what you get, who can apply and the official link. Answer a few
          optional questions and we check every rule for you.
        </p>
        <p className="small muted">🔒 Your answers stay on this phone. Nothing is sent anywhere, and you don’t need to sign in.</p>
      </section>

      <nav className="tabs sf-tabs" role="tablist">
        {(
          [
            ["you", "For you"],
            ["new", "New"],
            ["all", "All schemes"],
            ["news", "News"],
          ] as [Tab, string][]
        ).map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? "on" : ""} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </nav>

      {!ready ? (
        <p className="muted">Loading…</p>
      ) : tab === "you" ? (
        <div className="stack">
          {answered === 0 ? (
            <div className="card sf-start">
              <h3>Which schemes are for you?</h3>
              <p className="muted">Answer a few quick questions — age, state, work, family. Skip anything you like.</p>
              <button className="btn" onClick={() => setQuiz({ step: 0 })}>
                Check my schemes
              </button>
            </div>
          ) : (
            <div className="card row between">
              <div>
                <b style={{ fontSize: 20 }}>
                  You qualify for {yesCount} · might qualify for {maybeCount}
                </b>
                <div className="small muted">{answered} answers saved on this phone</div>
              </div>
              <div className="row">
                <button className="btn small" onClick={() => setQuiz({ step: 0 })}>
                  Edit answers
                </button>
                <button
                  className="btn small ghost"
                  onClick={() => {
                    if (confirmClear()) {
                      save({});
                      setProfile({});
                    }
                  }}
                >
                  Clear
                </button>
              </div>
            </div>
          )}
          {!profile.state && answered > 0 && <StatePrompt onPick={(v) => update("state", v)} />}
          <div className="tlist">
            {ranked
              .filter((x) => x.r.status !== "no")
              .map(({ s, r }) => (
                <Card key={s.id} s={s} r={r} onOpen={() => setOpenId(s.id)} />
              ))}
          </div>
          {ranked.some((x) => x.r.status === "no") && (
            <div>
              <button className="btn ghost small" onClick={() => setShowNo((v) => !v)}>
                {showNo ? "Hide" : "Show"} {ranked.filter((x) => x.r.status === "no").length} schemes that are not for you
              </button>
              {showNo && (
                <div className="tlist" style={{ marginTop: 12 }}>
                  {ranked
                    .filter((x) => x.r.status === "no")
                    .map(({ s, r }) => (
                      <Card key={s.id} s={s} r={r} onOpen={() => setOpenId(s.id)} />
                    ))}
                </div>
              )}
            </div>
          )}
        </div>
      ) : tab === "new" ? (
        <div className="stack">
          <p className="muted small">Schemes launched, revamped or extended recently — newest first.</p>
          {!profile.state && <StatePrompt onPick={(v) => update("state", v)} />}
          <div className="tlist">
            {newList.map(({ s, r }) => (
              <Card key={s.id} s={s} r={r} onOpen={() => setOpenId(s.id)} showUpdate />
            ))}
          </div>
        </div>
      ) : tab === "all" ? (
        <div className="stack">
          <input
            type="text"
            placeholder="Search: pension, loan, scholarship, किसान…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search schemes"
          />
          <div className="sf-chips">
            {(
              [
                ["mine", profile.state ? `Central + ${profile.state}` : "Central + my state"],
                ["central", "Central only"],
                ["states", "All state schemes"],
              ] as [Scope, string][]
            ).map(([id, label]) => (
              <button key={id} className={"sf-chip" + (scope === id ? " on" : "")} onClick={() => setScope(id)}>
                {label}
              </button>
            ))}
          </div>
          <div className="sf-chips">
            <button className={"sf-chip" + (!cat ? " on" : "")} onClick={() => setCat(null)}>
              All
            </button>
            {CATEGORIES.map((c) => (
              <button key={c} className={"sf-chip" + (cat === c ? " on" : "")} onClick={() => setCat(cat === c ? null : c)}>
                {c}
              </button>
            ))}
          </div>
          <div className="small muted">{allList.length} schemes</div>
          <div className="tlist">
            {allList.map(({ s, r }) => (
              <Card key={s.id} s={s} r={r} onOpen={() => setOpenId(s.id)} />
            ))}
            {allList.length === 0 && <p className="muted">No schemes match. Try another word or category.</p>}
          </div>
        </div>
      ) : (
        <News />
      )}

      <p className="small muted" style={{ marginTop: 32 }}>
        Not an official government website. Information checked on {checked}. Always confirm eligibility and apply only on the
        official government website.
      </p>

      {open && (
        <Detail
          s={open}
          r={evaluate(open, profile)}
          checked={checked}
          onClose={() => setOpenId(null)}
          onAsk={(asks) => {
            setOpenId(null);
            setQuiz({ step: 0, only: asks });
          }}
        />
      )}
      {quiz && (
        <Quiz
          profile={profile}
          update={update}
          step={quiz.step}
          only={quiz.only}
          setStep={(n) => setQuiz({ ...quiz, step: n })}
          onDone={() => {
            setQuiz(null);
            setTab("you");
          }}
        />
      )}
    </div>
  );
}

function confirmClear() {
  // A simple inline confirm keeps the page free of browser dialogs on most phones
  return typeof window !== "undefined" ? window.confirm("Clear all your answers from this phone?") : false;
}

function StatePrompt({ onPick }: { onPick: (v: string) => void }) {
  const q = STEPS[0].qs.find((x) => x.k === "state")!;
  return (
    <div className="notice">
      <b>Pick your state</b> to see state schemes too.
      <select style={{ marginTop: 8 }} defaultValue="" onChange={(e) => e.target.value && onPick(e.target.value)} aria-label="State">
        <option value="">Choose state…</option>
        {q.opts!.map(([v, l]) => (
          <option key={String(v)} value={String(v)}>
            {l}
          </option>
        ))}
      </select>
    </div>
  );
}

function Labels({ s, r, showUpdate }: { s: Scheme; r: Result; showUpdate?: boolean }) {
  return (
    <div className="row" style={{ gap: 6 }}>
      <span className={"pill " + STATUS_PILL[r.status]}>{STATUS_TEXT[r.status]}</span>
      {isNew(s) && <span className="pill">{dateLabel(s)}</span>}
      {s.status === "announced" && <span className="pill grey">Announced — not open yet</span>}
      {s.status === "rolling" && <span className="pill grey">Rolling out</span>}
      {s.state && <span className="pill grey">{s.state} govt</span>}
      {showUpdate && s.updateNote && <span className="small muted">{s.updateNote}</span>}
    </div>
  );
}

function Card({ s, r, onOpen, showUpdate }: { s: Scheme; r: Result; onOpen: () => void; showUpdate?: boolean }) {
  return (
    <button className="titem sf-card" onClick={onOpen}>
      <div className="card">
        <div className="row between" style={{ alignItems: "baseline" }}>
          <h3 style={{ marginBottom: 2 }}>{s.name}</h3>
          <span className="small muted sf-hi">{s.hi}</span>
        </div>
        <p className="sf-benefit">{s.benefit}</p>
        <Labels s={s} r={r} showUpdate={showUpdate} />
        {r.status === "maybe" && r.asks.length > 0 && (
          <div className="small muted" style={{ marginTop: 6 }}>
            Answer {r.asks.length} question{r.asks.length > 1 ? "s" : ""} to confirm
          </div>
        )}
      </div>
    </button>
  );
}

function Sheet({ title, onClose, children, footer }: { title: string; onClose: () => void; children: React.ReactNode; footer?: React.ReactNode }) {
  return (
    <div className="sf-overlay" onClick={onClose}>
      <div className="sf-sheet" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="sf-sheet-head">
          <span className="sf-grip" />
          <button className="sf-x" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>
        <div className="sf-sheet-body">{children}</div>
        {footer && <div className="sf-sheet-foot">{footer}</div>}
      </div>
    </div>
  );
}

function Detail({ s, r, checked, onClose, onAsk }: { s: Scheme; r: Result; checked: string; onClose: () => void; onAsk: (asks: string[]) => void }) {
  const [copied, setCopied] = useState(false);
  const share = async () => {
    const text = `${s.name} — ${s.benefit}\nOfficial website: ${s.url}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: s.name, text });
        return;
      }
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* user cancelled */
    }
  };
  return (
    <Sheet
      title={s.name}
      onClose={onClose}
      footer={
        <div className="sf-foot-row">
          <a className="btn sf-official" href={s.url} target="_blank" rel="noopener noreferrer">
            Official website
            <span className="sf-site">{s.site}</span>
          </a>
          {s.helpline && (
            <a className="btn ghost" href={`tel:${s.helpline}`}>
              Call {s.helpline}
            </a>
          )}
          <button className="btn ghost" onClick={share}>
            {copied ? "Copied" : "Share"}
          </button>
        </div>
      }
    >
      <h2 style={{ marginBottom: 2 }}>{s.name}</h2>
      <div className="muted small">
        {s.hi} · {s.full}
      </div>
      <div className="muted small" style={{ marginBottom: 10 }}>
        {s.ministry}
      </div>
      <Labels s={s} r={r} />
      {s.updateNote && (
        <p className="small" style={{ marginTop: 8 }}>
          <b>What changed:</b> {s.updateNote}
        </p>
      )}

      <h3 className="sf-h">What you get</h3>
      <p>{s.benefit}</p>

      <h3 className="sf-h">Who can apply</h3>
      <ul className="sf-rules">
        {r.rows.map((row, i) => (
          <li key={i} className={"sf-rule " + row.state}>
            <span className="sf-mark" aria-hidden>
              {row.state === "yes" ? "✓" : row.state === "no" ? "✕" : row.state === "unknown" ? "?" : "ℹ"}
            </span>
            <span>
              {row.text}
              {row.soft && <span className="small muted"> (extra benefit only)</span>}
              {row.state === "unknown" && row.ask && (
                <button className="sf-ask" onClick={() => onAsk([row.ask!])}>
                  Answer: {questionLabel(row.ask)}
                </button>
              )}
            </span>
          </li>
        ))}
      </ul>
      {r.status === "maybe" && r.asks.length > 1 && (
        <button className="btn small" onClick={() => onAsk(r.asks)}>
          Answer {r.asks.length} questions to confirm
        </button>
      )}

      <h3 className="sf-h">How to apply</h3>
      <p>{s.apply}</p>

      <h3 className="sf-h">Documents</h3>
      <ul className="clean">
        {s.docs.map((d) => (
          <li key={d}>{d}</li>
        ))}
      </ul>

      <p className="notice" style={{ marginTop: 16 }}>
        Checked on {checked}. Always confirm on the official website — apply only there, never through agents.
      </p>
    </Sheet>
  );
}

function Quiz({
  profile,
  update,
  step,
  only,
  setStep,
  onDone,
}: {
  profile: Profile;
  update: (k: string, v: Profile[string]) => void;
  step: number;
  only?: string[];
  setStep: (n: number) => void;
  onDone: () => void;
}) {
  const visibleQs = (qs: Question[]) => qs.filter((q) => (only ? only.includes(q.k) : true) && (!q.show || q.show(profile) || only?.includes(q.k)));
  const steps = only ? [{ title: "Quick questions", qs: visibleQs(STEPS.flatMap((s) => s.qs)) }] : STEPS.map((s) => ({ ...s, qs: visibleQs(s.qs) }));
  const cur = steps[Math.min(step, steps.length - 1)];
  const last = step >= steps.length - 1;

  return (
    <Sheet
      title={cur.title}
      onClose={onDone}
      footer={
        <div className="sf-foot-row">
          {step > 0 && (
            <button className="btn ghost" onClick={() => setStep(step - 1)}>
              Back
            </button>
          )}
          <button className="btn" style={{ flex: 1 }} onClick={() => (last ? onDone() : setStep(step + 1))}>
            {last ? "See my schemes" : "Next"}
          </button>
        </div>
      }
    >
      {!only && (
        <div className="sf-progress" aria-hidden>
          {steps.map((_, i) => (
            <span key={i} className={i <= step ? "on" : ""} />
          ))}
        </div>
      )}
      <h2>{cur.title}</h2>
      <p className="small muted">Every question is optional. Tap a selected answer again to clear it.</p>
      <div className="stack">
        {cur.qs.map((q) => (
          <QuestionInput key={q.k} q={q} value={profile[q.k]} onChange={(v) => update(q.k, v)} />
        ))}
      </div>
    </Sheet>
  );
}

function QuestionInput({ q, value, onChange }: { q: Question; value: Profile[string]; onChange: (v: Profile[string]) => void }) {
  const id = "sfq-" + q.k;
  return (
    <div>
      <label htmlFor={id}>
        {q.q} {q.hint && <span className="hint">· {q.hint}</span>}
      </label>
      {q.type === "number" && (
        <input
          id={id}
          type="number"
          inputMode="numeric"
          min={0}
          max={120}
          value={typeof value === "number" ? value : ""}
          onChange={(e) => onChange(e.target.value === "" ? undefined : Math.max(0, Math.min(120, Number(e.target.value))))}
        />
      )}
      {q.type === "select" && (
        <select
          id={id}
          value={value === undefined ? "" : String(value)}
          onChange={(e) => {
            const raw = e.target.value;
            if (raw === "") return onChange(undefined);
            const opt = q.opts!.find(([v]) => String(v) === raw);
            onChange(opt ? opt[0] : raw);
          }}
        >
          <option value="">Skip</option>
          {q.opts!.map(([v, l]) => (
            <option key={String(v)} value={String(v)}>
              {l}
            </option>
          ))}
        </select>
      )}
      {(q.type === "seg" || q.type === "yn") && (
        <div className="sf-seg" role="group" aria-label={q.q}>
          {(q.type === "yn" ? ([[true, "Yes"], [false, "No"]] as [boolean, string][]) : q.opts!).map(([v, l]) => (
            <button key={String(v)} type="button" className={value === v ? "on" : ""} aria-pressed={value === v} onClick={() => onChange(value === v ? undefined : v)}>
              {l}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function News() {
  const [state, setState] = useState<{ loading: boolean; items: PibItem[]; error?: string }>({ loading: true, items: [] });
  const loadNews = useCallback(() => {
    setState({ loading: true, items: [] });
    fetch("/api/pib")
      .then((r) => r.json())
      .then((d) => setState({ loading: false, items: d.items || [], error: d.error }))
      .catch(() => setState({ loading: false, items: [], error: "Couldn't load news. Check your internet." }));
  }, []);
  useEffect(() => {
    loadNews();
  }, [loadNews]);

  if (state.loading) return <p className="muted">Loading today’s government press releases…</p>;
  if (state.error || state.items.length === 0)
    return (
      <div className="notice">
        {state.error || "No press releases yet today."}{" "}
        <button className="btn small ghost" onClick={loadNews}>
          Retry
        </button>
      </div>
    );
  const sorted = [...state.items].sort((a, b) => Number(b.hot) - Number(a.hot));
  return (
    <div className="stack">
      <p className="small muted">Today’s releases from the Press Information Bureau (PIB). Scheme and tender news is highlighted.</p>
      <div className="tlist">
        {sorted.map((it) => (
          <a key={it.link} className="titem" href={it.link} target="_blank" rel="noopener noreferrer">
            <div className={"card" + (it.hot ? " sf-hot" : "")}>
              {it.hot && <span className="pill">Scheme news</span>}
              <div style={{ marginTop: it.hot ? 6 : 0, fontWeight: 600 }}>{it.title}</div>
              <div className="small muted">pib.gov.in</div>
            </div>
          </a>
        ))}
      </div>
    </div>
  );
}
