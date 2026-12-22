import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase-server";

/** Where confirmation and password-reset emails land. Turns the emailed code into a session. */
export async function GET(req: NextRequest) {
  const code = req.nextUrl.searchParams.get("code");
  const wanted = req.nextUrl.searchParams.get("next") ?? "";
  // Same-site paths only, so an emailed link can't bounce people to another website.
  const next = /^\/(?![/\\])/.test(wanted) ? wanted : "/post-login";

  if (code) {
    const sb = await supabaseServer();
    const { error } = await sb.auth.exchangeCodeForSession(code);
    if (!error) redirect(next);
  }
  // Also reached when the link is opened in a different browser from the one used to sign up:
  // the email is confirmed by then, but there is no session here yet.
  redirect(next.startsWith("/reset") ? "/reset?expired=1" : "/login?notice=link");
}
