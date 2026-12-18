"use client";

import React, { useRef, useState } from "react";
import { BookOpen, FileText, FileUp, Loader2, Plus, Search, Trash2 } from "lucide-react";
import {
  Alert,
  Badge,
  Button,
  Card,
  Drawer,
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
import { formatDateTime } from "@/lib/display";
import { sendJson, useLiveData } from "@/lib/use-live-data";

interface Campaign {
  id: string;
  name: string;
}

interface KnowledgeDocument {
  id: string;
  name: string;
  fileType: string;
  contentText: string;
  campaignId: string | null;
  createdAt: string;
  campaign: { name: string } | null;
}

const TYPES: Record<string, string> = {
  faq: "FAQ",
  brochure: "Brochure",
  pdf: "PDF",
  txt: "Text",
  md: "Markdown",
};

/* PDF text extraction: pdf.js is loaded on demand so it never slows page load. */
type PdfJs = {
  GlobalWorkerOptions: { workerSrc: string };
  getDocument: (src: { data: ArrayBuffer }) => {
    promise: Promise<{
      numPages: number;
      getPage: (n: number) => Promise<{ getTextContent: () => Promise<{ items: { str?: string }[] }> }>;
    }>;
  };
};

const PDFJS = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174";

function loadPdfJs(): Promise<PdfJs> {
  const w = window as unknown as { pdfjsLib?: PdfJs };
  if (w.pdfjsLib) return Promise.resolve(w.pdfjsLib);
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = `${PDFJS}/pdf.min.js`;
    script.onload = () => {
      const lib = w.pdfjsLib!;
      lib.GlobalWorkerOptions.workerSrc = `${PDFJS}/pdf.worker.min.js`;
      resolve(lib);
    };
    script.onerror = () => reject(new Error("Couldn't load the PDF reader."));
    document.head.appendChild(script);
  });
}

async function pdfToText(file: File): Promise<string> {
  const pdfjs = await loadPdfJs();
  const pdf = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
  const pages: string[] = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const content = await (await pdf.getPage(i)).getTextContent();
    pages.push(content.items.map((item) => item.str ?? "").join(" "));
  }
  return pages.join("\n").trim();
}

function wordCount(text: string) {
  return text.trim() ? text.trim().split(/\s+/).length : 0;
}

export default function KnowledgeBasePage() {
  const { toast, confirm } = useFeedback();
  const docs = useLiveData<KnowledgeDocument[]>("/api/knowledge-base", { intervalMs: 0 });
  const campaigns = useLiveData<Campaign[]>("/api/campaigns", { intervalMs: 0 });
  const [adding, setAdding] = useState(false);
  const [viewing, setViewing] = useState<KnowledgeDocument | null>(null);
  const [query, setQuery] = useState("");

  const list = docs.data ?? [];
  const q = query.trim().toLowerCase();
  const shown = q
    ? list.filter((d) => d.name.toLowerCase().includes(q) || d.contentText.toLowerCase().includes(q))
    : list;

  async function remove(doc: KnowledgeDocument) {
    const ok = await confirm({
      title: `Delete “${doc.name}”?`,
      message: "Calls will no longer use this document to answer questions.",
      confirmLabel: "Delete",
      danger: true,
    });
    if (!ok) return;
    try {
      await sendJson("/api/knowledge-base", "DELETE", { id: doc.id });
      docs.setData((l) => l?.filter((d) => d.id !== doc.id) ?? l);
      setViewing(null);
      toast("Document deleted.");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not delete the document.", "bad");
    }
  }

  return (
    <div>
      <PageHeader
        title="Knowledge base"
        description="FAQs, brochures and policies the caller can use to answer questions."
        actions={
          <Button variant="primary" icon={<Plus size={16} />} onClick={() => setAdding(true)}>
            Add document
          </Button>
        }
      />

      {list.length > 3 && (
        <div className="mb-4 sm:w-80">
          <Input
            leading={<Search size={15} />}
            type="search"
            placeholder="Search documents…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search documents"
          />
        </div>
      )}

      {docs.error && !docs.data && (
        <Alert tone="bad" title="Couldn't load documents" action={<Button size="sm" onClick={docs.reload}>Try again</Button>}>
          {docs.error}
        </Alert>
      )}

      {docs.loading ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-48 rounded-xl" />
          ))}
        </div>
      ) : docs.data && list.length === 0 ? (
        <Card>
          <EmptyState
            icon={BookOpen}
            title="No documents yet"
            description="Add your FAQ or brochure so the caller can answer questions accurately."
            action={
              <Button variant="primary" icon={<Plus size={16} />} onClick={() => setAdding(true)}>
                Add document
              </Button>
            }
          />
        </Card>
      ) : shown.length === 0 && q ? (
        <Card>
          <EmptyState compact title="No documents match" description={`Nothing found for “${query}”.`} />
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {shown.map((doc) => (
            <article key={doc.id} className="flex min-w-0 flex-col rounded-xl border border-line bg-surface shadow-card">
              <button
                type="button"
                onClick={() => setViewing(doc)}
                className="flex-1 rounded-t-xl p-4 text-left transition-colors hover:bg-surface-2/50 sm:p-5"
              >
                <div className="flex items-start gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent-ink">
                    <FileText size={17} />
                  </span>
                  <div className="min-w-0">
                    <h2 className="truncate text-[15px] font-semibold text-ink">{doc.name}</h2>
                    <p className="text-xs text-ink-3">
                      {TYPES[doc.fileType] ?? doc.fileType} · {wordCount(doc.contentText).toLocaleString("en-IN")} words
                    </p>
                  </div>
                </div>
                <p className="mt-3 line-clamp-4 text-[13px] leading-relaxed text-ink-2">{doc.contentText}</p>
              </button>
              <div className="flex items-center justify-between gap-2 border-t border-line px-4 py-2.5 sm:px-5">
                <Badge tone={doc.campaign ? "info" : "neutral"} dot={false}>
                  {doc.campaign?.name ?? "All campaigns"}
                </Badge>
                <IconButton label={`Delete ${doc.name}`} onClick={() => remove(doc)} className="hover:text-bad">
                  <Trash2 size={16} />
                </IconButton>
              </div>
            </article>
          ))}
        </div>
      )}

      <Drawer
        open={viewing !== null}
        onClose={() => setViewing(null)}
        title={viewing?.name}
        subtitle={
          viewing &&
          `${TYPES[viewing.fileType] ?? viewing.fileType} · ${viewing.campaign?.name ?? "All campaigns"} · added ${formatDateTime(viewing.createdAt)}`
        }
      >
        {viewing && (
          <div className="space-y-4">
            <div className="whitespace-pre-wrap text-sm leading-relaxed text-ink">{viewing.contentText}</div>
            <div className="border-t border-line pt-4">
              <Button variant="danger" size="sm" icon={<Trash2 size={14} />} onClick={() => remove(viewing)}>
                Delete document
              </Button>
            </div>
          </div>
        )}
      </Drawer>

      <AddDocument
        open={adding}
        campaigns={campaigns.data ?? []}
        onClose={() => setAdding(false)}
        onAdded={(doc) => {
          setAdding(false);
          toast(`“${doc.name}” added.`);
          docs.reload();
        }}
      />
    </div>
  );
}

function AddDocument({
  open,
  campaigns,
  onClose,
  onAdded,
}: {
  open: boolean;
  campaigns: Campaign[];
  onClose: () => void;
  onAdded: (doc: { name: string }) => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState("");
  const [fileType, setFileType] = useState("faq");
  const [contentText, setContentText] = useState("");
  const [campaignId, setCampaignId] = useState("");
  const [extracting, setExtracting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function reset() {
    setName("");
    setFileType("faq");
    setContentText("");
    setCampaignId("");
    setError(null);
    if (fileRef.current) fileRef.current.value = "";
  }

  async function readFile(file: File | undefined) {
    if (!file) return;
    setError(null);
    const ext = file.name.split(".").pop()?.toLowerCase();
    setName((current) => current || file.name.replace(/\.[^.]+$/, ""));
    setFileType(ext === "md" ? "md" : ext === "pdf" ? "pdf" : "txt");
    try {
      if (ext === "pdf") {
        setExtracting(true);
        setContentText("");
        const text = await pdfToText(file);
        if (!text) throw new Error("No text found. Scanned PDFs (images only) can't be read.");
        setContentText(text);
      } else {
        setContentText(await file.text());
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't read that file.");
    } finally {
      setExtracting(false);
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || !contentText.trim()) {
      setError("Add a name and some content.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await sendJson("/api/knowledge-base", "POST", {
        name: name.trim(),
        fileType,
        contentText,
        campaignId: campaignId || null,
      });
      const added = { name: name.trim() };
      reset();
      onAdded(added);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the document.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add document"
      description="Load a file or paste the text."
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" type="submit" form="add-doc" loading={saving} disabled={extracting}>
            Add document
          </Button>
        </>
      }
    >
      <form id="add-doc" onSubmit={submit} className="space-y-4">
        {error && <Alert tone="bad">{error}</Alert>}
        <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-dashed border-line-strong px-4 py-3 transition-colors hover:border-accent hover:bg-surface-2/60">
          <input
            ref={fileRef}
            type="file"
            accept=".txt,.md,.json,.pdf"
            className="sr-only"
            onChange={(e) => readFile(e.target.files?.[0])}
          />
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface-2 text-ink-2">
            {extracting ? <Loader2 size={16} className="animate-spin" /> : <FileUp size={16} />}
          </span>
          <span className="min-w-0 text-sm">
            <span className="block font-medium text-ink">{extracting ? "Reading PDF…" : "Load from a file"}</span>
            <span className="block text-xs text-ink-3">PDF, TXT, Markdown or JSON</span>
          </span>
        </label>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Name" htmlFor="d-name">
            <Input id="d-name" required value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Refund policy" />
          </Field>
          <Field label="Type" htmlFor="d-type">
            <Select id="d-type" value={fileType} onChange={(e) => setFileType(e.target.value)}>
              {Object.entries(TYPES).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <Field label="Used by" htmlFor="d-campaign">
          <Select id="d-campaign" value={campaignId} onChange={(e) => setCampaignId(e.target.value)}>
            <option value="">All campaigns</option>
            {campaigns.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Content" htmlFor="d-content" aside={`${wordCount(contentText).toLocaleString("en-IN")} words`}>
          <Textarea
            id="d-content"
            required
            rows={9}
            value={contentText}
            onChange={(e) => setContentText(e.target.value)}
            placeholder="Paste questions and answers, prices, timings, policies…"
          />
        </Field>
      </form>
    </Modal>
  );
}
