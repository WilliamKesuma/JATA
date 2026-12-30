"use client";

import { FormEvent } from "react";
import { ErrorMessage, Spinner, primaryButton } from "./ui";

type CvUploadCardProps = {
  cvFile: File | null;
  onFileChange: (file: File | null) => void;
  onSubmit: (e: FormEvent<HTMLFormElement>) => void;
  isParsing: boolean;
  hasBank: boolean;
  error: string | null;
};

export function CvUploadCard({
  cvFile,
  onFileChange,
  onSubmit,
  isParsing,
  hasBank,
  error,
}: CvUploadCardProps) {
  return (
    <section aria-labelledby="cv-heading">
      <h2 id="cv-heading" className="text-xl font-bold">
        1. Add your CV
      </h2>
      <p className="mt-1 text-muted">
        Use your fullest version. JATA picks out what fits each job.
      </p>

      <form onSubmit={onSubmit} className="mt-4">
        <div className="relative rounded-md border border-dashed border-[#8f9db5] bg-white px-4 py-5 transition-colors focus-within:border-chalk hover:border-chalk">
          <input
            id="cv-file"
            aria-label="Choose your CV"
            type="file"
            accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"
            onChange={(event) => onFileChange(event.target.files?.[0] ?? null)}
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          />
          <p className="truncate font-medium">
            {cvFile ? cvFile.name : "Drop your CV here, or choose a file"}
          </p>
          <p className="text-sm text-muted">
            {cvFile
              ? `${Math.max(1, Math.round(cvFile.size / 1024)).toLocaleString("en")} KB`
              : "PDF, DOCX or TXT, up to 4 MB"}
          </p>
        </div>

        {(cvFile || !hasBank) && (
          <button
            type="submit"
            disabled={isParsing || !cvFile}
            className={`${primaryButton} mt-3 w-full`}
          >
            {isParsing ? (
              <>
                <Spinner /> Reading your CV…
              </>
            ) : hasBank ? (
              "Replace with this CV"
            ) : (
              "Read my CV"
            )}
          </button>
        )}
        {isParsing && (
          <p role="status" className="mt-2 text-sm text-muted">
            This can take up to a minute.
          </p>
        )}
      </form>
      {error && <ErrorMessage>{error}</ErrorMessage>}
    </section>
  );
}
