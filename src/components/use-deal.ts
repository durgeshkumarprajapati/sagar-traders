"use client";
import { useEffect, useState } from "react";
import { previewOffer } from "@/app/actions/orders";
import type { Deal } from "@/lib/types";

/** The offer for this order. Asked again when the order or the address changes; empty text asks nothing. */
export function useDeal(ask: string) {
  const [state, set] = useState<{ ask: string; deal: Deal | null }>({ ask: "", deal: null }), [turn, setTurn] = useState(0);
  useEffect(() => {
    if (!ask) return;
    let live = true;
    const timer = setTimeout(() => previewOffer(JSON.parse(ask)).then((deal) => live && set({ ask, deal }), () => live && set({ ask, deal: null })), 250);
    return () => { live = false; clearTimeout(timer); };
  }, [ask, turn]);
  return { deal: ask ? state.deal : null, checking: !!ask && state.ask !== ask, again: () => setTurn((n) => n + 1) };
}
