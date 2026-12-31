import "server-only";
import { unstable_cache } from "next/cache";
import { cache } from "react";
import { db, run } from "./db";
import type { Category, Pincode, Settings } from "./types";

// Nearly every page needs these and they rarely change, so they are remembered for a minute. Saving them in the admin area clears them at once.
export const SHOP = "shop-basics";
const keep = <T>(name: string, get: () => Promise<T>) => cache(unstable_cache(get, [name, process.env.SUPABASE_URL ?? ""], { revalidate: 60, tags: [SHOP] }));

// A new name whenever columns are added, so a copy kept from before the update is never used.
export const getSettings = keep("settings-offers", () => run<Settings>(db().from("settings").select("*").eq("id", 1).single()));
export const getCategories = keep("categories", () => run<Category[]>(db().from("categories").select("*").order("sort")));
const allPincodes = keep("pincodes", () => run<Pincode[]>(db().from("service_pincodes").select("*").order("pincode")));
export const getPincodes = async (activeOnly = true) => (await allPincodes()).filter((p) => !activeOnly || p.is_active);
