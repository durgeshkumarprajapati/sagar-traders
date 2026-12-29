"use client";
import { createContext, use, useCallback, useRef, useState } from "react";
import { CheckIcon } from "./icons";

const Ctx = createContext<(msg: string) => void>(() => {});
export const useToast = () => use(Ctx);

export function Toasts({ children }: { children: React.ReactNode }) {
  const [msg, setMsg] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const show = useCallback((m: string) => { setMsg(m); clearTimeout(timer.current); timer.current = setTimeout(() => setMsg(""), 4500); }, []);
  return (
    <Ctx value={show}>
      {children}
      <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-24 z-50 flex justify-center px-4 md:bottom-8">
        {msg && <p className="flex items-center gap-2 rounded-md border-2 border-white bg-deep px-4 py-3 font-semibold"><CheckIcon className="size-5" />{msg}</p>}
      </div>
    </Ctx>
  );
}
