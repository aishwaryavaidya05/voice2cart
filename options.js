const KEY = 'v2c_settings';
const DEFAULTS = {
  provider: 'groq', mode: 'rules-then-llm',
  groqKey: '', sarvamKey: '', groqModel: 'openai/gpt-oss-20b', sarvamModel: 'sarvam-105b',
};
const FIELDS = ['mode', 'provider', 'groqKey', 'groqModel', 'sarvamKey', 'sarvamModel'];
const $ = (id) => document.getElementById(id);

async function load() {
  const s = { ...DEFAULTS, ...((await chrome.storage.local.get(KEY))[KEY] || {}) };
  for (const f of FIELDS) $(f).value = s[f];
}

async function save() {
  const s = {};
  for (const f of FIELDS) s[f] = $(f).value.trim();
  await chrome.storage.local.set({ [KEY]: s });
  $('saved').textContent = 'Saved.';
  setTimeout(() => { $('saved').textContent = ''; }, 2000);
}

async function test(provider) {
  await save();
  $('out').textContent = `Calling ${provider}…`;
  const r = await chrome.runtime.sendMessage({ type: 'LLM_PARSE', transcript: $('sample').value, provider });
  $('out').textContent = r.ok
    ? `${r.provider} / ${r.model} answered in ${r.ms} ms\n\n${JSON.stringify(r.items, null, 2)}`
    : `Failed: ${r.error}`;
}

$('save').addEventListener('click', save);
for (const b of document.querySelectorAll('[data-test]')) b.addEventListener('click', () => test(b.dataset.test));
load();
