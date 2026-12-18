import Image from "next/image";
import Link from "next/link";
import { ArrowRight, FileText, Languages, PhoneCall, PhoneForwarded, KeyRound, Upload } from "lucide-react";
import { BrandName } from "@/components/Brand";
import { ButtonLink } from "@/components/ui";
import { LANGUAGES } from "@/lib/display";

const STEPS = [
  {
    icon: Upload,
    title: "Import your leads",
    body: "Upload a CSV of names and phone numbers. Duplicates and bad numbers are flagged before anyone is called.",
  },
  {
    icon: PhoneCall,
    title: "Start a campaign",
    body: "Pick a language and voice, write what the caller should say, and set calling hours and retries.",
  },
  {
    icon: FileText,
    title: "Review every call",
    body: "Each call gets a transcript, a short summary and a lead status, so your team knows who to follow up.",
  },
];

const FEATURES = [
  {
    icon: Languages,
    title: "Speaks your customers' language",
    body: "Natural voices in Hindi, Marathi, Tamil, Telugu, Bengali, Kannada, Malayalam and Indian English.",
  },
  {
    icon: PhoneForwarded,
    title: "Works with Twilio or Plivo",
    body: "Use the phone numbers you already have. Test calls in the browser before dialling real customers.",
  },
  {
    icon: KeyRound,
    title: "Your accounts, your keys",
    body: "Each workspace is separate and uses its own Sarvam, Gemini and telephony keys.",
  },
];

export default function LandingPage() {
  return (
    <div className="min-h-dvh bg-bg">
      <header className="border-b border-line bg-surface/80 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <BrandName />
          <nav className="flex items-center gap-1 sm:gap-2">
            <ButtonLink href="/login" variant="ghost" size="sm">
              Sign in
            </ButtonLink>
            <ButtonLink href="/register" variant="primary" size="sm">
              Get started
            </ButtonLink>
          </nav>
        </div>
      </header>

      <main>
        <section className="mx-auto grid max-w-6xl items-center gap-10 px-4 pb-16 pt-12 sm:px-6 sm:pt-16 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-12 lg:pt-20">
          <div>
            <p className="text-sm font-medium text-accent-ink">Outbound calling for Indian businesses</p>
            <h1 className="mt-3 text-4xl font-semibold leading-[1.1] tracking-tight text-ink sm:text-5xl">
              Call every lead, in the language they speak.
            </h1>
            <p className="mt-5 max-w-lg text-base leading-relaxed text-ink-2 sm:text-lg">
              BoloSetu calls your leads, answers their questions, books site visits and demos, and gives you a summary of
              every conversation.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <ButtonLink href="/register" variant="primary" className="h-11 px-5" icon={null}>
                Create a free workspace <ArrowRight size={16} />
              </ButtonLink>
              <ButtonLink href="/login" className="h-11 px-5">
                Sign in
              </ButtonLink>
            </div>
            <ul className="mt-8 flex flex-wrap gap-2" aria-label="Supported languages">
              {LANGUAGES.map((l) => (
                <li key={l.code} className="rounded-full border border-line bg-surface px-2.5 py-1 text-xs text-ink-2">
                  {l.native || l.name}
                </li>
              ))}
            </ul>
          </div>

          <div className="overflow-hidden rounded-xl border border-line bg-surface shadow-pop">
            <Image
              src="/dashboard-preview.png"
              alt="The BoloSetu dashboard showing calls per day, a lead funnel and recent calls"
              width={1600}
              height={1000}
              priority
              className="h-auto w-full"
            />
          </div>
        </section>

        <section className="border-y border-line bg-surface">
          <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-16">
            <h2 className="text-2xl font-semibold tracking-tight text-ink">How it works</h2>
            <ol className="mt-8 grid gap-8 md:grid-cols-3">
              {STEPS.map((step, i) => (
                <li key={step.title}>
                  <div className="flex items-center gap-3">
                    <span className="flex h-8 w-8 items-center justify-center rounded-full bg-accent-soft text-sm font-semibold text-accent-ink">
                      {i + 1}
                    </span>
                    <h3 className="text-base font-semibold text-ink">{step.title}</h3>
                  </div>
                  <p className="mt-3 text-[15px] leading-relaxed text-ink-2">{step.body}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-16">
          <div className="grid gap-8 md:grid-cols-3">
            {FEATURES.map(({ icon: Icon, title, body }) => (
              <div key={title}>
                <Icon size={20} className="text-accent-ink" aria-hidden />
                <h3 className="mt-3 text-base font-semibold text-ink">{title}</h3>
                <p className="mt-2 text-[15px] leading-relaxed text-ink-2">{body}</p>
              </div>
            ))}
          </div>

          <div className="mt-14 flex flex-col items-start justify-between gap-4 rounded-xl border border-line bg-surface p-6 sm:flex-row sm:items-center sm:p-8">
            <div>
              <h2 className="text-xl font-semibold text-ink">Try it with your own leads</h2>
              <p className="mt-1 text-[15px] text-ink-2">Set up a workspace in a minute. Make test calls before going live.</p>
            </div>
            <ButtonLink href="/register" variant="primary" className="h-11 px-5">
              Get started
            </ButtonLink>
          </div>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-6 text-[13px] text-ink-3 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <span>© {new Date().getFullYear()} BoloSetu</span>
          <Link href="/login" className="hover:text-ink">
            Sign in to your workspace
          </Link>
        </div>
      </footer>
    </div>
  );
}
