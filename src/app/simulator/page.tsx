"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Mic, MicOff, Monitor, PhoneCall, PhoneOff, Search, Send, Smartphone, Users } from "lucide-react";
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
import {
  formatDateTime,
  formatDuration,
  humanize,
  initials,
  languageLabel,
  leadTone,
  sentimentTone,
  voiceLabel,
} from "@/lib/display";
import { sendJson, useLiveData } from "@/lib/use-live-data";

interface Campaign {
  id: string;
  name: string;
  language: string;
  voiceId: string;
  status: string;
}

interface Customer {
  id: string;
  name: string;
  phone: string;
  company: string | null;
  city: string | null;
  product: string | null;
  status: string;
}

interface Message {
  role: "ai" | "customer";
  text: string;
  timestamp: string;
}

interface Outcome {
  summary: string;
  leadStatus: string;
  sentimentScore: number;
  appointmentBooked: boolean;
  appointmentDateTime: string | null;
  customerName: string;
  duration: number;
  callLogId: string | null;
}

interface SettingsStatus {
  isGeminiConfigured: boolean;
  isSarvamConfigured: boolean;
}

type Phase = "idle" | "ringing" | "connected" | "ending";
type Mode = "browser" | "phone";

/* Minimal typing for the browser speech recogniser (not in lib.dom for all browsers). */
interface Recognizer {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error?: string }) => void) | null;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
}

function getRecognizerClass(): (new () => Recognizer) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: new () => Recognizer; webkitSpeechRecognition?: new () => Recognizer };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

function parseMessages(json: unknown): Message[] {
  try {
    const parsed = typeof json === "string" ? JSON.parse(json) : json;
    return Array.isArray(parsed) ? parsed.filter((m) => m && typeof m.text === "string") : [];
  } catch {
    return [];
  }
}

const sentimentText: Record<string, string> = { good: "text-good", neutral: "text-ink-2", bad: "text-bad" };

function newCallId() {
  return `sim-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
}

export default function SimulatorPage() {
  const { toast } = useFeedback();

  /* ------------------------------------------------------------ data */
  const campaigns = useLiveData<Campaign[]>("/api/campaigns", { intervalMs: 0 });
  const settings = useLiveData<SettingsStatus>("/api/settings", { intervalMs: 0 });
  const [chosenCampaignId, setChosenCampaignId] = useState("");
  const campaign = campaigns.data?.find((c) => c.id === chosenCampaignId) ?? campaigns.data?.[0];
  const leads = useLiveData<Customer[]>(campaign ? `/api/customers?campaignId=${campaign.id}` : null, { intervalMs: 0 });
  const pending = useMemo(() => (leads.data ?? []).filter((c) => c.status === "PENDING"), [leads.data]);
  const [query, setQuery] = useState("");
  const shownLeads = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return pending;
    return pending.filter((c) => [c.name, c.phone, c.city, c.product].some((v) => v?.toLowerCase().includes(q)));
  }, [pending, query]);

  /* ------------------------------------------------------- call state */
  const [mode, setMode] = useState<Mode>("browser");
  const [phase, setPhase] = useState<Phase>("idle");
  const [activeCall, setActiveCall] = useState<{ customer: Customer; campaign: Campaign; mode: Mode } | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [duration, setDuration] = useState(0);
  const [speaking, setSpeaking] = useState(false);
  const [listening, setListening] = useState(false);
  const [thinking, setThinking] = useState(false);
  const [micOn, setMicOn] = useState(true);
  const [textInput, setTextInput] = useState("");
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [speechSupported] = useState(() => getRecognizerClass() !== null);

  /*
   * Speech and audio callbacks fire long after the render that created them,
   * so everything they read lives in refs. This is what keeps spoken replies
   * from being dropped (the old page read a stale, empty customer here).
   */
  const callRef = useRef<{ customer: Customer; campaign: Campaign; callId: string; mode: Mode } | null>(null);
  const phaseRef = useRef<Phase>("idle");
  const messagesRef = useRef<Message[]>([]);
  const durationRef = useRef(0);
  const micOnRef = useRef(true);
  const speakingRef = useRef(false);
  const recognizerRef = useRef<Recognizer | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const sourceRef = useRef<AudioBufferSourceNode | null>(null);
  const ringTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const sendRef = useRef<(text: string) => void>(() => {});
  const transcriptEndRef = useRef<HTMLDivElement>(null);

  function goTo(next: Phase) {
    phaseRef.current = next;
    setPhase(next);
  }

  function updateMessages(next: Message[]) {
    messagesRef.current = next;
    setMessages(next);
  }

  function setSpeakingBoth(value: boolean) {
    speakingRef.current = value;
    setSpeaking(value);
  }

  // Call timer
  useEffect(() => {
    if (phase !== "connected") return;
    const t = setInterval(() => {
      durationRef.current += 1;
      setDuration(durationRef.current);
    }, 1000);
    return () => clearInterval(t);
  }, [phase]);

  // Keep the newest line in view.
  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [messages.length, thinking]);

  // Stop everything if the user leaves the page mid-call.
  useEffect(() => {
    const recognizer = recognizerRef;
    const ring = ringTimerRef;
    const poll = pollRef;
    const source = sourceRef;
    return () => {
      phaseRef.current = "idle";
      try {
        source.current?.stop();
      } catch {
        /* already stopped */
      }
      window.speechSynthesis?.cancel();
      recognizer.current?.abort();
      if (ring.current) clearTimeout(ring.current);
      if (poll.current) clearInterval(poll.current);
    };
  }, []);

  /* ----------------------------------------------------------- audio */

  function stopAudio() {
    try {
      sourceRef.current?.stop();
    } catch {
      /* already stopped */
    }
    sourceRef.current = null;
    if (typeof window !== "undefined") window.speechSynthesis?.cancel();
  }

  function afterSpeaking() {
    setSpeakingBoth(false);
    if (phaseRef.current === "connected" && micOnRef.current && callRef.current?.mode === "browser") listen();
  }

  function speakWithBrowser(text: string, lang: string) {
    if (!window.speechSynthesis) return afterSpeaking();
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = lang;
    const voice = window.speechSynthesis.getVoices().find((v) => v.lang.startsWith(lang.slice(0, 2)));
    if (voice) utterance.voice = voice;
    utterance.onend = afterSpeaking;
    utterance.onerror = afterSpeaking;
    window.speechSynthesis.speak(utterance);
  }

  async function speak(text: string) {
    const call = callRef.current;
    if (!call) return;
    setSpeakingBoth(true);
    try {
      const res = await fetch("/api/sarvam", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, languageCode: call.campaign.language, speaker: call.campaign.voiceId }),
      });
      const data = res.ok ? await res.json() : null;
      const base64: string | undefined = data?.audios?.[0];
      if (!base64) throw new Error("no audio");
      if (phaseRef.current !== "connected") return setSpeakingBoth(false);

      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      audioCtxRef.current ??= new AudioCtx();
      const ctx = audioCtxRef.current;
      if (ctx.state === "suspended") await ctx.resume();
      const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
      const buffer = await ctx.decodeAudioData(bytes.buffer);
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(ctx.destination);
      source.onended = () => {
        if (sourceRef.current === source) sourceRef.current = null;
        afterSpeaking();
      };
      sourceRef.current = source;
      source.start(0);
    } catch {
      if (phaseRef.current !== "connected") return setSpeakingBoth(false);
      speakWithBrowser(text, call.campaign.language);
    }
  }

  /* ----------------------------------------------------- recognition */

  function listen() {
    const call = callRef.current;
    const Rec = getRecognizerClass();
    if (!call || !Rec || speakingRef.current || phaseRef.current !== "connected") return;

    if (!recognizerRef.current) {
      const rec = new Rec();
      rec.continuous = false;
      rec.interimResults = false;
      rec.onstart = () => setListening(true);
      rec.onend = () => setListening(false);
      rec.onerror = (e) => {
        setListening(false);
        if (e.error === "not-allowed" || e.error === "service-not-allowed") {
          micOnRef.current = false;
          setMicOn(false);
          toast("Microphone is blocked. Allow it in the address bar, or type your replies.", "bad");
        } else if (e.error === "network") {
          toast("Voice input is unavailable right now. You can type your replies.", "bad");
        }
      };
      rec.onresult = (e) => {
        const transcript = e.results?.[0]?.[0]?.transcript;
        if (transcript) sendRef.current(transcript);
      };
      recognizerRef.current = rec;
    }
    recognizerRef.current.lang = call.campaign.language || "en-IN";
    try {
      recognizerRef.current.start();
    } catch {
      /* already listening */
    }
  }

  function toggleMic() {
    const next = !micOnRef.current;
    micOnRef.current = next;
    setMicOn(next);
    if (next) listen();
    else recognizerRef.current?.stop();
  }

  /* ------------------------------------------------------ the call */

  async function startCall(customer: Customer) {
    if (!campaign) return;
    const callId = newCallId();
    callRef.current = { customer, campaign, callId, mode };
    recognizerRef.current?.abort();
    recognizerRef.current = null;
    setActiveCall({ customer, campaign, mode });
    updateMessages([]);
    durationRef.current = 0;
    setDuration(0);
    setOutcome(null);
    setTextInput("");
    goTo("ringing");

    if (mode === "phone") {
      try {
        const data = await sendJson<{ callLogId: string }>("/api/twilio/call", "POST", {
          customerId: customer.id,
          campaignId: campaign.id,
        });
        goTo("connected");
        watchPhoneCall(data.callLogId);
      } catch (err) {
        toast(err instanceof Error ? err.message : "The call could not be placed.", "bad");
        resetCall();
      }
      return;
    }

    // Unlock audio playback while we still have the click gesture.
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      audioCtxRef.current ??= new AudioCtx();
      void audioCtxRef.current.resume();
    } catch {
      /* no Web Audio: browser speech is used instead */
    }

    ringTimerRef.current = setTimeout(async () => {
      if (phaseRef.current !== "ringing") return;
      goTo("connected");
      setThinking(true);
      try {
        const data = await sendJson<{ response: string }>("/api/simulate-call", "POST", {
          customerId: customer.id,
          campaignId: campaign.id,
          callLogId: callId,
          messages: [],
          isFirstTurn: true,
        });
        if ((phaseRef.current as Phase) !== "connected") return;
        updateMessages([{ role: "ai", text: data.response, timestamp: new Date().toISOString() }]);
        speak(data.response);
      } catch (err) {
        toast(err instanceof Error ? err.message : "Couldn't start the conversation.", "bad");
      } finally {
        setThinking(false);
      }
    }, 1500);
  }

  async function sendCustomerMessage(raw: string) {
    const call = callRef.current;
    const text = raw.trim();
    if (!text || !call || call.mode !== "browser" || phaseRef.current !== "connected") return;

    stopAudio();
    setSpeakingBoth(false);
    const next = [...messagesRef.current, { role: "customer" as const, text, timestamp: new Date().toISOString() }];
    updateMessages(next);
    setTextInput("");
    setThinking(true);
    try {
      const data = await sendJson<{ response: string }>("/api/simulate-call", "POST", {
        customerId: call.customer.id,
        campaignId: call.campaign.id,
        callLogId: call.callId,
        messages: next,
        isFirstTurn: false,
      });
      if (phaseRef.current !== "connected" || callRef.current !== call) return;
      updateMessages([...messagesRef.current, { role: "ai", text: data.response, timestamp: new Date().toISOString() }]);
      speak(data.response);
    } catch (err) {
      toast(err instanceof Error ? err.message : "No reply. Try again.", "bad");
    } finally {
      setThinking(false);
    }
  }
  // Always point the recogniser at the latest version of the handler.
  useEffect(() => {
    sendRef.current = sendCustomerMessage;
  });

  async function hangUp() {
    const call = callRef.current;
    if (!call || call.mode !== "browser") return;
    if (phaseRef.current === "ringing") {
      if (ringTimerRef.current) clearTimeout(ringTimerRef.current);
      resetCall();
      return;
    }
    if (phaseRef.current !== "connected") return;

    goTo("ending");
    recognizerRef.current?.abort();
    stopAudio();
    setSpeakingBoth(false);
    const transcript = messagesRef.current;
    const seconds = durationRef.current;

    let audit = {
      summary: "Call ended before it could be analysed.",
      leadStatus: "NOT_INTERESTED",
      sentimentScore: 50,
      appointmentBooked: false,
      appointmentDateTime: null as string | null,
    };
    try {
      audit = await sendJson("/api/simulate-call", "POST", {
        customerId: call.customer.id,
        campaignId: call.campaign.id,
        callLogId: call.callId,
        messages: transcript,
        isHangUp: true,
      });
    } catch {
      toast("The call couldn't be analysed, so it was saved without a summary.", "info");
    }

    let callLogId: string | null = null;
    try {
      const log = await sendJson<{ id: string }>("/api/calls", "POST", {
        callSid: call.callId,
        customerId: call.customer.id,
        campaignId: call.campaign.id,
        duration: seconds,
        transcriptJSON: transcript,
        summary: audit.summary,
        leadStatus: audit.leadStatus,
        sentimentScore: audit.sentimentScore,
        telephonyProvider: "simulator",
      });
      callLogId = log.id;
      if (audit.appointmentBooked && audit.appointmentDateTime) {
        await sendJson("/api/appointments", "POST", {
          customerId: call.customer.id,
          callLogId,
          dateTime: audit.appointmentDateTime,
        });
      }
    } catch (err) {
      console.error("Saving the call failed", err);
      toast(
        callLogId
          ? "The call was saved, but the visit couldn't be added to appointments."
          : "The call couldn't be saved. Please try again.",
        "bad"
      );
    }

    setOutcome({ ...audit, customerName: call.customer.name, duration: seconds, callLogId });
    resetCall();
    leads.reload();
  }

  function watchPhoneCall(callLogId: string) {
    if (pollRef.current) clearInterval(pollRef.current);
    pollRef.current = setInterval(async () => {
      try {
        const res = await fetch(`/api/calls?callLogId=${callLogId}`);
        if (!res.ok) return;
        const log = await res.json();
        if (!log) return;
        updateMessages(parseMessages(log.transcriptJSON));
        if (log.duration) {
          durationRef.current = log.duration;
          setDuration(log.duration);
        }
        if (log.leadStatus && log.leadStatus !== "PENDING") {
          if (pollRef.current) clearInterval(pollRef.current);
          pollRef.current = null;
          setOutcome({
            summary: log.summary || "Call finished.",
            leadStatus: log.leadStatus,
            sentimentScore: log.sentimentScore,
            appointmentBooked: log.leadStatus === "APPOINTMENT_BOOKED",
            appointmentDateTime: null,
            customerName: callRef.current?.customer.name ?? "",
            duration: log.duration,
            callLogId,
          });
          resetCall();
          leads.reload();
        }
      } catch {
        /* keep polling */
      }
    }, 2000);
  }

  function stopWatching() {
    if (pollRef.current) clearInterval(pollRef.current);
    pollRef.current = null;
    toast("Stopped following the call. It keeps going; the result will appear in Call logs.", "info");
    resetCall();
  }

  function resetCall() {
    goTo("idle");
    setActiveCall(null);
    setListening(false);
    setThinking(false);
    setSpeakingBoth(false);
    callRef.current = null;
  }

  /* ----------------------------------------------------------- render */


  return (
    <div>
      <PageHeader
        title="Call simulator"
        description="Have a test conversation in your browser, or place a real call to a lead."
      />

      {settings.data && !settings.data.isGeminiConfigured && (
        <Alert tone="bad" className="mb-4" title="Add a Gemini key to make test calls">
          The caller needs Gemini to understand replies and decide what to say. Add your key in{" "}
          <Link href="/settings" className="font-medium text-accent-ink underline">
            Settings
          </Link>
          .
        </Alert>
      )}
      {settings.data && settings.data.isGeminiConfigured && !settings.data.isSarvamConfigured && (
        <Alert tone="warn" className="mb-4" title="Using your browser's voice">
          Add a Sarvam key in{" "}
          <Link href="/settings" className="font-medium text-accent-ink underline">
            Settings
          </Link>{" "}
          for natural Indian voices.
        </Alert>
      )}

      {phase !== "idle" && activeCall ? (
        <ActiveCall
          customer={activeCall.customer}
          campaign={activeCall.campaign}
          mode={activeCall.mode}
          phase={phase}
          duration={duration}
          messages={messages}
          speaking={speaking}
          listening={listening}
          thinking={thinking}
          micOn={micOn}
          speechSupported={speechSupported}
          textInput={textInput}
          onTextInput={setTextInput}
          onSend={() => sendCustomerMessage(textInput)}
          onToggleMic={toggleMic}
          onHangUp={hangUp}
          onStopWatching={stopWatching}
          transcriptEndRef={transcriptEndRef}
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          <Card flush title="Who to call" description="Leads in this campaign that haven't been called yet.">
            {campaigns.loading ? (
              <div className="p-4 sm:p-5">
                <LoadingRows rows={4} />
              </div>
            ) : !campaign ? (
              <EmptyState
                icon={Users}
                title="No campaigns yet"
                description="Create a campaign and import leads to make a test call."
                action={
                  <Link href="/campaigns" className="text-sm font-medium text-accent-ink hover:underline">
                    Go to campaigns
                  </Link>
                }
              />
            ) : (
              <>
                <div className="space-y-4 border-b border-line p-4 sm:p-5">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Campaign" htmlFor="sim-campaign" hint={`${languageLabel(campaign.language)} · ${voiceLabel(campaign.voiceId)}`}>
                      <Select id="sim-campaign" value={campaign.id} onChange={(e) => setChosenCampaignId(e.target.value)}>
                        {campaigns.data?.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </Select>
                    </Field>
                    <div className="space-y-1.5">
                      <p className="text-[13px] font-medium text-ink">How to call</p>
                      <div className="grid grid-cols-2 gap-1 rounded-lg bg-surface-2 p-1" role="radiogroup" aria-label="How to call">
                        {(
                          [
                            { key: "browser", label: "In browser", icon: Monitor },
                            { key: "phone", label: "Real phone", icon: Smartphone },
                          ] as const
                        ).map((m) => (
                          <button
                            key={m.key}
                            type="button"
                            role="radio"
                            aria-checked={mode === m.key}
                            onClick={() => setMode(m.key)}
                            className={cx(
                              "inline-flex h-8 items-center justify-center gap-1.5 rounded-md text-[13px] font-medium transition-colors",
                              mode === m.key ? "bg-surface text-ink shadow-card" : "text-ink-2 hover:text-ink"
                            )}
                          >
                            <m.icon size={14} /> {m.label}
                          </button>
                        ))}
                      </div>
                      <p className="text-xs text-ink-3">
                        {mode === "browser" ? "You play the customer, by voice or by typing." : "Dials the lead's number for real."}
                      </p>
                    </div>
                  </div>
                  {pending.length > 5 && (
                    <Input
                      leading={<Search size={15} />}
                      type="search"
                      placeholder="Find a lead…"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      aria-label="Find a lead"
                    />
                  )}
                </div>

                {leads.loading ? (
                  <div className="p-4 sm:p-5">
                    <LoadingRows rows={3} />
                  </div>
                ) : shownLeads.length === 0 ? (
                  <EmptyState
                    compact
                    icon={Users}
                    title={pending.length === 0 ? "Everyone here has been called" : "No leads match"}
                    description={
                      pending.length === 0 ? (
                        <>
                          Import more on the{" "}
                          <Link href={`/customers?campaign=${campaign.id}`} className="font-medium text-accent-ink hover:underline">
                            Leads page
                          </Link>
                          .
                        </>
                      ) : undefined
                    }
                  />
                ) : (
                  <ul className="max-h-[420px] divide-y divide-line overflow-y-auto">
                    {shownLeads.map((c) => (
                      <li key={c.id} className="flex items-center gap-3 px-4 py-3 sm:px-5">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface-2 text-xs font-semibold text-ink-2">
                          {initials(c.name)}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium text-ink">{c.name}</p>
                          <p className="truncate text-xs text-ink-3">
                            <span className="tabular">{c.phone}</span>
                            {[c.city, c.product].filter(Boolean).map((v) => ` · ${v}`)}
                          </p>
                        </div>
                        <Button
                          size="sm"
                          variant="primary"
                          icon={<PhoneCall size={14} />}
                          onClick={() => startCall(c)}
                          disabled={mode === "browser" && settings.data?.isGeminiConfigured === false}
                        >
                          Call
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </Card>

          <Card title={outcome ? "Last call" : "Result"}>
            {outcome ? (
              <OutcomePanel outcome={outcome} onDismiss={() => setOutcome(null)} />
            ) : (
              <div className="py-6 text-center">
                <p className="text-sm text-ink-2">The outcome, mood and summary appear here when a call ends.</p>
                <ol className="mx-auto mt-5 max-w-xs space-y-2 text-left text-[13px] text-ink-2">
                  <li className="flex gap-2">
                    <span className="tabular text-ink-3">1.</span> Pick a lead and press Call.
                  </li>
                  <li className="flex gap-2">
                    <span className="tabular text-ink-3">2.</span> Reply as the customer would.
                  </li>
                  <li className="flex gap-2">
                    <span className="tabular text-ink-3">3.</span> Hang up to see how it went.
                  </li>
                </ol>
              </div>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}

function OutcomePanel({ outcome, onDismiss }: { outcome: Outcome; onDismiss: () => void }) {
  const tone = sentimentTone(outcome.sentimentScore);
  const ref = useRef<HTMLDivElement>(null);
  // On phones the result sits below the lead list; bring it into view.
  useEffect(() => {
    if (window.matchMedia("(max-width: 1023px)").matches) ref.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, []);
  return (
    <div ref={ref} className="animate-rise space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-ink">{outcome.customerName}</p>
          <p className="tabular text-xs text-ink-3">{formatDuration(outcome.duration)} long</p>
        </div>
        <Badge tone={leadTone(outcome.leadStatus)}>{humanize(outcome.leadStatus)}</Badge>
      </div>

      {outcome.appointmentBooked && (
        <Alert tone="good" title="Visit booked">
          {outcome.appointmentDateTime ? formatDateTime(outcome.appointmentDateTime) : "Check Call logs for the time."}
        </Alert>
      )}

      <div>
        <div className="mb-1 flex items-baseline justify-between text-[13px]">
          <span className="text-ink-2">Customer mood</span>
          <span className={cx("tabular font-medium", sentimentText[tone])}>{Math.round(outcome.sentimentScore)}/100</span>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-surface-2">
          <div
            className={cx("h-full rounded-full", tone === "good" ? "bg-good" : tone === "bad" ? "bg-bad" : "bg-ink-3")}
            style={{ width: `${Math.max(0, Math.min(100, outcome.sentimentScore))}%` }}
          />
        </div>
      </div>

      <div>
        <p className="mb-1 text-[13px] text-ink-2">Summary</p>
        <p className="text-sm leading-relaxed text-ink">{outcome.summary}</p>
      </div>

      <div className="flex gap-2 pt-1">
        {outcome.callLogId && (
          <Link
            href={`/logs?call=${outcome.callLogId}`}
            className="inline-flex h-8 items-center rounded-lg border border-line-strong px-3 text-[13px] font-medium text-ink hover:bg-surface-2"
          >
            Open transcript
          </Link>
        )}
        <Button size="sm" variant="ghost" onClick={onDismiss}>
          Clear
        </Button>
      </div>
    </div>
  );
}

function ActiveCall({
  customer,
  campaign,
  mode,
  phase,
  duration,
  messages,
  speaking,
  listening,
  thinking,
  micOn,
  speechSupported,
  textInput,
  onTextInput,
  onSend,
  onToggleMic,
  onHangUp,
  onStopWatching,
  transcriptEndRef,
}: {
  customer: Customer;
  campaign: Campaign | undefined;
  mode: Mode;
  phase: Phase;
  duration: number;
  messages: Message[];
  speaking: boolean;
  listening: boolean;
  thinking: boolean;
  micOn: boolean;
  speechSupported: boolean;
  textInput: string;
  onTextInput: (v: string) => void;
  onSend: () => void;
  onToggleMic: () => void;
  onHangUp: () => void;
  onStopWatching: () => void;
  transcriptEndRef: React.RefObject<HTMLDivElement | null>;
}) {
  const connected = phase === "connected";
  const sectionRef = useRef<HTMLElement>(null);
  // Bring the whole call card (with its controls) into view, especially on phones.
  useEffect(() => {
    sectionRef.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  }, []);
  const statusText =
    phase === "ringing"
      ? mode === "phone"
        ? "Dialling…"
        : "Ringing…"
      : phase === "ending"
        ? "Saving the call…"
        : speaking
          ? "Speaking"
          : thinking
            ? "Thinking…"
            : listening
              ? "Listening to you"
              : mode === "phone"
                ? "On the phone"
                : "Your turn";

  return (
    <section ref={sectionRef} className="animate-rise scroll-mt-16 overflow-hidden rounded-xl border border-line bg-surface shadow-card lg:scroll-mt-6">
      {/* Header */}
      <div className="flex items-center gap-3 border-b border-line px-4 py-3 sm:px-5">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent-soft text-sm font-semibold text-accent-ink">
          {initials(customer.name)}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-semibold text-ink">{customer.name}</p>
          <p className="truncate text-xs text-ink-3">
            <span className="tabular">{customer.phone}</span>
            {campaign && ` · ${languageLabel(campaign.language)}`}
          </p>
        </div>
        <div className="text-right">
          <p className="tabular text-sm font-medium text-ink">{phase === "ringing" ? "—:——" : formatDuration(duration)}</p>
          <p className="flex items-center justify-end gap-1.5 text-xs text-ink-2" aria-live="polite">
            <span
              className={cx(
                "h-1.5 w-1.5 rounded-full",
                connected ? "bg-good" : phase === "ringing" ? "animate-pulse bg-warn" : "bg-ink-3"
              )}
            />
            {statusText}
          </p>
        </div>
      </div>

      {/* Transcript */}
      <div className="h-[max(14rem,calc(100dvh-19rem))] sm:h-[min(55dvh,480px)] overflow-y-auto bg-bg/60 px-4 py-4 sm:px-5">
        {messages.length === 0 && !thinking ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
            <Waveform active={phase === "ringing"} />
            <p className="text-sm text-ink-2">
              {phase === "ringing"
                ? mode === "phone"
                  ? `Calling ${customer.phone}…`
                  : "Connecting…"
                : mode === "phone"
                  ? "The transcript appears here as they talk."
                  : "Waiting for the first line…"}
            </p>
          </div>
        ) : (
          <ol className="space-y-3">
            {messages.map((m, i) => (
              <li key={i} className={cx("animate-rise flex flex-col", m.role === "ai" ? "items-start" : "items-end")}>
                <span className="mb-0.5 text-[11px] text-ink-3">{m.role === "ai" ? "BoloSetu" : mode === "phone" ? customer.name.split(" ")[0] : "You (as customer)"}</span>
                <p
                  className={cx(
                    "max-w-[85%] whitespace-pre-wrap rounded-2xl px-3.5 py-2 text-sm leading-relaxed",
                    m.role === "ai" ? "rounded-tl-sm border border-line bg-surface text-ink" : "rounded-tr-sm bg-accent text-on-accent"
                  )}
                >
                  {m.text}
                </p>
              </li>
            ))}
            {thinking && (
              <li className="flex items-start">
                <span className="inline-flex gap-1 rounded-2xl rounded-tl-sm border border-line bg-surface px-3.5 py-3" aria-label="Writing a reply">
                  {[0, 1, 2].map((i) => (
                    <span key={i} className="h-1.5 w-1.5 animate-pulse rounded-full bg-ink-3" style={{ animationDelay: `${i * 150}ms` }} />
                  ))}
                </span>
              </li>
            )}
          </ol>
        )}
        <div ref={transcriptEndRef} />
      </div>

      {/* Controls */}
      <div className="space-y-3 border-t border-line p-3 sm:p-4">
        {mode === "browser" ? (
          <>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                onSend();
              }}
              className="flex items-center gap-2"
            >
              <button
                type="button"
                onClick={onToggleMic}
                disabled={!speechSupported || !connected}
                aria-pressed={micOn}
                aria-label={micOn ? "Turn microphone off" : "Turn microphone on"}
                title={!speechSupported ? "Voice input isn't supported in this browser. Type instead." : undefined}
                className={cx(
                  "relative inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border transition-colors disabled:opacity-50",
                  listening
                    ? "border-good bg-good-soft text-good"
                    : micOn && speechSupported
                      ? "border-line-strong text-ink hover:bg-surface-2"
                      : "border-line-strong text-ink-3 hover:bg-surface-2"
                )}
              >
                {micOn && speechSupported ? <Mic size={17} /> : <MicOff size={17} />}
                {listening && <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 animate-pulse rounded-full bg-good" />}
              </button>
              <Input
                value={textInput}
                onChange={(e) => onTextInput(e.target.value)}
                disabled={!connected}
                placeholder={speaking ? "Type to interrupt…" : "Type the customer's reply…"}
                aria-label="Customer reply"
                className="flex-1"
              />
              <Button type="submit" variant="primary" disabled={!connected || !textInput.trim() || thinking} aria-label="Send" className="w-10 px-0 sm:w-auto sm:px-4">
                <Send size={16} />
                <span className="hidden sm:inline">Send</span>
              </Button>
            </form>
            <Button variant="danger" className="w-full" icon={<PhoneOff size={16} />} onClick={onHangUp} loading={phase === "ending"}>
              {phase === "ringing" ? "Cancel" : "Hang up"}
            </Button>
          </>
        ) : (
          <>
            <p className="text-center text-[13px] text-ink-2">The call ends when either side hangs up. The result shows here automatically.</p>
            <Button className="w-full" onClick={onStopWatching}>
              Stop following this call
            </Button>
          </>
        )}
      </div>
    </section>
  );
}

function Waveform({ active }: { active: boolean }) {
  return (
    <div className="flex h-8 items-end gap-1" aria-hidden>
      {[0.5, 0.8, 1, 0.7, 0.9, 0.6, 0.4].map((h, i) => (
        <span
          key={i}
          className="w-1 origin-bottom rounded-full bg-accent"
          style={{
            height: `${h * 100}%`,
            animation: active ? `speak 900ms ease-in-out ${i * 110}ms infinite` : undefined,
            transform: active ? undefined : "scaleY(0.3)",
          }}
        />
      ))}
    </div>
  );
}
