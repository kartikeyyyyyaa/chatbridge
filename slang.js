// Chat shorthand is expanded before translating, because translators miss it.
const CB_SHORTHAND = {
  q: "que", xq: "porque", pq: "porque", porq: "porque", tmb: "también", tb: "también",
  bn: "bien", tqm: "te quiero mucho", dnd: "donde", msj: "mensaje", finde: "fin de semana"
};

// Colombian slang: shown as a hint under the translation. Add your own lines here.
const CB_SLANG = {
  "parce": "dude, buddy", "parcero": "dude, buddy", "qué chimba": "how cool!",
  "bacano": "cool", "bacana": "cool", "chévere": "cool, nice", "guayabo": "hangover",
  "tinto": "black coffee", "camello": "work, job", "camellar": "to work", "plata": "money",
  "rumba": "party", "qué pena": "often just 'sorry'",
  "mor": "love (short for amor)", "vaina": "thing, stuff", "tusa": "heartbreak",
  "dar papaya": "make yourself an easy target", "ahorita": "in a bit, or just now",
  "marica": "'dude' between friends, but can be an insult", "juicioso": "well-behaved, hardworking",
  "juiciosa": "well-behaved, hardworking"
};

// Slang swapped for standard Spanish before translating, so the translator understands it.
// Longer phrases go first.
const CB_STANDARD = [
  ["qué pena contigo", "lo siento"], ["que pena contigo", "lo siento"],
  ["qué chimba", "qué genial"], ["que chimba", "qué genial"],
  ["parcero", "amigo"], ["parce", "amigo"], ["bacano", "genial"], ["bacana", "genial"], ["chévere", "genial"],
  ["guayabo", "resaca"], ["camellar", "trabajar"], ["camello", "trabajo"], ["plata", "dinero"],
  ["rumba", "fiesta"], ["mor", "amor"], ["vaina", "cosa"], ["tinto", "café"]
].map(([from, to]) => [new RegExp(`(?<![\\p{L}])${from}(?![\\p{L}])`, "giu"), to]);

// "de una" only means "right away" when it is the whole message.
const CB_WHOLE = { "de una": "claro, ahora mismo" };
