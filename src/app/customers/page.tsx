"use client";

import React, { Suspense, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import Papa from "papaparse";
import { Download, FileUp, Search, Upload, Users } from "lucide-react";
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  Input,
  LoadingRows,
  PageHeader,
  Select,
  cx,
  useFeedback,
} from "@/components/ui";
import { customerTone, humanize } from "@/lib/display";
import { sendJson, useLiveData } from "@/lib/use-live-data";

interface Campaign {
  id: string;
  name: string;
}

interface Customer {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  company: string | null;
  city: string | null;
  product: string | null;
  status: string;
  campaignId: string;
  campaign: { name: string };
}

interface ImportResult {
  stats: { totalRows: number; imported: number; failed: number };
  errors: { row: number; name: string; phone: string; reason: string }[];
}

const STATUSES = ["ALL", "PENDING", "IN_PROGRESS", "COMPLETED", "FAILED"] as const;

const TEMPLATE =
  "Name,Phone Number,Email,Company,City,Product Interested,Previous Interaction,Notes\n" +
  "Arjun Mehta,+919876543210,arjun@example.com,Mehta Tech,Mumbai,Python bootcamp,Signed up on website,Prefers evenings\n" +
  "Sneha Rao,9812345678,sneha@example.com,,Delhi,React training,,Wants the morning batch\n";

function downloadTemplate() {
  const url = URL.createObjectURL(new Blob([TEMPLATE], { type: "text/csv;charset=utf-8;" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "bolosetu-leads-template.csv";
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export default function LeadsPage() {
  return (
    <Suspense fallback={<LoadingRows rows={6} />}>
      <Leads />
    </Suspense>
  );
}

function Leads() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const campaignFilter = params.get("campaign") ?? "";

  const campaigns = useLiveData<Campaign[]>("/api/campaigns", { intervalMs: 0 });
  const customers = useLiveData<Customer[]>("/api/customers", { intervalMs: 30_000 });

  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<(typeof STATUSES)[number]>("ALL");

  function setCampaignFilter(id: string) {
    const next = new URLSearchParams(params.toString());
    if (id) next.set("campaign", id);
    else next.delete("campaign");
    router.replace(next.size ? `${pathname}?${next}` : pathname, { scroll: false });
  }

  const list = useMemo(() => customers.data ?? [], [customers.data]);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return list.filter((c) => {
      if (campaignFilter && c.campaignId !== campaignFilter) return false;
      if (status !== "ALL" && c.status !== status) return false;
      if (!q) return true;
      return [c.name, c.phone, c.email, c.company, c.city, c.product].some((v) => v?.toLowerCase().includes(q));
    });
  }, [list, query, status, campaignFilter]);

  const hasCampaigns = (campaigns.data?.length ?? 0) > 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Leads"
        description="Import leads from a spreadsheet and see who has been called."
        actions={
          <Button icon={<Download size={16} />} onClick={downloadTemplate}>
            CSV template
          </Button>
        }
      />

      {campaigns.data && !hasCampaigns ? (
        <Alert
          tone="info"
          title="Create a campaign first"
          action={
            <Link href="/campaigns" className="text-sm font-medium text-accent-ink hover:underline">
              Go to campaigns
            </Link>
          }
        >
          Leads are always imported into a campaign.
        </Alert>
      ) : (
        <ImportCard
          campaigns={campaigns.data ?? []}
          defaultCampaignId={campaignFilter}
          onImported={() => {
            customers.reload();
            campaigns.reload();
          }}
        />
      )}

      <Card
        flush
        title={
          <span>
            All leads <span className="tabular font-normal text-ink-3">({filtered.length})</span>
          </span>
        }
      >
        <div className="flex flex-col gap-2 border-b border-line p-3 sm:flex-row sm:items-center sm:px-5">
          <div className="sm:w-72">
            <Input
              leading={<Search size={15} />}
              type="search"
              placeholder="Search name, phone, city…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Search leads"
            />
          </div>
          <div className="grid grid-cols-2 gap-2 sm:flex">
            <Select
              aria-label="Campaign"
              value={campaignFilter}
              onChange={(e) => setCampaignFilter(e.target.value)}
              className="sm:w-52"
            >
              <option value="">All campaigns</option>
              {(campaigns.data ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
            <Select
              aria-label="Status"
              value={status}
              onChange={(e) => setStatus(e.target.value as (typeof STATUSES)[number])}
              className="sm:w-40"
            >
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s === "ALL" ? "Any status" : humanize(s)}
                </option>
              ))}
            </Select>
          </div>
        </div>

        {customers.loading ? (
          <div className="p-4 sm:p-5">
            <LoadingRows rows={5} />
          </div>
        ) : customers.error && !customers.data ? (
          <div className="p-4 sm:p-5">
            <Alert tone="bad" title="Couldn't load leads" action={<Button size="sm" onClick={customers.reload}>Try again</Button>}>
              {customers.error}
            </Alert>
          </div>
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={Users}
            title={list.length === 0 ? "No leads yet" : "No leads match"}
            description={list.length === 0 ? "Import a CSV above to add your first leads." : "Try a different search or filter."}
          />
        ) : (
          <>
            {/* Phones: stacked list */}
            <ul className="divide-y divide-line md:hidden">
              {filtered.map((c) => (
                <li key={c.id} className="px-4 py-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-ink">{c.name}</p>
                      <a href={`tel:${c.phone}`} className="tabular text-[13px] text-ink-2">
                        {c.phone}
                      </a>
                    </div>
                    <Badge tone={customerTone(c.status)}>{humanize(c.status)}</Badge>
                  </div>
                  <p className="mt-1 truncate text-xs text-ink-3">
                    {[c.campaign.name, c.product, c.city].filter(Boolean).join(" · ")}
                  </p>
                </li>
              ))}
            </ul>

            {/* Tablets and up: table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-line text-xs text-ink-3">
                    <th className="px-5 py-2.5 font-medium">Name</th>
                    <th className="px-3 py-2.5 font-medium">Phone</th>
                    <th className="px-3 py-2.5 font-medium">Campaign</th>
                    <th className="px-3 py-2.5 font-medium">Interested in</th>
                    <th className="hidden px-3 py-2.5 font-medium lg:table-cell">City</th>
                    <th className="px-5 py-2.5 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {filtered.map((c) => (
                    <tr key={c.id} className="hover:bg-surface-2/60">
                      <td className="max-w-[220px] px-5 py-3">
                        <p className="truncate font-medium text-ink">{c.name}</p>
                        {(c.email || c.company) && (
                          <p className="truncate text-xs text-ink-3">{[c.company, c.email].filter(Boolean).join(" · ")}</p>
                        )}
                      </td>
                      <td className="tabular whitespace-nowrap px-3 py-3 text-ink-2">{c.phone}</td>
                      <td className="max-w-[180px] truncate px-3 py-3 text-ink-2">{c.campaign.name}</td>
                      <td className="max-w-[180px] truncate px-3 py-3 text-ink-2">{c.product || "—"}</td>
                      <td className="hidden px-3 py-3 text-ink-2 lg:table-cell">{c.city || "—"}</td>
                      <td className="px-5 py-3">
                        <Badge tone={customerTone(c.status)}>{humanize(c.status)}</Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </Card>
    </div>
  );
}

function ImportCard({
  campaigns,
  defaultCampaignId,
  onImported,
}: {
  campaigns: Campaign[];
  defaultCampaignId: string;
  onImported: () => void;
}) {
  const { toast } = useFeedback();
  const inputRef = useRef<HTMLInputElement>(null);
  const [chosen, setChosen] = useState("");
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [fileName, setFileName] = useState("");
  const [result, setResult] = useState<ImportResult | null>(null);

  // Use the campaign picked here, else the one in the URL, else the newest.
  const campaignId =
    (chosen && campaigns.some((c) => c.id === chosen) && chosen) ||
    (defaultCampaignId && campaigns.some((c) => c.id === defaultCampaignId) && defaultCampaignId) ||
    campaigns[0]?.id ||
    "";

  function handleFile(file: File | undefined) {
    if (!file) return;
    if (!campaignId) {
      toast("Pick a campaign first.", "bad");
      return;
    }
    if (!/\.csv$/i.test(file.name) && file.type !== "text/csv") {
      toast("That isn't a CSV file. Save the sheet as .csv and try again.", "bad");
      return;
    }
    setFileName(file.name);
    setResult(null);
    setUploading(true);

    Papa.parse<Record<string, string>>(file, {
      header: true,
      skipEmptyLines: true,
      complete: async (parsed) => {
        try {
          if (parsed.data.length === 0) throw new Error("The file has no rows.");
          const data = await sendJson<ImportResult>("/api/customers", "POST", { campaignId, customers: parsed.data });
          setResult(data);
          toast(
            data.stats.imported > 0
              ? `Imported ${data.stats.imported} lead${data.stats.imported === 1 ? "" : "s"}.`
              : "No new leads were imported.",
            data.stats.imported > 0 ? "good" : "info"
          );
          onImported();
        } catch (err) {
          toast(err instanceof Error ? err.message : "Upload failed.", "bad");
        } finally {
          setUploading(false);
          // Let the same file be chosen again after fixing it.
          if (inputRef.current) inputRef.current.value = "";
        }
      },
      error: (err) => {
        setUploading(false);
        toast(`Couldn't read the file: ${err.message}`, "bad");
      },
    });
  }

  return (
    <Card title="Import leads" description="Phone numbers are cleaned up, and duplicates are skipped.">
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <div className="space-y-4">
          <Field label="Add to campaign" htmlFor="import-campaign">
            <Select id="import-campaign" value={campaignId} onChange={(e) => setChosen(e.target.value)} disabled={campaigns.length === 0}>
              {campaigns.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </Field>
          <ul className="space-y-1.5 text-[13px] text-ink-2">
            <li>• Columns must match the CSV template.</li>
            <li>• Numbers need 9–15 digits; spaces and brackets are removed.</li>
            <li>• A number already in the campaign is skipped.</li>
            <li>• New leads wait in the queue until the campaign runs.</li>
          </ul>
        </div>

        <label
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            handleFile(e.dataTransfer.files?.[0]);
          }}
          className={cx(
            "flex min-h-40 cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-4 py-8 text-center transition-colors",
            dragging ? "border-accent bg-accent-soft" : "border-line-strong hover:border-accent hover:bg-surface-2/60",
            (uploading || campaigns.length === 0) && "pointer-events-none opacity-60"
          )}
        >
          <input
            ref={inputRef}
            type="file"
            accept=".csv,text/csv"
            className="sr-only"
            disabled={uploading || campaigns.length === 0}
            onChange={(e) => handleFile(e.target.files?.[0])}
          />
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-surface-2 text-ink-2">
            {uploading ? <Upload size={18} className="animate-pulse" /> : <FileUp size={18} />}
          </span>
          <span className="text-sm font-medium text-ink">
            {uploading ? `Importing ${fileName}…` : (
              <>
                <span className="text-accent-ink">Choose a CSV file</span>
                <span className="hidden sm:inline"> or drop it here</span>
              </>
            )}
          </span>
          <span className="text-xs text-ink-3">Up to 10 MB</span>
        </label>
      </div>

      {result && (
        <div className="mt-5 space-y-3 border-t border-line pt-4">
          <p className="text-sm text-ink">
            <span className="font-medium">{fileName}</span>:{" "}
            <span className="text-good">{result.stats.imported} imported</span>
            {result.stats.failed > 0 && (
              <>
                , <span className="text-bad">{result.stats.failed} skipped</span>
              </>
            )}{" "}
            <span className="text-ink-3">of {result.stats.totalRows} rows</span>
          </p>
          {result.errors.length > 0 && (
            <div className="max-h-60 overflow-y-auto rounded-lg border border-line">
              <table className="w-full text-left text-[13px]">
                <thead className="sticky top-0 bg-surface-2 text-xs text-ink-3">
                  <tr>
                    <th className="px-3 py-2 font-medium">Row</th>
                    <th className="px-3 py-2 font-medium">Lead</th>
                    <th className="px-3 py-2 font-medium">Why it was skipped</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {result.errors.map((err) => (
                    <tr key={err.row}>
                      <td className="tabular px-3 py-2 text-ink-3">{err.row + 1}</td>
                      <td className="px-3 py-2 text-ink">
                        {err.name || "Unnamed"}
                        <span className="tabular block text-xs text-ink-3">{err.phone || "No phone"}</span>
                      </td>
                      <td className="px-3 py-2 text-bad">{err.reason}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
