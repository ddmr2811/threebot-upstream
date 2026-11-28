import { useEffect, useState } from "react";
import { Check, Plug } from "lucide-react";
import { AppIcon } from "./AppIcon";
import { executorApi, executorConnectionConfirmed, type ExecutorApp } from "../lib/executor";
import { openDialog, useApp } from "../store";
import { msg } from "gt-react";
import { m } from "../i18n/messages";

type Summary = { text: string; action: string; confirmed: boolean; app: ExecutorApp | null };

/** Historical cards re-read real state after management closes and on return. */
export function ExecutorConnectCard({ url, name }: { url: string; name: string }) {
  const dialogOpen = useApp((state) => state.dialog !== null);
  const [summary, setSummary] = useState<Summary>(() => ({ text: m(msg("Checking connection…")), action: m(msg("Open")), confirmed: false, app: null }));
  useEffect(() => {
    if (dialogOpen) return;
    let current: AbortController | null = null;
    const refresh = async () => {
      current?.abort();
      const request = new AbortController(); current = request;
      try {
        const result = await executorApi.resolve(url, request.signal);
        let next: Summary;
        if (result.kind === "connection") {
          const app = await executorApi.app(result.connection.appId, request.signal);
          const confirmed = executorConnectionConfirmed(result.connection, app);
          const text = confirmed ? m(msg("Account connected")) : result.connection.status === "pending" ? m(msg("Sign-in pending")) : result.connection.status === "expired" ? m(msg("Sign-in expired")) : result.connection.status === "cancelled" ? m(msg("Sign-in cancelled")) : m(msg("Check the account link"));
          next = { text, action: confirmed ? m(msg("Manage")) : result.connection.status === "pending" ? m(msg("Continue")) : m(msg("Open")), confirmed, app };
        } else if (result.kind === "app") {
          const ready = result.app.status === "connected" || result.app.status === "ready";
          next = { text: result.app.status === "connected" ? m(msg("Account connected")) : result.app.status === "ready" ? m(msg("App ready")) : result.app.status === "unknown" ? m(msg("Check connection")) : m(msg("Sign in to connect it")), action: ready ? m(msg("Manage")) : m(msg("Connect")), confirmed: ready, app: result.app };
        } else next = { text: m(msg("Manage connected apps")), action: m(msg("Open")), confirmed: false, app: null };
        if (!request.signal.aborted) setSummary(next);
      } catch { if (!request.signal.aborted) setSummary((previous) => ({ text: m(msg("Check connection")), action: m(msg("Open")), confirmed: false, app: previous.app })); }
    };
    const focus = () => { void refresh(); };
    const visible = () => { if (document.visibilityState === "visible") focus(); };
    focus(); window.addEventListener("focus", focus); document.addEventListener("visibilitychange", visible);
    return () => { current?.abort(); window.removeEventListener("focus", focus); document.removeEventListener("visibilitychange", visible); };
  }, [url, dialogOpen]);
  const app = summary.app;
  return <button type="button" onClick={() => openDialog({ kind: "connect-apps", url })} aria-label={`${name}: ${summary.text}`} className="my-1 flex w-full max-w-[340px] items-center gap-3 rounded-2xl border border-line bg-elevated px-3 py-2.5 text-left hover:bg-hover">
    {app ? <AppIcon name={app.name} src={app.icon} domain={app.domain} fallback={<Plug size={16} />} badge={summary.confirmed ? <Check size={10} strokeWidth={3} aria-hidden="true" /> : undefined} />
      : <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-card"><Plug size={16} /></span>}
    <span className="min-w-0 flex-1"><span className="block truncate text-[14px] font-medium">{name}</span><span className="block truncate text-[12px] text-muted">{summary.text}</span></span>
    <span className="rounded-full bg-pill px-3 py-1 text-[12.5px] font-medium text-pill-fg">{summary.action}</span>
  </button>;
}
