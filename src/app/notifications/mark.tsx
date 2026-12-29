"use client";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect } from "react";
import { markRead } from "@/app/actions/auth";

/** Links from a notification end in ?n=<its number>. Opening one marks just that notification as read. */
export function ReadOpened() {
  const n = useSearchParams().get("n"), path = usePathname(), router = useRouter();
  useEffect(() => {
    if (!n || !/^\d+$/.test(n)) return;
    let live = true;
    markRead(Number(n)).catch(() => {}).finally(() => {
      window.dispatchEvent(new Event("unread-changed"));
      if (!live) return;
      router.replace(path, { scroll: false });
      router.refresh(); // so going back to the list shows it as read
    });
    return () => { live = false; };
  }, [n, path, router]);
  return null;
}
