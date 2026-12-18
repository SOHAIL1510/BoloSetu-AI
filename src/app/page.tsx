"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { ArrowRight, CalendarCheck, Clock, PhoneCall, RefreshCw, ThumbsUp, Upload } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import LandingPage from "@/components/LandingPage";
import { Badge, Button, ButtonLink, Card, EmptyState, PageHeader, Skeleton, Stat, cx } from "@/components/ui";
import { formatDuration, humanize, leadTone, timeAgo, campaignTone } from "@/lib/display";
import { useCssVars } from "@/lib/use-css-vars";

interface DashboardData {
  stats: {
    totalCustomers: number;
    callsCompleted: number;
    callsPending: number;
    callsFailed: number;
    interestedLeads: number;
    followUpRequired: number;
    appointmentsBooked: number;
    averageCallDuration: number;
    averageSentiment: number;
    successRate: number;
    conversionRate: number;
  };
  charts: {
    dailyCalls: { day: string; calls: number }[];
    leadConversion: { name: string; value: number }[];
    customerSentiment: { name: string; value: number }[];
    campaignPerformance: { id?: string; name: string; status?: string; completed: number; interested: number; appointments: number }[];
  };
}

interface RecentCall {
  id: string;
  leadStatus: string;
  duration: number;
  createdAt: string;
  customer: { name: string };
  campaign: { name: string };
}

const REFRESH_MS = 60_000;

function greeting(): string {
  const hour = Number(
    new Intl.DateTimeFormat("en-IN", { hour: "numeric", hour12: false, timeZone: "Asia/Kolkata" }).format(new Date())
  );
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

function useDashboard(enabled: boolean) {
  const [data, setData] = useState<DashboardData | null>(null);
  const [recent, setRecent] = useState<RecentCall[]>([]);
  const [error, setError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);

  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      const [statsRes, callsRes] = await Promise.all([fetch("/api/dashboard-stats"), fetch("/api/calls?limit=5")]);
      if (!statsRes.ok) throw new Error(String(statsRes.status));
      setData(await statsRes.json());
      if (callsRes.ok) setRecent(await callsRes.json());
      setError(false);
      setUpdatedAt(Date.now());
    } catch {
      setError(true);
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;
    const first = setTimeout(load, 0);
    // Keep the numbers live while the tab is visible.
    const timer = setInterval(() => document.visibilityState === "visible" && load(), REFRESH_MS);
    const onVisible = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [enabled, load]);

  return { data, recent, error, refreshing, updatedAt, reload: load };
}

/** Re-renders every 30s so "Updated x min ago" stays honest. */
function useNow(intervalMs = 30_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}

export default function Home() {
  const { status } = useSession();
  if (status === "unauthenticated") return <LandingPage />;
  if (status === "loading") return null;
  return <Dashboard />;
}

function Dashboard() {
  const { data: session } = useSession();
  const { data, recent, error, refreshing, updatedAt, reload } = useDashboard(true);
  const now = useNow();
  const firstName = session?.user?.name?.split(" ")[0];

  const header = (
    <PageHeader
      title={firstName ? `${greeting()}, ${firstName}` : greeting()}
      description="Here's how your calling is going."
      actions={
        <>
          {updatedAt && (
            <span className="text-[13px] text-ink-3" aria-live="polite">
              Updated {timeAgo(updatedAt, now)}
            </span>
          )}
          <Button
            size="sm"
            onClick={reload}
            disabled={refreshing}
            icon={<RefreshCw size={15} className={cx(refreshing && "animate-spin")} />}
          >
            Refresh
          </Button>
        </>
      }
    />
  );

  if (!data) {
    return (
      <>
        {header}
        {error ? (
          <Card>
            <EmptyState
              title="Couldn't load your dashboard"
              description="Check your connection and try again."
              action={<Button onClick={reload}>Try again</Button>}
            />
          </Card>
        ) : (
          <div className="space-y-4" aria-busy="true">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-[104px] rounded-xl" />
              ))}
            </div>
            <Skeleton className="h-80 rounded-xl" />
          </div>
        )}
      </>
    );
  }

  const { stats, charts } = data;
  const hasCalls = charts.dailyCalls.some((d) => d.calls > 0) || recent.length > 0;

  return (
    <>
      {header}

      {error && (
        <p className="mb-4 text-[13px] text-warn">Couldn&apos;t refresh just now. Showing the last numbers we loaded.</p>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat
          label="Leads called"
          icon={PhoneCall}
          value={stats.callsCompleted}
          hint={`${stats.callsPending} waiting · ${stats.callsFailed} failed`}
        />
        <Stat
          label="Interested"
          icon={ThumbsUp}
          value={stats.interestedLeads}
          hint={`${stats.followUpRequired} asked for a call back`}
        />
        <Stat
          label="Visits booked"
          icon={CalendarCheck}
          value={stats.appointmentsBooked}
          hint={`${stats.conversionRate}% of all leads`}
        />
        <Stat
          label="Avg. call length"
          icon={Clock}
          value={formatDuration(stats.averageCallDuration)}
          hint={`${stats.successRate}% positive outcomes`}
        />
      </div>

      {!hasCalls ? (
        <Card className="mt-4">
          <EmptyState
            icon={PhoneCall}
            title="No calls yet"
            description="Import your leads, start a campaign, or try a test call in the simulator."
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <ButtonLink href="/customers" variant="primary" icon={<Upload size={16} />}>
                  Import leads
                </ButtonLink>
                <ButtonLink href="/simulator">Try a test call</ButtonLink>
              </div>
            }
          />
        </Card>
      ) : (
        <>
          <div className="mt-4 grid gap-4 lg:grid-cols-3">
            <Card title="Calls per day" description="Last 7 days" className="lg:col-span-2">
              <DailyCallsChart data={charts.dailyCalls} />
            </Card>
            <Card title="Lead funnel" description="From import to booked visit">
              <Funnel steps={charts.leadConversion} />
            </Card>
          </div>

          <div className="mt-4 grid gap-4 lg:grid-cols-3">
            <Card
              title="Recent calls"
              className="lg:col-span-2"
              flush
              action={
                <Link href="/logs" className="inline-flex items-center gap-1 text-[13px] font-medium text-accent-ink hover:underline">
                  All calls <ArrowRight size={14} />
                </Link>
              }
            >
              <RecentCalls calls={recent} now={now} />
            </Card>
            <Card title="Customer mood" description={`Average score ${stats.averageSentiment}/100`}>
              <SentimentSplit items={charts.customerSentiment} />
            </Card>
          </div>

          {charts.campaignPerformance.length > 0 && (
            <Card title="Campaigns" className="mt-4" flush>
              <CampaignTable rows={charts.campaignPerformance} />
            </Card>
          )}
        </>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ charts */

function DailyCallsChart({ data }: { data: { day: string; calls: number }[] }) {
  const c = useCssVars(["chart-bar", "chart-grid", "chart-axis", "surface", "border", "ink", "surface-2"] as const);
  const total = data.reduce((sum, d) => sum + d.calls, 0);
  return (
    <figure>
      <figcaption className="mb-3 text-sm text-ink-2">
        <span className="text-lg font-semibold text-ink">{total}</span> calls this week
      </figcaption>
      <div className="h-56 sm:h-64" aria-hidden>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: -24 }} barCategoryGap="28%">
            <CartesianGrid vertical={false} stroke={c["chart-grid"]} />
            <XAxis dataKey="day" tickLine={false} axisLine={{ stroke: c["chart-grid"] }} tick={{ fill: c["chart-axis"], fontSize: 12 }} />
            <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fill: c["chart-axis"], fontSize: 12 }} width={48} />
            <Tooltip
              cursor={{ fill: c["surface-2"] }}
              contentStyle={{
                background: c.surface,
                border: `1px solid ${c.border}`,
                borderRadius: 8,
                color: c.ink,
                fontSize: 13,
                boxShadow: "0 8px 24px rgba(0,0,0,.12)",
              }}
              labelStyle={{ color: c.ink, fontWeight: 600 }}
              itemStyle={{ color: c.ink }}
              formatter={(value) => [`${value} calls`, ""]}
              separator=""
            />
            <Bar dataKey="calls" fill={c["chart-bar"]} radius={[4, 4, 0, 0]} maxBarSize={40} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <table className="sr-only">
        <caption>Calls per day, last 7 days</caption>
        <tbody>
          {data.map((d) => (
            <tr key={d.day}>
              <th scope="row">{d.day}</th>
              <td>{d.calls}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}

const FUNNEL_LABELS: Record<string, string> = {
  "Imported Leads": "Imported",
  "Connected Calls": "Connected",
  "Interested Leads": "Interested",
  "Appointments Booked": "Visit booked",
};

function Funnel({ steps }: { steps: { name: string; value: number }[] }) {
  const top = Math.max(1, steps[0]?.value ?? 1);
  return (
    <ol className="space-y-4">
      {steps.map((s) => {
        const pct = Math.round((s.value / top) * 100);
        return (
          <li key={s.name}>
            <div className="mb-1.5 flex items-baseline justify-between gap-2 text-sm">
              <span className="text-ink-2">{FUNNEL_LABELS[s.name] ?? s.name}</span>
              <span className="tabular font-medium text-ink">
                {s.value}
                <span className="ml-1.5 text-xs font-normal text-ink-3">{pct}%</span>
              </span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-surface-2">
              <div className="h-full rounded-full bg-[var(--chart-bar)] transition-[width] duration-500" style={{ width: `${Math.max(pct, s.value ? 2 : 0)}%` }} />
            </div>
          </li>
        );
      })}
    </ol>
  );
}

const SENTIMENT = [
  { key: "Positive", color: "var(--chart-pos)" },
  { key: "Neutral", color: "var(--chart-mid)" },
  { key: "Negative", color: "var(--chart-neg)" },
];

function SentimentSplit({ items }: { items: { name: string; value: number }[] }) {
  const values = SENTIMENT.map((s) => ({
    ...s,
    value: items.find((i) => i.name.startsWith(s.key))?.value ?? 0,
  }));
  const total = values.reduce((sum, v) => sum + v.value, 0);
  if (!total) return <EmptyState compact title="No scored calls yet" />;
  return (
    <div>
      <div className="flex h-3 gap-0.5 overflow-hidden rounded-full" role="img" aria-label="Customer mood split">
        {values
          .filter((v) => v.value > 0)
          .map((v) => (
            <div key={v.key} style={{ width: `${(v.value / total) * 100}%`, background: v.color }} className="first:rounded-l-full last:rounded-r-full" />
          ))}
      </div>
      <ul className="mt-5 space-y-3">
        {values.map((v) => (
          <li key={v.key} className="flex items-center justify-between gap-2 text-sm">
            <span className="flex items-center gap-2 text-ink-2">
              <span className="h-2.5 w-2.5 rounded-sm" style={{ background: v.color }} aria-hidden />
              {v.key}
            </span>
            <span className="tabular font-medium text-ink">
              {v.value}
              <span className="ml-1.5 text-xs font-normal text-ink-3">{Math.round((v.value / total) * 100)}%</span>
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-4 text-xs text-ink-3">Positive is a score of 75+, negative below 45.</p>
    </div>
  );
}

function RecentCalls({ calls, now }: { calls: RecentCall[]; now: number }) {
  if (!calls.length) return <EmptyState compact title="No calls yet" />;
  return (
    <ul className="divide-y divide-line">
      {calls.map((call) => (
        <li key={call.id}>
          <Link href={`/logs?call=${call.id}`} className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-surface-2 sm:px-5">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-ink">{call.customer?.name ?? "Unknown"}</p>
              <p className="truncate text-xs text-ink-3">
                {call.campaign?.name} · {timeAgo(call.createdAt, now)}
              </p>
            </div>
            <span className="tabular hidden text-[13px] text-ink-3 sm:block">{formatDuration(call.duration)}</span>
            <Badge tone={leadTone(call.leadStatus)}>{humanize(call.leadStatus)}</Badge>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function interestRate(r: DashboardData["charts"]["campaignPerformance"][number]) {
  return r.completed ? Math.round(((r.interested + r.appointments) / r.completed) * 100) : 0;
}

function CampaignTable({ rows }: { rows: DashboardData["charts"]["campaignPerformance"] }) {
  return (
    <>
      {/* Phones: one compact row per campaign */}
      <ul className="divide-y divide-line sm:hidden">
        {rows.map((r) => {
          const rate = interestRate(r);
          return (
            <li key={r.id ?? r.name} className="px-4 py-3">
              <div className="flex items-center justify-between gap-2">
                <span className="min-w-0 truncate text-sm font-medium text-ink">{r.name}</span>
                {r.status && r.status !== "RUNNING" && <Badge tone={campaignTone(r.status)}>{humanize(r.status)}</Badge>}
              </div>
              <p className="tabular mt-1 text-xs text-ink-3">
                {r.completed} calls · {r.interested} interested · {r.appointments} booked
              </p>
              <div className="mt-2 flex items-center gap-2">
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-2">
                  <div className="h-full rounded-full bg-[var(--chart-bar)]" style={{ width: `${rate}%` }} />
                </div>
                <span className="tabular w-9 text-right text-xs text-ink-2">{rate}%</span>
              </div>
            </li>
          );
        })}
      </ul>
    <div className="hidden overflow-x-auto sm:block">
      <table className="w-full min-w-[520px] text-sm">
        <thead>
          <tr className="border-b border-line text-left text-xs text-ink-3">
            <th className="px-4 py-2.5 font-medium sm:px-5">Campaign</th>
            <th className="px-3 py-2.5 text-right font-medium">Calls</th>
            <th className="px-3 py-2.5 text-right font-medium">Interested</th>
            <th className="px-3 py-2.5 text-right font-medium">Booked</th>
            <th className="w-40 px-4 py-2.5 font-medium sm:px-5">Interest rate</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((r) => {
            const rate = interestRate(r);
            return (
              <tr key={r.id ?? r.name}>
                <td className="max-w-[16rem] px-4 py-3 sm:px-5">
                  <div className="flex items-center gap-2">
                    <span className="truncate font-medium text-ink">{r.name}</span>
                    {r.status && r.status !== "RUNNING" && <Badge tone={campaignTone(r.status)}>{humanize(r.status)}</Badge>}
                  </div>
                </td>
                <td className="tabular px-3 py-3 text-right text-ink-2">{r.completed}</td>
                <td className="tabular px-3 py-3 text-right text-ink-2">{r.interested}</td>
                <td className="tabular px-3 py-3 text-right text-ink-2">{r.appointments}</td>
                <td className="px-4 py-3 sm:px-5">
                  <div className="flex items-center gap-2">
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-2">
                      <div className="h-full rounded-full bg-[var(--chart-bar)]" style={{ width: `${rate}%` }} />
                    </div>
                    <span className="tabular w-9 text-right text-xs text-ink-2">{rate}%</span>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
    </>
  );
}
