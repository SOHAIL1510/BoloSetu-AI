"use client";

import React, { useEffect, useState } from "react";
import { Save } from "lucide-react";
import { Alert, Badge, Button, Card, Field, Input, LoadingRows, PageHeader, PasswordInput, Select, cx, useFeedback } from "@/components/ui";
import { LANGUAGES, VOICES, languageLabel } from "@/lib/display";
import { sendJson, useLiveData } from "@/lib/use-live-data";

interface SettingsForm {
  sarvamApiKey: string;
  geminiApiKey: string;
  openaiApiKey: string;
  geminiModel: string;
  twilioAccountSid: string;
  twilioAuthToken: string;
  twilioPhoneNumber: string;
  publicWebhookUrl: string;
  plivoAuthId: string;
  plivoAuthToken: string;
  plivoPhoneNumber: string;
  defaultVoiceId: string;
  defaultLanguage: string;
}

interface SettingsResponse extends SettingsForm {
  isSarvamConfigured: boolean;
  isGeminiConfigured: boolean;
  isTwilioConfigured: boolean;
  isPlivoConfigured: boolean;
}

type Target = "gemini" | "sarvam" | "twilio" | "plivo";

const EMPTY: SettingsForm = {
  sarvamApiKey: "",
  geminiApiKey: "",
  openaiApiKey: "",
  geminiModel: "gemini-3.1-flash-lite",
  twilioAccountSid: "",
  twilioAuthToken: "",
  twilioPhoneNumber: "",
  publicWebhookUrl: "",
  plivoAuthId: "",
  plivoAuthToken: "",
  plivoPhoneNumber: "",
  defaultVoiceId: "meera",
  defaultLanguage: "en-IN",
};

function toForm(data: SettingsResponse): SettingsForm {
  const form = { ...EMPTY };
  for (const key of Object.keys(EMPTY) as (keyof SettingsForm)[]) {
    form[key] = data[key] || EMPTY[key];
  }
  return form;
}

const TEST_KEYS: Record<Target, (keyof SettingsForm)[]> = {
  gemini: ["geminiApiKey", "geminiModel"],
  sarvam: ["sarvamApiKey"],
  twilio: ["twilioAccountSid", "twilioAuthToken", "twilioPhoneNumber"],
  plivo: ["plivoAuthId", "plivoAuthToken", "plivoPhoneNumber"],
};

export default function SettingsPage() {
  const { toast } = useFeedback();
  const { data, loading, error, reload } = useLiveData<SettingsResponse>("/api/settings", { intervalMs: 0 });
  const [form, setForm] = useState<SettingsForm | null>(null);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState<Target | null>(null);
  const [results, setResults] = useState<Partial<Record<Target, { ok: boolean; message: string }>>>({});

  // Fill the form once the saved settings arrive.
  const saved = data ? toForm(data) : null;
  const values = form ?? saved;
  const dirty = Boolean(form && saved && JSON.stringify(form) !== JSON.stringify(saved));

  // Warn before closing the tab with unsaved changes.
  useEffect(() => {
    if (!dirty) return;
    const handler = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);

  function set<K extends keyof SettingsForm>(key: K, value: SettingsForm[K]) {
    setForm((f) => ({ ...(f ?? saved ?? EMPTY), [key]: value }));
  }

  async function test(target: Target) {
    if (!values) return;
    setTesting(target);
    try {
      const keys = Object.fromEntries(TEST_KEYS[target].map((k) => [k, values[k]]));
      const res = await sendJson<{ success: boolean; message?: string }>("/api/settings/test", "POST", { target, keys });
      setResults((r) => ({ ...r, [target]: { ok: res.success, message: res.message || (res.success ? "Connected." : "Connection failed.") } }));
    } catch (err) {
      setResults((r) => ({ ...r, [target]: { ok: false, message: err instanceof Error ? err.message : "Test failed." } }));
    } finally {
      setTesting(null);
    }
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!values) return;
    if (values.publicWebhookUrl && !/^https:\/\//.test(values.publicWebhookUrl)) {
      toast("The public URL must start with https://", "bad");
      return;
    }
    setSaving(true);
    try {
      await sendJson("/api/settings", "POST", values);
      toast("Settings saved.");
      setForm(null);
      reload();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not save settings.", "bad");
    } finally {
      setSaving(false);
    }
  }

  if (loading || (!values && !error)) {
    return (
      <div className="mx-auto max-w-3xl">
        <PageHeader title="Settings" />
        <LoadingRows rows={6} />
      </div>
    );
  }

  if (!values) {
    return (
      <div className="mx-auto max-w-3xl">
        <PageHeader title="Settings" />
        <Alert tone="bad" title="Couldn't load settings" action={<Button size="sm" onClick={reload}>Try again</Button>}>
          {error}
        </Alert>
      </div>
    );
  }

  const status = (configured: boolean | undefined, target?: Target) => {
    const result = target ? results[target] : undefined;
    if (result) return <Badge tone={result.ok ? "good" : "bad"}>{result.ok ? "Connected" : "Failed"}</Badge>;
    return <Badge tone={configured ? "good" : "neutral"}>{configured ? "Set up" : "Not set up"}</Badge>;
  };

  const testButton = (target: Target, label: string) => (
    <Button size="sm" onClick={() => test(target)} loading={testing === target} disabled={testing !== null && testing !== target}>
      {label}
    </Button>
  );

  const resultLine = (target: Target) => {
    const r = results[target];
    if (!r) return null;
    return (
      <Alert tone={r.ok ? "good" : "bad"} className="mb-4">
        {r.message}
      </Alert>
    );
  };

  return (
    <form onSubmit={save} className="mx-auto max-w-3xl pb-24">
      <PageHeader title="Settings" description="Keys, phone numbers and defaults for your workspace. Saved keys are never shown in full." />

      <div className="space-y-4">
        <Card
          title={<span className="flex items-center gap-2">Language & voice {status(data?.isSarvamConfigured, "sarvam")}</span>}
          description="Sarvam turns speech into text and text into natural Indian voices."
          action={testButton("sarvam", "Test")}
        >
          {resultLine("sarvam")}
          <Field label="Sarvam API key" htmlFor="sarvam">
            <PasswordInput id="sarvam" mono autoComplete="off" value={values.sarvamApiKey} onChange={(e) => set("sarvamApiKey", e.target.value)} placeholder="Paste your Sarvam key" />
          </Field>
        </Card>

        <Card
          title={<span className="flex items-center gap-2">Conversation model {status(data?.isGeminiConfigured, "gemini")}</span>}
          description="Gemini decides what to say next and writes the call summary."
          action={testButton("gemini", "Test")}
        >
          {resultLine("gemini")}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Gemini API key" htmlFor="gemini">
              <PasswordInput id="gemini" mono autoComplete="off" value={values.geminiApiKey} onChange={(e) => set("geminiApiKey", e.target.value)} placeholder="Paste your Gemini key" />
            </Field>
            <Field label="Model" htmlFor="model">
              <Input id="model" className="font-mono text-[13px]" value={values.geminiModel} onChange={(e) => set("geminiModel", e.target.value)} />
            </Field>
          </div>
        </Card>

        <Card
          title={<span className="flex items-center gap-2">Twilio {status(data?.isTwilioConfigured, "twilio")}</span>}
          description="Use Twilio to place real phone calls."
          action={testButton("twilio", "Test")}
        >
          {resultLine("twilio")}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Account SID" htmlFor="tw-sid">
              <PasswordInput id="tw-sid" mono autoComplete="off" value={values.twilioAccountSid} onChange={(e) => set("twilioAccountSid", e.target.value)} placeholder="AC…" />
            </Field>
            <Field label="Auth token" htmlFor="tw-token">
              <PasswordInput id="tw-token" mono autoComplete="off" value={values.twilioAuthToken} onChange={(e) => set("twilioAuthToken", e.target.value)} />
            </Field>
            <Field label="Phone number" htmlFor="tw-phone">
              <Input id="tw-phone" type="tel" className="tabular" value={values.twilioPhoneNumber} onChange={(e) => set("twilioPhoneNumber", e.target.value)} placeholder="+1…" />
            </Field>
            <Field label="Public URL of this app" htmlFor="tw-url" hint="Twilio sends call events here, e.g. https://calls.yourdomain.com">
              <Input id="tw-url" type="url" inputMode="url" value={values.publicWebhookUrl} onChange={(e) => set("publicWebhookUrl", e.target.value)} placeholder="https://" />
            </Field>
          </div>
        </Card>

        <Card
          title={<span className="flex items-center gap-2">Plivo {status(data?.isPlivoConfigured, "plivo")}</span>}
          description="Or use Plivo for calls to Indian numbers."
          action={testButton("plivo", "Test")}
        >
          {resultLine("plivo")}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Auth ID" htmlFor="pl-id">
              <PasswordInput id="pl-id" mono autoComplete="off" value={values.plivoAuthId} onChange={(e) => set("plivoAuthId", e.target.value)} />
            </Field>
            <Field label="Auth token" htmlFor="pl-token">
              <PasswordInput id="pl-token" mono autoComplete="off" value={values.plivoAuthToken} onChange={(e) => set("plivoAuthToken", e.target.value)} />
            </Field>
            <Field label="Phone number" htmlFor="pl-phone">
              <Input id="pl-phone" type="tel" className="tabular" value={values.plivoPhoneNumber} onChange={(e) => set("plivoPhoneNumber", e.target.value)} placeholder="+91…" />
            </Field>
          </div>
        </Card>

        <Card title="Defaults for new campaigns">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Language" htmlFor="def-lang">
              <Select id="def-lang" value={values.defaultLanguage} onChange={(e) => set("defaultLanguage", e.target.value)}>
                {LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {languageLabel(l.code)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Voice" htmlFor="def-voice">
              <Select id="def-voice" value={values.defaultVoiceId} onChange={(e) => set("defaultVoiceId", e.target.value)}>
                {VOICES.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name} — {v.detail}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
        </Card>
      </div>

      {/* Save bar: sticks to the bottom so it's always reachable. */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 backdrop-blur lg:left-60">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <p className={cx("text-[13px]", dirty ? "text-warn" : "text-ink-3")}>{dirty ? "You have unsaved changes" : "All changes saved"}</p>
          <div className="flex gap-2">
            {dirty && (
              <Button variant="ghost" onClick={() => setForm(null)}>
                Discard
              </Button>
            )}
            <Button type="submit" variant="primary" icon={<Save size={16} />} loading={saving} disabled={!dirty}>
              Save
            </Button>
          </div>
        </div>
      </div>
    </form>
  );
}
