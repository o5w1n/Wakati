import { redirect } from "next/navigation";
import { currentProfile } from "@/lib/supabase-server";
import SignupClient from "./signup-client";

export const instant = false;

export default async function SignupPage() {
  const profile = await currentProfile();
  if (profile?.role && profile?.university_id) {
    redirect("/post-login");
  }

  return <SignupClient signedInEmail={profile?.email ?? null} />;
}
