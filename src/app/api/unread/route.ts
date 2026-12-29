import { getProfile } from "@/lib/auth";
import { countUnread } from "@/lib/notify";

/** The number on the bell. */
export async function GET() {
  const me = await getProfile();
  return Response.json({ n: me ? await countUnread(me.id) : 0 }, { headers: { "Cache-Control": "no-store" } });
}
