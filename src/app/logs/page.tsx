"use client";

import React, { Suspense, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ChevronRight, ExternalLink, History, Phone, Search } from "lucide-react";
import {
  Alert,
  Badge,
  Button,
  Card,
  Drawer,
  EmptyState,
  Input,
  LoadingRows,
  PageHeader,
  Select,
  cx,
} from "@/components/ui";
import {
  LEAD_STATUSES,
  formatDateTime,
  formatDuration,
  humanize,
  leadTone,
  sentimentTone,
} from "@/lib/display";
import { useLiveData } from "@/lib/use-live-data";

interface CallLog {
  id: string;
  duration: number;
  transcriptJSON: string;
  summary: string | null;
  leadStatus: string;
  sentimentScore: number;
  recordingUrl: string | null;
  analysisStatus?: string;
  createdAt: string;
  telephonyProvider: string | null;
  customer: {
    name: string;
    phone: string;
    email: string | null;
    company: string | null;
    city: string | null;
    product: string | null;
  };
  campaign: { name: string };
}

type Turn = { role: string; text: string };

function parseTranscript(json: string): Turn[] {
  try {
    const parsed = JSON.parse(json);
    return Array.isArray(parsed) ? parsed.filter((t) => t && typeof t.text === "string") : [];
  } catch {
    return [];
  }
}

const isCaller = (role: string) => ["ai", "assistant", "agent", "model", "bot"].includes(role.toLowerCase());

function providerLabel(p: string | null) {
  if (!p) return "—";
  return p === "simulator" ? "Simulator" : p.charAt(0).toUpperCase() + p.slice(1);
}

const sentimentText: Record<string, string> = { good: "text-good", neutral: "text-ink-2", bad: "text-bad" };

export default function LogsPage() {
  return (
    <Suspense fallback={<LoadingRows rows={6} />}>
      <Logs />
    </Suspense>
  );
}

function Logs() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const openId = params.get("call");

  const logs = useLiveData<CallLog[]>("/api/calls", { intervalMs: 30_000 });
  // Deep link to a call that isn't in the list (e.g. from a notification).
  const listed = logs.data?.find((l) => l.id === openId);
  const single = useLiveData<CallLog | null>(openId && logs.data && !listed ? `/api/calls?callLogId=${openId}` : null, {
    intervalMs: 0,
  });
  const selected = listed ?? (single.data && single.data.id === openId ? single.data : null);

  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");

  function openCall(id: string | null) {
    const next = new URLSearchParams(params.toString());
    if (id) next.set("call", id);
    else next.delete("call");
    router.replace(next.size ? `${pathname}?${next}` : pathname, { scroll: false });
  }

  const list = useMemo(() => logs.data ?? [], [logs.data]);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return list.filter((l) => {
      if (status && l.leadStatus !== status) return false;
      if (!q) return true;
      return (
        l.customer.name.toLowerCase().includes(q) ||
        l.customer.phone.includes(q) ||
        l.campaign.name.toLowerCase().includes(q)
      );
    });
  }, [list, query, status]);

  return (
    <div>
      <PageHeader title="Call logs" description="Every call with its outcome, summary and transcript." />

      <Card flush>
        <div className="flex flex-col gap-2 border-b border-line p-3 sm:flex-row sm:items-center sm:px-5">
          <div className="flex-1 sm:max-w-sm">
            <Input
              leading={<Search size={15} />}
              type="search"
              placeholder="Search name, phone or campaign…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Search calls"
            />
          </div>
          <Select aria-label="Outcome" value={status} onChange={(e) => setStatus(e.target.value)} className="sm:w-52">
            <option value="">Any outcome</option>
            {LEAD_STATUSES.map((s) => (
              <option key={s} value={s}>
                {humanize(s)}
              </option>
            ))}
          </Select>
          <span className="text-[13px] text-ink-3 sm:ml-auto">
            <span className="tabular">{filtered.length}</span> call{filtered.length === 1 ? "" : "s"}
          </span>
        </div>

        {logs.loading ? (
          <div className="p-4 sm:p-5">
            <LoadingRows rows={6} />
          </div>
        ) : logs.error && !logs.data ? (
          <div className="p-4 sm:p-5">
            <Alert tone="bad" title="Couldn't load calls" action={<Button size="sm" onClick={logs.reload}>Try again</Button>}>
              {logs.error}
            </Alert>
          </div>
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={History}
            title={list.length === 0 ? "No calls yet" : "No calls match"}
            description={
              list.length === 0 ? "Calls appear here as soon as a campaign or the simulator places one." : "Try a different search or outcome."
            }
          />
        ) : (
          <>
            {/* Phones */}
            <ul className="divide-y divide-line md:hidden">
              {filtered.map((log) => (
                <li key={log.id}>
                  <button
                    type="button"
                    onClick={() => openCall(log.id)}
                    className="flex w-full items-center gap-3 px-4 py-3 text-left active:bg-surface-2"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-sm font-medium text-ink">{log.customer.name}</p>
                        <span className="tabular shrink-0 text-xs text-ink-3">{formatDuration(log.duration)}</span>
                      </div>
                      <p className="truncate text-xs text-ink-3">
                        {log.campaign.name} · {formatDateTime(log.createdAt)}
                      </p>
                      <div className="mt-1.5">
                        <Badge tone={leadTone(log.leadStatus)}>{humanize(log.leadStatus)}</Badge>
                      </div>
                    </div>
                    <ChevronRight size={16} className="shrink-0 text-ink-3" />
                  </button>
                </li>
              ))}
            </ul>

            {/* Tablets and up */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-line text-xs text-ink-3">
                    <th className="px-5 py-2.5 font-medium">Lead</th>
                    <th className="px-3 py-2.5 font-medium">When</th>
                    <th className="px-3 py-2.5 text-right font-medium">Length</th>
                    <th className="px-3 py-2.5 text-right font-medium">Mood</th>
                    <th className="px-3 py-2.5 font-medium">Outcome</th>
                    <th className="w-10 px-3 py-2.5" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {filtered.map((log) => (
                    <tr
                      key={log.id}
                      onClick={() => openCall(log.id)}
                      className={cx("cursor-pointer hover:bg-surface-2/60", log.id === openId && "bg-accent-soft/50")}
                    >
                      <td className="max-w-[260px] px-5 py-3">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openCall(log.id);
                          }}
                          className="block max-w-full truncate text-left font-medium text-ink hover:text-accent-ink"
                        >
                          {log.customer.name}
                        </button>
                        <p className="truncate text-xs text-ink-3">
                          {log.campaign.name} · {providerLabel(log.telephonyProvider)}
                        </p>
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-ink-2">{formatDateTime(log.createdAt)}</td>
                      <td className="tabular px-3 py-3 text-right text-ink-2">{formatDuration(log.duration)}</td>
                      <td className={cx("tabular px-3 py-3 text-right", sentimentText[sentimentTone(log.sentimentScore)])}>
                        {Math.round(log.sentimentScore)}
                      </td>
                      <td className="px-3 py-3">
                        <Badge tone={leadTone(log.leadStatus)}>{humanize(log.leadStatus)}</Badge>
                      </td>
                      <td className="px-3 py-3 text-ink-3">
                        <ChevronRight size={16} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </Card>

      <Drawer
        open={Boolean(openId)}
        onClose={() => openCall(null)}
        title={selected?.customer.name ?? "Call"}
        subtitle={selected ? `${selected.campaign.name} · ${formatDateTime(selected.createdAt)}` : undefined}
      >
        {selected ? (
          <CallDetail key={selected.id} log={selected} />
        ) : (logs.data && single.data === null && !single.loading) || single.error ? (
          <EmptyState compact title="Call not found" description="It may have been deleted." />
        ) : (
          <LoadingRows rows={4} />
        )}
      </Drawer>
    </div>
  );
}

function CallDetail({ log }: { log: CallLog }) {
  const transcript = parseTranscript(log.transcriptJSON);
  const playable = log.recordingUrl && /^(https?:\/\/|\/)/.test(log.recordingUrl);
  const [audioFailed, setAudioFailed] = useState(false);
  const tone = sentimentTone(log.sentimentScore);

  return (
    <div className="space-y-6">
      <dl className="grid grid-cols-3 gap-2">
        <div className="rounded-lg bg-surface-2 px-3 py-2.5">
          <dt className="text-xs text-ink-3">Length</dt>
          <dd className="tabular mt-0.5 text-sm font-medium text-ink">{formatDuration(log.duration)}</dd>
        </div>
        <div className="rounded-lg bg-surface-2 px-3 py-2.5">
          <dt className="text-xs text-ink-3">Mood</dt>
          <dd className={cx("tabular mt-0.5 text-sm font-medium", sentimentText[tone])}>{Math.round(log.sentimentScore)}/100</dd>
        </div>
        <div className="rounded-lg bg-surface-2 px-3 py-2.5">
          <dt className="text-xs text-ink-3">Via</dt>
          <dd className="mt-0.5 truncate text-sm font-medium text-ink">{providerLabel(log.telephonyProvider)}</dd>
        </div>
      </dl>

      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={leadTone(log.leadStatus)}>{humanize(log.leadStatus)}</Badge>
        {log.analysisStatus && log.analysisStatus !== "COMPLETED" && (
          <Badge tone={log.analysisStatus === "FAILED" ? "bad" : "info"}>
            {log.analysisStatus === "FAILED" ? "Analysis failed" : "Analysing…"}
          </Badge>
        )}
        <a
          href={`tel:${log.customer.phone}`}
          className="tabular ml-auto inline-flex items-center gap-1.5 text-[13px] text-ink-2 hover:text-accent-ink"
        >
          <Phone size={14} /> {log.customer.phone}
        </a>
      </div>

      <section>
        <h3 className="mb-1.5 text-[13px] font-medium text-ink">Summary</h3>
        <p className="text-sm leading-relaxed text-ink-2">{log.summary?.trim() || "No summary for this call."}</p>
      </section>

      <section>
        <h3 className="mb-1.5 text-[13px] font-medium text-ink">Recording</h3>
        {playable && !audioFailed ? (
          <div className="space-y-1.5">
            <audio controls preload="none" src={log.recordingUrl!} onError={() => setAudioFailed(true)} className="w-full" />
            <a
              href={log.recordingUrl!}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-xs text-ink-3 hover:text-accent-ink"
            >
              Open in a new tab <ExternalLink size={12} />
            </a>
          </div>
        ) : (
          <p className="text-sm text-ink-3">
            {audioFailed ? "The recording couldn't be played here. It may need your provider login." : "No recording for this call."}
          </p>
        )}
      </section>

      <section>
        <h3 className="mb-2 text-[13px] font-medium text-ink">Transcript</h3>
        {transcript.length === 0 ? (
          <p className="text-sm text-ink-3">No transcript for this call.</p>
        ) : (
          <ol className="space-y-3">
            {transcript.map((turn, i) => {
              const caller = isCaller(turn.role);
              return (
                <li key={i} className={cx("flex flex-col", caller ? "items-start" : "items-end")}>
                  <span className="mb-0.5 text-[11px] text-ink-3">{caller ? "BoloSetu" : log.customer.name.split(" ")[0]}</span>
                  <p
                    className={cx(
                      "max-w-[85%] whitespace-pre-wrap rounded-2xl px-3.5 py-2 text-sm leading-relaxed",
                      caller ? "rounded-tl-sm bg-surface-2 text-ink" : "rounded-tr-sm bg-accent-soft text-ink"
                    )}
                  >
                    {turn.text}
                  </p>
                </li>
              );
            })}
          </ol>
        )}
      </section>
    </div>
  );
}
