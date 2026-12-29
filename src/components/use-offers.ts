"use client";
import { useEffect, useState } from "react";
import { getOffers } from "@/app/actions/orders";
import type { PublicOffer } from "@/lib/types";

/** Live rates for the materials in the cart. */
export function useOffers(ids: string[]) {
  const key = [...ids].sort().join(",");
  const [state, set] = useState<{ key: string; offers: PublicOffer[] | null; failed: boolean }>({ key: "", offers: null, failed: false });
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    if (!key) return;
    let live = true;
    getOffers(key.split(",")).then((offers) => live && set({ key, offers, failed: false }), () => live && set((s) => ({ ...s, failed: true })));
    return () => { live = false; };
  }, [key, turn]);
  return { offers: state.offers, failed: state.failed, reload: () => setTurn((n) => n + 1) };
}
