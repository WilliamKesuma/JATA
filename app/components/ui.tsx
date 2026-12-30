"use client";

import { useState } from "react";

export const primaryButton =
  "inline-flex h-11 cursor-pointer items-center justify-center gap-2 rounded-md bg-chalk px-5 font-semibold text-white transition-colors hover:bg-[#1b38a0] disabled:cursor-not-allowed disabled:bg-[#c9d2e2] disabled:text-muted";

export const textButton =
  "cursor-pointer text-sm font-medium text-chalk underline-offset-4 hover:underline";

export function Spinner() {
  return (
    <span
      aria-hidden
      className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent"
    />
  );
}

export function ErrorMessage({ children }: { children: string }) {
  return (
    <p role="alert" className="mt-3 rounded-md bg-[#fdeceb] px-4 py-3 text-sm text-alert">
      {children}
    </p>
  );
}

export function CopyButton({ text, label }: { text: string; label: string }) {
  const [status, setStatus] = useState<"idle" | "copied" | "failed">("idle");

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setStatus("copied");
    } catch {
      setStatus("failed");
    }
    setTimeout(() => setStatus("idle"), 2000);
  }

  return (
    <button type="button" onClick={copy} className={`${textButton} shrink-0`}>
      <span aria-live="polite">
        {status === "copied" ? "Copied" : status === "failed" ? "Select the text to copy it" : label}
      </span>
    </button>
  );
}
