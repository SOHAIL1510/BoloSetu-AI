"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import AuthShell from "@/components/AuthShell";
import { Alert, Button, Field, Input, PasswordInput } from "@/components/ui";

const MIN_PASSWORD = 6;

export default function Register() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [organizationName, setOrganizationName] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const passwordTooShort = password.length > 0 && password.length < MIN_PASSWORD;

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name || !email || !password || !organizationName) {
      setErrorMsg("Please fill in every field.");
      return;
    }
    if (password.length < MIN_PASSWORD) {
      setErrorMsg(`Your password needs at least ${MIN_PASSWORD} characters.`);
      return;
    }
    try {
      setLoading(true);
      setErrorMsg(null);
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, password, organizationName }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(data.message || "We couldn't create your workspace. Please try again.");
        return;
      }
      router.push("/login?registered=true");
    } catch {
      setErrorMsg("We couldn't reach the server. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell
      title="Create your workspace"
      subtitle="Set up BoloSetu for your team. It takes a minute."
      footer={
        <>
          Already have an account?{" "}
          <Link href="/login" className="font-medium text-accent-ink hover:underline">
            Sign in
          </Link>
        </>
      }
    >
      <form onSubmit={handleRegister} className="space-y-4" noValidate>
        {errorMsg && <Alert tone="bad">{errorMsg}</Alert>}

        <Field label="Your name" htmlFor="name">
          <Input id="name" autoComplete="name" required value={name} onChange={(e) => setName(e.target.value)} placeholder="Priya Sharma" />
        </Field>

        <Field label="Company name" htmlFor="org">
          <Input
            id="org"
            autoComplete="organization"
            required
            value={organizationName}
            onChange={(e) => setOrganizationName(e.target.value)}
            placeholder="Sharma Realty"
          />
        </Field>

        <Field label="Work email" htmlFor="email">
          <Input
            id="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@company.com"
          />
        </Field>

        <Field
          label="Password"
          htmlFor="password"
          error={passwordTooShort ? `At least ${MIN_PASSWORD} characters.` : null}
          hint={`At least ${MIN_PASSWORD} characters.`}
        >
          <PasswordInput
            id="password"
            autoComplete="new-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </Field>

        <Button type="submit" variant="primary" loading={loading} className="w-full">
          {loading ? "Creating workspace…" : "Create workspace"}
        </Button>
      </form>
    </AuthShell>
  );
}
