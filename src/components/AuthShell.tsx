import Link from "next/link";
import { BrandName } from "@/components/Brand";
import { VoiceField } from "@/components/three";
import { LANGUAGES } from "@/lib/display";

export default function AuthShell({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  return (
    <div className="flex min-h-dvh bg-bg">
      <div className="flex min-h-dvh flex-1 flex-col">
        <header className="px-4 py-5 sm:px-8">
          <Link href="/" className="inline-block rounded-lg">
            <BrandName />
          </Link>
        </header>
        <main className="flex flex-1 items-start justify-center px-4 pb-16 pt-4 sm:items-center sm:pt-0">
          <div className="hero-in w-full max-w-sm">
            <h1 className="text-2xl font-semibold tracking-tight text-ink">{title}</h1>
            {subtitle && <p className="mt-1.5 text-sm text-ink-2">{subtitle}</p>}
            <div className="mt-6">{children}</div>
            {footer && <div className="mt-6 text-center text-sm text-ink-2">{footer}</div>}
          </div>
        </main>
      </div>

      {/* Decorative panel, large screens only */}
      <aside
        aria-hidden="true"
        className="relative hidden w-[44%] max-w-2xl overflow-hidden border-l border-line bg-accent-soft lg:block"
      >
        <VoiceField tone="accent" media="(min-width: 1024px)" className="voice-field-mask absolute inset-x-0 bottom-0 top-[35%]" />
        <div className="relative px-12 pt-24">
          <p className="max-w-xs text-2xl font-semibold leading-snug tracking-tight text-ink">
            Every ripple is a call going out — in the caller&apos;s own language.
          </p>
          <ul className="mt-6 flex max-w-sm flex-wrap gap-2">
            {LANGUAGES.map((l, i) => (
              <li
                key={l.code}
                className="chip-ring rounded-full border border-line bg-surface px-2.5 py-1 text-xs text-ink-2"
                style={{ animationDelay: `${i * 1.6}s` }}
              >
                {l.native || l.name}
              </li>
            ))}
          </ul>
        </div>
      </aside>
    </div>
  );
}
