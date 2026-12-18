import crypto from "crypto";
import twilio from "twilio";
import * as plivo from "plivo";
import type { NextRequest } from "next/server";
import { getTelephonyConfig } from "@/config/telephony.config";
import { getAuthSecret } from "@/lib/auth-secret";
import { logger } from "@/lib/logger";

type OrgSettings = Parameters<typeof getTelephonyConfig>[0];
type Params = Record<string, string>;

/**
 * Local-only escape hatch (e.g. testing webhooks with curl). Never honoured in production.
 */
function signatureCheckDisabled(): boolean {
  return (
    process.env.NODE_ENV !== "production" &&
    process.env.SKIP_WEBHOOK_SIGNATURE_VALIDATION === "true"
  );
}

/** Reads a urlencoded/multipart webhook body into a flat string map. */
export async function readFormParams(req: NextRequest): Promise<Params> {
  if (req.method !== "POST") return {};
  const form = await req.formData();
  const params: Params = {};
  form.forEach((value, key) => {
    params[key] = value.toString();
  });
  return params;
}

/**
 * The provider signs the exact public URL it called, which can differ from req.url
 * behind a proxy or tunnel. Try each URL it may have used: the configured public
 * base URLs and the forwarded host, all with the request's own path and query.
 */
function candidateUrls(req: NextRequest, settings: OrgSettings): string[] {
  const received = new URL(req.url);
  const pathAndQuery = received.pathname + received.search;

  const bases = [settings?.publicWebhookUrl, process.env.PUBLIC_WEBHOOK_URL]
    .filter((b): b is string => typeof b === "string" && b.trim() !== "")
    .map((b) => b.trim().replace(/\/+$/, ""));

  const urls = bases.map((b) => b + pathAndQuery);

  const host = req.headers.get("x-forwarded-host") || req.headers.get("host");
  const proto = req.headers.get("x-forwarded-proto") || received.protocol.replace(":", "");
  if (host) urls.push(`${proto}://${host}${pathAndQuery}`);
  urls.push(req.url);

  return [...new Set(urls)];
}

/** Verifies the X-Twilio-Signature header. Fails closed when no auth token is configured. */
export function verifyTwilioWebhook(req: NextRequest, settings: OrgSettings, params: Params): boolean {
  if (signatureCheckDisabled()) {
    logger.warn("Twilio webhook signature check skipped (SKIP_WEBHOOK_SIGNATURE_VALIDATION)");
    return true;
  }

  const authToken = getTelephonyConfig(settings).twilio.authToken;
  const signature = req.headers.get("x-twilio-signature");
  if (!authToken || !signature) return false;

  return candidateUrls(req, settings).some((url) =>
    twilio.validateRequest(authToken, signature, url, params)
  );
}

/** Verifies Plivo's V3 (preferred) or V2 signature headers. Fails closed when no auth token is configured. */
export function verifyPlivoWebhook(req: NextRequest, settings: OrgSettings, params: Params): boolean {
  if (signatureCheckDisabled()) {
    logger.warn("Plivo webhook signature check skipped (SKIP_WEBHOOK_SIGNATURE_VALIDATION)");
    return true;
  }

  const authToken = getTelephonyConfig(settings).plivo.authToken;
  if (!authToken) return false;

  const urls = candidateUrls(req, settings);

  const v3Signature = req.headers.get("x-plivo-signature-v3");
  const v3Nonce = req.headers.get("x-plivo-signature-v3-nonce");
  if (v3Signature && v3Nonce) {
    return urls.some((url) =>
      plivo.validateV3Signature(req.method, url, v3Nonce, authToken, v3Signature, params)
    );
  }

  const v2Signature = req.headers.get("x-plivo-signature-v2");
  const v2Nonce = req.headers.get("x-plivo-signature-v2-nonce");
  if (v2Signature && v2Nonce) {
    return urls.some((url) => plivo.validateSignature(url, v2Nonce, v2Signature, authToken));
  }

  return false;
}

// ---------------------------------------------------------------------------
// Signed TTS audio URLs
//
// /api/twilio/audio is fetched by both Twilio and Plivo from <Play>, and spends the
// organization's Sarvam credits. Instead of relying on provider signatures there,
// the app signs the exact parameters it puts in the URL.
// ---------------------------------------------------------------------------

interface AudioParams {
  text: string;
  language: string;
  voice: string;
  organizationId: string;
}

function audioSignature(p: AudioParams): string {
  const key = crypto.createHash("sha256").update(`tts-audio-url:${getAuthSecret()}`).digest();
  return crypto
    .createHmac("sha256", key)
    .update(JSON.stringify([p.text, p.language, p.voice, p.organizationId]))
    .digest("hex");
}

/** Builds the <Play> URL for TTS audio, XML-escaped for direct use in TwiML / Plivo XML. */
export function buildAudioPlayUrl(publicUrl: string, p: AudioParams): string {
  const qs = new URLSearchParams({
    text: p.text,
    language: p.language,
    voice: p.voice,
    organizationId: p.organizationId,
    sig: audioSignature(p),
  });
  return `${publicUrl}/api/twilio/audio?${qs.toString()}`.replace(/&/g, "&amp;");
}

export function verifyAudioSignature(p: AudioParams, sig: string | null): boolean {
  if (!sig) return false;
  const expected = Buffer.from(audioSignature(p), "hex");
  const given = Buffer.from(sig, "hex");
  return given.length === expected.length && crypto.timingSafeEqual(given, expected);
}
