# Voice to Cart: project prompt

## 1. Role and goal
You are building **Voice to Cart**, a Chrome extension (Manifest V3) that lets a person speak a grocery order in Hindi, English or Hinglish and adds the items to their **Zepto web cart**. It is an assignment submission to be built in **4 hours** and demoed on other people's PCs.

## 2. Hard constraints
- Everything must be **free**; prefer **open source** where possible.
- Must load on another PC without store approval (Chrome > Developer mode > Load unpacked).
- Development machine: 8 GB RAM, no GPU. No local LLMs, no in-browser model downloads.
- Desktop Chrome only. Mobile, Swiggy Instamart and Blinkit are future scope.
- Do not bundle API keys. Each user pastes their own key in a settings page.
- Do not automate checkout. The cart must stay editable.

## 3. Scope
**In (MVP)**
- Push-to-talk voice input plus a typed fallback.
- Casual kirana-style speech: "aadha kilo chawal aur sirf Tata namak".
- Brand constraint, price constraint, size substitution, editable cart.
- Result panel listing what was added, substituted and skipped, with reasons.

**Later (not now)**
- Spoken confirmation (`speechSynthesis`), automated tests (Vitest/Playwright), on-device STT, mobile / Zepto clone app, more Indian languages, more constraints (features, colours, specifications), Chrome Web Store release (about 1 to 3 days of review).

## 4. Pipeline
`Mic > STT (transcript) > parser > JSON > Zepto driver (plain code) > result panel`

- The "function call" is ordinary extension code, not an LLM tool call.
- The user can edit the transcript before anything is added.

## 5. Behaviour requirements
| # | Requirement | Expected behaviour |
|---|---|---|
| 1 | Languages | Hindi (Devanagari), English and Hinglish input; **all JSON output in English** |
| 2 | Casual speech | Understand aadha = 0.5, dedh = 1.5, dhai = 2.5, paav = 250 g, "do packet", dozen |
| 3 | Brand constraint | "only / sirf Tata namak" adds only Tata; if absent, add nothing and note it was out of stock |
| 4 | Price constraint | "swimming cap under 200 rupees" adds the **first** listing at or under ₹200 |
| 5 | Size substitution | If 1 kg is unavailable, add 0.5 kg or 2 kg (nearest) and note that 1 kg was unavailable |
| 6 | Editable cart | Only click Add and "+"; never remove items or check out |

## 6. Tech stack
| Layer | Choice | Note |
|---|---|---|
| Extension | Plain Manifest V3, vanilla JS, no build step | Loads instantly on any PC (WXT/React possible later) |
| STT | Chrome Web Speech API, `hi-IN` / `en-IN` toggle | Free, no key; uses Google's servers, so not offline or open source |
| Parser step 1 | Rule-based dictionary parser | Offline, no key |
| Parser step 2 | LLM with JSON-schema output: **Groq `openai/gpt-oss-20b`** and **Sarvam `sarvam-105b`** | Used when rules are unsure, or always when comparing |
| Cart automation | Content-script DOM automation in the user's logged-in session | Zepto has no public API |
| Key storage | Extension settings page, `chrome.storage.local` | Calls made from the background worker |

Do not use: realtime voice-agent frameworks, Chrome built-in Gemini Nano (no Hindi, large disk requirement), local Whisper.

## 7. Parser output (JSON schema)
```json
{
  "items": [
    {
      "query": "salt",
      "quantity": 1,
      "unit": "kg",
      "brand": "Tata",
      "brand_strict": true,
      "max_price": 0,
      "notes": ""
    }
  ]
}
```
- `unit`: kg, g, l, ml, piece, packet, dozen. `max_price` 0 means no cap.
- Item names translated to English (namak is salt); brands written in Latin letters.
- Temperature 0. Validate all returned JSON in code before the driver uses it.

## 8. Zepto driver rules
1. Process items **one at a time**, with random 0.9 to 2 second pauses.
2. Open the search page, wait for listings, read title, price and pack size from each card.
3. Find buttons by **visible text** (ADD, +), not hashed class names. Keep every selector and URL in one config file.
4. Apply constraints in order: brand, then price, then pack size.
5. Stop with a clear message if a CAPTCHA appears or results never load.
6. Test with 3 to 5 items per order.

## 9. Models to compare (Groq vs Sarvam)
- Swapping providers is a config change (URL, auth header, model name), not just a model name.
- Free tiers: Groq `gpt-oss-20b` about 30 requests/min and 1K/day; Sarvam about ₹100 of signup credit. Verify both in your dashboards.
- Method: 15 test utterances in Hindi, English and Hinglish, with expected JSON; compare matches on query, quantity, unit, brand and max_price, plus latency.

## 10. Deliverables
- Extension folder and zip with a README (load-unpacked steps and troubleshooting).
- Settings page with key fields, model fields and a "test parse" button.

## 11. Four-hour plan
| Time | Task |
|---|---|
| 0:00 to 0:30 | Extension skeleton, mic button, transcript on screen |
| 0:30 to 1:15 | Rule parser plus test utterances |
| 1:15 to 2:45 | Zepto driver: search, filters, substitution, Add (cap at 90 minutes) |
| 2:45 to 3:15 | Result panel |
| 3:15 to 3:35 | AI parser fallback and settings page |
| 3:35 to 4:00 | README, demo video, test load on a second PC |

## 12. Risks
- Zepto's page structure can change; the driver is the main time risk.
- Hindi STT often returns Devanagari or mixed scripts; the parser must accept both.
- Rate limiting and terms of service on Zepto are unverified; act only inside the user's own session at human-like speed.
- Provider pricing and limits change; check each dashboard before the demo.

