"use client";

import { FormEvent, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { ErrorMessage, primaryButton, textButton } from "./ui";

type AuthModalProps = {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
};

export function AuthModal({ isOpen, onClose, onSuccess }: AuthModalProps) {
  const [isSignUp, setIsSignUp] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  if (!isOpen) {
    return null;
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setMessage(null);

    const supabase = createClient();
    if (!supabase) {
      setError("Accounts aren't available right now.");
      return;
    }

    setLoading(true);

    try {
      if (isSignUp) {
        const { error: signUpError, data } = await supabase.auth.signUp({
          email,
          password,
        });
        if (signUpError) throw signUpError;

        if (data.session) {
          onSuccess();
          onClose();
        } else {
          setMessage("Check your email for the confirmation link to complete registration.");
        }
      } else {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email,
          password,
        });
        if (signInError) throw signInError;
        onSuccess();
        onClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed.");
    } finally {
      setLoading(false);
    }
  }

  async function handleGoogleSignIn() {
    const supabase = createClient();
    if (!supabase) {
      setError("Accounts aren't available right now.");
      return;
    }

    try {
      const { error: oauthError } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: typeof window !== "undefined" ? window.location.origin : undefined,
        },
      });
      if (oauthError) throw oauthError;
    } catch (err) {
      setError(err instanceof Error ? err.message : "OAuth sign-in failed.");
    }
  }

  const field = "mt-1 h-11 w-full rounded-md border border-line px-3";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="auth-heading"
        onKeyDown={(event) => event.key === "Escape" && onClose()}
        className="w-full max-w-md rounded-md bg-white p-6"
      >
        <div className="flex items-start justify-between gap-4">
          <h2 id="auth-heading" className="text-xl font-bold">
            {isSignUp ? "Create an account" : "Sign in"}
          </h2>
          <button type="button" onClick={onClose} className={textButton}>
            Close
          </button>
        </div>
        <p className="mt-1 text-muted">
          Keep your CV between visits and get 25 AI requests a day.
        </p>

        {error && <ErrorMessage>{error}</ErrorMessage>}
        {message && (
          <p role="status" className="mt-3 rounded-md bg-pane px-4 py-3 text-sm">
            {message}
          </p>
        )}

        <button
          type="button"
          onClick={handleGoogleSignIn}
          className="mt-5 h-11 w-full cursor-pointer rounded-md border border-line font-semibold transition-colors hover:border-ink"
        >
          Continue with Google
        </button>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <label className="block text-sm font-medium">
            Email
            <input
              type="email"
              autoComplete="email"
              autoFocus
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={field}
            />
          </label>
          <label className="block text-sm font-medium">
            Password
            <input
              type="password"
              autoComplete={isSignUp ? "new-password" : "current-password"}
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={field}
            />
          </label>
          <button type="submit" disabled={loading} className={`${primaryButton} w-full`}>
            {loading ? "One moment…" : isSignUp ? "Create account" : "Sign in"}
          </button>
        </form>

        <button
          type="button"
          onClick={() => setIsSignUp(!isSignUp)}
          className={`${textButton} mt-4`}
        >
          {isSignUp ? "I already have an account" : "Create an account instead"}
        </button>
      </div>
    </div>
  );
}
