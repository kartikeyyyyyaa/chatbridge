(() => {
  "use strict";
  const CODES = CB_LANGS.map(l => l[0]);      // from languages.js
  const BUILT_IN = new Set(["en>es", "es>en"]);
  const isOnline = c => !BUILT_IN.has(c.theirs + ">" + c.mine);
  const THREAD = /^\/direct\/(?:e2ee\/)?t\/([^/]+)/;
  const COMPOSER = '[contenteditable="true"][role="textbox"]';
  let chat = null;            // id of the open chat
  let cfg = null;             // { on, mine, theirs } for this chat
  let draft = null;           // { original, translated } so a translation can be undone
  let busy = false;
  let onlineOk = false;       // the user agreed to send messages to MyMemory
  let paused = false;         // stop asking after an error, until the user retries
  const translators = new Map();
  const ready = new Set();     // pairs that finished loading
  const cache = new Map();

  // ---------- translation ----------
  const pairKey = (a, b) => a + ">" + b;

  async function askEngine(from, to, text) {
    let res;
    try { res = await chrome.runtime.sendMessage({ type: "translate", from, to, text }); }
    catch (e) { throw new Error(/context invalidated/i.test(e.message) ? "ChatBridge was updated, so refresh this page" : e.message); }
    if (!res || res.error) throw new Error(res?.error ?? "the translation engine didn't answer");
    return res.text;
  }

  function getTranslator(from, to) {
    const k = pairKey(from, to);
    if (!translators.has(k)) {
      const p = askEngine(from, to, "").then(() => {      // empty text just loads the language files
        ready.add(k);
        return { translate: text => askEngine(from, to, text) };
      });
      p.catch(() => { if (translators.get(k) === p) translators.delete(k); });
      translators.set(k, p);
    }
    return translators.get(k);
  }

  function expand(text, lang) {
    if (lang !== "es") return text;
    const whole = text.toLowerCase().replace(/[^\p{L}\s]/gu, "").trim();
    if (Object.hasOwn(CB_WHOLE, whole)) return CB_WHOLE[whole];
    const full = text.replace(/[\p{L}]+/gu, w =>
      Object.hasOwn(CB_SHORTHAND, w.toLowerCase()) ? CB_SHORTHAND[w.toLowerCase()] : w);
    return CB_STANDARD.reduce((t, [slang, standard]) => t.replace(slang, standard), full);
  }

  async function translate(text, from, to) {
    const k = pairKey(from, to) + "|" + text;
    if (cache.has(k)) return cache.get(k);
    const t = await getTranslator(from, to);
    const out = await t.translate(expand(text, from));
    if (cache.size > 2000) cache.clear();
    cache.set(k, out);
    return out;
  }

  // Words used in both languages, such as "me", "a" and "no", are left out on purpose.
  const COMMON = {
    en: new Set("i you he she it we they the an is are was were am be do does did don't i'm it's you're what when where why how who and or but not of to in on for with my your him her this that yes ok okay hi hello thanks please good will can just so have has had got get going then tomorrow today now love miss give call tell see know think want need like about there here all one our if would could should sorry night day morning sure yeah yep from at been did said come home work really much more out up problem welcome nothing".split(" ")),
    es: new Set("yo tú tu él ella nosotros ellos el la los las un una es son era fue soy eres estoy estás está ser qué que cuando cuándo dónde donde porque por cómo como quién y o pero de en para con mi te lo le se si sí hola gracias bueno bien muy más ya voy vas va tengo tienes quiero quieres hoy mañana ahora amor q xq tienes puedo puedes contigo conmigo nos más esta este esto eso todo nada también cuánto mucho mucha noche día días casa trabajo jajaja jaja buenos buenas mis sus del al les han hay te".split(" "))
  };

  // Languages with their own alphabet are recognised by it.
  const LETTERS = {
    ar: /\p{Script=Arabic}/u, fa: /\p{Script=Arabic}/u, ur: /\p{Script=Arabic}/u, bg: /\p{Script=Cyrillic}/u,
    gu: /\p{Script=Gujarati}/u, pa: /\p{Script=Gurmukhi}/u, kn: /\p{Script=Kannada}/u, ml: /\p{Script=Malayalam}/u,
    mr: /\p{Script=Devanagari}/u, th: /\p{Script=Thai}/u, "zh-CN": /\p{Script=Han}/u, "zh-TW": /\p{Script=Han}/u,
    bn: /\p{Script=Bengali}/u, el: /\p{Script=Greek}/u, he: /\p{Script=Hebrew}/u,
    hi: /\p{Script=Devanagari}/u, ja: /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u, ko: /\p{Script=Hangul}/u,
    ru: /\p{Script=Cyrillic}/u, ta: /\p{Script=Tamil}/u, te: /\p{Script=Telugu}/u, uk: /\p{Script=Cyrillic}/u
  };

  // True when a message is already in my language, so it needs no translation.
  async function isAlreadyMine(text, mine, theirs) {
    if (LETTERS[theirs] && !LETTERS[theirs].test(text)) return true;
    if (LETTERS[theirs] && !LETTERS[mine]) return false;
    if (LETTERS[mine] && !LETTERS[theirs]) return LETTERS[mine].test(text);
    if (COMMON[mine] && COMMON[theirs]) {
      const words = text.toLowerCase().replace(/’/g, "'").match(/[\p{L}']+/gu) ?? [];
      const accents = /[áéíóúñ¿¡]/i.test(text) ? 1 : 0;
      const score = l => words.filter(w => COMMON[l].has(w)).length + (l === "es" ? accents : 0);
      return score(mine) > 2 * score(theirs);   // mixed messages still get translated
    }
    try {
      const { languages } = await chrome.i18n.detectLanguage(text);   // built into Chrome, nothing is sent
      const share = c => languages.find(l => l.language.split("-")[0] === c)?.percentage ?? 0;
      return share(mine) > 60 && share(theirs) < 20;
    } catch { return false; }
  }

  function slangIn(text) {
    const s = " " + text.toLowerCase().replace(/[^\p{L}\s]/gu, " ").replace(/\s+/g, " ") + " ";
    return Object.entries(CB_SLANG).filter(([k]) => s.includes(" " + k + " ")).map(([k, v]) => `${k} = ${v}`);
  }

  // ---------- incoming messages ----------
  const norm = s => s.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, "");

  function ownText(el) {
    let s = "";
    for (const n of el.childNodes) {
      if (n.nodeType === 3) s += n.data;
      else if (n.nodeType === 1 && !n.hasAttribute("data-cb")) s += n.tagName === "IMG" ? n.alt : n.tagName === "BR" ? "\n" : ownText(n);
    }
    return s;
  }

  // The chat area is the closest box around the typing field that also holds messages.
  function conversationPane() {
    let el = document.querySelector(COMPOSER);
    while (el && el !== document.body) {
      el = el.parentElement;
      if (el && [...el.querySelectorAll('[dir="auto"]')].some(isMessage)) return el;
    }
    return null;
  }

  function isMessage(el) {
    return !el.closest(`${COMPOSER}, h1, h2, h3, h4, header, nav, time, a, [data-cb]`) &&
      !el.querySelector('[dir="auto"]:not([data-cb])') && /[\p{L}\p{M}]{2}|\p{Script=Han}|\p{Script=Hangul}/u.test(ownText(el));
  }

  function clearNotes() { document.querySelectorAll(".cb-note").forEach(n => n.remove()); done = new WeakMap(); }

  let done = new WeakMap();   // element -> text already handled
  async function scan() {
    if (!cfg?.on || paused || !canTranslate(cfg.theirs, cfg.mine)) return;
    const online = isOnline(cfg);
    const pane = conversationPane();
    if (!pane) return;
    const forChat = chat, { mine, theirs } = cfg;
    for (const el of [...pane.querySelectorAll('[dir="auto"]')].filter(isMessage).reverse()) {
      const text = ownText(el).trim();
      if (done.get(el) === text) continue;
      if (online && !onScreen(el)) continue;     // saves the daily limit: older messages wait until you scroll to them
      done.set(el, text);
      el.querySelector(":scope > .cb-note")?.remove();
      try {
        if (await isAlreadyMine(text, mine, theirs)) continue;
        const out = await translate(text, theirs, mine);
        // The user may have switched chat or language while we waited.
        if (chat !== forChat || !cfg?.on || cfg.mine !== mine || cfg.theirs !== theirs) return;
        if (!el.isConnected || ownText(el).trim() !== text) { done.delete(el); continue; }
        const hints = theirs === "es" ? slangIn(text) : [];
        if (!out || (norm(out) === norm(text) && !hints.length)) continue;
        const note = document.createElement("div");
        note.className = "cb-note";
        note.dir = "auto";      // Arabic and Hebrew read right to left
        note.setAttribute("data-cb", "");
        note.style.cssText = "margin-top:4px;padding-top:4px;border-top:1px solid currentColor;font-size:.93em;opacity:.8;white-space:pre-wrap";
        note.textContent = out + (hints.length ? "\n(" + hints.join("; ") + ")" : "");
        el.append(note);
      } catch (e) {
        done.delete(el);
        paused = true;
        say(e.message + ". Switch off and on to retry.");
        return;
      }
    }
  }

  function onScreen(el) {
    const r = el.getBoundingClientRect();
    return r.bottom > 0 && r.top < innerHeight && r.height > 0;
  }

  const canTranslate = (from, to) => ready.has(pairKey(from, to));

  let scanning = false, again = false;
  async function runScan() {
    if (scanning) { again = true; return; }
    scanning = true;
    do { again = false; await scan(); } while (again);
    scanning = false;
  }

  // ---------- outgoing messages ----------
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const composerText = box => box.innerText.replace(/\u200b|\ufeff/g, "").replace(/\n{2,}/g, "\n").trim();

  async function setComposer(box, text) {
    const same = () => norm(composerText(box)) === norm(text);
    const selectAll = async () => {
      box.focus();
      getSelection().selectAllChildren(box);
      await wait(60);         // let Instagram's editor notice the selection
    };
    await selectAll();
    const data = new DataTransfer();
    data.setData("text/plain", text);
    box.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
    await wait(80);
    if (same()) return true;
    await selectAll();
    document.execCommand("insertText", false, text);
    await wait(80);
    return same();
  }

  async function translateDraft() {
    if (busy) return;
    if (!cfg?.on) return say("Turn on translation for this chat first.");
    const box = document.querySelector(COMPOSER);
    if (!canTranslate(cfg.mine, cfg.theirs) || !canTranslate(cfg.theirs, cfg.mine)) return;   // status already explains the wait
    const text = box && composerText(box);
    if (!text) return say("Type a message first, then press Alt+T.");
    busy = true;
    const forChat = chat;
    try {
      if (draft && norm(text) === norm(draft.translated)) {
        const { original } = draft;
        draft = null;
        await setComposer(box, original);
        return say("Back to your original text.");
      }
      say("Translating…");
      const { mine, theirs } = cfg;
      const out = await translate(text, mine, theirs);
      if (!out) return say("MyMemory has no translation for this one. Try saying it another way.");
      const back = await translate(out, theirs, mine).catch(() => "");
      if (chat !== forChat || !box.isConnected || composerText(box) !== text) return say("The text changed, so nothing was replaced. Press Alt+T again.");
      if (await setComposer(box, out)) {
        draft = { original: text, translated: out };
        say((back ? `They'll read it as: “${back}”` : "Couldn't check how this one reads.") + `\nEnter sends it. Alt+T brings your text back.`);
      } else {
        say(`Couldn't fill the box. Check it before sending, and copy this instead:\n${out}`);
      }
    } catch (e) { say("Couldn't translate: " + e.message); }
    finally { busy = false; }
  }

  // ---------- panel ----------
  const host = document.createElement("div");
  host.setAttribute("data-cb", "");
  host.style.cssText = "position:fixed;right:16px;top:72px;z-index:2147483000;display:none";
  const ui = host.attachShadow({ mode: "open" });
  const options = CB_LANGS.map(([k, v]) => `<option value="${k}">${v}</option>`).join("");
  ui.innerHTML = `<style>
    .p{font:13px/1.4 system-ui;width:250px;background:#fff;color:#1c1c1c;border:1px solid #ccc;border-radius:10px;padding:10px;box-shadow:0 2px 10px #0003}
    label{display:flex;justify-content:space-between;align-items:center;margin-bottom:6px}
    b{font-weight:600} select,button{font:inherit;color:inherit;background:#f3f3f3;border:1px solid #bbb;border-radius:6px;padding:3px 6px} select{width:150px}
    button{cursor:pointer} #go,#agree{width:100%} #agree{margin-top:8px;font-weight:600} #min{padding:0 7px} [hidden]{display:none} #s{margin-top:7px;white-space:pre-wrap;overflow-wrap:anywhere;max-height:180px;overflow:auto} #s:empty{display:none} #priv{margin-top:8px;font-size:11.5px;opacity:.85}
    @media(prefers-color-scheme:dark){.p{background:#222;color:#eee;border-color:#444}select,button{background:#333;border-color:#555}}
  </style><div class="p">
    <label><b>Translate this chat</b><span><input id="on" type="checkbox"> <button id="min" title="Hide or show options" aria-expanded="true">–</button></span></label><div id="body">
    <label>I use <select id="mine">${options}</select></label>
    <label>They use <select id="theirs">${options}</select></label>
    <button id="go">Translate my message (Alt+T)</button>
    <div id="s" role="status"></div>
    <div id="priv"></div><button id="agree" hidden>Agree and translate online</button></div></div>`;
  const $ = id => ui.getElementById(id);

  function showNotice() {
    const online = isOnline(cfg), needsYes = online && cfg.on && !onlineOk;
    $("agree").hidden = !needsYes;
    $("priv").hidden = cfg.on && !online;
    $("priv").textContent = !online
      ? "When on, ChatBridge reads this chat to translate it. English and Spanish are translated on this computer, and your messages are not sent anywhere."
      : needsYes
        ? "This language is translated online. If you agree, messages you see in this chat and replies you translate will be sent to MyMemory (mymemory.translated.net), a company outside ChatBridge. Don't use it for anything private."
        : "Online: messages in this chat are sent to MyMemory to be translated. Free daily limit applies.";
  }
  const say = msg => { $("s").textContent = msg; };
  document.documentElement.append(host);

  // Pinch-zooming would push the box off the screen, so keep it in the visible corner at normal size.
  const view = window.visualViewport;
  function place() {
    const z = view.scale;
    host.style.transformOrigin = "top right";
    host.style.transform = z > 1.01 ? `scale(${1 / z})` : "";
    host.style.top = view.offsetTop + 72 / z + "px";
    host.style.right = Math.max(0, document.documentElement.clientWidth - view.offsetLeft - view.width) + 16 / z + "px";
  }
  view.addEventListener("resize", place);
  view.addEventListener("scroll", place);
  place();

  function defaults() {
    const full = navigator.language, mine = CODES.find(c => c === full) ?? CODES.find(c => c === full.split("-")[0]) ?? "en";
    return { mine, theirs: mine === "es" ? "en" : "es" };
  }

  function save() { if (chat) chrome.storage.local.set({ ["chat:" + chat]: cfg }); }

  let attempt = 0;
  async function activate() {
    paused = false;
    if (isOnline(cfg) && !onlineOk) { say(""); showNotice(); return; }
    const me = ++attempt, { mine, theirs } = cfg;
    const current = () => me === attempt && cfg?.on;
    const started = Date.now();
    const show = () => { if (current()) say(`Loading… (${Math.round((Date.now() - started) / 1000)}s)`); else clearInterval(ticker); };
    const ticker = setInterval(show, 1000);
    show();
    const incoming = getTranslator(theirs, mine), outgoing = getTranslator(mine, theirs);
    incoming.then(() => { if (current()) runScan(); }, () => {});
    try {
      await Promise.all([incoming, outgoing]);
      if (current()) say("On. Type normally, then press Alt+T before you send.");
    } catch (e) {
      if (current()) say("Couldn't start: " + e.message);
    } finally { clearInterval(ticker); }
  }

  function changed(e) {
    // Picking the same language on both sides swaps them.
    if ($("mine").value === $("theirs").value) {
      if (e.target.id === "theirs") $("mine").value = cfg.theirs; else $("theirs").value = cfg.mine;
    }
    cfg = { on: $("on").checked, mine: $("mine").value, theirs: $("theirs").value };
    draft = null;
    save(); clearNotes(); say("");
    attempt++;
    // Forget downloads that never finished, so switching off and on really retries.
    if (!cfg.on) for (const k of translators.keys()) if (!ready.has(k)) translators.delete(k);
    showNotice();
    if (cfg.on) activate();
  }
  ["on", "mine", "theirs"].forEach(id => $(id).addEventListener("change", changed));
  $("min").addEventListener("click", () => {
    const hide = !$("body").hidden;
    $("body").hidden = hide; $("min").textContent = hide ? "+" : "–"; $("min").setAttribute("aria-expanded", String(!hide));
  });
  $("agree").addEventListener("click", async () => {
    onlineOk = true;
    await chrome.storage.local.set({ onlineOk: true });
    showNotice();
    if (cfg?.on) activate();
  });
  $("go").addEventListener("click", translateDraft);
  document.addEventListener("keydown", e => {
    if (chat && e.altKey && !e.ctrlKey && !e.metaKey && e.code === "KeyT") {
      e.preventDefault(); e.stopImmediatePropagation(); translateDraft();
    }
  }, true);

  // Instagram changes pages without reloading, so watch the address.
  async function checkChat() {
    const id = location.pathname.match(THREAD)?.[1] ?? null;
    if (id === chat) return;
    chat = id; cfg = null; draft = null; attempt++;
    clearNotes(); say("");
    host.style.display = id ? "block" : "none";
    if (!id) return;
    const key = "chat:" + id;
    const stored = await chrome.storage.local.get([key, "onlineOk"]), saved = stored[key];
    onlineOk = !!stored.onlineOk;
    if (chat !== id) return;
    // Settings from older versions may name a language that is no longer offered.
    cfg = saved && CODES.includes(saved.mine) && CODES.includes(saved.theirs) ? saved : { on: false, ...defaults() };
    $("on").checked = cfg.on; $("mine").value = cfg.mine; $("theirs").value = cfg.theirs;
    showNotice();
    if (cfg.on) activate();
  }

  let timer = 0;
  new MutationObserver(() => { if (!timer) timer = setTimeout(() => { timer = 0; checkChat(); runScan(); }, 300); })
    .observe(document.body, { childList: true, subtree: true, characterData: true });
  document.addEventListener("scroll", () => { if (cfg?.on && isOnline(cfg) && !timer) timer = setTimeout(() => { timer = 0; runScan(); }, 400); }, { capture: true, passive: true });
  setInterval(checkChat, 1000);
  checkChat();
})();
