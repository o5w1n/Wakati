import { redirect } from "next/navigation";
import { currentProfile, latestJoinRequest } from "@/lib/supabase-server";
import SignupClient from "./signup-client";

export const instant = false;

export default async function SignupPage({ searchParams }: { searchParams: Promise<{ invite?: string | string[] }> }) {
  const { invite } = await searchParams;
  const profile = await currentProfile();
  if (profile?.role) redirect("/post-login");
  const request = profile ? await latestJoinRequest(profile.id) : null;

  return (
    <SignupClient
      signedInEmail={profile?.email ?? null}
      initialInvite={typeof invite === "string" ? invite : ""}
      requestStatus={request?.status ?? null}
    />
  );
}
