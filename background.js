importScripts("online.js");

// The built-in translation engine lives in a hidden page (engine.html). This file opens it and passes messages on.
let opening = null;

async function openEngine() {
  const open = await chrome.runtime.getContexts({ contextTypes: ["OFFSCREEN_DOCUMENT"] });
  if (open.length) return;
  opening ??= chrome.offscreen.createDocument({
    url: "engine.html", reasons: ["WORKERS"],
    justification: "Runs the built-in translation engine on this computer."
  }).finally(() => { opening = null; });
  await opening;
}

const BUILT_IN = new Set(["en>es", "es>en"]);

async function handle(msg) {
  if (!BUILT_IN.has(msg.from + ">" + msg.to)) {
    // Nothing goes online until the user has agreed to it.
    const { onlineOk } = await chrome.storage.local.get("onlineOk");
    if (!onlineOk) throw new Error("Online translation is not switched on");
    return { text: msg.text ? await translateOnline(msg) : "" };
  }
  await openEngine();
  return chrome.runtime.sendMessage({ ...msg, type: "engine" });
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg?.type !== "translate") return;
  handle(msg).then(reply, e => reply({ error: e.message }));
  return true;   // the reply comes later
});
