"use client";

import React, { useState } from "react";
import { signIn } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Alert, Button, Field, Input, PasswordInput } from "@/components/ui";

export default function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);

  // Messages carried in the URL (after registering, or from NextAuth redirects).
  const justRegistered = !touched && searchParams.get("registered") === "true";
  const urlError = searchParams.get("error");
  const shownError =
    errorMsg ??
    (!touched && urlError
      ? urlError === "CredentialsSignin"
        ? "That email and password don't match. Please try again."
        : "We couldn't sign you in. Please try again."
      : null);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (!email || !password) {
      setErrorMsg("Enter your email and password.");
      return;
    }
    try {
      setLoading(true);
      setErrorMsg(null);
      const result = await signIn("credentials", { redirect: false, email, password });
      if (result?.error) {
        setErrorMsg("That email and password don't match. Please try again.");
      } else {
        router.push("/");
        router.refresh();
      }
    } catch {
      setErrorMsg("We couldn't reach the server. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleLogin} className="space-y-4" noValidate>
      {justRegistered && <Alert tone="good">Your workspace is ready. Sign in to continue.</Alert>}
      {shownError && <Alert tone="bad">{shownError}</Alert>}

      <Field label="Work email" htmlFor="email">
        <Input
          id="email"
          type="email"
          autoComplete="email"
          inputMode="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@company.com"
        />
      </Field>

      <Field label="Password" htmlFor="password">
        <PasswordInput
          id="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </Field>

      <Button type="submit" variant="primary" loading={loading} className="w-full">
        {loading ? "Signing in…" : "Sign in"}
      </Button>

      <p className="pt-2 text-center text-sm text-ink-2">
        New to BoloSetu?{" "}
        <Link href="/register" className="font-medium text-accent-ink hover:underline">
          Create a workspace
        </Link>
      </p>
    </form>
  );
}
