"use client";

import type { User } from "@supabase/supabase-js";
import { isSupabaseConfigured } from "@/lib/supabase/client";
import { textButton } from "./ui";
import { UserMenu } from "./UserMenu";

type HeaderProps = {
  user: User | null;
  onOpenAuth: () => void;
  onSignOut: () => void;
};

export function Header({ user, onOpenAuth, onSignOut }: HeaderProps) {
  return (
    <header className="flex items-center justify-between gap-4 border-b border-line px-5 py-4 lg:px-10">
      <div className="flex items-baseline gap-3">
        <h1 className="text-2xl font-extrabold tracking-tight">JATA</h1>
        <p className="hidden text-muted sm:block">Fit your CV to the job you want</p>
      </div>
      {/* Accounts stay hidden until Supabase is set up. */}
      {user ? (
        <UserMenu user={user} onSignOut={onSignOut} />
      ) : isSupabaseConfigured() ? (
        <button type="button" onClick={onOpenAuth} className={textButton}>
          Sign in
        </button>
      ) : null}
    </header>
  );
}
