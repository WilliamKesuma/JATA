"use client";

import { FormEvent } from "react";
import { MAX_JOB_DESCRIPTION_CHARS } from "@/lib/tailor";
import { ErrorMessage, Spinner, primaryButton, textButton } from "./ui";

const SAMPLE_JOB_DESCRIPTION = `Senior Full Stack Engineer
Company: CloudScale AI
Location: Remote (US / Global)

About the Role:
We are seeking an experienced Senior Full Stack Engineer to lead the development of our high-scale generative AI workflows. You will design resilient distributed microservices, craft intuitive real-time frontend interfaces, and optimize API performance for millions of daily active users.

Requirements:
- 4+ years of experience building modern web applications with TypeScript, React, Next.js, and Node.js.
- Demonstrated experience architecting scalable backend APIs, cloud microservices, and database optimization.
- Strong product sense with an emphasis on speed, clean UI design, and user experience.
- Experience collaborating with cross-functional product and engineering teams.`;

type JobDescriptionInputProps = {
  jobDescription: string;
  onJobDescriptionChange: (val: string) => void;
  onSubmit: (e: FormEvent<HTMLFormElement>) => void;
  isLoading: boolean;
  isParsing: boolean;
  hasBank: boolean;
  error: string | null;
};

export function JobDescriptionInput({
  jobDescription,
  onJobDescriptionChange,
  onSubmit,
  isLoading,
  isParsing,
  hasBank,
  error,
}: JobDescriptionInputProps) {
  return (
    <section>
      <div className="flex items-baseline justify-between gap-4">
        <h2 className="text-xl font-bold">
          <label htmlFor="job-description">2. Paste the job description</label>
        </h2>
        <button
          type="button"
          onClick={() => onJobDescriptionChange(jobDescription ? "" : SAMPLE_JOB_DESCRIPTION)}
          className={`${textButton} shrink-0`}
        >
          {jobDescription ? "Clear" : "Use a sample"}
        </button>
      </div>

      <form onSubmit={onSubmit} className="mt-4">
        <textarea
          id="job-description"
          value={jobDescription}
          onChange={(event) => onJobDescriptionChange(event.target.value)}
          placeholder="Include the responsibilities and requirements"
          maxLength={MAX_JOB_DESCRIPTION_CHARS}
          rows={11}
          className="block w-full resize-y rounded-md border border-line p-4 leading-relaxed placeholder:text-muted"
        />
        <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-muted">
            {hasBank
              ? `${jobDescription.length.toLocaleString("en")} of ${MAX_JOB_DESCRIPTION_CHARS.toLocaleString("en")} characters`
              : "Add your CV first, then tailor it to this job."}
          </p>
          <button
            type="submit"
            disabled={isLoading || isParsing || !hasBank || !jobDescription.trim()}
            className={primaryButton}
          >
            {isLoading ? (
              <>
                <Spinner /> Tailoring…
              </>
            ) : (
              "Tailor my application"
            )}
          </button>
        </div>
      </form>
      {error && <ErrorMessage>{error}</ErrorMessage>}
    </section>
  );
}
