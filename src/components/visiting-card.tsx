"use client";
import qrcode from "qrcode-generator";
import { useEffect, useRef, useState } from "react";
import { ErrorBox } from "./form";
import { useT } from "./i18n";
import { LOGO } from "./icons";

export type Card = { name: string; tagline: string; owner: string; phone: string; whatsapp: string; email: string; address: string; hours: string; website: string; gstin: string; url: string };
type Row = [label: string, value: string];

// 90 x 54 mm, the usual visiting card size in India, drawn at 600 dots per inch so it also prints sharply.
const W = 1000, H = 600, SCALE = 2.126, PAD = 62, FONT = '"Anek Devanagari Variable", system-ui, sans-serif';

function draw(canvas: HTMLCanvasElement, c: Card, rows: Row[]) {
  canvas.width = Math.round(W * SCALE); canvas.height = Math.round(H * SCALE);
  const x = canvas.getContext("2d")!;
  x.setTransform(SCALE, 0, 0, SCALE, 0, 0);
  const font = (weight: number, size: number, narrow = false) => { x.font = `${weight} ${size}px ${FONT}`; if ("fontStretch" in x) x.fontStretch = narrow ? "semi-condensed" : "normal"; };
  const wrap = (text: string, max: number) => {
    const out: string[] = []; let line = "";
    for (const word of text.split(/\s+/).filter(Boolean)) { const next = line ? `${line} ${word}` : word; if (line && x.measureText(next).width > max) { out.push(line); line = word; } else line = next; }
    return line ? [...out, line] : out;
  };
  const mark = (left: number, top: number, size: number, color: string) => { x.save(); x.translate(left, top); x.scale(size / 24, size / 24); x.fillStyle = color; x.fill(new Path2D(LOGO)); x.restore(); };

  x.fillStyle = "#0b3d2e"; x.fillRect(0, 0, W, H);
  mark(640, -70, 760, "#0e4535"); // the logo again, very large, as the background
  x.textBaseline = "alphabetic";

  // QR code for the website, top right, on white with a clear border so every phone camera can read it
  const qr = qrcode(0, "M"); qr.addData(c.url); qr.make();
  const n = qr.getModuleCount(), box = 206, dot = box / (n + 8), left = W - 48 - box, topQr = 48;
  x.fillStyle = "#fff"; x.fillRect(left, topQr, box, box); x.fillStyle = "#062a1f";
  for (let r = 0; r < n; r++) for (let q = 0; q < n; q++) if (qr.isDark(r, q)) x.fillRect(left + (q + 4) * dot, topQr + (r + 4) * dot, dot + 0.25, dot + 0.25);
  const beside = left - PAD - 28;

  // Name, made smaller until it fits beside the logo
  mark(PAD, 58, 104, "#fff");
  let size = 78;
  do { font(700, size, true); size -= 2; } while (x.measureText(c.name).width > beside - 130 && size > 30);
  x.fillStyle = "#fff"; x.fillText(c.name, PAD + 130, 58 + 52 + size * 0.34);
  let small = 28;
  do { font(500, small); small -= 1; } while (x.measureText(c.tagline).width > beside && small > 23);
  if (x.measureText(c.tagline).width > beside) font(500, 28);
  let y = 208;
  for (const l of wrap(c.tagline, beside).slice(0, 2)) { x.fillText(l, PAD, y); y += 38; }
  x.fillRect(PAD, y - 12, 90, 5);

  // Details, set from the bottom up so short cards stay balanced
  let text = 29, lines: { label: string; value: string; first: boolean }[] = [], labels = 0;
  for (; text >= 19; text -= 1) {
    font(700, text); labels = Math.max(0, ...rows.map((r) => x.measureText(r[0]).width)) + 26;
    font(500, text); lines = rows.flatMap(([label, v]) => wrap(v, W - PAD * 2 - labels).map((value, i) => ({ label, value, first: i === 0 })));
    if (lines.length * text * 1.36 <= H - PAD - y - 24) break;
  }
  let at = H - PAD - (lines.length - 1) * text * 1.36;
  for (const l of lines) {
    if (l.first) { font(700, text); x.fillText(l.label, PAD, at); }
    font(500, text); x.fillText(l.value, PAD + labels, at); at += text * 1.36;
  }
}

const isLocal = (url: string) => /^https?:\/\/(localhost|127\.|192\.168\.|10\.)/.test(url);

/** Button that opens the shop's visiting card, with a PNG download. */
export function VisitingCard({ card }: { card: Card }) {
  const { t } = useT(), dialog = useRef<HTMLDialogElement>(null), canvas = useRef<HTMLCanvasElement>(null);
  const [open, setOpen] = useState(false), [error, setError] = useState("");
  const phone = (n: string) => `+91 ${n.slice(0, 5)} ${n.slice(5)}`;
  const all: Row[] = [[t("f_owner"), card.owner], [t("card_phone"), card.phone && phone(card.phone)], ["WhatsApp", card.whatsapp !== card.phone && card.whatsapp ? phone(card.whatsapp) : ""], [t("f_email"), card.email],
    [t("location"), card.address], [t("hours"), card.hours], [t("card_website"), card.website], ["GSTIN", card.gstin]];
  const rows = all.filter(([, v]) => v), key = JSON.stringify([card, rows]);

  useEffect(() => {
    if (!open) return;
    let live = true;
    const [c, r] = JSON.parse(key) as [Card, Row[]];
    // Load the letters this card needs first. If that fails, it still draws with a plain font.
    Promise.allSettled([500, 700].map((w) => document.fonts.load(`${w} 30px ${FONT}`, key))).then(() => { if (live && canvas.current) draw(canvas.current, c, r); });
    return () => { live = false; };
  }, [open, key]);

  const download = () => {
    setError("");
    canvas.current?.toBlob((blob) => {
      if (!blob) return setError(t("card_failed"));
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `${card.name.replace(/[^\p{L}\p{M}\p{N} ]/gu, "").trim() || "Sagar Traders"} visiting card.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    }, "image/png");
  };
  return (
    <>
      <button type="button" className="btn" onClick={() => { setOpen(true); dialog.current?.showModal(); }}>{t("visiting_card")}</button>
      <dialog ref={dialog} onClose={() => setOpen(false)} onClick={(e) => { if (e.target === e.currentTarget) e.currentTarget.close(); }} aria-label={t("visiting_card")} className="w-[min(46rem,94vw)] rounded-md border-2 border-white bg-deep p-0">
        <div className="p-4 sm:p-5">
          <h2 className="mb-3">{t("visiting_card")}</h2>
          <canvas ref={canvas} role="img" aria-label={[card.name, card.tagline, ...rows.map((r) => r.join(": "))].join(". ") + `. ${t("card_qr", { url: card.url })}`} className="block aspect-[5/3] w-full rounded-md border border-line bg-field" />
          {isLocal(card.url) && <p className="mt-3">{t("card_local")}</p>}
          {error && <div className="mt-3"><ErrorBox>{error}</ErrorBox></div>}
          <div className="mt-4 flex flex-wrap gap-3"><button type="button" className="btn btn-main" onClick={download}>{t("card_download")}</button><button type="button" className="btn" onClick={() => dialog.current?.close()}>{t("close")}</button></div>
        </div>
      </dialog>
    </>
  );
}
