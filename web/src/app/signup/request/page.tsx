import { redirect } from "next/navigation";
import { currentProfile } from "@/lib/supabase-server";
import { RequestClient } from "./request-client";

export const instant = false;

export default async function RequestJoinPage() {
  const profile = await currentProfile();
  // The institution list is only readable once signed in.
  if (!profile) redirect("/signup");
  if (profile.role) redirect("/post-login");
  return <RequestClient initialName={profile.full_name ?? ""} />;
}
