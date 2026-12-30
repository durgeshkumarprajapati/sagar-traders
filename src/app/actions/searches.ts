"use server";
import { z } from "zod";
import { assertRole } from "@/lib/auth";
import { AppError, db, run } from "@/lib/db";
import { f, parse, safe } from "@/lib/action";
import { getT } from "@/lib/locale";
import { keep } from "@/lib/search";
import type { ActionResult } from "@/lib/types";

const word = (v: string) => z.string().min(2).max(80).parse(v);
const drop = (q: string) => run(db().from("search_misses").delete().eq("query", q));

/** Admin: teaches the search. The words people used are saved with the material they meant. */
export async function teachSearch(query: string, fd: FormData): Promise<ActionResult> {
  return safe(async () => {
    await assertRole("admin");
    const q = word(query), { material_id } = parse(z.object({ material_id: f.id }), fd), words = keep(q);
    if (!words) throw new AppError("NO_USEFUL_WORDS");
    const m = await run<{ keywords: string } | null>(db().from("materials").select("keywords").eq("id", material_id).maybeSingle());
    if (!m) throw new AppError("ITEM_UNAVAILABLE");
    const all = [...new Set(`${m.keywords} ${words}`.trim().split(/\s+/))].join(" ");
    if (all.length > 300) throw new AppError("TOO_MANY_WORDS");
    await run(db().from("materials").update({ keywords: all }).eq("id", material_id));
    await drop(q);
    return { ok: true, message: (await getT()).t("teach_done") };
  });
}
export async function forgetSearch(query: string): Promise<ActionResult> {
  return safe(async () => { await assertRole("admin"); await drop(word(query)); return { ok: true, message: (await getT()).t("search_removed") }; });
}
