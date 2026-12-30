"use client";

import { FormEvent, useEffect, useState } from "react";
import type { User } from "@supabase/supabase-js";
import {
  CANDIDATE_STORAGE_KEY,
  MAX_CV_BYTES,
  STORAGE_KEY,
  parseCandidate,
  parseExperienceBank,
  type Candidate,
  type ExperienceBullet,
} from "@/lib/experience";
import { createClient } from "@/lib/supabase/client";
import { toTailorResult, type TailorResult } from "@/lib/tailor";
import { Header } from "./components/Header";
import { CvUploadCard } from "./components/CvUploadCard";
import { ExperienceBankExplorer } from "./components/ExperienceBankExplorer";
import { JobDescriptionInput } from "./components/JobDescriptionInput";
import { TailorOutputCard } from "./components/TailorOutputCard";
import { AuthModal } from "./components/AuthModal";

function readApiError(payload: unknown, fallback: string): string {
  if (
    payload &&
    typeof payload === "object" &&
    "error" in payload &&
    typeof payload.error === "string"
  ) {
    return payload.error;
  }
  return fallback;
}

async function postForJson(url: string, init: RequestInit, fallback: string) {
  let response: Response;
  try {
    response = await fetch(url, { method: "POST", ...init });
  } catch {
    throw new Error("Couldn't reach JATA. Check your connection and try again.");
  }
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(readApiError(payload, fallback));
  }
  return payload;
}

const NO_CANDIDATE: Candidate = { name: "", background: "" };

export default function Home() {
  const [jobDescription, setJobDescription] = useState("");
  const [cvFile, setCvFile] = useState<File | null>(null);
  const [experienceBank, setExperienceBank] = useState<ExperienceBullet[]>([]);
  const [hasHydrated, setHasHydrated] = useState(false);
  const [isParsing, setIsParsing] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [cvError, setCvError] = useState<string | null>(null);
  const [tailorError, setTailorError] = useState<string | null>(null);
  const [candidate, setCandidate] = useState<Candidate>(NO_CANDIDATE);
  const [result, setResult] = useState<TailorResult | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [user, setUser] = useState<User | null>(null);
  const [isAuthOpen, setIsAuthOpen] = useState(false);

  // Initialize Auth & Supabase state
  useEffect(() => {
    const supabase = createClient();
    if (!supabase) return;

    supabase.auth.getUser().then(({ data }) => {
      if (data.user) {
        setUser(data.user);
      }
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
    });

    return () => {
      subscription.unsubscribe();
    };
  }, []);

  // Storage hydration from session/local storage
  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        const sessionRaw = sessionStorage.getItem(STORAGE_KEY);
        const localRaw = localStorage.getItem(STORAGE_KEY);
        const raw = sessionRaw || localRaw;

        if (raw) {
          const restored = parseExperienceBank(JSON.parse(raw));
          if (restored && restored.length > 0) {
            setExperienceBank(restored);
            setCandidate(
              parseCandidate(JSON.parse(sessionStorage.getItem(CANDIDATE_STORAGE_KEY) ?? "null"))
            );
          }
        }

        if (localRaw) {
          localStorage.removeItem(STORAGE_KEY);
        }
      } catch {
        sessionStorage.removeItem(STORAGE_KEY);
        localStorage.removeItem(STORAGE_KEY);
      } finally {
        setHasHydrated(true);
      }
    }, 0);

    return () => clearTimeout(timer);
  }, []);

  // Sync to sessionStorage
  useEffect(() => {
    if (!hasHydrated) {
      return;
    }
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(experienceBank));
    sessionStorage.setItem(CANDIDATE_STORAGE_KEY, JSON.stringify(candidate));
  }, [experienceBank, candidate, hasHydrated]);

  // When user logs in, load cloud saved CVs if available
  useEffect(() => {
    if (!user) return;
    const supabase = createClient();
    if (!supabase) return;

    supabase
      .from("saved_cvs")
      .select("bullets")
      .order("updated_at", { ascending: false })
      .limit(1)
      .then(({ data, error: fetchErr }) => {
        if (!fetchErr && data && data.length > 0 && data[0].bullets) {
          const cloudBullets = parseExperienceBank(data[0].bullets);
          if (cloudBullets && cloudBullets.length > 0) {
            setExperienceBank(cloudBullets);
          }
        }
      });
  }, [user]);

  function chooseCv(file: File | null) {
    const tooBig = file !== null && file.size > MAX_CV_BYTES;
    setCvFile(tooBig ? null : file);
    setCvError(tooBig ? "That file is over 4 MB. Try a smaller PDF, or a DOCX or TXT version." : null);
  }

  async function handleImportCv(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!cvFile) return;

    setCvError(null);
    setIsParsing(true);

    try {
      const formData = new FormData();
      formData.append("cv", cvFile);
      const payload = (await postForJson(
        "/api/parse-cv",
        { body: formData },
        "We couldn't read that CV. Please try again."
      )) as { bullets?: unknown; candidate?: unknown } | null;

      const bullets = parseExperienceBank(payload?.bullets);
      if (!bullets || bullets.length === 0) {
        throw new Error("We couldn't find any work experience in that file.");
      }

      setExperienceBank(bullets);
      setCandidate(parseCandidate(payload?.candidate));
      setResult(null);
      setCvFile(null);
      setSelectedCategory("all");
      setSearchQuery("");

      if (user) {
        const saved = await createClient()?.from("saved_cvs").insert({
          user_id: user.id,
          title: cvFile.name.replace(/\.[^/.]+$/, ""),
          bullets,
        });
        if (saved?.error) {
          setCvError("Your CV is ready to use, but it couldn't be saved to your account.");
        }
      }
    } catch (err) {
      setCvError(err instanceof Error ? err.message : "We couldn't read that CV.");
    } finally {
      setIsParsing(false);
    }
  }

  function deleteBullet(id: string) {
    setExperienceBank((current) => current.filter((bullet) => bullet.id !== id));
  }

  function clearAllBullets() {
    if (confirm("Clear your CV and start again?")) {
      setExperienceBank([]);
      setCandidate(NO_CANDIDATE);
      setResult(null);
      setCvFile(null);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const description = jobDescription.trim();
    if (!description || experienceBank.length === 0) return;

    setTailorError(null);
    setIsLoading(true);

    try {
      const payload = await postForJson(
        "/api/tailor",
        {
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ jobDescription: description, experienceBank, candidate }),
        },
        "We couldn't tailor this one. Please try again."
      );
      const tailored = toTailorResult(
        payload,
        experienceBank.map((bullet) => bullet.id)
      );
      if (!tailored) {
        throw new Error("The AI's reply came back incomplete. Please try again.");
      }
      setResult(tailored);

      if (user) {
        await createClient()?.from("tailored_history").insert({
          user_id: user.id,
          job_description: description,
          summary: tailored.summary,
          cover_email: tailored.coverEmail,
          selected_bullet_ids: tailored.selectedBulletIds,
        });
      }
    } catch (err) {
      setTailorError(err instanceof Error ? err.message : "We couldn't tailor this one.");
    } finally {
      setIsLoading(false);
    }
  }

  const bulletsById = new Map(experienceBank.map((bullet) => [bullet.id, bullet]));
  const matchedBullets = (result?.selectedBulletIds ?? []).flatMap(
    (id) => bulletsById.get(id) ?? []
  );
  const hasBank = experienceBank.length > 0;

  return (
    <div className="flex min-h-dvh flex-col">
      <Header user={user} onOpenAuth={() => setIsAuthOpen(true)} onSignOut={() => setUser(null)} />

      <main className="grid flex-1 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <div className="bg-pane px-5 py-8 lg:px-10 lg:py-10">
          <CvUploadCard
            cvFile={cvFile}
            onFileChange={chooseCv}
            onSubmit={handleImportCv}
            isParsing={isParsing}
            hasBank={hasBank}
            error={cvError}
          />
          <ExperienceBankExplorer
            experienceBank={experienceBank}
            matchedIds={matchedBullets.map((bullet) => bullet.id)}
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            selectedCategory={selectedCategory}
            onCategorySelect={setSelectedCategory}
            onDeleteBullet={deleteBullet}
            onClearAll={clearAllBullets}
          />
        </div>

        <div className="px-5 py-8 lg:px-10 lg:py-10">
          <div className="max-w-3xl">
            <JobDescriptionInput
              jobDescription={jobDescription}
              onJobDescriptionChange={setJobDescription}
              onSubmit={handleSubmit}
              isLoading={isLoading}
              isParsing={isParsing}
              hasBank={hasBank}
              error={tailorError}
            />
            <TailorOutputCard result={result} matchedBullets={matchedBullets} />
          </div>
        </div>
      </main>

      <footer className="border-t border-line px-5 py-4 text-sm text-muted lg:px-10">
        Your CV is sent to Google Gemini to be read.{" "}
        {user
          ? "The experience it finds is saved to your account."
          : "The experience it finds stays in this browser tab until you close it. Guests get 10 AI requests an hour."}
      </footer>

      <AuthModal
        isOpen={isAuthOpen}
        onClose={() => setIsAuthOpen(false)}
        onSuccess={() => {
          createClient()
            ?.auth.getUser()
            .then(({ data }) => setUser(data.user));
        }}
      />
    </div>
  );
}
