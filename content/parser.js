// Rule-based parser: turns a spoken order (Hindi / English / Hinglish) into
// structured items without any API key. The AI parser in background.js is the
// fallback for phrasing these rules do not understand.
(function () {
  const V = (globalThis.V2C = globalThis.V2C || {});

  // ---------- helpers ----------
  const stripNukta = (s) => s.replace(/\u093c/g, '');
  const DEV_DIGITS = '०१२३४५६७८९';

  function normalize(s) {
    return stripNukta(String(s).toLowerCase())
      .replace(/[०-९]/g, (d) => DEV_DIGITS.indexOf(d))
      .replace(/[’‘]/g, "'")
      .replace(/₹/g, ' ₹ ')
      .replace(/(\d)(\p{L})/gu, '$1 $2') // "2kg" -> "2 kg"
      .replace(/[^\p{L}\p{M}\p{N}.₹'\s,;]/gu, ' ')
      .replace(/(?<!\d)\.|\.(?!\d)/g, ' ') // keep decimal points only
      .replace(/\s+/g, ' ')
      .trim();
  }
  const key = (s) => stripNukta(s.toLowerCase());
  const setOf = (str) => new Set(str.split(/\s+/).filter(Boolean).map(key));

  // ---------- vocabulary ----------
  const UNIT_GROUPS = {
    kg: 'kilo kg kgs kilogram kilograms kilos किलो किलोग्राम केजी',
    g: 'gram grams gm gms g ग्राम',
    l: 'litre litres liter liters ltr l लीटर लिटर',
    ml: 'ml millilitre मिली',
    packet: 'packet packets pack packs box dabba tin पैकेट पैक डिब्बा',
    piece: 'piece pieces pcs pc nag bottle bottles botal पीस नग बोतल',
    dozen: 'dozen darjan दर्जन',
  };
  const UNITS = new Map();
  for (const [u, words] of Object.entries(UNIT_GROUPS)) for (const w of words.split(' ')) UNITS.set(key(w), u);

  // quantity words. `mult` = multiplies a number said before it ("do paav" = 2 x 250 g)
  const FRACTIONS = new Map(
    Object.entries({
      aadha: { q: 0.5 }, adha: { q: 0.5 }, aadhaa: { q: 0.5 }, aadhe: { q: 0.5 }, half: { q: 0.5 },
      आधा: { q: 0.5 }, आधे: { q: 0.5 },
      dedh: { q: 1.5 }, derh: { q: 1.5 }, डेढ़: { q: 1.5 }, डेढ: { q: 1.5 },
      dhai: { q: 2.5 }, dhaai: { q: 2.5 }, ढाई: { q: 2.5 },
      sawa: { q: 1.25 }, सवा: { q: 1.25 },
      paav: { q: 0.25, mult: true, unit: 'kg' }, pav: { q: 0.25, mult: true, unit: 'kg' }, पाव: { q: 0.25, mult: true, unit: 'kg' },
      quarter: { q: 0.25 },
    }).map(([k, v]) => [key(k), v])
  );

  const NUMBER_WORDS = new Map(
    Object.entries({
      ek: 1, एक: 1, one: 1,
      two: 2, दो: 2,
      teen: 3, तीन: 3, three: 3,
      char: 4, chaar: 4, चार: 4, four: 4,
      paanch: 5, panch: 5, पांच: 5, पाँच: 5, five: 5,
      chhe: 6, chheh: 6, che: 6, छह: 6, छः: 6, छे: 6, six: 6,
      saat: 7, सात: 7, seven: 7,
      aath: 8, आठ: 8, eight: 8,
      nau: 9, नौ: 9, nine: 9,
      das: 10, दस: 10, ten: 10,
    }).map(([k, v]) => [key(k), v])
  );

  const STRICT_MARKERS = setOf('only sirf sirph bas केवल सिर्फ');
  const CONJUNCTIONS = setOf('and aur phir fir also plus then और फिर तथा ओर');
  const DAAL_VERB_NEXT = setOf('do de dedo dena karo kar dijiye दो दे');
  const FILLER = setOf(`add please plz cart mein me main mujhe mujhko chahiye chahie chahiya ka ki ke ko bhi wala wali wale
    de dena dedo dijiye kar karo kijiye karna lo lena le lijiye i want need get some for to in my the a an of hai ho se liye
    mere ₹ rs rupees rupee rupaye rupay and
    मुझे चाहिए चाहिये डाल दे देना दीजिए कर करो कीजिए में मे का की के को भी वाला वाली वाले ले लो लेना प्लीज कार्ट ऐड एड है हो से रुपये रुपए रुपया रूपये patti pati पत्ती`);

  // English name for common items, with Hinglish / Devanagari spellings.
  const ITEM_GROUPS = [
    ['salt', 'namak नमक salt'],
    ['rice', 'chawal chaval chaaval चावल rice'],
    ['wheat flour', 'atta aata आटा'],
    ['sugar', 'cheeni chini shakkar चीनी शक्कर sugar'],
    ['milk', 'doodh dudh दूध milk'],
    ['cooking oil', 'tel तेल oil'],
    ['dal', 'daal dal दाल'],
    ['eggs', 'ande anda अंडे अंडा egg eggs'],
    ['onion', 'pyaaz pyaz pyaj प्याज onion onions'],
    ['potato', 'aloo aalu आलू potato potatoes'],
    ['tomato', 'tamatar टमाटर tomato tomatoes'],
    ['tea', 'chai chay चाय tea'],
    ['paneer', 'paneer पनीर'],
    ['butter', 'makhan makkhan मक्खन butter'],
    ['curd', 'dahi दही curd'],
    ['ghee', 'ghee घी'],
    ['turmeric powder', 'haldi हल्दी'],
    ['chilli powder', 'mirch mirchi मिर्च'],
    ['bread', 'bread ब्रेड'],
    ['biscuits', 'biscuit biscuits बिस्कुट'],
    ['soap', 'sabun साबुन soap'],
    ['lemon', 'nimbu नींबू lemon'],
    ['ginger', 'adrak अदरक'],
    ['garlic', 'lehsun lasun लहसुन garlic'],
    ['coriander', 'dhaniya धनिया'],
    ['cumin', 'jeera zeera जीरा'],
    ['gram flour', 'besan बेसन'],
    ['semolina', 'suji sooji सूजी'],
    ['refined flour', 'maida मैदा'],
    ['poha', 'poha पोहा'],
    ['banana', 'kela केला banana bananas'],
    ['apple', 'seb सेब apple apples'],
    ['water', 'paani pani पानी water'],
    ['coffee', 'coffee कॉफी'],
  ];
  const ITEMS = new Map();
  for (const [en, words] of ITEM_GROUPS) for (const w of words.split(' ')) ITEMS.set(key(w), en);

  const BRAND_GROUPS = [
    ['tata', 'टाटा'], ['amul', 'अमूल'], ['aashirvaad', 'आशीर्वाद'], ['fortune', 'फॉर्च्यून'],
    ['maggi', 'मैगी'], ['nestle', 'नेस्ले'], ['patanjali', 'पतंजलि'], ['britannia', 'ब्रिटानिया'], ['parle', 'पारले'],
  ];
  const BRANDS = new Map();
  for (const [en, dev] of BRAND_GROUPS) BRANDS.set(key(dev), en);

  const CUR = '(?:₹|rs|rupees?|rupaye|rupay|रुपये|रुपए|रुपया|रूपये)';
  const PRICE_RES = [
    new RegExp(`(?:under|below|less than|within|upto|up to|maximum|max|budget)\\s*${CUR}?\\s*(\\d+(?:\\.\\d+)?)`),
    new RegExp(
      `${CUR}?\\s*(\\d+(?:\\.\\d+)?)\\s*${CUR}?\\s*(?:se\\s+(?:kam|kum|neeche|niche|andar)|ke\\s+(?:andar|ander|neeche|niche|bheetar)|tak|से\\s*कम|के\\s*अंदर|के\\s*अन्दर|तक|से\\s*नीचे)`
    ),
  ];

  // ---------- item cleanup (used for rules AND AI output) ----------
  const UNIT_ALIAS = {
    kilo: 'kg', kgs: 'kg', kilogram: 'kg', gram: 'g', grams: 'g', gm: 'g', litre: 'l', liter: 'l', ltr: 'l',
    pcs: 'piece', pc: 'piece', pieces: 'piece', unit: 'piece', units: 'piece', packets: 'packet', pack: 'packet', packs: 'packet',
  };

  V.normalizeItem = function (raw) {
    if (!raw) return null;
    const query = String(raw.query || '').trim();
    if (!query) return null;
    let unit = String(raw.unit || 'piece').toLowerCase().trim();
    unit = UNIT_ALIAS[unit] || unit;
    let quantity = Number(raw.quantity);
    if (!isFinite(quantity) || quantity <= 0) quantity = 1;
    if (unit === 'dozen') { unit = 'piece'; quantity *= 12; }
    if (!['kg', 'g', 'l', 'ml', 'piece', 'packet'].includes(unit)) unit = 'piece';
    const brand = String(raw.brand || '').trim();
    const mp = Number(raw.max_price);
    return {
      query,
      quantity,
      unit,
      brand,
      brand_strict: !!raw.brand_strict && !!brand,
      max_price: isFinite(mp) && mp > 0 ? mp : null,
      notes: String(raw.notes || ''),
    };
  };

  // ---------- parsing ----------
  function parseSegment(tokens) {
    let seg = tokens.join(' ');
    let maxPrice = null;
    for (const re of PRICE_RES) {
      const m = seg.match(re);
      if (m) { maxPrice = parseFloat(m[1]); seg = seg.replace(m[0], ' '); break; }
    }
    tokens = seg.split(' ').filter(Boolean);

    // "namak daal do": here daal is the verb, not lentils.
    const hasOtherItem = tokens.some((t) => ITEMS.has(t) && t !== 'daal' && t !== 'dal' && t !== key('दाल'));
    tokens = tokens.filter((t, i, a) => !(t === 'daal' && DAAL_VERB_NEXT.has(a[i + 1] || '') && !UNITS.has(a[i + 2] || '') && hasOtherItem));

    let qty = null, unit = null, fracUnit = null, strict = false;
    const content = [];
    for (let i = 0; i < tokens.length; i++) {
      const t = tokens[i];
      const next = tokens[i + 1];
      if (/^\d+(\.\d+)?$/.test(t)) { qty = parseFloat(t); continue; }
      if (FRACTIONS.has(t)) {
        const f = FRACTIONS.get(t);
        qty = f.mult ? (qty ?? 1) * f.q : f.q;
        if (f.unit) fracUnit = f.unit;
        continue;
      }
      if (t === 'do' || t === 'दो') {
        // "do" = 2 ("do packet namak") or "give" ("namak do")
        const itemBefore = tokens.slice(0, i).some((x) => ITEMS.has(x));
        if (next && (UNITS.has(next) || !itemBefore)) qty = 2;
        continue;
      }
      if (NUMBER_WORDS.has(t)) { qty = NUMBER_WORDS.get(t); continue; }
      if (UNITS.has(t)) { unit = UNITS.get(t); continue; }
      if (STRICT_MARKERS.has(t)) { strict = true; continue; }
      if (FILLER.has(t)) continue;
      content.push(t);
    }

    const mapped = content.map((t) => {
      if (ITEMS.has(t)) return { k: 'item', en: ITEMS.get(t), t };
      if (BRANDS.has(t)) return { k: 'brand', en: BRANDS.get(t), t };
      return { k: 'other', en: t, t };
    });
    if (!mapped.length) return null;

    const unknownDevanagari = mapped.some((m) => m.k === 'other' && /[\u0900-\u097f]/.test(m.t));
    const items = mapped.filter((m) => m.k === 'item');
    let brand = '';
    let query;
    if (strict) {
      const others = mapped.filter((m) => m.k !== 'item');
      if (items.length && others.length) {
        brand = others.map((m) => m.en).join(' ');
        query = items.map((m) => m.en).join(' ');
      } else if (!items.length && mapped.length > 1) {
        brand = mapped[0].en;
        query = mapped.slice(1).map((m) => m.en).join(' ');
      } else {
        query = mapped.map((m) => m.en).join(' ');
      }
    } else {
      query = mapped.map((m) => m.en).join(' ');
    }

    if (qty == null) qty = 1;
    if (!unit && fracUnit) unit = fracUnit;
    const item = V.normalizeItem({
      query, quantity: qty, unit: unit || 'piece', brand, brand_strict: strict, max_price: maxPrice,
    });
    return item ? { item, low: unknownDevanagari } : null;
  }

  V.parseOrderRules = function (transcript) {
    const text = normalize(transcript || '');
    const tokens = text.replace(/[,;]/g, ' , ').split(' ').filter(Boolean);
    const segments = [];
    let cur = [];
    for (const t of tokens) {
      if (t === ',' || CONJUNCTIONS.has(t)) { if (cur.length) segments.push(cur); cur = []; }
      else cur.push(t);
    }
    if (cur.length) segments.push(cur);

    const items = [];
    let low = false;
    for (const seg of segments) {
      const r = parseSegment(seg);
      if (!r) continue;
      items.push(r.item);
      if (r.low) low = true;
    }
    return { items, confidence: low || !items.length ? 'low' : 'high', source: 'rules' };
  };
})();
