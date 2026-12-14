// Floating panel (shadow DOM keeps Zepto's CSS from touching it).
(function () {
  const V = (globalThis.V2C = globalThis.V2C || {});

  const CSS = `
  :host{all:initial}
  *{box-sizing:border-box;font-family:system-ui,-apple-system,"Segoe UI",Roboto,"Noto Sans Devanagari",sans-serif}
  .panel{width:340px;max-height:82vh;overflow:auto;background:#fff;color:#1d1b26;border:1px solid #dcd8e6;border-radius:14px;box-shadow:0 10px 36px rgba(28,20,64,.24);padding:14px;display:flex;flex-direction:column;gap:10px;font-size:14px;line-height:1.4}
  .head{display:flex;align-items:center;justify-content:space-between}
  .title{font-weight:700;font-size:15px}
  button{cursor:pointer;border:0;border-radius:9px;padding:9px 12px;font-size:14px;font-weight:600}
  button:focus-visible,select:focus-visible,textarea:focus-visible,a:focus-visible{outline:2px solid #5b2ee0;outline-offset:2px}
  button:disabled{opacity:.5;cursor:default}
  .icon{background:transparent;color:#5f5a78;padding:2px 8px;font-size:18px}
  .row{display:flex;gap:8px;align-items:center}
  .mic{width:44px;height:44px;border-radius:50%;background:#5b2ee0;color:#fff;font-size:20px;padding:0;flex:none}
  .mic.on{background:#cf2a47}
  @media (prefers-reduced-motion:no-preference){.mic.on{animation:pulse 1.2s infinite}}
  @keyframes pulse{50%{box-shadow:0 0 0 8px rgba(207,42,71,.2)}}
  select{flex:1;padding:9px;border:1px solid #cfcadd;border-radius:9px;background:#fff;color:#1d1b26;font-size:14px}
  textarea{width:100%;padding:10px;border:1px solid #cfcadd;border-radius:9px;resize:vertical;font-size:14px;color:#1d1b26;background:#fff}
  .primary{flex:1;background:#5b2ee0;color:#fff}
  .ghost{background:#ece9f4;color:#322e48}
  .status{font-size:13px;color:#46425c;min-height:18px}
  .status.warn{color:#8f5300}.status.error{color:#b81e3a}.status.ok{color:#17703d}
  ul{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px}
  li{padding:8px 10px;border-radius:9px;background:#f4f2f9;font-size:13px}
  li .sub{color:#57536d;font-size:12px;margin-top:2px}
  .h{font-size:12px;font-weight:600;color:#57536d}
  .foot{display:flex;justify-content:space-between;font-size:12px}
  .foot a{color:#4a22c4;cursor:pointer;text-decoration:underline}
  .fab{width:52px;height:52px;border-radius:50%;background:#5b2ee0;color:#fff;font-size:22px;padding:0;box-shadow:0 8px 24px rgba(28,20,64,.32)}
  [hidden]{display:none!important}
  `;

  const ICON = { added: '✅', substituted: '🔁', skipped: '⛔', error: '⚠️' };
  const fmt = (n) => (Number.isInteger(n) ? String(n) : String(+n.toFixed(2)));

  function h(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  V.createUI = function (cb) {
    const host = document.createElement('div');
    host.id = 'v2c-host';
    host.style.cssText = 'all:initial;position:fixed;right:16px;bottom:16px;z-index:2147483647;';
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = `
      <style>${CSS}</style>
      <div class="panel" id="panel">
        <div class="head"><span class="title">🛒 Voice to Cart</span><button class="icon" id="min" title="Minimise" aria-label="Minimise">–</button></div>
        <div class="row">
          <button class="mic" id="mic" title="Speak" aria-label="Start or stop listening">🎤</button>
          <select id="lang" aria-label="Spoken language">
            <option value="hi-IN">हिन्दी / Hinglish</option>
            <option value="en-IN">English (India)</option>
          </select>
        </div>
        <textarea id="text" rows="3" placeholder="Speak, or type here. Example: aadha kilo chawal aur sirf Tata namak"></textarea>
        <div class="row">
          <button class="primary" id="go">Add to cart</button>
          <button class="ghost" id="dry" title="Show what was understood without adding anything">Parse only</button>
          <button class="ghost" id="stop" hidden>Stop</button>
        </div>
        <div class="status" id="status" role="status"></div>
        <div id="parsed"></div>
        <div id="results"></div>
        <div class="foot"><a id="settings" role="button" tabindex="0">Settings</a><a id="scan" role="button" tabindex="0">Scan page</a></div>
      </div>
      <button class="fab" id="fab" hidden aria-label="Open Voice to Cart">🛒</button>`;
    document.documentElement.appendChild(host);

    const $ = (id) => root.getElementById(id);
    const on = (id, fn) => {
      $(id).addEventListener('click', fn);
      $(id).addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.tagName === 'A') fn(); });
    };
    on('mic', cb.onMic);
    on('go', cb.onSubmit);
    on('dry', cb.onDry);
    on('stop', cb.onStop);
    on('settings', cb.onSettings);
    on('scan', cb.onScan);
    on('min', () => { $('panel').hidden = true; $('fab').hidden = false; });
    on('fab', () => { $('panel').hidden = false; $('fab').hidden = true; });
    $('lang').addEventListener('change', () => cb.onLang && cb.onLang($('lang').value));

    function describe(it) {
      const sub = [];
      if (it.brand) sub.push(`brand: ${it.brand}${it.brand_strict ? ' (only this brand)' : ''}`);
      if (it.max_price) sub.push(`under ₹${fmt(it.max_price)}`);
      return { main: `${fmt(it.quantity)} ${it.unit} · ${it.query}`, sub: sub.join(', ') };
    }

    return {
      getTranscript: () => $('text').value,
      setTranscript: (t) => { $('text').value = t; },
      getLang: () => $('lang').value,
      setLang: (l) => { $('lang').value = l; },
      setStatus(msg, kind) {
        const s = $('status');
        s.textContent = msg;
        s.className = 'status' + (kind ? ' ' + kind : '');
      },
      setListening(on_) {
        $('mic').classList.toggle('on', on_);
      },
      setBusy(busy) {
        $('go').disabled = busy;
        $('dry').disabled = busy;
        $('stop').hidden = !busy;
      },
      showParsed(items, source) {
        const box = $('parsed');
        box.textContent = '';
        box.appendChild(h('div', 'h', `Understood (${source})`));
        const ul = h('ul');
        for (const it of items) {
          const d = describe(it);
          const li = h('li', null, d.main);
          if (d.sub) li.appendChild(h('div', 'sub', d.sub));
          ul.appendChild(li);
        }
        box.appendChild(ul);
      },
      clearResults() { $('results').textContent = ''; },
      showResults(results) {
        const box = $('results');
        box.textContent = '';
        if (!results.length) return;
        box.appendChild(h('div', 'h', 'Result'));
        const ul = h('ul');
        for (const r of results) {
          const li = h('li', null, `${ICON[r.status] || ''} ${r.item.query}`);
          if (r.title) li.appendChild(h('div', 'sub', `${r.count > 1 ? r.count + ' × ' : ''}${r.title}${r.price != null ? ' · ₹' + fmt(r.price) : ''}`));
          if (r.note) li.appendChild(h('div', 'sub', r.note));
          ul.appendChild(li);
        }
        box.appendChild(ul);
      },
    };
  };
})();
