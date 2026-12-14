// Page automation: finds product listings on a Zepto search page and clicks Add.
// It only presses Add / "+" and never checks out, so the cart stays editable.
(function () {
  const V = (globalThis.V2C = globalThis.V2C || {});
  const C = V.CONFIG;

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const jitter = () => C.delayMs[0] + Math.random() * (C.delayMs[1] - C.delayMs[0]);
  const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  const textOf = (el) => (el.innerText !== undefined ? el.innerText : el.textContent) || '';
  const isVisible = (el) => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };

  // All visible "ADD" buttons on the page (matched by text, not by class names).
  function findAddButtons() {
    const found = [];
    for (const el of document.querySelectorAll('button,[role="button"],div,span,a,p')) {
      if (el.children.length > 1) continue;
      const t = clean(el.textContent);
      if (t.length > 6 || !C.addButtonText.test(t)) continue;
      const target = el.closest('button,[role="button"]') || el;
      if (!found.includes(target) && isVisible(target)) found.push(target);
    }
    // keep the innermost element when a wrapper and its child both matched
    return found.filter((a) => !found.some((b) => b !== a && a.contains(b)));
  }

  function parseCard(el, addBtn) {
    const raw = textOf(el);
    const text = clean(raw);
    const lines = raw.split('\n').map(clean).filter(Boolean);
    const titleLines = lines.filter(
      (l) => /[A-Za-z\u0900-\u097F]{4,}/.test(l) && !/^(add|off|₹|\d)/i.test(l) && l.length <= 90
    );
    const title = titleLines.sort((a, b) => b.length - a.length)[0] || lines[0] || '';
    const pm = text.match(C.priceRegex);
    const price = pm ? parseFloat(pm[1].replace(/,/g, '')) : null;
    return { el, addBtn, title, text, price, size: V.parseSizeFromText(text) };
  }

  // One card per ADD button: climb until the next level would hold another product.
  function collectCards() {
    const adds = findAddButtons();
    return adds.map((btn) => {
      let el = btn;
      for (let i = 0; i < C.maxCardClimb; i++) {
        const p = el.parentElement;
        if (!p) break;
        if (adds.filter((b) => p.contains(b)).length > 1) break;
        if (textOf(p).length > C.maxCardTextLength) break;
        el = p;
      }
      return parseCard(el, btn);
    });
  }

  async function waitForResults() {
    const t0 = Date.now();
    while (Date.now() - t0 < C.waitForResultsMs) {
      const body = textOf(document.body);
      if (C.blockedText.test(body)) throw new Error('captcha: Zepto is asking for verification. Solve it, then try again.');
      if (findAddButtons().length) { await sleep(900); return 'ok'; }
      if (C.noResultsText.test(body)) return 'none';
      await sleep(C.pollMs);
    }
    return 'timeout';
  }

  function nearestWithText(el, needle) {
    let cur = el;
    for (let i = 0; i < C.maxCardClimb && cur; i++) {
      if (clean(textOf(cur)).includes(needle)) return cur;
      cur = cur.parentElement;
    }
    return null;
  }

  function findPlus(card) {
    const scope = document.contains(card.el) ? card.el : document;
    const needle = card.title.slice(0, 20);
    for (const el of scope.querySelectorAll('button,[role="button"],div,span')) {
      if (el.children.length > 1) continue;
      const t = clean(el.textContent);
      const label = el.getAttribute('aria-label') || '';
      if (C.plusButtonText.test(t) || C.plusButtonLabel.test(label)) {
        if (scope === document && needle && !nearestWithText(el, needle)) continue;
        return el;
      }
    }
    return null;
  }

  async function clickAdd(card, count) {
    card.addBtn.scrollIntoView({ block: 'center' });
    await sleep(250);
    card.addBtn.click();
    const t0 = Date.now();
    while (Date.now() - t0 < 4000) {
      if (!document.contains(card.addBtn) || !C.addButtonText.test(clean(card.addBtn.textContent))) break;
      await sleep(150);
    }
    let done = 1;
    for (let i = 1; i < count; i++) {
      await sleep(500 + Math.random() * 400);
      const plus = findPlus(card);
      if (!plus) return { done, warn: true };
      plus.click();
      done++;
    }
    return { done, warn: false };
  }

  async function processItem(item) {
    const state = await waitForResults();
    if (state === 'none') return { status: 'skipped', note: `No results for "${item.query}".` };
    if (state === 'timeout') {
      return { status: 'skipped', note: `Results did not load for "${item.query}". Check that you are logged in and a delivery location is set.` };
    }
    const pick = V.chooseCard(collectCards(), item);
    if (pick.status === 'skipped') return { status: 'skipped', note: pick.note };
    const res = await clickAdd(pick.card, pick.count);
    let note = pick.note || '';
    if (res.warn) note += ` Added ${res.done}; could not find the + button, so adjust the amount in your cart.`;
    return { status: pick.status, title: pick.card.title, price: pick.card.price, count: res.done, note: note.trim() };
  }

  V.Driver = { findAddButtons, collectCards, processItem, sleep, jitter };
})();
