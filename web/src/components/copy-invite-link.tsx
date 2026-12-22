"use client";

import { useState } from "react";

export function CopyInviteLink({ token }: { token: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const link = () => `${window.location.origin}/signup?invite=${encodeURIComponent(token)}`;

  async function copy() {
    try {
      await navigator.clipboard.writeText(link());
      setState("copied");
      setTimeout(() => setState("idle"), 2000);
    } catch {
      setState("failed");
    }
  }

  if (state === "failed") {
    return (
      <input
        readOnly
        autoFocus
        aria-label="Invite link"
        value={link()}
        onFocus={(e) => e.target.select()}
        className="h-8 w-40 rounded-lg border border-cardline bg-card px-2 text-xs text-heading"
      />
    );
  }
  return (
    <button type="button" onClick={copy} className="text-primary hover:underline">
      <span aria-live="polite">{state === "copied" ? "Copied" : "Copy link"}</span>
    </button>
  );
}
