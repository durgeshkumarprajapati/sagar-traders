"use server";
import { after } from "next/server";
import { z } from "zod";
import { assertRole } from "@/lib/auth";
import { AppError, rpc } from "@/lib/db";
import { f, limit, parse, safe } from "@/lib/action";
import { getT } from "@/lib/locale";
import { notifyProblem } from "@/lib/notify";
import { photos, storePhoto } from "@/lib/photo";
import type { ActionResult } from "@/lib/types";

/** Client: short, damaged or wrong material, with up to three photos. */
export async function reportProblem(orderId: string, fd: FormData): Promise<ActionResult> {
  return safe(async () => {
    const me = await assertRole("customer"), order = z.uuid().parse(orderId);
    const v = parse(z.object({ kind: z.enum(["short", "damaged", "wrong", "other"], "v_choose"), details: f.text(1000, 5) }), fd);
    const files = ["photo1", "photo2", "photo3"].map((k) => fd.get(k)).filter((x): x is File => x instanceof File && x.size > 0);
    if (!files.length && v.kind !== "other") throw new AppError("PROBLEM_PHOTO");
    await limit("problem", 10, 3600, me.id);
    const saved: string[] = [];
    let problem: string;
    try {
      for (const file of files) saved.push(await storePhoto("proofs", file, `problems/${order}/`));
      problem = await rpc<string>("report_problem", { p_customer: me.id, p_order: order, p_kind: v.kind, p_details: v.details, p_photos: saved });
    } catch (e) {
      if (saved.length) after(async () => { await photos("proofs").remove(saved); });
      throw e;
    }
    after(() => notifyProblem(problem, "problem_new"));
    return { ok: true, message: (await getT()).t("problem_sent") };
  });
}
export async function resolveProblem(problemId: string, fd: FormData): Promise<ActionResult> {
  return safe(async () => {
    const me = await assertRole("admin");
    const v = parse(z.object({ outcome: z.enum(["replacement", "refund", "no_action"], "v_choose"), reply: f.text(500, 3) }), fd);
    await rpc("resolve_problem", { p_admin: me.id, p_problem: z.uuid().parse(problemId), p_outcome: v.outcome, p_reply: v.reply });
    after(() => notifyProblem(problemId, "problem_done"));
    return { ok: true, message: (await getT()).t("problem_answered") };
  });
}
