"use client";
import { createContext, use, useId, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useT } from "./i18n";
import { useToast } from "./toast";
import { WarnIcon } from "./icons";
import type { ActionResult } from "@/lib/types";

const FormCtx = createContext<{ fields: Record<string, string>; pending: boolean }>({ fields: {}, pending: false });

export function ErrorBox({ children }: { children: React.ReactNode }) {
  return (
    <div role="alert" className="flex items-start gap-3 rounded-md border-l-4 border-warn bg-deep px-4 py-3">
      <WarnIcon className="mt-0.5 size-5" /><div>{children}</div>
    </div>
  );
}

/** Phone photos are far bigger than needed. Shrinks them before sending, so uploads work on slow networks. */
async function shrinkPhotos(fd: FormData) {
  for (const [name, v] of [...fd.entries()]) {
    if (!(v instanceof File) || !v.type.startsWith("image/")) continue;
    const product = name === "photo", side = product ? 1000 : 1800; // product photos are shown small, many at a time
    if (v.size < (product ? 150_000 : 600_000)) continue;
    try {
      const img = await createImageBitmap(v, { imageOrientation: "from-image" });
      const k = Math.min(1, side / Math.max(img.width, img.height)), c = document.createElement("canvas");
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      const x = c.getContext("2d")!;
      x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); // see-through parts would turn black in a JPEG
      x.drawImage(img, 0, 0, c.width, c.height);
      const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", 0.82));
      if (blob && blob.size < v.size) fd.set(name, new File([blob], "photo.jpg", { type: "image/jpeg" }));
    } catch { /* the server explains what is wrong with the file */ }
  }
}

type Action = (fd: FormData) => Promise<ActionResult>;

/** Form that keeps what the person typed when something is wrong, and shows the message next to the field. */
export function ActionForm({ action, children, className = "space-y-4", onDone, resetOnDone }: {
  action: Action; children: React.ReactNode; className?: string; onDone?: (data: unknown) => void; resetOnDone?: boolean;
}) {
  const [res, setRes] = useState<ActionResult | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter(), toast = useToast(), { t } = useT();
  const ref = useRef<HTMLFormElement>(null);
  const fields = res && !res.ok ? (res.fields ?? {}) : {};
  return (
    <form ref={ref} noValidate className={className} onSubmit={(e) => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      start(async () => {
        let r: ActionResult;
        try { await shrinkPhotos(fd); r = await action(fd); } catch { r = { ok: false, error: t("err_OFFLINE") }; }
        setRes(r);
        if (!r.ok) {
          const first = Object.keys(r.fields ?? {})[0];
          const el = first ? ref.current?.elements.namedItem(first) : null;
          if (el instanceof HTMLElement) el.focus();
          return;
        }
        if (r.message) toast(r.message);
        if (resetOnDone) ref.current?.reset();
        onDone?.(r.data);
        if (r.redirect) router.push(r.redirect);
        router.refresh();
      });
    }}>
      <FormCtx value={{ fields, pending }}>
        {res && !res.ok && <ErrorBox>{res.error}</ErrorBox>}
        {children}
      </FormCtx>
    </form>
  );
}

type Base = { name: string; label: string; hint?: string; className?: string };
function Wrap({ id, name, label, hint, className, children }: Base & { id: string; children: React.ReactNode }) {
  const err = use(FormCtx).fields[name];
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1 block font-semibold">{label}</label>
      {children}
      {hint && <p id={`${id}-h`} className="mt-1 text-[1rem]">{hint}</p>}
      {err && <p id={`${id}-e`} className="mt-1 flex items-center gap-1.5 font-semibold"><WarnIcon className="size-4" />{err}</p>}
    </div>
  );
}
/** The message for a custom field, such as the star rating. */
export function FieldError({ name }: { name: string }) {
  const err = use(FormCtx).fields[name];
  return err ? <p className="mt-1 flex items-center gap-1.5 font-semibold"><WarnIcon className="size-4" />{err}</p> : null;
}
const aria = (id: string, hint?: string, err?: string) => ({ id, "aria-invalid": !!err, "aria-describedby": [hint && `${id}-h`, err && `${id}-e`].filter(Boolean).join(" ") || undefined });

export function Field({ label, hint, className, ...rest }: Base & Omit<React.ComponentProps<"input">, "name">) {
  const id = useId(), err = use(FormCtx).fields[rest.name];
  return <Wrap {...{ id, label, hint, className }} name={rest.name}><input className="input" {...rest} {...aria(id, hint, err)} /></Wrap>;
}
/** Product photo with a preview. On a phone the button offers the camera and the gallery. */
export function PhotoField({ name = "photo", label, hint, current, className }: { name?: string; label: string; hint?: string; current?: string; className?: string }) {
  const id = useId(), { t } = useT(), err = use(FormCtx).fields[name];
  const input = useRef<HTMLInputElement>(null), url = useRef("");
  const [mine, setMine] = useState(""), [bad, setBad] = useState(false);
  const show = (file?: File) => { if (url.current) URL.revokeObjectURL(url.current); url.current = file ? URL.createObjectURL(file) : ""; setMine(url.current); };
  const clear = () => { if (input.current) input.current.value = ""; show(); };
  const src = mine || current;
  return (
    <Wrap {...{ id, label, hint, className }} name={name}>
      <div className="flex flex-wrap items-center gap-4">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {src && <img src={src} alt={t(mine ? "photo_chosen" : "photo_now")} className="size-28 rounded-md border border-line bg-deep object-contain" onError={() => { if (mine) { clear(); setBad(true); } }} />}
        <div className="flex flex-wrap gap-2">
          <label htmlFor={id} className="btn cursor-pointer has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-white">{t(src ? "photo_change" : "photo_choose")}
            <input ref={input} type="file" name={name} accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => { setBad(false); show(e.target.files?.[0]); }} {...aria(id, hint, err)} /></label>
          {mine && <button type="button" className="btn" onClick={clear}>{t("photo_undo")}</button>}
        </div>
      </div>
      {bad && <p role="alert" className="mt-1 flex items-center gap-1.5 font-semibold"><WarnIcon className="size-4" />{t("err_BAD_PHOTO")}</p>}
    </Wrap>
  );
}
export function Area({ label, hint, className, ...rest }: Base & Omit<React.ComponentProps<"textarea">, "name">) {
  const id = useId(), err = use(FormCtx).fields[rest.name];
  return <Wrap {...{ id, label, hint, className }} name={rest.name}><textarea rows={3} className="input" {...rest} {...aria(id, hint, err)} /></Wrap>;
}
export function Select({ label, hint, className, children, ...rest }: Base & Omit<React.ComponentProps<"select">, "name">) {
  const id = useId(), err = use(FormCtx).fields[rest.name];
  return <Wrap {...{ id, label, hint, className }} name={rest.name}><select className="input" {...rest} {...aria(id, hint, err)}>{children}</select></Wrap>;
}
export function Check({ name, label, defaultChecked }: { name: string; label: string; defaultChecked?: boolean }) {
  return <label className="flex items-center gap-3 py-1 font-semibold"><input type="checkbox" name={name} defaultChecked={defaultChecked} />{label}</label>;
}
export function Submit({ children, className = "btn btn-main" }: { children: React.ReactNode; className?: string }) {
  const { pending } = use(FormCtx), { t } = useT();
  return <button type="submit" disabled={pending} className={className}>{pending ? t("working") : children}</button>;
}

/** One-tap action, with an optional confirmation question. */
export function ActionButton({ action, children, confirm, className = "btn" }: {
  action: () => Promise<ActionResult>; children: React.ReactNode; confirm?: string; className?: string;
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const dlg = useRef<HTMLDialogElement>(null);
  const router = useRouter(), toast = useToast(), { t } = useT();
  const go = () => { dlg.current?.close(); start(async () => {
    let r: ActionResult;
    try { r = await action(); } catch { r = { ok: false, error: t("err_OFFLINE") }; }
    setError(r.ok ? "" : r.error);
    if (r.ok && r.message) toast(r.message);
    if (r.ok && r.redirect) router.push(r.redirect);
    router.refresh();
  }); };
  return (
    <>
      <button type="button" className={className} disabled={pending} onClick={() => (confirm ? dlg.current?.showModal() : go())}>{pending ? t("working") : children}</button>
      {error && <div className="mt-2 w-full"><ErrorBox>{error}</ErrorBox></div>}
      {confirm && (
        <dialog ref={dlg} className="w-[min(26rem,92vw)] rounded-md border-2 border-white bg-board p-5">
          <p className="text-lg font-semibold">{confirm}</p>
          <div className="mt-5 flex flex-wrap gap-3">
            <button type="button" className="btn btn-main" onClick={go}>{children}</button>
            <button type="button" className="btn" onClick={() => dlg.current?.close()}>{t("go_back")}</button>
          </div>
        </dialog>
      )}
    </>
  );
}
