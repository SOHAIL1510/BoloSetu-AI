import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import LayoutShell from "@/components/LayoutShell";
import SessionProviderWrapper from "@/components/SessionProviderWrapper";
import { FeedbackProvider } from "@/components/ui";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: {
    default: "BoloSetu — outbound calling in Indian languages",
    template: "%s · BoloSetu",
  },
  description:
    "Run outbound calling campaigns in Hindi, Marathi, Tamil and more. Qualify leads, book visits and review every call in one place.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f6f5f2" },
    { media: "(prefers-color-scheme: dark)", color: "#121413" },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} antialiased`}>
      <body className="min-h-dvh bg-bg text-ink">
        <SessionProviderWrapper>
          <FeedbackProvider>
            <LayoutShell>{children}</LayoutShell>
          </FeedbackProvider>
        </SessionProviderWrapper>
      </body>
    </html>
  );
}
