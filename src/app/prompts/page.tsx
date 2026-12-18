"use client";

import React, { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { FileText, RotateCcw, Save } from "lucide-react";
import { Alert, Badge, Button, Card, EmptyState, Field, LoadingRows, PageHeader, Select, Textarea, useFeedback } from "@/components/ui";
import { sendJson, useLiveData } from "@/lib/use-live-data";

interface Campaign {
  id: string;
  name: string;
  systemPrompt: string;
}

interface Customer {
  id: string;
  name: string;
  company: string | null;
  city: string | null;
  product: string | null;
  notes: string | null;
  campaignId: string;
}

const TAGS = [
  { label: "Customer name", value: "{{customer_name}}" },
  { label: "City", value: "{{city}}" },
  { label: "Company", value: "{{company}}" },
  { label: "Product", value: "{{product}}" },
  { label: "Notes", value: "{{notes}}" },
];

/** Same substitutions the calling engine makes for each lead. */
function fillTemplate(template: string, c: Customer | undefined) {
  if (!c) return template;
  return template
    .replace(/\{\{customer_name\}\}/gi, c.name || "Customer")
    .replace(/\{\{city\}\}/gi, c.city || "your city")
    .replace(/\{\{company\}\}/gi, c.company || "your company")
    .replace(/\{\{product\}\}/gi, c.product || "our services")
    .replace(/\{\{notes\}\}/gi, c.notes || "previous conversations");
}

/** Renders the preview with filled-in values highlighted. */
function Preview({ template, customer }: { template: string; customer: Customer | undefined }) {
  if (!customer) return <>{template}</>;
  const parts = template.split(/(\{\{\w+\}\})/g);
  return (
    <>
      {parts.map((part, i) =>
        /^\{\{\w+\}\}$/.test(part) ? (
          <mark key={i} className="rounded bg-accent-soft px-0.5 text-accent-ink">
            {fillTemplate(part, customer)}
          </mark>
        ) : (
          <React.Fragment key={i}>{part}</React.Fragment>
        )
      )}
    </>
  );
}

export default function ScriptsPage() {
  const { toast, confirm } = useFeedback();
  const campaigns = useLiveData<Campaign[]>("/api/campaigns", { intervalMs: 0 });
  const customers = useLiveData<Customer[]>("/api/customers", { intervalMs: 0 });

  const [campaignId, setCampaignId] = useState("");
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [customerId, setCustomerId] = useState("");
  const [saving, setSaving] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const list = campaigns.data ?? [];
  const campaign = list.find((c) => c.id === campaignId) ?? list[0];
  const saved = campaign?.systemPrompt ?? "";
  const text = campaign ? drafts[campaign.id] ?? saved : "";
  const dirty = Boolean(campaign) && text !== saved;

  // Prefer leads from this campaign for the preview.
  const leads = useMemo(() => {
    const all = customers.data ?? [];
    const own = all.filter((c) => c.campaignId === campaign?.id);
    return own.length ? own : all;
  }, [customers.data, campaign?.id]);
  const customer = leads.find((c) => c.id === customerId) ?? leads[0];

  function setText(value: string) {
    if (!campaign) return;
    setDrafts((d) => ({ ...d, [campaign.id]: value }));
  }

  async function switchCampaign(id: string) {
    if (dirty) {
      const ok = await confirm({
        title: "Leave without saving?",
        message: "Your edits to this script are kept until you reload the page, but they aren't saved yet.",
        confirmLabel: "Switch anyway",
      });
      if (!ok) return;
    }
    setCampaignId(id);
    setCustomerId("");
  }

  function insertTag(tag: string) {
    const el = textareaRef.current;
    if (!el) return setText(text + tag);
    const start = el.selectionStart;
    const end = el.selectionEnd;
    setText(text.slice(0, start) + tag + text.slice(end));
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + tag.length, start + tag.length);
    });
  }

  async function save() {
    if (!campaign) return;
    if (!text.trim()) {
      toast("The script can't be empty.", "bad");
      return;
    }
    setSaving(true);
    try {
      await sendJson(`/api/campaigns/${campaign.id}`, "PUT", { systemPrompt: text });
      campaigns.setData((l) => l?.map((c) => (c.id === campaign.id ? { ...c, systemPrompt: text } : c)) ?? l);
      setDrafts((d) => {
        const next = { ...d };
        delete next[campaign.id];
        return next;
      });
      toast("Script saved.");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not save the script.", "bad");
    } finally {
      setSaving(false);
    }
  }

  if (campaigns.loading) {
    return (
      <div>
        <PageHeader title="Call scripts" />
        <LoadingRows rows={6} />
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="Call scripts"
        description="What the caller says and how it behaves. Placeholders are filled in for each lead."
      />

      {campaigns.error && !campaigns.data && (
        <Alert tone="bad" title="Couldn't load campaigns" action={<Button size="sm" onClick={campaigns.reload}>Try again</Button>}>
          {campaigns.error}
        </Alert>
      )}

      {campaigns.data && list.length === 0 ? (
        <Card>
          <EmptyState
            icon={FileText}
            title="No scripts yet"
            description="Each campaign has its own script. Create a campaign to write one."
            action={
              <Link href="/campaigns" className="text-sm font-medium text-accent-ink hover:underline">
                Go to campaigns
              </Link>
            }
          />
        </Card>
      ) : campaign ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card
            title={
              <span className="flex items-center gap-2">
                Script {dirty && <Badge tone="warn">Unsaved</Badge>}
              </span>
            }
            action={
              <div className="flex gap-2">
                {dirty && (
                  <Button size="sm" variant="ghost" icon={<RotateCcw size={14} />} onClick={() => setText(saved)}>
                    Undo
                  </Button>
                )}
                <Button size="sm" variant="primary" icon={<Save size={14} />} loading={saving} disabled={!dirty} onClick={save}>
                  Save
                </Button>
              </div>
            }
          >
            <div className="space-y-4">
              <Field label="Campaign" htmlFor="s-campaign">
                <Select id="s-campaign" value={campaign.id} onChange={(e) => switchCampaign(e.target.value)}>
                  {list.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              </Field>

              <div>
                <p className="mb-1.5 text-[13px] font-medium text-ink">Insert a placeholder</p>
                <div className="flex flex-wrap gap-1.5">
                  {TAGS.map((t) => (
                    <button
                      key={t.value}
                      type="button"
                      onClick={() => insertTag(t.value)}
                      title={t.value}
                      className="h-7 rounded-md border border-line bg-surface-2 px-2 text-xs text-ink-2 transition-colors hover:border-accent hover:text-accent-ink"
                    >
                      + {t.label}
                    </button>
                  ))}
                </div>
              </div>

              <Field label="Instructions" htmlFor="s-text" aside={`${text.length} characters`}>
                <Textarea
                  ref={textareaRef}
                  id="s-text"
                  rows={14}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  onKeyDown={(e) => {
                    if ((e.metaKey || e.ctrlKey) && e.key === "s") {
                      e.preventDefault();
                      if (dirty) save();
                    }
                  }}
                  className="font-mono text-[13px]"
                />
              </Field>
            </div>
          </Card>

          <Card title="Preview" description="Updates as you type.">
            <div className="space-y-4">
              <Field label="Preview for lead" htmlFor="s-lead">
                <Select
                  id="s-lead"
                  value={customer?.id ?? ""}
                  onChange={(e) => setCustomerId(e.target.value)}
                  disabled={leads.length === 0}
                >
                  {leads.length === 0 && <option value="">No leads yet</option>}
                  {leads.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                      {c.city ? ` · ${c.city}` : ""}
                    </option>
                  ))}
                </Select>
              </Field>
              <div className="min-h-64 whitespace-pre-wrap rounded-lg border border-line bg-surface-2/60 p-4 font-mono text-[13px] leading-relaxed text-ink">
                {text ? <Preview template={text} customer={customer} /> : <span className="text-ink-3">The script is empty.</span>}
              </div>
              {!customer && <p className="text-xs text-ink-3">Import leads to see placeholders filled in.</p>}
            </div>
          </Card>
        </div>
      ) : null}
    </div>
  );
}
