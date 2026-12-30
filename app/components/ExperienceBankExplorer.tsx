"use client";

import { useMemo } from "react";
import {
  filterBullets,
  type ExperienceBullet,
  type ExperienceCategory,
} from "@/lib/experience";
import { textButton } from "./ui";

export const CATEGORY_LABELS: Record<ExperienceCategory, string> = {
  "cloud-infrastructure": "Cloud",
  "software-mobile": "Software & mobile",
  "data-analytics": "Data",
  "product-operations": "Product & operations",
  "leadership-management": "Leadership",
  "speaking-achievements": "Speaking & awards",
  technical: "Technical",
};

const STRENGTH_LABELS = { high: "High impact", medium: "Medium impact", low: "Low impact" };

type ExperienceBankExplorerProps = {
  experienceBank: ExperienceBullet[];
  /** Ids the AI picked for the current job, best match first. */
  matchedIds: string[];
  searchQuery: string;
  onSearchChange: (query: string) => void;
  selectedCategory: string;
  onCategorySelect: (category: string) => void;
  onDeleteBullet: (id: string) => void;
  onClearAll: () => void;
};

export function ExperienceBankExplorer({
  experienceBank,
  matchedIds,
  searchQuery,
  onSearchChange,
  selectedCategory,
  onCategorySelect,
  onDeleteBullet,
  onClearAll,
}: ExperienceBankExplorerProps) {
  const categories = useMemo(
    () => Array.from(new Set(experienceBank.map((bullet) => bullet.category))),
    [experienceBank]
  );

  // Deleting a category's last bullet removes its filter, so go back to "all".
  const category = categories.some((c) => c === selectedCategory) ? selectedCategory : "all";

  const filteredBullets = useMemo(
    () => filterBullets(experienceBank, category, searchQuery),
    [experienceBank, category, searchQuery]
  );

  if (experienceBank.length === 0) return null;

  const filters = [
    { id: "all", label: "All" },
    ...categories.map((c) => ({ id: c as string, label: CATEGORY_LABELS[c] })),
  ];

  return (
    <section aria-labelledby="bank-heading" className="mt-10">
      <div className="flex items-baseline justify-between gap-4">
        <h2 id="bank-heading" className="text-xl font-bold">
          Your experience{" "}
          <span className="font-normal text-muted">({experienceBank.length})</span>
        </h2>
        <button type="button" onClick={onClearAll} className={textButton}>
          Clear all
        </button>
      </div>

      <input
        type="search"
        aria-label="Search your experience"
        value={searchQuery}
        onChange={(event) => onSearchChange(event.target.value)}
        placeholder="Search roles, skills or numbers"
        className="mt-4 h-11 w-full rounded-md border border-line bg-white px-3 placeholder:text-muted"
      />

      <div className="mt-3 flex flex-wrap gap-2">
        {filters.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            aria-pressed={category === id}
            onClick={() => onCategorySelect(id)}
            className={`cursor-pointer rounded-full border px-3 py-1 text-sm font-medium transition-colors ${
              category === id
                ? "border-ink bg-ink text-white"
                : "border-line bg-white text-muted hover:border-ink hover:text-ink"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <ul
        tabIndex={0}
        aria-label="Experience list"
        className="mt-4 max-h-[26rem] overflow-y-auto divide-y divide-line border-y border-line bg-white lg:max-h-[64rem]"
      >
        {filteredBullets.map((bullet) => {
          const rank = matchedIds.indexOf(bullet.id) + 1;
          return (
            <li key={bullet.id} className={`py-4 pr-2 pl-6 ${rank ? "matched" : ""}`}>
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <p className="leading-relaxed">{bullet.text}</p>
                  <p className="mt-1.5 text-sm text-muted">
                    {[bullet.context.role, bullet.context.org].filter(Boolean).join(", ")}
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                    {rank > 0 && (
                      <span className="rounded-sm bg-tape px-1.5 font-semibold">Match {rank}</span>
                    )}
                    {bullet.metrics && (
                      <span className="font-semibold text-chalk">{bullet.metrics}</span>
                    )}
                    <span className={bullet.strength === "high" ? "font-medium" : "text-muted"}>
                      {STRENGTH_LABELS[bullet.strength]}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onDeleteBullet(bullet.id)}
                  aria-label={`Delete: ${bullet.text}`}
                  className="grid h-10 w-10 shrink-0 cursor-pointer place-items-center rounded-md text-xl text-muted transition-colors hover:bg-pane hover:text-alert"
                >
                  <span aria-hidden>×</span>
                </button>
              </div>
            </li>
          );
        })}
        {filteredBullets.length === 0 && (
          <li className="px-6 py-8 text-muted">
            Nothing matches that search. Try another word or filter.
          </li>
        )}
      </ul>
    </section>
  );
}
