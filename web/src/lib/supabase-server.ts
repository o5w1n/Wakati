import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { connection } from "next/server";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

export async function supabaseServer() {
  const store = await cookies();
  return createServerClient(url, anon, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (pairs) => {
        pairs.forEach(({ name, value, options }) => {
          try {
            store.set(name, value, options);
          } catch {
            /* called from a Server Component — middleware refreshes the session */
          }
        });
      },
    },
  });
}

export type AppRole =
  | "super_admin"
  | "timetable_admin"
  | "hod"
  | "lecturer"
  | "student";

export interface SessionProfile {
  id: string;
  email: string;
  university_id: string | null;
  role: AppRole | null;
  full_name: string | null;
}

export async function currentProfile(): Promise<SessionProfile | null> {
  await connection();
  const sb = await supabaseServer();
  const {
    data: { user },
  } = await sb.auth.getUser();
  if (!user) return null;
  const { data } = await sb
    .from("profiles")
    .select("id,email,university_id,role,full_name")
    .eq("id", user.id)
    .maybeSingle();
  if (!data) {
    return {
      id: user.id,
      email: user.email ?? "",
      university_id: null,
      role: null,
      full_name: typeof user.user_metadata.full_name === "string" ? user.user_metadata.full_name : null,
    };
  }
  return data as SessionProfile;
}

export async function latestJoinRequest(userId: string) {
  const sb = await supabaseServer();
  const { data } = await sb
    .from("join_requests")
    .select("status")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data as { status: "pending" | "approved" | "rejected" } | null;
}
