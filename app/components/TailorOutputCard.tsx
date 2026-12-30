"use client";

import { useEffect, useRef, type ReactNode } from "react";
import type { ExperienceBullet } from "@/lib/experience";
import { countWords, type TailorResult } from "@/lib/tailor";
import { CopyButton } from "./ui";

type TailorOutputCardProps = {
  result: TailorResult | null;
  matchedBullets: ExperienceBullet[];
};

function OutputSection({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="mt-8">
      <div className="flex items-baseline justify-between gap-4 border-b border-line pb-2">
        <h3 className="text-lg font-bold">{title}</h3>
        {action}
      </div>
      <div className="mt-3 max-w-[70ch] leading-relaxed">{children}</div>
    </section>
  );
}

export function TailorOutputCard({ result, matchedBullets }: TailorOutputCardProps) {
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (result) headingRef.current?.focus();
  }, [result]);

  return (
    <section className="mt-12">
      <h2 ref={headingRef} tabIndex={-1} className="text-xl font-bold outline-none">
        3. Review and send
      </h2>

      {!result ? (
        <p className="mt-1 max-w-[60ch] text-muted">
          You&apos;ll get a CV summary, a short cover email and your best-matching experience.
        </p>
      ) : (
        <>
          <p className="mt-1 text-muted">
            Written by AI from your CV. Check every claim before you send it.
          </p>
          <OutputSection
            title="CV summary"
            action={<CopyButton text={result.summary} label="Copy summary" />}
          >
            <p>{result.summary}</p>
          </OutputSection>
          <OutputSection
            title="Cover email"
            action={<CopyButton text={result.coverEmail} label="Copy email" />}
          >
            <p className="whitespace-pre-wrap">{result.coverEmail}</p>
            <p className="mt-3 text-sm text-muted">{countWords(result.coverEmail)} words</p>
          </OutputSection>
          <OutputSection
            title="Best-matching experience"
            action={
              matchedBullets.length > 0 && (
                <CopyButton
                  text={matchedBullets.map((bullet) => `- ${bullet.text}`).join("\n")}
                  label="Copy list"
                />
              )
            }
          >
            {matchedBullets.length > 0 ? (
              <ol className="space-y-4">
                {matchedBullets.map((bullet, index) => (
                  <li key={bullet.id} className="flex gap-3">
                    <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-sm bg-tape text-sm font-bold">
                      {index + 1}
                    </span>
                    <div>
                      <p>{bullet.text}</p>
                      <p className="text-sm text-muted">
                        {[bullet.context.role, bullet.context.org].filter(Boolean).join(", ")}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="text-muted">Nothing in your CV was a close match for this job.</p>
            )}
          </OutputSection>
        </>
      )}
    </section>
  );
}
