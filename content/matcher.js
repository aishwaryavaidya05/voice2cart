// Decides WHICH listing to add for an item. Pure functions, no page access.
// A "card" looks like: { title, text, price, size: {dim, amount, label} | null }
(function () {
  const V = (globalThis.V2C = globalThis.V2C || {});

  const alnum = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9\u0900-\u097f]+/g, '');
  const num = (n) => (Number.isInteger(n) ? String(n) : String(+n.toFixed(2)));

  // dim: 'mass' (grams) | 'volume' (ml) | 'count' (pieces)
  V.toSize = function (value, unit) {
    value = parseFloat(value);
    const u = String(unit).toLowerCase();
    if (u === 'kg' || u === 'kgs') return { dim: 'mass', amount: value * 1000 };
    if (['g', 'gm', 'gms', 'gram', 'grams'].includes(u)) return { dim: 'mass', amount: value };
    if (['l', 'ltr', 'litre', 'litres', 'liter', 'liters'].includes(u)) return { dim: 'volume', amount: value * 1000 };
    if (u === 'ml') return { dim: 'volume', amount: value };
    return { dim: 'count', amount: value };
  };

  V.sizeLabel = function (s) {
    if (s.dim === 'mass') return s.amount >= 1000 ? `${num(s.amount / 1000)} kg` : `${num(s.amount)} g`;
    if (s.dim === 'volume') return s.amount >= 1000 ? `${num(s.amount / 1000)} L` : `${num(s.amount)} ml`;
    return `${num(s.amount)} pcs`;
  };

  V.parseSizeFromText = function (text) {
    const C = V.CONFIG;
    const m = String(text).match(C.sizeRegex);
    if (m) return V.toSize(m[1], m[2]);
    const p = String(text).match(C.packOfRegex);
    if (p) return V.toSize(p[1], 'pcs');
    return null;
  };

  V.requestSize = function (item) {
    if (item.unit === 'kg') return V.toSize(item.quantity, 'kg');
    if (item.unit === 'g') return V.toSize(item.quantity, 'g');
    if (item.unit === 'l') return V.toSize(item.quantity, 'l');
    if (item.unit === 'ml') return V.toSize(item.quantity, 'ml');
    return { dim: 'count', amount: item.quantity };
  };

  // Returns { status: 'skipped', note } or { status: 'added'|'substituted', card, count, note }
  V.chooseCard = function (cards, item) {
    const C = V.CONFIG;
    const notes = [];
    let pool = cards.slice();
    if (!pool.length) return { status: 'skipped', note: 'Not available (no listing with an Add button).' };

    // 1) Brand
    if (item.brand) {
      const b = alnum(item.brand);
      const hits = pool.filter((c) => alnum(c.text).includes(b));
      if (hits.length) pool = hits;
      else if (item.brand_strict) return { status: 'skipped', note: `${item.brand} is out of stock, so nothing was added.` };
      else notes.push(`${item.brand} not found, picked another brand.`);
    }

    // 2) Price cap: first listing at or under the limit
    if (item.max_price) {
      const ok = pool.filter((c) => c.price != null && c.price <= item.max_price);
      if (!ok.length) return { status: 'skipped', note: `Nothing found at or under ₹${item.max_price}.` };
      pool = ok;
    }

    // 3) Pack size / quantity
    const req = V.requestSize(item);
    let card;
    let count = 1;
    let status = 'added';
    if (req.dim !== 'count') {
      const same = pool.filter((c) => c.size && c.size.dim === req.dim);
      const exact = same.find((c) => Math.abs(c.size.amount - req.amount) <= Math.max(1, req.amount * 0.01));
      if (exact) {
        card = exact;
      } else if (same.length) {
        // nearest pack; on a tie prefer the larger one
        card = same
          .slice()
          .sort((a, b) => Math.abs(a.size.amount - req.amount) - Math.abs(b.size.amount - req.amount) || b.size.amount - a.size.amount)[0];
        status = 'substituted';
        notes.push(`${V.sizeLabel(req)} was unavailable, so ${V.sizeLabel(card.size)} was added instead.`);
      } else {
        card = pool[0];
        notes.push('Could not read pack sizes, so the first match was added. Please check the size.');
      }
    } else {
      const pack = req.amount > 1 ? pool.find((c) => c.size && c.size.dim === 'count' && c.size.amount === req.amount) : null;
      if (pack) {
        card = pack;
      } else {
        card = pool[0];
        if (req.amount > C.maxClicksPerItem) notes.push(`You asked for ${num(req.amount)}; added 1 pack. Adjust the amount in your cart.`);
        else count = Math.max(1, Math.round(req.amount));
      }
    }
    return { status, card, count, note: notes.join(' ') };
  };
})();
