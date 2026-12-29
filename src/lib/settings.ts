import "server-only";
import { cache } from "react";
import { db, run } from "./db";
import type { Category, Pincode, Settings } from "./types";

export const getSettings = cache(() => run<Settings>(db().from("settings").select("*").eq("id", 1).single()));
export const getCategories = cache(() => run<Category[]>(db().from("categories").select("*").order("sort")));
export const getPincodes = cache((activeOnly = true) => {
  const q = db().from("service_pincodes").select("*").order("pincode");
  return run<Pincode[]>(activeOnly ? q.eq("is_active", true) : q);
});
