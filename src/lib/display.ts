/**
 * Labels, tones and formatters shared by every screen, so a status or a
 * language reads the same everywhere.
 */
import type { Tone } from "@/components/ui";

export const LANGUAGES = [
  { code: "hi-IN", name: "Hindi", native: "हिंदी" },
  { code: "en-IN", name: "English (India)", native: "" },
  { code: "mr-IN", name: "Marathi", native: "मराठी" },
  { code: "ta-IN", name: "Tamil", native: "தமிழ்" },
  { code: "te-IN", name: "Telugu", native: "తెలుగు" },
  { code: "bn-IN", name: "Bengali", native: "বাংলা" },
  { code: "kn-IN", name: "Kannada", native: "ಕನ್ನಡ" },
  { code: "ml-IN", name: "Malayalam", native: "മലയാളം" },
];

export const VOICES = [
  { id: "meera", name: "Meera", detail: "Hindi · female", lang: "hi-IN" },
  { id: "arvind", name: "Arvind", detail: "Hindi / English · male", lang: "hi-IN" },
  { id: "suvarna", name: "Suvarna", detail: "Marathi · female", lang: "mr-IN" },
  { id: "pavithra", name: "Pavithra", detail: "Tamil · female", lang: "ta-IN" },
  { id: "lalitha", name: "Lalitha", detail: "Telugu · female", lang: "te-IN" },
  { id: "gitika", name: "Gitika", detail: "Bengali · female", lang: "bn-IN" },
  { id: "kavya", name: "Kavya", detail: "Kannada · female", lang: "kn-IN" },
  { id: "prathibha", name: "Prathibha", detail: "Malayalam · female", lang: "ml-IN" },
];

export function languageLabel(code: string | null | undefined): string {
  const lang = LANGUAGES.find((l) => l.code === code);
  if (!lang) return code || "—";
  return lang.native ? `${lang.name} (${lang.native})` : lang.name;
}

export function voiceLabel(id: string | null | undefined): string {
  return VOICES.find((v) => v.id === id)?.name ?? (id ? id.charAt(0).toUpperCase() + id.slice(1) : "—");
}

/** "VERY_INTERESTED" -> "Very interested" */
export function humanize(code: string | null | undefined): string {
  if (!code) return "—";
  const text = code.toLowerCase().replace(/_/g, " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

const LEAD_TONES: Record<string, Tone> = {
  APPOINTMENT_BOOKED: "accent",
  VERY_INTERESTED: "good",
  INTERESTED: "good",
  CALLBACK_REQUESTED: "warn",
  NOT_INTERESTED: "bad",
  WRONG_NUMBER: "bad",
  BUSY: "neutral",
  NO_ANSWER: "neutral",
  PENDING: "neutral",
};

export const LEAD_STATUSES = [
  "APPOINTMENT_BOOKED",
  "VERY_INTERESTED",
  "INTERESTED",
  "CALLBACK_REQUESTED",
  "NOT_INTERESTED",
  "BUSY",
  "NO_ANSWER",
  "WRONG_NUMBER",
];

export function leadTone(status: string): Tone {
  return LEAD_TONES[status] ?? "neutral";
}

const CAMPAIGN_TONES: Record<string, Tone> = {
  RUNNING: "good",
  PAUSED: "warn",
  SCHEDULED: "info",
  COMPLETED: "neutral",
  DRAFT: "neutral",
};

export function campaignTone(status: string): Tone {
  return CAMPAIGN_TONES[status] ?? "neutral";
}

const CUSTOMER_TONES: Record<string, Tone> = {
  COMPLETED: "good",
  IN_PROGRESS: "info",
  PENDING: "neutral",
  FAILED: "bad",
};

export function customerTone(status: string): Tone {
  return CUSTOMER_TONES[status] ?? "neutral";
}

export function sentimentTone(score: number): Tone {
  if (score >= 75) return "good";
  if (score >= 45) return "neutral";
  return "bad";
}

/** 139 -> "2:19" */
export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

const IST = "Asia/Kolkata";

/** Short, readable date-time in IST: "18 Dec, 2:08 PM" (year shown only if not this year). */
export function formatDateTime(input: string | number | Date | null | undefined): string {
  if (!input) return "—";
  const date = new Date(input);
  if (isNaN(date.getTime())) return "—";
  const sameYear = date.getFullYear() === new Date().getFullYear();
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: IST,
    day: "numeric",
    month: "short",
    ...(sameYear ? {} : { year: "numeric" }),
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(date);
}

/** "just now", "5 min ago", "3 h ago", else a date. */
export function timeAgo(input: string | number | Date | null | undefined, now: number = Date.now()): string {
  if (!input) return "—";
  const then = new Date(input).getTime();
  if (isNaN(then)) return "—";
  const diff = Math.round((now - then) / 1000);
  if (diff < 45) return "just now";
  if (diff < 3600) return `${Math.round(diff / 60)} min ago`;
  if (diff < 86400) return `${Math.round(diff / 3600)} h ago`;
  return formatDateTime(input);
}

export function initials(name: string | null | undefined): string {
  if (!name) return "?";
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}
