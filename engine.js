// Runs Mozilla's translation engine with the language files in engine/models.
const worker = new Worker("engine/translator-worker.js");
const waiting = new Map();
let nextId = 1;

function call(name, ...args) {
  return new Promise((resolve, reject) => {
    const id = nextId++;
    waiting.set(id, { resolve, reject });
    worker.postMessage({ id, name, args });
  });
}
worker.onmessage = ({ data }) => {
  const w = waiting.get(data.id);
  waiting.delete(data.id);
  if (data.error) w?.reject(new Error(data.error.message)); else w?.resolve(data.result);
};
worker.onerror = e => {
  for (const w of waiting.values()) w.reject(new Error(e.message || "The translation engine stopped"));
  waiting.clear();
};

const started = call("initialize", { cacheSize: 0 });
const file = async path => (await fetch("engine/models/" + path)).arrayBuffer();
const models = new Map();

function load(from, to) {
  const pair = from + to;
  if (!models.has(pair)) {
    const p = (async () => {
      const [model, shortlist, vocab] = await Promise.all([file(pair + ".model.bin"), file(pair + ".lex.bin"), file("vocab.spm")]);
      await started;
      await call("loadTranslationModel", { from, to }, { model, shortlist, vocabs: [vocab] });
    })();
    p.catch(() => models.delete(pair));
    models.set(pair, p);
  }
  return models.get(pair);
}

// Free the memory after 10 quiet minutes. The next message opens the engine again.
let idle;
const rest = () => { clearTimeout(idle); idle = setTimeout(() => window.close(), 10 * 60 * 1000); };
rest();

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg?.type !== "engine") return;
  rest();
  (async () => {
    await load(msg.from, msg.to);
    if (!msg.text) return "";
    const parts = [...new Intl.Segmenter(msg.from, { granularity: "sentence" }).segment(msg.text)].map(s => s.segment).filter(s => s.trim());
    const results = await call("translate", {
      models: [{ from: msg.from, to: msg.to }],
      texts: parts.map(p => ({ text: p.trim(), html: false }))
    });
    return parts.map((p, i) => results[i].target.text.trim() + (/\n\s*$/.test(p) ? "\n" : " ")).join("").trim();
  })().then(text => reply({ text }), e => reply({ error: e.message }));
  return true;
});
