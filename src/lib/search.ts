/**
 * Search the way people ask at a shop: "मुझे दस बोरी सीमेंट चाहिए", "4 soot sariya", "nal ka pipe".
 * Words are compared by sound, so Hindi letters, Hinglish and English spellings meet. Pure code, covered by tests.
 */
export type Entry = { id: string; name_en: string; name_hi: string; brand: string; keywords: string; category_slug: string; category_en: string; category_hi: string; in_stock: boolean };

const CONS: Record<string, string> = { क: "k", ख: "kh", ग: "g", घ: "gh", ङ: "n", च: "ch", छ: "chh", ज: "j", झ: "jh", ञ: "n", ट: "t", ठ: "th", ड: "d", ढ: "dh", ण: "n", त: "t", थ: "th", द: "d", ध: "dh", न: "n", प: "p", फ: "ph", ब: "b", भ: "bh", म: "m", य: "y", र: "r", ल: "l", ळ: "l", व: "v", श: "sh", ष: "sh", स: "s", ह: "h" };
const VOW: Record<string, string> = { अ: "a", आ: "aa", इ: "i", ई: "ee", उ: "u", ऊ: "oo", ऋ: "ri", ए: "e", ऐ: "ai", ऍ: "e", ऑ: "o", ओ: "o", औ: "au" };
const SIGN: Record<string, string> = { "ा": "aa", "ि": "i", "ी": "ee", "ु": "u", "ू": "oo", "ृ": "ri", "े": "e", "ै": "ai", "ॅ": "e", "ॉ": "o", "ो": "o", "ौ": "au" };
function latin(w: string): string {
  let out = "";
  const c = [...w];
  c.forEach((x, i) => {
    const next = c[i + 1];
    if (CONS[x]) out += CONS[x] + (next === undefined || SIGN[next] || next === "्" ? "" : "~"); // "~": an "a" that is not written; the last one is not spoken
    else if (x === "ं" || x === "ँ") out += "n";
    else out += VOW[x] ?? SIGN[x] ?? (x === "्" || x === "ः" ? "" : x);
  });
  return out.replace(/([aeiou]n?[b-df-hj-np-tv-z]+)~(?=[b-df-hj-np-tv-z]+[aeiou])/g, "$1").replace(/~/g, "a"); // "बांधने" is said "bandhne", not "bandhane"
}
const LETTERS: [string, string][] = Object.entries({ डब्ल्यू: "w", क्यू: "q", एक्स: "x", एफ: "f", एच: "h", आई: "i", एल: "l", एम: "m", एन: "n", आर: "r", एस: "s", वाई: "y", जेड: "z", यू: "u", ओ: "o", बी: "b", सी: "c", डी: "d", जी: "g", जे: "j", के: "k", पी: "p", टी: "t", वी: "v", ए: "a", ई: "e" });
/** "एसीसी" to "acc", "जेके" to "jk". Empty when the word is not letters said one by one. */
function letters(w: string): string {
  let out = "";
  while (w) { const hit = LETTERS.find(([h]) => w.startsWith(h) && !/^\p{M}/u.test(w.slice(h.length))); if (!hit) return ""; out += hit[1]; w = w.slice(hit[0].length); }
  return out.length > 1 ? out : "";
}
/** How a word sounds, in a simple spelling. */
export function sound(word: string): string {
  const w = letters(word) || latin(word);
  if (w === "acc" || w === "aac") return w; // two different things that would sound the same below
  return w.replace(/chh?/g, "C").replace(/ck/g, "k").replace(/c(?=[eiy])/g, "s").replace(/[cq]/g, "k").replace(/x/g, "ks").replace(/ph/g, "f").replace(/sh/g, "s").replace(/([kgtdbj])h/g, "$1").replace(/wh?/g, "v").replace(/z/g, "j")
  .replace(/a{2,}/g, "a").replace(/ee|ii|iy/g, "i").replace(/oo|uu/g, "u").replace(/m(?=[pb])/g, "n").replace(/(.)\1+/g, "$1");
}
const bones = (s: string) => s.replace(/[aeiouy]/g, "");

function near(a: string, b: string, max: number): boolean { // at most `max` letters different
  if (Math.abs(a.length - b.length) > max) return false;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) { const next = [i]; for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); row = next; }
  return row[b.length] <= max;
}
/** 0 to 1: how likely what was asked (a) is this word (b). */
function alike(a: string, b: string): number {
  if (a === b) return 1;
  const short = Math.min(a.length, b.length);
  if (short >= 4 && (a.startsWith(b) || b.startsWith(a))) return 0.9;
  if (short === 3 && b.startsWith(a)) return 0.75; // still being typed
  if (a[0] === b[0] && bones(a).length >= 3 && bones(a) === bones(b) && Math.abs(a.length - b.length) <= 2) return 0.85;
  if (short >= 5 && near(a, b, short >= 8 ? 2 : 1)) return 0.8;
  return 0;
}

/** Things people ask for, with the words they use. `cat`: everything in this category is one. `like`: what to show when there is none. */
type Group = { words: string; cat?: string; like?: string; look?: boolean };
const GROUPS: Record<string, Group> = {
  white: { words: "white,वाइट,व्हाइट,सफेद,safed", look: true }, red: { words: "red,लाल,lal,laal,रेड", look: true },
  whitecement: { words: "white cement,सफेद सीमेंट,व्हाइट सीमेंट,safed cement", like: "cement" },
  adhesive: { words: "tile adhesive,adhesive,टाइल एडहेसिव,एडहेसिव,tile chemical,टाइल केमिकल,tile gum", like: "tile" },
  bindingwire: { words: "binding wire,बाइंडिंग तार,बाइंडिंग वायर,binding taar,binding tar,बांधने का तार,bandhne ka taar,sariya bandhne ka taar", like: "wire" },
  stonedust: { words: "stone dust,स्टोन डस्ट,डस्ट,dust,चूरी,churi,crusher dust,m sand,एम सैंड,एम सेंड", like: "sand" },
  flyash: { words: "fly ash,फ्लाई ऐश,फ्लाई एश,फ्लाईऐश,flyash,राख,राखड़,rakhad,rakh,सीमेंट की ईंट,cement ki int,cement brick", like: "brick" },
  cement: { words: "cement,सीमेंट,सिमेंट,siment,simant,semint", cat: "cement" },
  steel: { words: "steel,सरिया,सरीया,sariya,saria,sariaa,छड़,chad,chhad,लोहा,लोहे,loha,rod,रॉड,रोड,tmt,टीएमटी,टीएमटी बार,rebar,iron,स्टील,सलिया,saliya", cat: "steel" },
  stone: { words: "gitti,गिट्टी,गिट्टि,गिटटी,giti,aggregate,एग्रीगेट,crushed stone,रोड़ी,rodi,कंकड़,कंकर,kankar,kankad,पत्थर,patthar,stone" },
  sand: { words: "sand,रेत,रेता,रेती,ret,reta,reti,बालू,balu,baalu,बालु,बजरी,bajri,सैंड" },
  murum: { words: "murum,मुरुम,मुरम,मुर्रम,moorum,murram,मिट्टी,mitti,soil", like: "sand" },
  brick: { words: "brick,bricks,ईंट,ईट,इंट,ईंटा,ईंटें,ईंटे,इट्टा,itta,eent,int,eet,inta,ब्रिक", cat: "bricks" },
  block: { words: "block,blocks,ब्लॉक,ब्लाक,aac,एएसी,siporex,सिपोरेक्स", like: "brick" },
  lime: { words: "lime,चूना,chuna,choona" , like: "paint" },
  tank: { words: "tank,टंकी,टैंक,tanki,पानी की टंकी,water tank,sintex,सिंटेक्स", like: "plumbing" },
  tap: { words: "tap,नल,nal,टोंटी,tonti,faucet,cock,टैप,बिब कॉक", like: "pipe" },
  pipe: { words: "pipe,pipes,पाइप,paip,पाईप,pvc,पीवीसी,cpvc,सीपीवीसी,upvc,यूपीवीसी", like: "plumbing" },
  toilet: { words: "toilet,टॉयलेट,टॉयलेट सीट,toilet seat,सीट,commode,कमोड,लैट्रिन,latrine,शौचालय,western seat,indian seat", like: "plumbing" },
  basin: { words: "basin,बेसिन,वॉश बेसिन,wash basin,सिंक,sink", like: "plumbing" },
  plumbing: { words: "plumbing,प्लंबिंग,प्लम्बिंग,नल फिटिंग,nal fitting,sanitary,सेनेटरी,सेनिटरी,पानी का सामान", cat: "plumbing" },
  wire: { words: "wire,तार,taar,tar,वायर,cable,केबल,बिजली का तार,bijli ka taar" },
  switch: { words: "switch,स्विच,बटन,button,batan,switch board,स्विच बोर्ड,बोर्ड,socket,सॉकेट,mcb,एमसीबी", like: "electrical" },
  light: { words: "light,लाइट,बल्ब,bulb,led,एलईडी,बत्ती,batti,tube light,ट्यूबलाइट", like: "electrical" },
  fan: { words: "fan,पंखा,pankha", like: "electrical" },
  electrical: { words: "electrical,electric,बिजली,bijli,इलेक्ट्रिकल,इलेक्ट्रिक,वायरिंग,wiring", cat: "electrical" },
  putty: { words: "putty,पुट्टी,पुट्टि,पुटी,putti,puti,वॉल पुट्टी,wall putty,wall care,वॉल केयर", like: "paint" },
  primer: { words: "primer,प्राइमर,praimer", like: "paint" },
  waterproof: { words: "waterproof,waterproofing,वाटरप्रूफ,वॉटरप्रूफ,वाटरप्रूफिंग,सीलन,seelan,leakage,लीकेज,dr fixit,डॉक्टर फिक्सिट", like: "paint" },
  paint: { words: "paint,पेंट,पेन्ट,pent,रंग,rang,कलर,color,colour,distemper,डिस्टेंपर,emulsion,इमल्शन,enamel,इनेमल,पुताई,putai", cat: "paint" },
  tile: { words: "tile,tiles,टाइल,टाइल्स,टाईल,टाईल्स,tails,tail,फर्शी,farshi", cat: "tiles" },
  marble: { words: "marble,मार्बल,संगमरमर,granite,ग्रेनाइट,kota,कोटा पत्थर,kota stone,kota patthar", like: "tile" },
  sheet: { words: "sheet,शीट,चादर,chadar,चद्दर,chaddar,टीन,tin shed,टीन शेड,tin sheet", like: "hardware" },
  ply: { words: "ply,plywood,प्लाई,प्लाईवुड,लकड़ी,lakdi,wood", like: "hardware" },
  nail: { words: "nail,nails,कील,कीलें,keel,kil,khila,खीला", like: "hardware" },
  screw: { words: "screw,screws,पेंच,पेच,pench,pech,स्क्रू,nut,bolt,नट,बोल्ट,नट बोल्ट", like: "hardware" },
  lock: { words: "lock,ताला,tala,लॉक,कुंडी,kundi,handle,हैंडल,hinge,कब्जा,kabja,kabza", like: "hardware" },
  door: { words: "door,दरवाजा,दरवाज़ा,darwaza,darvaja,window,खिड़की,khidki", like: "hardware" },
  hardware: { words: "hardware,हार्डवेयर", cat: "hardware" },
};

/** Well-known brands: when one is not on sale, others of the same kind are shown. */
const BRANDS: Record<string, string> = { cement: "birla बिरला jk shree श्री dalmia डालमिया lafarge लाफार्ज ramco रामको nuvoco नुवोको duraguard ड्यूरागार्ड ultratech अल्ट्राटेक ambuja अंबुजा acc century सेंचुरी", steel: "tata टाटा tiscon टिस्कॉन kamdhenu कामधेनु jindal जिंदल jsw sail सेल rathi राठी shyam श्याम gk goel गोयल", paint: "asian एशियन berger बर्जर nerolac नेरोलैक dulux डुलक्स nippon निप्पॉन", pipe: "astral एस्ट्रल supreme सुप्रीम ashirvad आशीर्वाद finolex फिनोलेक्स prince प्रिंस", wire: "polycab पॉलीकैब havells हैवेल्स", switch: "anchor एंकर legrand लेग्रैंड", tile: "kajaria कजारिया somany सोमानी johnson जॉनसन", toilet: "hindware हिंदवेयर parryware पैरीवेयर cera सेरा", tap: "jaquar जैकुआर" };
/** Work people name instead of a material, and what it needs. Used only when no material is named. */
const WORK: [string, string[]][] = [
  ["ढलाई dhalai छत chhat chat स्लैब slab लेंटर लिंटर lenter lintel नींव neev foundation कॉलम column बीम beam पिलर pillar rcc", ["cement", "steel", "sand", "stone"]],
  ["दीवार दीवाल deewar diwar diwal wall वॉल वाल चुनाई chunai जुड़ाई judai", ["brick", "cement", "sand"]], ["प्लास्टर plaster plastar पलस्तर", ["cement", "sand"]], ["फर्श farsh floor फ्लोर flooring फ्लोरिंग", ["tile", "cement"]],
];

/** Said around the thing, not the thing. "रेट" (rate) must be here: it sounds like "रेत" (sand). */
const EXTRA = `मुझे मुझको हमें हमको हम मैं मेरे मेरा मेरी अपने लिए लिये को का के की कि में से पर ने है हैं हो होगा होगी था चाहिए चाहिये चाहिएगा चाहते चाहता चाहती दो दे दीजिए दीजिये दें देना देदो दिखाओ दिखाइए दिखाएं दिखाना दिखा बताओ बताइए बताएं बताना बता लेना लेनी लेने खरीदना खरीदनी मंगाना मंगवाना मंगाओ भेजो भेजना भेज ढूंढो ढूंढना खोजो खोजना सर्च करो कर करना करें कितना कितने कितनी क्या कौन कौनसा सा सी से रेट रेट्स भाव दाम कीमत प्राइस आज आजका सबसे सस्ता सस्ती सस्ते अच्छा अच्छी अच्छे बढ़िया बेस्ट वाला वाली वाले माल सामान मटेरियल सामग्री घर मकान बनाना बनाने बनवाना जी भैया भाई भाईसाहब सर हां हाँ ना मिलेगा मिलेगी मिलेंगे मिल जाए जाएगा उपलब्ध थोड़ा थोड़ी कुछ कोई और तथा एवं या भी वह ये यह रायपुर टोटल पूरा पूरी अभी तुरंत जल्दी नमस्ते हेलो बोरी बोरा बोरे बोरियां पैकेट कट्टा कट्टे ट्रक ट्रॉली ट्रैक्टर गाड़ी पीस नग टन क्विंटल ब्रास लीटर डिब्बा बाल्टी बंडल अर्जेंट लगाना लगाने लगाओ डालना डालने
mujhe mujhko muje hame hamko hum main mere mera meri apne liye ko ka ke ki kee me mein se par hai hain he ho hoga chahiye chahie chaiye chahiy chaahiye chahte do dedo dijiye dikhao dikhaiye dikhana batao bataiye lena leni kharidna mangana mangwana bhejo dhundo khojo search karo kar karna kitna kitne kitni kya kaun kaunsa sa si rate rates bhav bhaav daam dam kimat keemat price aaj sabse sasta sasti sabse accha acha achha achi badhiya best wala wali wale vala maal saman samaan material samagri ghar makan banana banane ji bhaiya bhai sir haan milega milegi mil thoda kuch koi aur ya bhi raipur total abhi jaldi hello namaste bori bora boriyan packet katta truck trolley gadi piece pieces nag ton tonne quintal brass litre liter bag bags bundle
i we want need needs to buy a an the for of my me please show find get give some any is are do you have how much what in with and or good cheap cheapest today house home building construction urgent some`;
const JOIN = "और तथा एवं या aur and or ya plus";

const NUM: Record<string, number> = {};
`एक ek one 1|दो two 2|तीन teen three 3|चार char chaar four 4|पांच पाँच panch paanch five 5|छह छः छे छै chhe chhah chah six 6|सात saat seven 7|आठ aath eight 8|नौ nau nine 9|दस das ten 10|ग्यारह gyarah 11|तेरह terah 13|चौदह chaudah 14|पंद्रह पन्द्रह pandrah 15|अठारह atharah 18|चौबीस chaubis 24|तीस tees thirty 30|साठ saath sixty 60|सत्तर sattar 70|अस्सी assi 80|नब्बे nabbe 90|लाख lakh 100000|बारह barah twelve 12|सोलह solah sixteen 16|बीस bees twenty 20|पच्चीस pachis pachchis 25|बत्तीस battis 32|चालीस chalis forty 40|पचास pachas fifty 50|सौ sau hundred 100|हजार hazar hajar thousand 1000|डेढ़ dedh 1.5|ढाई dhai adhai 2.5|आधा आधी aadha adha half 0.5|पौन पौना पौने pauna 0.75|सवा sava 1.25`.split("|").forEach((r) => { const w = r.split(" "), n = Number(w.pop()); for (const x of w) NUM[clean(x)] = n; });
const UNIT: Record<string, string> = {};
Object.entries({ mm: "mm एमएम मिमी मिलीमीटर मिली millimetre millimeter mili", inch: "inch inches इंच इन्च inchi इंची", soot: "soot sut suta सूत सुत", kg: "kg kgs किलो kilo केजी किग्रा kilogram किलोग्राम", ft: "feet foot ft फीट फुट फिट fit", m: "metre meter मीटर mtr" }).forEach(([u, w]) => { for (const x of w.split(" ")) UNIT[clean(x)] = u; });
const SOOT: Record<string, number> = { 2: 6, 2.5: 8, 3: 10, 4: 12, 5: 16, 6: 20, 8: 25 }; // how masons name bars: one soot is an eighth of an inch

function clean(s: string): string {
  return s.normalize("NFKC").toLowerCase().normalize("NFD").replace(/[़̀-ͯ]/g, "").replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x966)).replace(/[\u200b-\u200f]/g, "");
}
const split = (s: string) => clean(s).replace(/(^|\s)जे के(?=\s|$)/g, "$1जेके").replace(/3[/⁄]4/g, " 0.75 ").replace(/1[/⁄]2/g, " 0.5 ").replace(/"/g, " inch ").match(/\d+(?:\.\d+)?|[\p{L}\p{M}]+/gu) ?? [];

const extra = new Set(EXTRA.split(/\s+/).map(clean)), joins = new Set(JOIN.split(" ").map(clean));
const byWord = new Map<string, string>(), bySound = new Map<string, string>();
/** Without the small words, so "बांधने का तार" and "बांधने वाला तार" are the same. */
const core = (w: string[]) => w.filter((x, i) => !extra.has(x) || (NUM[x] !== undefined && UNIT[w[i + 1]]));
for (const [id, g] of Object.entries(GROUPS)) for (const w of g.words.split(",")) { const p = core(split(w)), k = p.join(" "), s = p.map(sound).join(" "); if (!byWord.has(k)) byWord.set(k, id); if (!bySound.has(s)) bySound.set(s, id); }

const brandOf = new Map(Object.entries(BRANDS).flatMap(([id, w]) => w.split(" ").map((x): [string, string] => [sound(clean(x)), id])));
const workOf = new Map(WORK.flatMap(([w, ids]) => w.split(" ").map((x): [string, string[]] => [clean(x), ids])));

type Part = { kind: "group"; id: string } | { kind: "word"; s: string; maybe?: string; like?: string } | { kind: "work"; ids: string[] } | { kind: "size"; v: string[] } | { kind: "bonus"; v: string };
type Parsed = { parts: Part[]; many: boolean };

/** Splits what was said into things, sizes and other words. */
export function parse(text: string, asking = true): Parsed {
  const all = split(text), w = core(all), parts: Part[] = [];
  for (let i = 0; i < w.length;) {
    const n = /^\d/.test(w[i]) ? Number(w[i]) : NUM[w[i]], unit = n !== undefined && UNIT[w[i + 1]];
    if (n !== undefined && unit) {
      const size = unit === "mm" || unit === "inch" ? `${n}${unit}` : unit === "soot" && SOOT[n] ? `${SOOT[n]}mm` : "", had = parts.find((p) => p.kind === "size");
      if (size && had) had.v.push(size); // "8 mm और 12 mm": either will do
      else if (size) parts.push({ kind: "size", v: [size] });
      else parts.push({ kind: "bonus", v: `${n}${unit}` }); // "50 किलो" may be the bag or the quantity
      i += 2; continue;
    }
    let size = 0;
    for (const len of [5, 4, 3, 2, 1]) {
      const run = w.slice(i, i + len);
      if (run.length < len) continue;
      const id = byWord.get(run.join(" ")) ?? bySound.get(run.map(sound).join(" "));
      if (id) { if (!parts.some((p) => p.kind === "group" && p.id === id)) parts.push({ kind: "group", id }); size = len; break; }
    }
    if (size) { i += size; continue; }
    if (n !== undefined) parts.push({ kind: "bonus", v: String(n) });
    else if (asking && workOf.has(w[i])) parts.push({ kind: "work", ids: workOf.get(w[i])! });
    else if (!UNIT[w[i]] && w[i].length > (asking ? 1 : 0)) {
      const pair = w[i + 1] && sound(w[i]) + sound(w[i + 1]), s = pair && brandOf.has(pair) ? pair : sound(w[i]); // "ultra tech"
      if (s === pair) i++;
      let maybe: string | undefined;
      const like = asking ? brandOf.get(s) : undefined;
      if (asking && !like && s.length >= 4) for (const [k, id] of bySound) if (!k.includes(" ") && k.length >= 4 && alike(s, k) >= 0.8 && !k.startsWith(s)) { maybe = id; break; } // a common word, misspelt
      parts.push({ kind: "word", s, maybe, like });
    }
    i++;
  }
  return { parts, many: asking && (all.some((x) => joins.has(x)) || /[,،+&]/.test(text)) };
}

const KNOWN = new Set(["sand", ...Object.values(GROUPS).flatMap((g) => (g.cat ? [g.cat] : []))]); // "Bricks and blocks" must not make every brick a block
type Ready<E extends Entry = Entry> = { e: E; name: Set<string>; more: Set<string>; words: { s: string; at: number }[]; sizes: Set<string> };
function prepare<E extends Entry>(e: E): Ready<E> {
  const a = parse(`${e.name_en} , ${e.name_hi} , ${e.brand}`, false).parts, b = parse(`${e.keywords} , ${KNOWN.has(e.category_slug) ? "" : `${e.category_en} , ${e.category_hi}`}`, false).parts;
  const ids = (p: Part[]) => new Set(p.flatMap((x) => (x.kind === "group" ? [x.id] : [])));
  const raw = (t: string, at: number) => split(t).filter((x) => !UNIT[x]).map((x) => ({ s: sound(x), at }));
  return { e, name: ids(a), more: ids(b), words: [...raw(`${e.name_en} ${e.name_hi} ${e.brand}`, 1), ...raw(`${e.keywords} ${KNOWN.has(e.category_slug) ? "" : `${e.category_en} ${e.category_hi}`}`, 0.95)], sizes: new Set([...a, ...b].flatMap((x) => (x.kind === "size" ? x.v : x.kind === "bonus" ? [x.v] : []))) };
}
function has(m: Ready, id: string): number {
  if (m.name.has(id)) return 1;
  if (m.more.has(id)) return 0.95;
  const g = GROUPS[id];
  if (g.cat && g.cat === m.e.category_slug) return id === "brick" && m.name.has("block") ? 0.8 : 0.85;
  return 0;
}
function fits(m: Ready, p: Part): number {
  if (p.kind === "group") { const s = has(m, p.id), like = GROUPS[p.id].like; return s || (like ? has(m, like) * 0.5 : 0); }
  if (p.kind === "size") return p.v.some((v) => m.sizes.has(v)) ? 1 : 0;
  if (p.kind === "bonus") return m.sizes.has(p.v) || m.words.some((w) => w.s === p.v) ? 1 : 0;
  if (p.kind === "work") return Math.max(...p.ids.map((id) => has(m, id)));
  return Math.max(p.maybe ? has(m, p.maybe) * 0.9 : 0, p.like ? has(m, p.like) * 0.5 : 0, ...m.words.map((w) => alike(p.s, w.s) * w.at));
}

/** `full`: everything asked for is there. `close`: part of it is, or something of the same kind. Both best first, with material in stock ahead. */
export function rank<E extends Entry>(query: string, list: E[]): { full: E[]; close: E[]; asked: boolean } {
  const { parts, many } = parse(query), named = parts.some((p) => p.kind === "group" || p.kind === "word"), must = parts.filter((p) => p.kind !== "bonus" && !(p.kind === "work" && named)), bonus = parts.filter((p) => p.kind === "bonus"), asked = must.length ? must : bonus;
  if (!asked.length) return { full: [], close: [], asked: false };
  const things = asked.filter((p) => p.kind === "group"), several = things.length > 1 && things.length === asked.length && !things.some((p) => GROUPS[p.id].look), ready = list.map((e) => prepare(e));
  // "सीमेंट और रेत": both kinds are an answer. Also without "और", when no single material is all of it.
  const either = several && (many || !ready.some((m) => things.every((p) => fits(m, p) >= 0.7)));
  const found = ready.map((m) => {
    const e = m.e, s = asked.map((p) => fits(m, p)), sum = s.reduce((a, b) => a + b, 0) / s.length;
    const top = Math.max(...s), whole = either ? top >= 0.7 : s.every((x) => x >= 0.7);
    return { e, m, whole, part: top >= 0.4, score: (either ? top : sum) + (must.length ? 0.05 * bonus.filter((p) => fits(m, p)).length : 0) };
  }).sort((a, b) => Number(b.whole) - Number(a.whole) || Number(b.e.in_stock) - Number(a.e.in_stock) || b.score - a.score || a.e.name_en.localeCompare(b.e.name_en));
  const full = found.filter((x) => x.whole), rest = found.filter((x) => !x.whole && x.part).sort((a, b) => b.score - a.score || Number(b.e.in_stock) - Number(a.e.in_stock));
  // A size alone ("8 mm") is not close enough when a thing was named too.
  const close = rest.filter(({ m }) => !things.length || things.some((p) => fits(m, p) >= 0.4) || !asked.some((p) => p.kind === "size") || asked.some((p) => p.kind === "word" && fits(m, p) >= 0.7));
  return { full: full.map((x) => x.e), close: close.map((x) => x.e), asked: true };
}
/** The words worth saving with a product: what was asked for, without the talk around it. */
export const keep = (query: string) => split(query).filter((x) => !extra.has(x) && !UNIT[x] && NUM[x] === undefined && !/^\d/.test(x) && x.length > 1).join(" ");
