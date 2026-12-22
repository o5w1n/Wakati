import { redirect } from "next/navigation";
import { currentProfile } from "@/lib/supabase-server";
import { CreateClient } from "./create-client";

export const instant = false;

export default async function CreateInstitutionPage() {
  const profile = await currentProfile();
  if (profile?.role) redirect("/post-login");
  return <CreateClient signedInEmail={profile?.email ?? null} initialName={profile?.full_name ?? ""} />;
}
