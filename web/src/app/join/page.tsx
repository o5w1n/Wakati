import { redirect } from "next/navigation";
import { currentProfile } from "@/lib/supabase-server";
import { JoinClient } from "./join-client";

export const instant = false;

export default async function JoinPage() {
  const profile = await currentProfile();
  if (profile?.role) redirect("/post-login");
  return <JoinClient signedInEmail={profile?.email ?? null} initialName={profile?.full_name ?? ""} />;
}
