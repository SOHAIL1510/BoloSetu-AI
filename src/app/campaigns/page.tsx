"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Square, Megaphone, Pause, Play, Plus, Trash2, Users } from "lucide-react";
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  IconButton,
  Input,
  Modal,
  PageHeader,
  Select,
  Skeleton,
  Textarea,
  useFeedback,
} from "@/components/ui";
import { LANGUAGES, VOICES, campaignTone, humanize, languageLabel, voiceLabel } from "@/lib/display";
import { sendJson, useLiveData } from "@/lib/use-live-data";

type CampaignStatus = "DRAFT" | "SCHEDULED" | "RUNNING" | "PAUSED" | "COMPLETED";

interface Campaign {
  id: string;
  name: string;
  description: string | null;
  systemPrompt: string;
  voiceId: string;
  language: string;
  status: CampaignStatus;
  retryAttempts: number;
  callTiming: string;
  createdAt: string;
  stats: {
    totalCustomers: number;
    callsCompleted: number;
    callsPending: number;
    callsFailed: number;
    interestedLeads: number;
  };
}

const DEFAULT_PROMPT = `You are calling on behalf of ABC Institute.
Greet the customer by name: {{customer_name}}.
Explain our course: {{product}}.
Answer questions clearly and politely.
If they are interested, offer to book a demo session.
Never pressure the customer.
Keep the conversation natural and short.`;

const FILTERS: { key: "ALL" | CampaignStatus; label: string }[] = [
  { key: "ALL", label: "All" },
  { key: "RUNNING", label: "Running" },
  { key: "PAUSED", label: "Paused" },
  { key: "DRAFT", label: "Draft" },
  { key: "COMPLETED", label: "Completed" },
];

export default function CampaignsPage() {
  const { toast, confirm } = useFeedback();
  const { data, setData, loading, error, reload } = useLiveData<Campaign[]>("/api/campaigns", { intervalMs: 20_000 });
  const [creating, setCreating] = useState(false);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["key"]>("ALL");
  const [busyId, setBusyId] = useState<string | null>(null);

  const campaigns = data ?? [];
  const shown = filter === "ALL" ? campaigns : campaigns.filter((c) => c.status === filter);

  async function updateStatus(camp: Campaign, status: CampaignStatus) {
    if (status === "COMPLETED") {
      const ok = await confirm({
        title: `Stop “${camp.name}”?`,
        message: "No more calls will be placed for this campaign. Leads and call logs are kept.",
        confirmLabel: "Stop campaign",
        danger: true,
      });
      if (!ok) return;
    }
    setBusyId(camp.id);
    try {
      await sendJson(`/api/campaigns/${camp.id}`, "PUT", { status });
      // Update locally right away, then refresh counts from the server.
      setData((list) => list?.map((c) => (c.id === camp.id ? { ...c, status } : c)) ?? list);
      const verb = { RUNNING: camp.status === "PAUSED" ? "resumed" : "started", PAUSED: "paused", COMPLETED: "stopped" } as Record<string, string>;
      toast(`Campaign ${verb[status] ?? "updated"}.`);
      reload();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not update the campaign.", "bad");
      reload();
    } finally {
      setBusyId(null);
    }
  }

  async function remove(camp: Campaign) {
    const ok = await confirm({
      title: `Delete “${camp.name}”?`,
      message: `This also deletes its ${camp.stats.totalCustomers} leads and all their call logs. This can't be undone.`,
      confirmLabel: "Delete",
      danger: true,
    });
    if (!ok) return;
    setBusyId(camp.id);
    try {
      await sendJson(`/api/campaigns/${camp.id}`, "DELETE");
      setData((list) => list?.filter((c) => c.id !== camp.id) ?? list);
      toast("Campaign deleted.");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not delete the campaign.", "bad");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div>
      <PageHeader
        title="Campaigns"
        description="Each campaign has its own script, voice, language and calling hours."
        actions={
          <Button variant="primary" icon={<Plus size={16} />} onClick={() => setCreating(true)}>
            New campaign
          </Button>
        }
      />

      {campaigns.length > 0 && (
        <div className="-mx-4 mb-4 flex gap-1.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0" role="tablist" aria-label="Filter by status">
          {FILTERS.map((f) => {
            const count = f.key === "ALL" ? campaigns.length : campaigns.filter((c) => c.status === f.key).length;
            const active = filter === f.key;
            return (
              <button
                key={f.key}
                role="tab"
                aria-selected={active}
                onClick={() => setFilter(f.key)}
                className={
                  "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-[13px] font-medium transition-colors " +
                  (active
                    ? "border-accent bg-accent-soft text-accent-ink"
                    : "border-line bg-surface text-ink-2 hover:border-line-strong hover:text-ink")
                }
              >
                {f.label}
                <span className="tabular text-xs opacity-70">{count}</span>
              </button>
            );
          })}
        </div>
      )}

      {error && !data && (
        <Alert tone="bad" title="Couldn't load campaigns" action={<Button size="sm" onClick={reload}>Try again</Button>}>
          {error}
        </Alert>
      )}

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-60 rounded-xl" />
          ))}
        </div>
      ) : campaigns.length === 0 && !error ? (
        <Card>
          <EmptyState
            icon={Megaphone}
            title="No campaigns yet"
            description="Create a campaign, then import leads into it from the Leads page."
            action={
              <Button variant="primary" icon={<Plus size={16} />} onClick={() => setCreating(true)}>
                New campaign
              </Button>
            }
          />
        </Card>
      ) : shown.length === 0 ? (
        <Card>
          <EmptyState compact title={`No ${filter.toLowerCase()} campaigns`} />
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {shown.map((camp) => (
            <CampaignCard
              key={camp.id}
              camp={camp}
              busy={busyId === camp.id}
              onStatus={(s) => updateStatus(camp, s)}
              onDelete={() => remove(camp)}
            />
          ))}
        </div>
      )}

      <CreateCampaign
        open={creating}
        onClose={() => setCreating(false)}
        onCreated={() => {
          setCreating(false);
          setFilter("ALL");
          toast("Campaign created. Import leads to start calling.");
          reload();
        }}
      />
    </div>
  );
}

function CampaignCard({
  camp,
  busy,
  onStatus,
  onDelete,
}: {
  camp: Campaign;
  busy: boolean;
  onStatus: (status: CampaignStatus) => void;
  onDelete: () => void;
}) {
  const { totalCustomers, callsCompleted, callsPending, callsFailed, interestedLeads } = camp.stats;
  const progress = totalCustomers > 0 ? Math.round((callsCompleted / totalCustomers) * 100) : 0;

  return (
    <section className="flex min-w-0 flex-col rounded-xl border border-line bg-surface shadow-card">
      <div className="flex-1 p-4 sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="truncate text-[15px] font-semibold text-ink" title={camp.name}>
              {camp.name}
            </h2>
            <p className="mt-0.5 line-clamp-2 text-[13px] text-ink-2">{camp.description || "No description"}</p>
          </div>
          <Badge tone={campaignTone(camp.status)}>{humanize(camp.status)}</Badge>
        </div>

        <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 text-[13px]">
          <div className="min-w-0">
            <dt className="text-ink-3">Language</dt>
            <dd className="truncate text-ink">{languageLabel(camp.language)}</dd>
          </div>
          <div className="min-w-0">
            <dt className="text-ink-3">Voice</dt>
            <dd className="truncate text-ink">{voiceLabel(camp.voiceId)}</dd>
          </div>
          <div className="min-w-0">
            <dt className="text-ink-3">Hours</dt>
            <dd className="truncate text-ink">{camp.callTiming || "—"}</dd>
          </div>
          <div className="min-w-0">
            <dt className="text-ink-3">Retries</dt>
            <dd className="text-ink">{camp.retryAttempts}</dd>
          </div>
        </dl>

        <div className="mt-5">
          <div className="flex items-baseline justify-between text-[13px]">
            <span className="text-ink-2">
              <span className="tabular font-medium text-ink">{callsCompleted}</span> of{" "}
              <span className="tabular">{totalCustomers}</span> called
            </span>
            <span className="tabular text-ink-3">{progress}%</span>
          </div>
          <div
            className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-2"
            role="progressbar"
            aria-valuenow={progress}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Leads called"
          >
            <div className="h-full rounded-full bg-accent transition-[width] duration-500" style={{ width: `${progress}%` }} />
          </div>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-3">
            <span>
              <span className="tabular text-ink-2">{callsPending}</span> waiting
            </span>
            <span>
              <span className="tabular text-ink-2">{callsFailed}</span> failed
            </span>
            <span>
              <span className="tabular text-ink-2">{interestedLeads}</span> interested
            </span>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2 border-t border-line px-4 py-3 sm:px-5">
        {(camp.status === "DRAFT" || camp.status === "SCHEDULED") && (
          <Button size="sm" variant="primary" icon={<Play size={14} />} loading={busy} onClick={() => onStatus("RUNNING")}>
            Start
          </Button>
        )}
        {camp.status === "PAUSED" && (
          <Button size="sm" variant="primary" icon={<Play size={14} />} loading={busy} onClick={() => onStatus("RUNNING")}>
            Resume
          </Button>
        )}
        {camp.status === "RUNNING" && (
          <Button size="sm" icon={<Pause size={14} />} loading={busy} onClick={() => onStatus("PAUSED")}>
            Pause
          </Button>
        )}
        {camp.status !== "COMPLETED" && camp.status !== "DRAFT" && (
          <Button size="sm" variant="ghost" icon={<Square size={13} />} disabled={busy} onClick={() => onStatus("COMPLETED")}>
            Stop
          </Button>
        )}
        <Link
          href={`/customers?campaign=${camp.id}`}
          className="ml-auto inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium text-ink-2 hover:bg-surface-2 hover:text-ink"
        >
          <Users size={14} /> Leads
        </Link>
        <IconButton label={`Delete ${camp.name}`} onClick={onDelete} disabled={busy} className="hover:text-bad">
          <Trash2 size={16} />
        </IconButton>
      </div>
    </section>
  );
}

function CreateCampaign({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: () => void }) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [systemPrompt, setSystemPrompt] = useState(DEFAULT_PROMPT);
  const [language, setLanguage] = useState("hi-IN");
  const [voiceId, setVoiceId] = useState("meera");
  const [callTiming, setCallTiming] = useState("9:00 AM - 6:00 PM");
  const [retryAttempts, setRetryAttempts] = useState(3);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function reset() {
    setName("");
    setDescription("");
    setSystemPrompt(DEFAULT_PROMPT);
    setLanguage("hi-IN");
    setVoiceId("meera");
    setCallTiming("9:00 AM - 6:00 PM");
    setRetryAttempts(3);
    setError(null);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || !systemPrompt.trim()) {
      setError("Give the campaign a name and a script.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await sendJson("/api/campaigns", "POST", {
        name: name.trim(),
        description: description.trim(),
        systemPrompt,
        voiceId,
        language,
        callTiming,
        retryAttempts,
      });
      reset();
      onCreated();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create the campaign.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="New campaign"
      description="You can import leads into it once it's created."
      size="lg"
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" type="submit" form="create-campaign" loading={saving}>
            Create campaign
          </Button>
        </>
      }
    >
      <form id="create-campaign" onSubmit={submit} className="space-y-4">
        {error && <Alert tone="bad">{error}</Alert>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Name" htmlFor="c-name">
            <Input id="c-name" required value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. June site visits" />
          </Field>
          <Field label="Description" htmlFor="c-desc" aside="Optional">
            <Input id="c-desc" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What this campaign is for" />
          </Field>
          <Field label="Language" htmlFor="c-lang">
            <Select
              id="c-lang"
              value={language}
              onChange={(e) => {
                setLanguage(e.target.value);
                const match = VOICES.find((v) => v.lang === e.target.value);
                if (match) setVoiceId(match.id);
              }}
            >
              {LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {languageLabel(l.code)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Voice" htmlFor="c-voice">
            <Select id="c-voice" value={voiceId} onChange={(e) => setVoiceId(e.target.value)}>
              {VOICES.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name} — {v.detail}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <Field
          label="Script"
          htmlFor="c-prompt"
          hint={
            <>
              Use <code className="font-mono">{"{{customer_name}}"}</code>, <code className="font-mono">{"{{product}}"}</code> and{" "}
              <code className="font-mono">{"{{city}}"}</code> to fill in details for each lead.
            </>
          }
        >
          <Textarea
            id="c-prompt"
            required
            rows={7}
            value={systemPrompt}
            onChange={(e) => setSystemPrompt(e.target.value)}
            className="font-mono text-[13px]"
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Calling hours" htmlFor="c-hours">
            <Input id="c-hours" value={callTiming} onChange={(e) => setCallTiming(e.target.value)} placeholder="9:00 AM - 6:00 PM" />
          </Field>
          <Field label="Retries if not answered" htmlFor="c-retry" hint="Between 1 and 5.">
            <Input
              id="c-retry"
              type="number"
              min={1}
              max={5}
              value={retryAttempts}
              onChange={(e) => setRetryAttempts(Math.min(5, Math.max(1, Number(e.target.value) || 1)))}
            />
          </Field>
        </div>
      </form>
    </Modal>
  );
}
