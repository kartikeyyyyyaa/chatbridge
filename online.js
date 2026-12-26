// Online translation for the languages that are not built in, using MyMemory (mymemory.translated.net).
const MYMEMORY = "https://api.mymemory.translated.net/get";
const MAX_BYTES = 480;          // MyMemory takes 500 bytes at a time

// Splits text into pieces that fit, at sentence ends if possible, otherwise at spaces.
function pieces(text, lang) {
  const size = s => new TextEncoder().encode(s).length;
  const cut = by => [...new Intl.Segmenter(lang, { granularity: by }).segment(text)].map(s => s.segment);
  if (size(text) <= MAX_BYTES) return [text];
  const units = cut("sentence").flatMap(s => size(s) <= MAX_BYTES ? [s] :
    [...new Intl.Segmenter(lang, { granularity: "word" }).segment(s)].map(w => w.segment));
  const out = [""];
  for (const u of units) {
    if (size(out.at(-1) + u) > MAX_BYTES) out.push("");
    out[out.length - 1] += u;
  }
  return out.filter(p => p.trim());
}

const unescape = s => s.replace(/&(#39|quot|amp|lt|gt);/g, (_, e) => ({ "#39": "'", quot: '"', amp: "&", lt: "<", gt: ">" })[e]);

async function ask(q, from, to) {
  let res, data;
  try {
    res = await fetch(MYMEMORY + "?" + new URLSearchParams({ q, langpair: from + "|" + to }), { credentials: "omit", referrerPolicy: "no-referrer" });
  } catch { throw new Error("Couldn't reach MyMemory. Check your internet"); }
  try { data = await res.json(); } catch { data = {}; }
  const status = Number(data.responseStatus ?? res.status);
  if (status === 429 || res.status === 429 || data.quotaFinished === true) {
    throw new Error("MyMemory's free limit for today is used up. English and Spanish still work");
  }
  if (status !== 200) throw new Error("MyMemory couldn't translate this right now");

  // Prefer the machine translation. The other matches were written by people for other texts, and some are empty.
  const matches = (data.matches || []).filter(m => m.translation?.trim());
  const best = matches.find(m => m["created-by"] === "MT!")?.translation
    || data.responseData?.translatedText?.trim()
    || matches.find(m => m.match >= 0.95)?.translation;
  return best ? unescape(best) : "";
}

async function translateOnline({ from, to, text }) {
  const out = [];
  for (const p of pieces(text, from)) {
    const t = await ask(p.trim(), from, to);
    if (!t) return "";                     // never show half a message
    out.push(t.trim());
  }
  return out.join(/^(zh|ja|th)/.test(to) ? "" : " ");
}
