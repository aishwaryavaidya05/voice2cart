// Background service worker: calls the AI parser (Groq or Sarvam) so API keys
// never touch the Zepto page. Swapping providers = changing the provider setting.
const DEFAULTS = {
  provider: 'groq',
  mode: 'rules-then-llm',
  groqKey: '',
  sarvamKey: '',
  groqModel: 'openai/gpt-oss-20b',
  sarvamModel: 'sarvam-105b',
};

const PROVIDERS = {
  groq: {
    url: 'https://api.groq.com/openai/v1/chat/completions',
    headers: (k) => ({ Authorization: `Bearer ${k}` }),
    keyField: 'groqKey',
    modelField: 'groqModel',
  },
  sarvam: {
    url: 'https://api.sarvam.ai/v1/chat/completions',
    headers: (k) => ({ 'api-subscription-key': k }),
    keyField: 'sarvamKey',
    modelField: 'sarvamModel',
  },
};

const UNITS = ['kg', 'g', 'l', 'ml', 'piece', 'packet', 'dozen'];

const ORDER_SCHEMA = {
  type: 'object',
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          query: { type: 'string' },
          quantity: { type: 'number' },
          unit: { type: 'string', enum: UNITS },
          brand: { type: 'string' },
          brand_strict: { type: 'boolean' },
          max_price: { type: 'number' },
          notes: { type: 'string' },
        },
        required: ['query', 'quantity', 'unit', 'brand', 'brand_strict', 'max_price', 'notes'],
        additionalProperties: false,
      },
    },
  },
  required: ['items'],
  additionalProperties: false,
};

const SYSTEM_PROMPT = `You turn a spoken grocery order into JSON for a quick-commerce shopping cart.
The speaker talks casually, like to a local kirana shopkeeper, in Hindi (Devanagari), English, or Hinglish (Hindi in Roman letters), often mixed. The text comes from speech recognition and may contain mistakes.

Return ONLY a JSON object: {"items":[{"query","quantity","unit","brand","brand_strict","max_price","notes"}]}.

Rules:
- ALL string values must be in English. Translate item names to the English product name to search (namak -> salt, chawal -> rice, doodh -> milk, atta -> wheat flour, cheeni -> sugar, tel -> cooking oil, ande -> eggs). Write brand names in their usual Latin spelling (टाटा -> Tata).
- "query" is the product to search WITHOUT brand, quantity or price words (e.g. "salt", "swimming cap").
- "unit" is one of: ${UNITS.join(', ')}. If no unit is spoken use "piece".
- Quantities: aadha / half = 0.5, dedh = 1.5, dhai = 2.5, sawa = 1.25, paav = 250 with unit "g". "do packet" = quantity 2, unit "packet". "ek dozen" = quantity 1, unit "dozen".
- "brand" is the brand the speaker named, else "". Set "brand_strict" to true ONLY if the speaker says only / sirf / bas / केवल / सिर्फ for that brand, else false.
- "max_price" is a price cap in rupees ("under 200", "200 se kam", "200 ke andar"), else 0.
- "notes" is "" unless something is unclear.
- One entry per distinct product. Never invent items.

Examples:
"aadha kilo chawal aur sirf Tata namak" -> {"items":[{"query":"rice","quantity":0.5,"unit":"kg","brand":"","brand_strict":false,"max_price":0,"notes":""},{"query":"salt","quantity":1,"unit":"piece","brand":"Tata","brand_strict":true,"max_price":0,"notes":""}]}
"swimming cap under 200 rupees" -> {"items":[{"query":"swimming cap","quantity":1,"unit":"piece","brand":"","brand_strict":false,"max_price":200,"notes":""}]}
"एक किलो चीनी और दो लीटर दूध" -> {"items":[{"query":"sugar","quantity":1,"unit":"kg","brand":"","brand_strict":false,"max_price":0,"notes":""},{"query":"milk","quantity":2,"unit":"l","brand":"","brand_strict":false,"max_price":0,"notes":""}]}`;

function extractJson(text) {
  const t = String(text || '').replace(/```json|```/gi, '');
  const a = t.indexOf('{');
  const b = t.lastIndexOf('}');
  if (a < 0 || b <= a) throw new Error('AI did not return JSON');
  return JSON.parse(t.slice(a, b + 1));
}

async function callOnce(provider, settings, transcript, useSchema) {
  const p = PROVIDERS[provider];
  const key = settings[p.keyField];
  if (!key) throw new Error(`No ${provider} API key saved. Add it in Settings.`);
  const model = settings[p.modelField];
  const body = {
    model,
    temperature: 0,
    messages: [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: transcript },
    ],
  };
  if (useSchema) {
    body.response_format = { type: 'json_schema', json_schema: { name: 'grocery_order', strict: true, schema: ORDER_SCHEMA } };
  }
  if (provider === 'groq' && /gpt-oss/.test(model)) body.reasoning_effort = 'low';

  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 25000);
  try {
    const res = await fetch(p.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...p.headers(key) },
      body: JSON.stringify(body),
      signal: ctl.signal,
    });
    const raw = await res.text();
    if (!res.ok) {
      const err = new Error(`HTTP ${res.status}: ${raw.slice(0, 220)}`);
      err.status = res.status;
      throw err;
    }
    const m = (JSON.parse(raw).choices || [])[0]?.message || {};
    return m.content || m.reasoning_content || m.reasoning || '';
  } finally {
    clearTimeout(timer);
  }
}

async function llmParse(transcript, providerOverride) {
  const stored = (await chrome.storage.local.get('v2c_settings')).v2c_settings || {};
  const settings = { ...DEFAULTS, ...stored };
  const provider = providerOverride || settings.provider;
  const t0 = Date.now();
  let text;
  try {
    text = await callOnce(provider, settings, transcript, true);
  } catch (e) {
    // Some models reject strict schemas: retry once with plain JSON instructions.
    if (e.status === 400 || e.status === 422) text = await callOnce(provider, settings, transcript, false);
    else throw e;
  }
  const data = extractJson(text);
  if (!Array.isArray(data.items)) throw new Error('AI JSON had no "items" list');
  return { items: data.items, ms: Date.now() - t0, provider, model: settings[PROVIDERS[provider].modelField] };
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg.type === 'LLM_PARSE') {
    llmParse(msg.transcript, msg.provider)
      .then((r) => sendResponse({ ok: true, ...r }))
      .catch((e) => sendResponse({ ok: false, error: String(e.message || e) }));
    return true; // keep the channel open for the async reply
  }
  if (msg.type === 'SPEAK') {
    // fallback when the page is not allowed to speak (needs "tts" in manifest permissions)
    if (chrome.tts) chrome.tts.speak(String(msg.text || ''), { lang: msg.lang || 'en-IN', enqueue: false });
    return;
  }
  if (msg.type === 'OPEN_OPTIONS') chrome.runtime.openOptionsPage();
});

chrome.action.onClicked.addListener(() => chrome.runtime.openOptionsPage());