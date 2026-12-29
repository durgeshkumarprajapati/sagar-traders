"use client";
import { usePathname } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { logout, removePush, savePush } from "@/app/actions/auth";
import { useT } from "./i18n";
import { ShareIcon } from "./icons";
import { useToast } from "./toast";
import { ActionButton, ErrorBox } from "./form";

export function RegisterWorker() {
  useEffect(() => { navigator.serviceWorker?.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {}); }, []);
  return null;
}

const keyBytes = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(s.length / 4) * 4, "=")), (c) => c.charCodeAt(0));
const never = () => () => {};
const standalone = () => matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

export function PushToggle({ publicKey, compact }: { publicKey: string; compact?: boolean }) {
  const { t } = useT(), toast = useToast();
  const [on, setOn] = useState<boolean | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const support = useSyncExternalStore(never, () => ("serviceWorker" in navigator && "PushManager" in window && "Notification" in window ? "yes" : isIos() && !standalone() ? "ios" : "no"), () => "wait");
  useEffect(() => { if (support === "yes") navigator.serviceWorker.ready.then((r) => r.pushManager.getSubscription()).then((s) => setOn(!!s && Notification.permission === "granted")).catch(() => setOn(false)); }, [support]);
  if (!publicKey || support === "wait" || (compact && on !== false)) return null;
  if (support !== "yes") return compact ? null : <p>{t(support === "ios" ? "push_ios" : "push_unsupported")}</p>;

  const enable = async () => {
    setBusy(true); setError("");
    try {
      if ((await Notification.requestPermission()) !== "granted") { setError(t("push_blocked")); return; }
      const reg = await navigator.serviceWorker.ready;
      await (await reg.pushManager.getSubscription())?.unsubscribe(); // replaces a subscription made with older keys
      const j = (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) })).toJSON();
      const r = await savePush({ endpoint: j.endpoint!, p256dh: j.keys!.p256dh, auth: j.keys!.auth });
      if (r.ok) { setOn(true); toast(r.message ?? ""); } else setError(r.error);
    } catch { setError(t("push_failed")); } finally { setBusy(false); }
  };
  const disable = async () => {
    setBusy(true); setError("");
    try {
      const s = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
      if (s) { await removePush(s.endpoint); await s.unsubscribe(); }
      setOn(false); toast(t("push_off_done"));
    } catch { setError(t("push_failed")); } finally { setBusy(false); }
  };
  return (
    <div className={compact ? "panel mb-6" : ""}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-prose">{t(on ? "push_is_on" : "push_why")}</p>
        <button type="button" className={`btn ${on ? "" : "btn-main"}`} disabled={busy || on === null} onClick={on ? disable : enable}>{busy ? t("working") : t(on ? "push_turn_off" : "push_turn_on")}</button>
      </div>
      {error && <div className="mt-3"><ErrorBox>{error}</ErrorBox></div>}
    </div>
  );
}

type InstallEvent = Event & { prompt: () => Promise<void> };
const HIDE = "sagar-install-hidden";
const hiddenLately = () => { try { return Date.now() - Number(localStorage.getItem(HIDE) ?? 0) < 14 * 864e5; } catch { return false; } };

/** Banner across the top: steps for iPhone, one button on Android. Closing it hides it for two weeks. */
export function InstallBanner() {
  const { t } = useT(), path = usePathname();
  const [ev, setEv] = useState<InstallEvent | null>(null), [closed, setClosed] = useState(false);
  const ios = useSyncExternalStore(never, () => isIos() && !standalone() && !hiddenLately(), () => false);
  useEffect(() => {
    const f = (e: Event) => { e.preventDefault(); if (!hiddenLately()) setEv(e as InstallEvent); };
    window.addEventListener("beforeinstallprompt", f);
    return () => window.removeEventListener("beforeinstallprompt", f);
  }, []);
  if (closed || (!ios && !ev) || path.startsWith("/checkout")) return null;
  const close = () => { setClosed(true); try { localStorage.setItem(HIDE, String(Date.now())); } catch { /* shows again next time */ } };
  return (
    <aside aria-label={t("install_app")} className="border-b-2 border-white bg-board">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
        <div className="min-w-0 flex-1 basis-64"><b className="block">{t(ios ? "banner_ios" : "banner_android")}</b>
          {ios && <ol className="mt-1 space-y-0.5"><li className="flex items-center gap-2">1. {t("banner_ios_1")} <ShareIcon className="size-5" /></li><li>2. {t("banner_ios_2")}</li></ol>}</div>
        <div className="flex gap-2">{ev && <button type="button" className="btn btn-main btn-small" onClick={async () => { await ev.prompt(); setEv(null); }}>{t("install_app")}</button>}<button type="button" className="btn btn-small" onClick={close}>{t("not_now")}</button></div>
      </div>
    </aside>
  );
}
export function InstallHint() {
  const { t } = useT();
  const [ev, setEv] = useState<InstallEvent | null>(null);
  const ios = useSyncExternalStore(never, () => isIos() && !standalone(), () => false);
  useEffect(() => {
    const f = (e: Event) => { e.preventDefault(); setEv(e as InstallEvent); };
    window.addEventListener("beforeinstallprompt", f);
    return () => window.removeEventListener("beforeinstallprompt", f);
  }, []);
  if (ev) return <p className="flex flex-wrap items-center gap-3"><button type="button" className="btn" onClick={async () => { await ev.prompt(); setEv(null); }}>{t("install_app")}</button>{t("install_why")}</p>;
  return ios ? <p>{t("install_ios")}</p> : null;
}

/** Signing out also stops this device from getting the account's notifications. */
export function SignOut() {
  const { t } = useT();
  return (
    <ActionButton action={async () => {
      try {
        const sub = await (await navigator.serviceWorker?.getRegistration())?.pushManager?.getSubscription();
        if (sub) { await removePush(sub.endpoint); await sub.unsubscribe(); }
      } catch { /* signing out matters more */ }
      return logout();
    }}>{t("sign_out")}</ActionButton>
  );
}
