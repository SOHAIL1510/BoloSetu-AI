"use client";

import dynamic from "next/dynamic";
import { useSyncExternalStore, type ComponentProps } from "react";

// three.js is only ever downloaded in the browser, in its own chunk.
const VoiceFieldScene = dynamic(() => import("./VoiceField"), { ssr: false, loading: () => null });

function useMedia(query: string | undefined) {
  return useSyncExternalStore(
    (cb) => {
      if (!query) return () => {};
      const mq = window.matchMedia(query);
      mq.addEventListener("change", cb);
      return () => mq.removeEventListener("change", cb);
    },
    () => (query ? window.matchMedia(query).matches : true),
    () => false,
  );
}

/** `media`: only mount (and download) the scene while this media query matches. */
export function VoiceField({ media, ...props }: ComponentProps<typeof VoiceFieldScene> & { media?: string }) {
  const show = useMedia(media);
  return show ? <VoiceFieldScene {...props} /> : null;
}
