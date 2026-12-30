import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";

/**
 * Keeps signed-in people signed in by renewing their session cookie when it is about to run out. Most requests need no call to Supabase here.
 * This does not decide who anyone is: pages and actions check that with Supabase themselves (see getProfile).
 */
export async function proxy(request: NextRequest) {
  if (!request.cookies.getAll().some((c) => c.name.startsWith("sb-"))) return NextResponse.next();
  let response = NextResponse.next({ request });
  const supabase = createServerClient(process.env.SUPABASE_URL!, process.env.SUPABASE_PUBLISHABLE_KEY!, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list) => {
        for (const { name, value } of list) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of list) response.cookies.set(name, value, { ...options, httpOnly: true });
      },
    },
  });
  await supabase.auth.getSession();
  return response;
}

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|icons|fonts|sw.js|manifest.webmanifest|offline.html|.*\\.png$).*)"],
};
