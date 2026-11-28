import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { watchProviderData } from "../lib/providerData";
import { parseProviderUsage, peakUsage, resetsInParts, limitGroups, groupUsage, totalIn, formatTokens, readBotUsage, readUsageAccounts, type BotUsage, type UsageAccount, type UsageAccounts, type ProviderUsage, type UsageLimitCard, type UsageSeries } from "../lib/usageApi";
import { ProviderInstanceIcon } from "./ProviderInstanceIcon";
import { Pill, Spinner } from "./ui";
import { useApp } from "../store";
import { botColor } from "../lib/character";
import { msg } from "gt-react";
import { m } from "../i18n/messages";
import { useI18n } from "../i18n/runtime";

/** The most-used limit across providers, for the Settings row. */
export function useUsagePeak() {
  const [peak, setPeak] = useState<number | null>(null);
  useEffect(() => watchProviderData((value) => { try { setPeak(peakUsage(parseProviderUsage(value))); } catch { setPeak(null); } }, () => setPeak(null)), []);
  return peak;
}

const fmtDay = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString(document.documentElement.lang || "en", { month: "short", day: "numeric", timeZone: "UTC" });
const sourceNames = () => ({ you: m(msg("You")), routine: m(msg("Routines")), bot: m(msg("Other Bots")) });
const seriesColor = (series: UsageSeries, index: number) => series.color ?? (series.key === "other" ? "var(--fg-faint)" : `var(--usage-s${(index % 4) + 1})`);
/** By Bot, each series wears its Bot's own colour; a colour already taken falls back to the palette so two Bots never look alike. */
function withBotColors(series: UsageSeries[], bots: Record<string, { color?: string }>): UsageSeries[] {
  const taken = new Set<string>();
  return series.map((s) => {
    const color = s.key === "other" ? undefined : bots[s.key] ? botColor(bots[s.key].color) : undefined;
    if (!color || taken.has(color)) return s;
    taken.add(color);
    return { ...s, color };
  });
}

function Segmented({ label, value, options, onChange }: { label: string; value: string; options: readonly (readonly [string, string])[]; onChange: (value: string) => void }) {
  return <div className="usage-seg" role="group" aria-label={label}>
    {options.map(([option, text]) => <button key={option} aria-pressed={value === option} onClick={() => onChange(option)}>{text}</button>)}
  </div>;
}

function resetLabel(iso: string) {
  const parts = resetsInParts(iso);
  if (!parts) return m(msg("Resets soon"));
  if (parts.unit === "day") return m(msg("{count, plural, one {Resets in {count} day} other {Resets in {count} days}}", { count: parts.count }));
  if (parts.unit === "hour") return m(msg("{count, plural, one {Resets in {count} hour} other {Resets in {count} hours}}", { count: parts.count }));
  return m(msg("{count, plural, one {Resets in {count} minute} other {Resets in {count} minutes}}", { count: parts.count }));
}

function LimitCard({ card }: { card: UsageLimitCard }) {
  const title = card.provider ? m(msg("{provider} limits", { provider: card.provider })) : card.title === "Session limits" ? m(msg("Session limits")) : m(msg("Weekly limits"));
  return <section className="usage-card">
    <h3>{title}</h3>
    {card.rows.map((row, index) => {
      const percent = Math.round(row.percent);
      const warn = row.percent >= 80;
      return <div className="usage-prov" key={`${row.provider}:${index}`}>
        <div className="usage-tile" aria-hidden="true"><ProviderInstanceIcon driver={row.kind} displayName={row.provider} iconClassName="size-4" /></div>
        <div className="usage-who"><div className="usage-name" title={row.provider}>{row.provider}</div>{row.resetsAt && <div className="usage-reset">{resetLabel(row.resetsAt)}</div>}</div>
        <div className={`usage-bar${warn ? " usage-bar-warn" : ""}`} role="meter" aria-label={`${row.provider} ${title}`} aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${Math.min(100, Math.max(1, percent))}%` }} /></div>
        <div className="usage-pct">{percent}%</div>
      </div>;
    })}
  </section>;
}

/** What the cards can't show: providers without limits, reset credits, where to manage usage, and how fresh the limits are. */
function LimitNotes({ providers }: { providers: ProviderUsage[] }) {
  const notes = providers.filter((p) => !p.windows.length || p.resetCredits !== null || p.externalUrl);
  const checked = providers.map((p) => p.checkedAt).filter((at): at is string => !!at && Number.isFinite(Date.parse(at))).sort()[0];
  if (!notes.length && !checked) return null;
  return <div className="usage-notes">
    {notes.map((p) => <p key={p.id}>
      <span>{p.name}</span>
      {!p.windows.length && <span>{p.unavailable ? m(msg("doesn't report usage limits")) : m(msg("no usage windows reported"))}</span>}
      {p.resetCredits !== null && <span>{m(msg("{count, plural, one {{count} reset credit available} other {{count} reset credits available}}", { count: p.resetCredits }))}</span>}
      {p.externalUrl && <a href={p.externalUrl} target="_blank" rel="noreferrer">{m(msg("Manage usage ↗"))}</a>}
    </p>)}
    {checked && <p>{m(msg("Updated {time}", { time: new Date(checked).toLocaleString(document.documentElement.lang || undefined) }))}</p>}
  </div>;
}

/** T3's totals for every transcript on the computer, per account, so Bot use can be read against all use. */
function AccountTotals({ accounts, botTokens }: { accounts: UsageAccounts; botTokens: number }) {
  const tokens = (a: UsageAccount) => a.input + a.cached + a.cacheWrite + a.output;
  const rows = [...accounts.accounts].sort((a, b) => tokens(b) - tokens(a));
  const all = rows.reduce((sum, a) => sum + tokens(a), 0);
  const unpriced = rows.reduce((sum, a) => sum + a.unpricedRecords, 0);
  return <section className="usage-card">
    {!rows.length ? <p className="usage-empty">{m(msg("No usage records in this period."))}</p> : <>
      {rows.map((a) => <div className="usage-acct" key={a.account}>
        <span className="usage-name">{a.account}</span>
        <span className="usage-vals">{m(msg("{tokens} tokens", { tokens: formatTokens(tokens(a)) }))}</span>
        <span className="usage-vals">≈ ${a.costUsd.toFixed(2)}</span>
      </div>)}
      <p className="usage-accounts">{m(msg("Bots used {used} of {all} tokens.", { used: formatTokens(botTokens), all: formatTokens(all) }))} {unpriced ? m(msg("{count, plural, one {Cost is T3''s estimate; {count} record has no price.} other {Cost is T3''s estimate; {count} records have no price.}}", { count: unpriced })) : m(msg("Cost is T3's estimate."))} {m(msg("Limits and cost are measured separately."))}</p>
    </>}
  </section>;
}

function UsageChart({ series, days }: { series: UsageSeries[]; days: string[] }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [hover, setHover] = useState<number | null>(null);
  useLayoutEffect(() => {
    const measure = () => setWidth(box.current?.getBoundingClientRect().width || 700);
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);
  const W = width || 700, H = 200, L = 44, R = 12, B = 26, T = 8;
  const perDay = series.map((s) => days.map((_, i) => s.inp[i] + s.out[i]));
  const peak = Math.max(0, ...perDay.flat());
  const pow = 10 ** Math.floor(Math.log10(Math.max(peak, 1) / 4));
  const step = [1, 2, 5, 10].map((m) => m * pow).find((s) => s >= Math.max(peak, 1) / 4) ?? 10 * pow;
  const max = Math.max(step, Math.ceil(peak / step) * step);
  const x = (i: number) => L + ((W - L - R) * (i + 0.5)) / days.length;
  const y = (v: number) => H - B - (v / max) * (H - B - T);
  // A day label is about 50px wide: label every day when they fit, else every few (Nov 11, Nov 16, …).
  const every = Math.max(1, Math.ceil((days.length * 54) / Math.max(1, W - L - R)));
  return <div className="usage-chart" ref={box} onMouseLeave={() => setHover(null)}>
    <svg role="img" aria-label={m(msg("Tokens per day"))} viewBox={`0 0 ${W} ${H}`}>
      {Array.from({ length: Math.floor(max / step) + 1 }, (_, i) => i * step).map((v) => <g key={v}>
        <line className="usage-grid" x1={L} x2={W - R} y1={y(v)} y2={y(v)} />
        <text x={L - 10} y={y(v) + 4} textAnchor="end">{formatTokens(v)}</text>
      </g>)}
      {days.map((day, i) => (i % every === 0 ? <text key={day} x={x(i)} y={H - 6} textAnchor="middle">{fmtDay(day)}</text> : null))}
      {series.map((s, k) => <g key={s.key} fill="none" stroke={seriesColor(s, k)}>
        <polyline strokeWidth={1.5} strokeLinejoin="round" points={perDay[k].map((v, i) => `${x(i)},${y(v)}`).join(" ")} />
        {perDay[k].map((v, i) => <circle key={i} cx={x(i)} cy={y(v)} r={4} fill="var(--bg-card-inner)" strokeWidth={2} />)}
      </g>)}
      {days.map((day, i) => <rect key={day} data-day={day} x={L + ((W - L - R) * i) / days.length} y={0} width={(W - L - R) / days.length} height={H - B} fill="transparent" onMouseEnter={() => setHover(i)} />)}
    </svg>
    {/* Centred on its day; in the first and last third it sits against that side of the chart so a phone doesn't clip it. */}
    {hover !== null && <div className="usage-tip" style={hover < days.length / 3 ? { left: 0, top: 4, transform: "none" } : hover >= (days.length * 2) / 3 ? { right: 0, top: 4, transform: "none" } : { left: `${((hover + 0.5) / days.length) * 100}%`, top: 4 }}>
      <b>{fmtDay(days[hover])}</b>
      {series.map((s, k) => <div className="usage-tiprow" key={s.key}>
        <span><i className="usage-sq" style={{ background: seriesColor(s, k) }} />{s.key === "other" ? m(msg("Other")) : s.name}</span>
        <span>{m(msg("{input} in · {output} out", { input: formatTokens(s.inp[hover]), output: formatTokens(s.out[hover]) }))}</span>
      </div>)}
    </div>}
  </div>;
}

export function UsagePanel() {
  const [providers, setProviders] = useState<ProviderUsage[] | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [range, setRange] = useState<"7" | "30">("7");
  const [by, setBy] = useState<"bot" | "source" | "model">("bot");
  const [usage, setUsage] = useState<BotUsage | null>(null);
  const [usageError, setUsageError] = useState("");
  const [accounts, setAccounts] = useState<UsageAccounts | null>(null);
  const [accountsError, setAccountsError] = useState(false);
  const bots = useApp((s) => s.bots);
  const cards = useMemo(() => providers ? limitGroups(providers) : [], [providers]);
  const { locale } = useI18n();
  const names = useMemo(() => {
    if (by === "source") return sourceNames();
    if (by === "bot") return Object.fromEntries(Object.values(bots).map((bot) => [bot.slug, bot.name]));
    return {};
  }, [by, bots, locale]);
  const series = useMemo(() => { const grouped = usage ? groupUsage(usage.rows, by, names, usage.days) : []; return by === "bot" ? withBotColors(grouped, bots) : grouped; }, [usage, by, names, bots]);
  const days = usage?.days ?? [];
  const allIn = series.reduce((sum, s) => sum + s.totalIn, 0), allOut = series.reduce((sum, s) => sum + s.totalOut, 0);
  const allTokens = usage?.rows.reduce((sum, row) => sum + totalIn(row) + row.output, 0) ?? 0;
  const allCached = usage?.rows.reduce((sum, row) => sum + row.cached, 0) ?? 0;
  useEffect(() => watchProviderData((value) => { try { setProviders(parseProviderUsage(value)); setError(""); } catch { setError(m(msg("Couldn't read provider limits."))); } }, () => setError(m(msg("Couldn't load provider limits.")))), [attempt]);
  useEffect(() => {
    let live = true; setUsageError(""); setUsage(null); setAccounts(null); setAccountsError(false);
    const days = range === "7" ? 7 : 30;
    readBotUsage(days).then((value) => { if (live) setUsage(value); }).catch(() => { if (live) setUsageError(m(msg("Couldn't load Bot usage."))); });
    readUsageAccounts(days).then((value) => { if (live) setAccounts(value); }).catch(() => { if (live) setAccountsError(true); });
    return () => { live = false; };
  }, [range, attempt]);
  const retry = () => setAttempt((n) => n + 1);
  return <div className="usage-panel usage-page">
    <p className="usage-label">{m(msg("Limits"))}</p>
    {error && <p role="alert">{error} <Pill variant="soft" onClick={retry}>{m(msg("Retry"))}</Pill></p>}
    {!providers && !error && <Spinner />}
    <div className="usage-cards">{cards.map((card) => <LimitCard key={card.title} card={card} />)}</div>
    {providers?.length === 0 && <p>{m(msg("No provider limits reported."))}</p>}
    {providers && <LimitNotes providers={providers} />}

    <p className="usage-label">{m(msg("Bot usage"))}</p>
    <section className="usage-card">
      {usageError ? <p role="alert">{usageError} <Pill variant="soft" onClick={retry}>{m(msg("Retry"))}</Pill></p>
        : !usage ? <Spinner />
        : <>
          <div className="usage-top">
            {/* The switches stay when a period is empty, so 30 days is one tap away from an empty week. */}
            {!usage.rows.length ? <p className="usage-empty">{m(msg("No Bot turns in this period yet."))}</p> : <div>
              <div className="usage-big">{m(msg("{tokens} tokens", { tokens: formatTokens(allIn + allOut) }))}</div>
              <div className="usage-sub">{m(msg("{input} in · {output} out", { input: formatTokens(allIn), output: formatTokens(allOut) }))} · {m(msg("{percent}% from cache", { percent: allTokens ? Math.round((allCached / allTokens) * 100) : 0 }))} · {fmtDay(usage.since)} – {fmtDay(usage.until)}</div>
              {usage.ledgerSince.slice(0, 10) > usage.since && <div className="usage-sub">{m(msg("Counting since {day}", { day: fmtDay(usage.ledgerSince.slice(0, 10)) }))}</div>}
            </div>}
            <div className="usage-segs">
              <Segmented label={m(msg("Group by"))} value={by} options={[["source", m(msg("By source"))], ["bot", m(msg("By Bot"))], ["model", m(msg("By model"))]]} onChange={(value) => setBy(value as typeof by)} />
              <Segmented label={m(msg("Period"))} value={range} options={[["7", m(msg("7 days"))], ["30", m(msg("30 days"))]]} onChange={(value) => setRange(value as "7" | "30")} />
            </div>
          </div>
          {usage.rows.length > 0 && <>
          <div className="usage-stack">{series.map((s, i) => <i key={s.key} style={{ flex: s.totalIn + s.totalOut, background: seriesColor(s, i) }} />)}</div>
          <div className="usage-legend">
            {series.map((s, i) => <div key={s.key}>
              <span className="usage-sq" style={{ background: seriesColor(s, i) }} />
              <span className="usage-name">{s.key === "other" ? m(msg("Other")) : s.name}</span>
              <span className="usage-vals">{m(msg("{input} in · {output} out", { input: formatTokens(s.totalIn), output: formatTokens(s.totalOut) }))}</span>
            </div>)}
          </div>
          <UsageChart series={series} days={days} />
          </>}
        </>}
    </section>

    <p className="usage-label">{m(msg("All use on this computer"))}</p>
    {accountsError ? <p role="status" className="usage-empty">{m(msg("Totals for all use aren't available on this connection."))}</p>
      : !accounts ? <Spinner /> : <AccountTotals accounts={accounts} botTokens={allIn + allOut} />}
  </div>;
}
