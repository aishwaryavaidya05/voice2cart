# Voice2Cart

Chrome extension: say a grocery order in Hindi, English or Hinglish and it is added to your Zepto web cart.
No build step, no Node needed. Works on any PC with desktop Chrome.

# Voice2Cart

**Demo Video:** [Watch Demo](https://docs.google.com/videos/d/113fZYlCKzAYAzJjsT-j4YNAXKg7kKJOgQjea8HpI6sU/play?usp=sharing)

**Documentation:** [View Documentation](https://docs.google.com/document/d/1Gw3a1G2hZ9q5rBn8qf48XgSoZk75_-w0zZY7WEZzTQI/edit?usp=sharing)

**Platform:** Chrome Extension | Zepto | Hindi, English & Hinglish

Say your grocery order in Hindi, English, or Hinglish, and Voice to Cart automatically finds and adds the requested products to your Zepto web cart.

---

## Run it (about 3 minutes)
## Run it (about 3 minutes)

1. Unzip the folder anywhere.
2. Open Chrome and go to `chrome://extensions`.
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** and pick the `voice-to-cart` folder (the one that contains `manifest.json`).
5. Open https://www.zepto.com, log in and set your delivery location.
6. Click the purple **Voice to Cart** panel at the bottom right.
   - Press the mic and allow the microphone when Chrome asks.
   - Say: *"aadha kilo chawal aur sirf Tata namak"* (or type it in the box).
   - Check the text, then press **Add to cart**.
7. Open your Zepto cart. Everything is still editable. Nothing is checked out.

The panel also has **Parse only** (shows what was understood without touching the cart) and **Scan page** (logs the products it can see, for debugging).

## Optional: AI parser (Groq / Sarvam)

The built-in rule parser works with no key. For odd phrasing, add a free key:

1. Click the extension icon (or the panel's **Settings** link).
2. Paste a Groq key (console.groq.com) and/or a Sarvam key, then **Save**.
3. Use **Test with Groq / Test with Sarvam** on the same page to compare their JSON output and speed.
4. Set "When to use the AI parser" to **Always** if you want to compare them on every order.

Swapping a model is a text field on the settings page (defaults: `openai/gpt-oss-20b` and `sarvam-105b`).
Keys live only in your browser and are used from the background worker, never the Zepto page.

## What each file does

| File | Job |
|---|---|
| `manifest.json` | Extension definition and permissions |
| `content/config.js` | **All Zepto-specific page settings (edit here if Zepto changes)** |
| `content/parser.js` | Offline Hindi/English/Hinglish order parser |
| `content/matcher.js` | Picks the listing: brand, price cap, pack size, substitution |
| `content/stt.js` | Speech-to-text (Chrome Web Speech API) |
| `content/driver.js` | Finds products on the page and clicks Add |
| `content/ui.js` | The floating panel |
| `content/main.js` | Ties it together and resumes between pages |
| `background.js` | Calls Groq or Sarvam for the AI parse |
| `options.html/js` | Settings and the model test page |
| `tests/smoke.js` | Optional parser/matcher check: `node tests/smoke.js` |

## Behaviour

- Brand "only/sirf": adds only that brand, otherwise nothing is added and the panel says it was out of stock.
- Price cap ("under 200", "200 se kam"): adds the first listing at or under the cap.
- Size not available (for example 1 kg): adds the nearest pack (0.5 kg or 2 kg) and says so.
- One item at a time, with random 1 to 2 second pauses. It stops if a CAPTCHA appears.

## If products are not found

Zepto's page can change. Open DevTools (F12) on a Zepto search page, press **Scan page** and check the console table.
- Zero listings: the ADD button text or the search URL differs. Edit `addButtonText` or `searchUrl` in `content/config.js`.
- Wrong prices or sizes: adjust `priceRegex` / `sizeRegex` in the same file.
- "Results did not load": make sure you are logged in and a delivery location is set.

After editing any file, click the reload icon on the extension card in `chrome://extensions`, then refresh the Zepto tab.
