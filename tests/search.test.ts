import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { keep, rank, sound, type Entry } from "../src/lib/search";

// The materials in the starting data, plus some a supplier could add without any search words.
const cats: Record<string, [string, string]> = { cement: ["Cement", "सीमेंट"], steel: ["TMT steel", "सरिया"], sand: ["Sand and aggregate", "रेत और गिट्टी"], bricks: ["Bricks and blocks", "ईंट और ब्लॉक"], plumbing: ["Pipes and plumbing", "पाइप और प्लंबिंग"], paint: ["Paint and putty", "पेंट और पुट्टी"], tiles: ["Tiles", "टाइल्स"], electrical: ["Electrical", "बिजली का सामान"], hardware: ["Hardware", "हार्डवेयर"] };
const make = (slug: string, name_en: string, name_hi = "", brand = "", keywords = "", in_stock = true): Entry => ({ id: name_en, name_en, name_hi, brand, keywords, category_slug: slug, category_en: cats[slug][0], category_hi: cats[slug][1], in_stock });
const seed = [...readFileSync(new URL("../supabase/seed_base.sql", import.meta.url), "utf8").matchAll(/\('(\w+)','([^']+)','([^']+)','([^']*)','\w+','([^']+)','\d+',\d+\)/g)].map((m) => make(m[1], m[2], m[3], m[4], m[5]));
const all = [...seed, make("electrical", "Polycab wire 1.5 sq mm", "", "Polycab"), make("electrical", "Anchor switch"), make("tiles", "Kajaria floor tile 2x2"), make("plumbing", "Sintex 1000 litre", "", "Sintex"), make("bricks", "AAC block 6 inch"), make("paint", "Asian Paints Apex 20 litre", "", "Asian Paints"), make("hardware", "GI sheet 10 feet"), make("sand", "Stone dust")];
const top = (q: string) => rank(q, all).full.map((x) => x.name_en), close = (q: string) => rank(q, all).close.map((x) => x.name_en);

describe("search", () => {
  it("has the starting materials to work with", () => expect(seed.length).toBeGreaterThan(10));
  it("hears the same word in Hindi, Hinglish and English", () => {
    expect(sound("ईंट")).toBe(sound("eent")); expect(sound("सरिया")).toBe(sound("sariya")); expect(sound("पाइप")).toBe(sound("paip")); expect(sound("गिट्टी")).toBe(sound("gitti"));
  });
  const kinds: [string[], RegExp][] = [
    [["सीमेंट", "मुझे दस बोरी सीमेंट चाहिए", "mujhe 10 bori siment chahiye", "I need cement", "simant ka rate", "सीमेंट का रेट क्या है", "Cement!", "भैया सीमेंट दिखाओ", "सिमेन्ट"], /cement/i],
    [["सरिया", "sariya", "लोहा", "छड़ चाहिए", "tmt", "घर बनाने के लिए सरिया", "sarria"], /TMT/],
    [["रेत", "बालू", "ret", "एक ट्रक रेत भेजो", "नदी की रेत", "baalu"], /River sand/], [["गिट्टी", "gitti chahiye", "रोड़ी", "crushed stone"], /Crushed stone/],
    [["ईंट", "int", "eent", "हजार ईंट चाहिए", "इंट"], /brick|block/i], [["पुट्टी", "दीवार की पुट्टी", "putti", "wall putty"], /putty/],
    [["पाइप", "नल का पाइप", "paip", "पानी का पाइप"], /pipe/], [["बिजली का तार", "वायर"], /wire/i], [["टाइल", "टाइल्स दिखाओ", "फर्शी"], /tile/], [["पानी की टंकी", "tanki"], /Sintex/], [["पेंट", "घर का रंग", "colour"], /Paint|putty/i], [["बटन", "switch board"], /switch/], [["चादर"], /sheet/], [["डस्ट"], /dust/],
  ];
  for (const [qs, want] of kinds) for (const q of qs) it(`finds ${want.source} for "${q}"`, () => { const r = top(q).length ? top(q) : close(q); expect(r.length).toBeGreaterThan(0); expect(r[0]).toMatch(want); });
  it("does not confuse rate with sand", () => { expect(top("सरिया का रेट")).toEqual(top("सरिया")); expect(top("आज का रेट")).toEqual([]); });
  it("understands sizes, also in soot", () => {
    for (const q of ["12 mm sariya", "बारह एमएम सरिया", "4 सूत सरिया", "चार सूत का सरिया", "१२ मिमी सरिया"]) expect(top(q)).toEqual(["TMT bar Fe 500D 12 mm"]);
    expect(top("20 mm sariya")).toEqual([]); expect(close("20 mm sariya").slice(0, 2).every((x) => x.startsWith("TMT"))).toBe(true); expect(close("20 mm sariya")).not.toContain("Crushed stone 20 mm");
    expect(top("1 inch pipe")).toEqual(["CPVC pipe 1 inch, 3 metre"]);
  });
  it("finds brands as they sound", () => { for (const q of ["अल्ट्राटेक सीमेंट", "ultratek", "altratech cement", "अल्ट्रा टेक सीमेंट"]) expect(top(q)[0] ?? close(q)[0]).toMatch(/UltraTech/); expect(top("अंबुजा")[0]).toMatch(/Ambuja/); });
  it("shows other cements when the brand is not there, and says it is not the full match", () => { expect(top("बिरला सीमेंट")).toEqual([]); expect(close("बिरला सीमेंट").filter((x) => /cement/i.test(x)).length).toBeGreaterThanOrEqual(3); expect(close("white cement")[0]).toMatch(/cement/i); });
  it("answers two things asked together", () => { const r = top("सीमेंट और रेत चाहिए"); expect(r.some((x) => /cement/i.test(x)) && r.includes("River sand")).toBe(true); expect(r.some((x) => /TMT/.test(x))).toBe(false); });
  it("keeps out-of-stock material, after what is in stock", () => { const r = rank("cement", [make("cement", "A cement", "", "", "", false), make("cement", "B cement")]); expect(r.full.map((x) => x.id)).toEqual(["B cement", "A cement"]); });
  it("understands several things said in a row", () => { const r = top("सीमेंट सरिया ईंट"); for (const x of [/cement/i, /TMT/, /brick/]) expect(r.some((n) => x.test(n))).toBe(true); expect(r).not.toContain("River sand"); });
  it("knows what a job needs", () => { const r = top("मुझे छत की ढलाई के लिए सामान चाहिए"); for (const x of [/cement/i, /TMT/, /sand/, /Crushed/]) expect(r.some((n) => x.test(n))).toBe(true); expect(top("प्लास्टर का सामान")).toContain("River sand"); expect(top("दीवार की पुट्टी")).toEqual(top("पुट्टी")); });
  it("tells ACC from AAC, also when spelt out in Hindi", () => { expect(top("acc")).toEqual(["ACC Gold cement 50 kg"]); expect(top("एसीसी")).toEqual(["ACC Gold cement 50 kg"]); expect(top("एएसी ब्लॉक")).toEqual(["AAC block 6 inch"]); expect(top("ब्लॉक")).toEqual(["AAC block 6 inch"]); });
  it("offers the same kind when a brand is not sold", () => { for (const q of ["Tata tiscon", "टाटा टिस्कॉन सरिया", "जिंदल"]) { expect(top(q)).toEqual([]); expect(close(q)[0]).toMatch(/TMT/); } expect(close("जे के सीमेंट")[0]).toMatch(/cement/); });
  it("tells wires apart", () => { for (const q of ["बांधने वाला तार", "सरिया बांधने का तार"]) expect(top(q)).toEqual(["Binding wire"]); expect(top("सीमेंट वाली ईंट")).toEqual(["Fly ash brick"]); });
  it("finds nothing for something else entirely", () => { for (const q of ["mobile phone", "मोबाइल फोन", "xyzabc"]) { expect(top(q)).toEqual([]); expect(close(q)).toEqual([]); } });
  it("saves only the useful words", () => { expect(keep("मुझे दस बोरी बिरला सीमेंट चाहिए")).toBe("बिरला सीमेंट"); expect(keep("mujhe 10 kg chahiye")).toBe(""); });
  it("stays fast with a large catalogue", () => { const big = Array.from({ length: 3000 }, (_, i) => make("hardware", `Item ${i} fitting`, `सामान ${i}`)); const t = performance.now(); rank("मुझे बारह एमएम सरिया चाहिए", big); expect(performance.now() - t).toBeLessThan(1500); });
});
