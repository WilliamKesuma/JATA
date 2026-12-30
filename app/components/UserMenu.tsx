"use client";

import type { User } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";
import { textButton } from "./ui";

type UserMenuProps = {
  user: User;
  onSignOut: () => void;
};

export function UserMenu({ user, onSignOut }: UserMenuProps) {
  async function handleSignOut() {
    await createClient()?.auth.signOut();
    onSignOut();
  }

  return (
    <div className="flex min-w-0 items-center gap-4 text-sm">
      <span className="truncate text-muted">{user.email}</span>
      <button type="button" onClick={handleSignOut} className={`${textButton} shrink-0`}>
        Sign out
      </button>
    </div>
  );
}
