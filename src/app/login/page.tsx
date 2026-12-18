"use client";

import { Suspense } from "react";
import AuthShell from "@/components/AuthShell";
import LoginForm from "@/components/LoginForm";
import { Spinner } from "@/components/ui";

export default function Login() {
  return (
    <AuthShell title="Sign in" subtitle="Welcome back. Sign in to your workspace.">
      <Suspense
        fallback={
          <div className="flex justify-center py-10">
            <Spinner />
          </div>
        }
      >
        <LoginForm />
      </Suspense>
    </AuthShell>
  );
}
