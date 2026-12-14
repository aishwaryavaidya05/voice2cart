// Optional quick check of the parser and matcher. Run: node tests/smoke.js
globalThis.location = { origin: 'https://www.zepto.com', search: '', pathname: '/' };
require('../content/config.js');
require('../content/parser.js');
require('../content/matcher.js');
const V = globalThis.V2C;

let pass = 0, fail = 0;
function eq(name, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  ok ? pass++ : fail++;
  if (!ok) console.log(`FAIL ${name}\n  got:  ${JSON.stringify(got)}\n  want: ${JSON.stringify(want)}`);
}
const brief = (t) => V.parseOrderRules(t).items.map((i) => [i.query, i.quantity, i.unit, i.brand, i.brand_strict, i.max_price]);

// parser
eq('strict brand', brief('1 kilo tata namak sirf'), [['salt', 1, 'kg', 'tata', true, null]]);
eq('only Tata Namak', brief('only Tata Namak'), [['salt', 1, 'piece', 'tata', true, null]]);
eq('price cap', brief('swimming cap under 200 rupees'), [['swimming cap', 1, 'piece', '', false, 200]]);
eq('price hindi', brief('swimming cap 200 rupees se kam'), [['swimming cap', 1, 'piece', '', false, 200]]);
eq('two items', brief('aadha kilo chawal aur dedh kilo aloo'), [['rice', 0.5, 'kg', '', false, null], ['potato', 1.5, 'kg', '', false, null]]);
eq('do packet', brief('do packet namak'), [['salt', 2, 'packet', '', false, null]]);
eq('commas', brief('ek kilo cheeni, 2 litre doodh'), [['sugar', 1, 'kg', '', false, null], ['milk', 2, 'l', '', false, null]]);
eq('devanagari', brief('आधा किलो चावल और एक लीटर दूध'), [['rice', 0.5, 'kg', '', false, null], ['milk', 1, 'l', '', false, null]]);
eq('verb do', brief('namak daal do'), [['salt', 1, 'piece', '', false, null]]);
eq('do paav', brief('do paav paneer'), [['paneer', 0.5, 'kg', '', false, null]]);
eq('500 gram', brief('500 gram paneer'), [['paneer', 500, 'g', '', false, null]]);
eq('2kg joined', brief('2kg atta'), [['wheat flour', 2, 'kg', '', false, null]]);
eq('dozen', brief('ek dozen ande'), [['eggs', 12, 'piece', '', false, null]]);
eq('english', brief('add 1 kg rice and 2 packets of bread please'), [['rice', 1, 'kg', '', false, null], ['bread', 2, 'packet', '', false, null]]);
eq('brand devanagari', brief('सिर्फ टाटा नमक'), [['salt', 1, 'piece', 'tata', true, null]]);
eq('unknown dev low', V.parseOrderRules('एक किलो करेला').confidence, 'low');
eq('known high', V.parseOrderRules('ek kilo cheeni').confidence, 'high');
eq('normalize ai', V.normalizeItem({ query: ' salt ', quantity: 2, unit: 'dozen', brand: '', brand_strict: true, max_price: 0 }),
  { query: 'salt', quantity: 24, unit: 'piece', brand: '', brand_strict: false, max_price: null, notes: '' });

// matcher
const card = (title, price, size) => ({ title, text: `${title} ${size || ''} ₹${price}`, price, size: size ? V.parseSizeFromText(size) : null });
const salt = [card('Tata Salt', 28, '1 kg'), card('Catch Salt', 22, '1 kg'), card('Tata Salt Lite', 40, '500 g')];
const item = (o) => V.normalizeItem({ query: 'salt', quantity: 1, unit: 'kg', ...o });
let r = V.chooseCard(salt, item({ brand: 'Tata', brand_strict: true }));
eq('brand match', [r.status, r.card.title], ['added', 'Tata Salt']);
r = V.chooseCard(salt, item({ brand: 'Nature Fresh', brand_strict: true }));
eq('brand strict missing', [r.status, !!r.card], ['skipped', false]);
r = V.chooseCard(salt, item({ brand: 'Nature Fresh', brand_strict: false }));
eq('brand soft fallback', r.status, 'added');
r = V.chooseCard([card('Tata Salt', 28, '500 g'), card('Tata Salt', 50, '2 kg')], item({ brand: 'Tata', brand_strict: true }));
eq('substitute nearest', [r.status, r.card.size.amount], ['substituted', 500]);
eq('substitute note', /unavailable/.test(r.note), true);
r = V.chooseCard([card('Swim cap A', 350), card('Swim cap B', 180), card('Swim cap C', 150)], item({ query: 'swimming cap', unit: 'piece', max_price: 200 }));
eq('first under price', r.card.title, 'Swim cap B');
r = V.chooseCard([card('Swim cap A', 350)], item({ query: 'swimming cap', unit: 'piece', max_price: 200 }));
eq('none under price', r.status, 'skipped');
r = V.chooseCard([card('Maggi', 14)], item({ query: 'maggi', unit: 'packet', quantity: 3 }));
eq('count clicks', r.count, 3);
r = V.chooseCard([card('Eggs', 80, 'Pack of 6'), card('Eggs', 150, 'Pack of 12')], item({ query: 'eggs', unit: 'piece', quantity: 12 }));
eq('dozen pack', r.card.size.amount, 12);

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
