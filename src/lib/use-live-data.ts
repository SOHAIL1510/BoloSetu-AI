"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Fetches JSON from `url` and keeps it fresh: refetches every `intervalMs`
 * while the tab is visible, and again when the tab comes back into view.
 * Pass `intervalMs: 0` to load once (plus on focus).
 */
export function useLiveData<T>(url: string | null, { intervalMs = 30_000 }: { intervalMs?: number } = {}) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const urlRef = useRef(url);
  useEffect(() => {
    urlRef.current = url;
  }, [url]);

  const reload = useCallback(async () => {
    const target = urlRef.current;
    if (!target) return;
    setRefreshing(true);
    try {
      const res = await fetch(target);
      if (!res.ok) throw new Error(`Request failed (${res.status})`);
      const json = (await res.json()) as T;
      // Ignore a response for a URL we have since moved away from.
      if (urlRef.current === target) {
        setData(json);
        setError(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Request failed");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (!url) return;
    const first = setTimeout(reload, 0);
    const timer =
      intervalMs > 0 ? setInterval(() => document.visibilityState === "visible" && reload(), intervalMs) : undefined;
    const onVisible = () => document.visibilityState === "visible" && reload();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearTimeout(first);
      if (timer) clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [url, intervalMs, reload]);

  return { data, setData, error, loading, refreshing, reload };
}

/** POST/PUT/DELETE helper that returns parsed JSON or throws a readable message. */
export async function sendJson<T = unknown>(url: string, method: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let json: unknown = null;
  try {
    json = await res.json();
  } catch {
    /* empty body */
  }
  if (!res.ok) {
    // Prefer the human-readable `message`; `error` is sometimes a code like "rate_limit_exceeded".
    const body = (json && typeof json === "object" ? json : {}) as { message?: unknown; error?: unknown };
    const message =
      (typeof body.message === "string" && body.message) ||
      (typeof body.error === "string" && body.error) ||
      (res.status === 429 ? "Too many requests. Please wait a moment." : `Request failed (${res.status})`);
    throw new Error(message);
  }
  return json as T;
}
