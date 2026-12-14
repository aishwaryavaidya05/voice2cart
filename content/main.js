// Controller: mic -> transcript -> parse (rules, then AI if needed) -> add items one by one.
// Each item is searched on its own page load, so the running job is saved in
// chrome.storage and resumed after every navigation.
(function () {
  if (window.top !== window) return;
  const V = globalThis.V2C;
  const C = V.CONFIG;

  const SKEY = 'v2c_settings';
  const JKEY = 'v2c_job';
  const LKEY = 'v2c_lang';
  const DEFAULTS = { provider: 'groq', mode: 'rules-then-llm', groqKey: '', sarvamKey: '' };

  const store = {
    get: async (k) => (await chrome.storage.local.get(k))[k],
    set: (k, v) => chrome.storage.local.set({ [k]: v }),
  };
  const sleep = V.Driver.sleep;
  const jitter = V.Driver.jitter;

  let recognizer = null;
  let listening = false;
  let micFailed = false;
  let busy = false;

  const ui = V.createUI({
    onMic: toggleMic,
    onSubmit: () => submit(false),
    onDry: () => submit(true),
    onStop: stopJob,
    onSettings: () => chrome.runtime.sendMessage({ type: 'OPEN_OPTIONS' }),
    onScan: scan,
    onLang: (l) => store.set(LKEY, l),
  });

  async function getSettings() {
    return { ...DEFAULTS, ...((await store.get(SKEY)) || {}) };
  }

  // ---------- microphone ----------
  function micMessage(err) {
    if (err === 'not-allowed' || err === 'service-not-allowed')
      return 'Microphone is blocked. Click the lock icon in the address bar and allow the microphone for this site.';
    if (err === 'no-speech') return 'Did not hear anything. Tap the mic and try again.';
    if (err === 'audio-capture') return 'No microphone found.';
    if (err === 'network') return 'Speech service could not be reached. Check your internet connection.';
    return `Microphone error: ${err}`;
  }

  function toggleMic() {
    if (listening) { recognizer.stop(); return; }
    if (!V.STT.supported()) {
      ui.setStatus('Speech input needs desktop Chrome. You can type your order instead.', 'warn');
      return;
    }
    recognizer = V.STT.create({
      lang: ui.getLang(),
      onText: (t) => ui.setTranscript(t),
      onError: (e) => { micFailed = true; ui.setStatus(micMessage(e), 'warn'); },
      onEnd: () => {
        listening = false;
        ui.setListening(false);
        if (!micFailed) ui.setStatus('Check the text, then press Add to cart.');
      },
    });
    micFailed = false;
    listening = true;
    ui.setListening(true);
    ui.setStatus('Listening… speak your order.');
    try { recognizer.start(); } catch (e) { listening = false; ui.setListening(false); }
  }

  // ---------- parsing ----------
  async function parseOrder(text, s) {
    const key = s.provider === 'sarvam' ? s.sarvamKey : s.groqKey;
    const rules = s.mode === 'llm-first' ? null : V.parseOrderRules(text);
    const wantAI =
      !!key && s.mode !== 'rules-only' && (s.mode === 'llm-first' || !rules || rules.confidence === 'low' || !rules.items.length);
    if (wantAI) {
      ui.setStatus(`Understanding your order with ${s.provider}…`);
      let r = null;
      try { r = await chrome.runtime.sendMessage({ type: 'LLM_PARSE', transcript: text }); } catch (e) { r = { ok: false, error: String(e) }; }
      if (r && r.ok) {
        const items = r.items.map(V.normalizeItem).filter(Boolean);
        if (items.length) return { items, source: `${s.provider}, ${r.ms} ms` };
      }
      ui.setStatus(`AI parsing failed (${(r && r.error) || 'no items'}). Using built-in rules.`, 'warn');
    }
    const fallback = rules || V.parseOrderRules(text);
    return { items: fallback.items, source: 'built-in rules' };
  }

  async function submit(dry) {
    if (busy) return;
    const text = ui.getTranscript().trim();
    if (!text) { ui.setStatus('Speak or type an order first.', 'warn'); return; }
    busy = true;
    ui.setBusy(true);
    ui.clearResults();
    try {
      const s = await getSettings();
      const parsed = await parseOrder(text, s);
      if (!parsed.items.length) { ui.setStatus('Could not find any items in that. Try rephrasing.', 'warn'); return; }
      ui.showParsed(parsed.items, parsed.source);
      if (dry) { ui.setStatus('Preview only. Nothing was added.', 'ok'); return; }
      const job = {
        id: Date.now(), status: 'running', items: parsed.items, index: 0, results: [],
        nav: { index: -1, count: 0 }, startedAt: Date.now(),
      };
      await store.set(JKEY, job);
      await runJob(job);
    } catch (e) {
      ui.setStatus(String(e.message || e), 'error');
    } finally {
      busy = false;
      ui.setBusy(false);
    }
  }

  // ---------- running a job ----------
  const onSearchFor = (item) =>
    C.isSearchPage() && String(C.searchQueryOf() || '').toLowerCase() === item.query.toLowerCase();

  async function stopJob() {
    const job = await store.get(JKEY);
    if (job && job.status === 'running') { job.status = 'stopped'; await store.set(JKEY, job); }
    ui.setStatus('Stopped.', 'warn');
  }

  async function runJob(job) {
    busy = true;
    ui.setBusy(true);
    while (job.index < job.items.length) {
      const cur = await store.get(JKEY);
      if (!cur || cur.id !== job.id || cur.status !== 'running') { ui.setStatus('Stopped.', 'warn'); ui.showResults(job.results); return; }

      const item = job.items[job.index];
      const n = `${job.index + 1}/${job.items.length}`;

      if (!onSearchFor(item)) {
        job.nav = job.nav.index === job.index ? { index: job.index, count: job.nav.count + 1 } : { index: job.index, count: 1 };
        if (job.nav.count > 3) {
          job.results.push({ item, status: 'error', note: 'Could not open the search page for this item.' });
          job.index++;
          await store.set(JKEY, job);
          continue;
        }
        await store.set(JKEY, job);
        ui.setStatus(`Searching "${item.query}" (${n})…`);
        await sleep(jitter());
        location.href = C.searchUrl(item.query); // page reloads; boot() resumes the job
        return;
      }

      ui.setStatus(`Adding "${item.query}" (${n})…`);
      let res;
      try {
        res = await V.Driver.processItem(item);
      } catch (e) {
        res = { status: 'error', note: String(e.message || e) };
        if (/^captcha/i.test(res.note)) {
          job.results.push({ item, ...res });
          job.status = 'stopped';
          await store.set(JKEY, job);
          ui.showResults(job.results);
          ui.setStatus(res.note, 'error');
          return;
        }
      }
      job.results.push({ item, ...res });
      job.index++;
      await store.set(JKEY, job);
      ui.showResults(job.results);
      if (job.index < job.items.length) await sleep(jitter());
    }
    job.status = 'done';
    await store.set(JKEY, job);
    ui.showResults(job.results);
    ui.setStatus('Done. Open your cart to review and edit it.', 'ok');
    busy = false;
    ui.setBusy(false);
  }

  // ---------- debugging helper ----------
  function scan() {
    const cards = V.Driver.collectCards();
    console.table(cards.map((c) => ({
      title: c.title, price: c.price, size: c.size ? V.sizeLabel(c.size) : '', text: c.text.slice(0, 90),
    })));
    ui.setStatus(`Found ${cards.length} listing(s) with an Add button. Details are in the DevTools console.`, cards.length ? 'ok' : 'warn');
  }

  // ---------- start-up: resume a job after a page load ----------
  (async function boot() {
    const lang = await store.get(LKEY);
    if (lang) ui.setLang(lang);
    const job = await store.get(JKEY);
    if (!job) return;
    const age = Date.now() - job.startedAt;
    if (job.status === 'running' && age < 20 * 60 * 1000) {
      ui.showParsed(job.items, 'in progress');
      ui.showResults(job.results);
      runJob(job).catch((e) => { ui.setStatus(String(e.message || e), 'error'); busy = false; ui.setBusy(false); });
    } else if (age < 30 * 60 * 1000 && job.results.length) {
      ui.showParsed(job.items, 'last order');
      ui.showResults(job.results);
    }
  })();
})();
