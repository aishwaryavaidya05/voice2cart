// Everything that depends on how Zepto's website looks lives in this file.
// If Zepto changes its page and the extension stops finding products, edit here.
(function () {
  const V = (globalThis.V2C = globalThis.V2C || {});

  V.CONFIG = {
    // Search page for an item. Check once in your browser that this URL shows results.
    searchUrl: (q) => `${location.origin}/search?query=${encodeURIComponent(q)}`,
    searchQueryOf: () => new URLSearchParams(location.search).get('query'),
    isSearchPage: () => location.pathname.startsWith('/search'),

    // How we recognise buttons by their visible text (no hashed class names).
    addButtonText: /^add$/i,
    plusButtonText: /^\+$/,
    plusButtonLabel: /(increase|increment|plus|add one|add more)/i,

    // Page state checks.
    noResultsText: /(no results|nothing found|couldn['’]t find|no products found|no items found)/i,
    blockedText: /(captcha|verify you are human|unusual traffic|access denied)/i,

    // Card detection: we climb up from each ADD button until the next level up
    // would contain a second ADD button (i.e. a different product).
    maxCardTextLength: 600,
    maxCardClimb: 10,

    // Reading a product card's text.
    priceRegex: /₹\s*([0-9][0-9,]*(?:\.[0-9]+)?)/,
    sizeRegex: /(\d+(?:\.\d+)?)\s*(kg|kgs|g|gm|gms|gram|grams|l|ltr|litre|litres|liter|liters|ml|pcs|pc|piece|pieces|unit|units)\b/i,
    packOfRegex: /pack of\s*(\d+)/i,

    // Safety and pacing (rate limiting: one action at a time, with random pauses).
    maxClicksPerItem: 10,
    waitForResultsMs: 15000,
    pollMs: 300,
    delayMs: [900, 2000],
  };
})();
