"use client";

import { useSyncExternalStore } from "react";

/**
 * Reads CSS custom properties (design tokens) and re-renders when the
 * colour scheme changes. Charts need real colour values because SVG
 * presentation attributes do not resolve var().
 */
function subscribe(callback: () => void) {
  const media = window.matchMedia("(prefers-color-scheme: dark)");
  media.addEventListener("change", callback);
  return () => media.removeEventListener("change", callback);
}

export function useCssVars<T extends string>(names: readonly T[]): Record<T, string> {
  const scheme = useSyncExternalStore(
    subscribe,
    () => (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"),
    () => "light"
  );
  const values = {} as Record<T, string>;
  if (typeof window === "undefined") {
    for (const n of names) values[n] = "";
    return values;
  }
  // scheme is read so the hook re-runs on change; values come from the live stylesheet
  void scheme;
  const style = getComputedStyle(document.documentElement);
  for (const n of names) values[n] = style.getPropertyValue(`--${n}`).trim();
  return values;
}
