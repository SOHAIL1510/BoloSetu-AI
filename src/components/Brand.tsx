/** BoloSetu mark: a bridge ("setu") arc over a voice line. */
export function BrandMark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden className="shrink-0">
      <rect width="32" height="32" rx="8" fill="var(--accent)" />
      <path d="M7 21.5c2.2-6 5.2-9 9-9s6.8 3 9 9" fill="none" stroke="var(--on-accent)" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M11 21.5v-3M16 21.5v-6M21 21.5v-3" stroke="var(--on-accent)" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  );
}

export function BrandName({ org }: { org?: string }) {
  return (
    <span className="flex min-w-0 items-center gap-2.5">
      <BrandMark />
      <span className="min-w-0 leading-tight">
        <span className="block text-[15px] font-semibold tracking-tight text-ink">BoloSetu</span>
        {org && <span className="block truncate text-xs text-ink-3">{org}</span>}
      </span>
    </span>
  );
}
