"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useT } from "./i18n";
import { ErrorBox } from "./form";
import { MicIcon } from "./icons";
import type { Key } from "@/lib/i18n";

// The phone's own speech service. Not in TypeScript's list of browser features yet.
type Heard = { isFinal: boolean; length: number; [i: number]: { transcript: string } };
type Recognizer = {
  lang: string; interimResults: boolean; maxAlternatives: number; continuous: boolean; start(): void; stop(): void; abort(): void;
  onstart: (() => void) | null; onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null; onresult: ((e: { results: { length: number; [i: number]: Heard } }) => void) | null;
};
const engine = () => { const w = window as unknown as Record<string, new () => Recognizer>; return w.SpeechRecognition ?? w.webkitSpeechRecognition; };
const never = () => () => {};
const LANG = "voice-lang";
const saved = (): "hi" | "en" => { try { return localStorage.getItem(LANG) === "en" ? "en" : "hi"; } catch { return "hi"; } };
const PROBLEM: Record<string, Key> = { "not-allowed": "voice_blocked", "service-not-allowed": "voice_off", "audio-capture": "voice_no_mic", network: "voice_network", "no-speech": "voice_silent", "language-not-supported": "voice_off" };

/** Tap, say what you need, and the results open. Shown only where the phone or browser can do it. */
export function VoiceSearch({ category }: { category: string }) {
  const { t } = useT(), router = useRouter(), can = useSyncExternalStore(never, () => !!engine(), () => false);
  const box = useRef<HTMLDialogElement>(null), rec = useRef<Recognizer>(null), timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [text, setText] = useState(""), [state, setState] = useState<"wait" | "listen" | "done">("wait"), [problem, setProblem] = useState<Key | null>(null), [lang, setLang] = useState<"hi" | "en">("hi");

  const quiet = () => { clearTimeout(timer.current); const r = rec.current; rec.current = null; if (r) { r.onstart = r.onend = r.onerror = r.onresult = null; try { r.abort(); } catch { /* already over */ } } };
  useEffect(() => quiet, []);

  const listen = (l: "hi" | "en") => {
    quiet();
    const Engine = engine(), r = new Engine();
    rec.current = r;
    let heard: string[] = [], over = false;
    const fail = (k: Key) => { if (over) return; over = true; quiet(); setProblem(k); };
    const finish = () => {
      if (over) return;
      if (!heard[0]) return fail("voice_silent");
      over = true; quiet(); setState("done");
      const [q, ...a] = heard, p = new URLSearchParams({ q, v: "1", ...(category && { c: category }) });
      a.slice(0, 2).forEach((x) => p.append("a", x));
      router.push(`/search?${p}`);
      timer.current = setTimeout(() => box.current?.close(), 500);
    };
    r.lang = l === "hi" ? "hi-IN" : "en-IN"; r.interimResults = true; r.maxAlternatives = 3; r.continuous = false;
    r.onstart = () => { clearTimeout(timer.current); setState("listen"); timer.current = setTimeout(() => { try { r.stop(); } catch { finish(); } }, 12000); };
    r.onresult = (e) => {
      const last = e.results[e.results.length - 1], all = Array.from({ length: e.results.length }, (_, i) => e.results[i][0].transcript).join(" ").trim().slice(0, 80);
      setText(all);
      heard = [all, ...(e.results.length === 1 ? Array.from({ length: last.length }, (_, i) => last[i].transcript.trim().slice(0, 80)) : [])].filter((x, i, s) => x && s.indexOf(x) === i);
      if (last.isFinal) finish();
    };
    r.onerror = (e) => (heard[0] && e.error !== "not-allowed" ? finish() : fail(PROBLEM[e.error] ?? "voice_failed"));
    r.onend = finish;
    setText(""); setProblem(null); setState("wait"); setLang(l);
    if (!box.current?.open) box.current?.showModal();
    timer.current = setTimeout(() => fail("voice_failed"), 15000); // some browsers have the feature but never answer. Allows time for the permission question
    try { r.start(); } catch { fail("voice_failed"); }
  };
  const swap = (l: "hi" | "en") => { try { localStorage.setItem(LANG, l); } catch { /* only for this time */ } listen(l); };

  if (!can) return null;
  return (
    <>
      <button type="button" aria-label={t("voice_button")} title={t("voice_button")} onClick={() => listen(saved())} className="absolute top-1/2 right-1.5 grid size-11 -translate-y-1/2 place-items-center rounded-md hover:bg-lift"><MicIcon className="size-7" /></button>
      <dialog ref={box} aria-label={t("voice_title")} onClose={quiet} className="w-[min(26rem,92vw)] rounded-md border-2 border-white bg-board p-5 text-center">
        <h2>{t(problem ? "voice_not_heard" : "voice_title")}</h2>
        {problem ? <div className="mt-4 text-left"><ErrorBox>{t(problem)}</ErrorBox></div> : <>
          <span className={`mx-auto my-5 grid size-24 place-items-center rounded-full border-2 border-white ${state === "listen" ? "bg-lift motion-safe:animate-pulse" : "bg-deep"}`}><MicIcon className="size-12" /></span>
          <p aria-live="polite" className="min-h-14 text-xl font-bold wrap-anywhere">{text || t(state === "listen" ? "voice_listening" : "voice_starting")}</p>
          {!text && <p className="mt-1">{t("voice_example")}</p>}</>}
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          {problem && <button type="button" className="btn btn-main" onClick={() => listen(lang)}>{t("voice_again")}</button>}
          <button type="button" className="btn" onClick={() => box.current?.close()}>{t("close")}</button>
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-center gap-2 border-t border-line pt-4"><span>{t("voice_speak_in")}</span>{(["hi", "en"] as const).map((x) => <button key={x} type="button" lang={x} aria-pressed={lang === x} className="btn btn-small aria-pressed:border-white aria-pressed:bg-deep" onClick={() => swap(x)}>{x === "hi" ? <span className="hi-word">हिंदी</span> : "English"}</button>)}</div>
      </dialog>
    </>
  );
}
