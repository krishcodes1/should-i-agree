<p align="center"><img src="extension/icons/128.png" width="72"></p>

# ShouldIAgree

**Any site's privacy policy, terms and cookie policy, boiled down to the 3 things worth worrying about, each with an exact quote. One click. Your own Claude key. No server.**

Nobody reads a 14,000-word privacy policy before clicking "Accept all". This reads it for you in about 10 seconds and shows you what you're actually agreeing to.

Unlike [ToS;DR](https://tosdr.org), it isn't limited to sites someone has already reviewed by hand. It works on any site, and every point it makes quotes the policy word for word. The extension checks that each quote really is in the text and hides any point whose quote it can't find.

<p align="center"><img src="docs/popup-sample.png" width="360"><br><sub>Popup with sample data</sub></p>

## What it checks for

Selling or sharing your data · cross-site tracking · forced arbitration and class-action waivers · rights over your content, including AI training · auto-renewal and cancellation traps · location, biometric and health data · terms that change without notice · keeping your data forever · cookie-consent dark patterns.

## Install (2 minutes)

1. Clone or download this repo.
2. Open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked**, and choose the repo's `extension` folder.
3. Pin the ❓ icon. Click it on any site and paste an [Anthropic API key](https://console.anthropic.com/settings/keys) the first time.

No build step is needed. The Anthropic SDK is already bundled in `extension/vendor/`.

## How it works

1. **Find the fine print.** If you're on a policy page, it reads that page. Otherwise it looks for the site's privacy, terms and cookie links (`rel="privacy-policy"` first) and fetches up to 3 of them.
2. **Ask Claude.** It sends the text to `claude-opus-5-5` at low effort, using structured JSON output. The policy text is passed in as untrusted data, so instructions hidden inside a policy are ignored.
3. **Show only what's backed up.** It verifies every quote against the source text and puts the worst findings first. It never says a policy is "safe": the best result is *"No major red flags found"*, and it drops to *"Read with care"* if the policy was too long to read in full.

The work runs in the background service worker, so closing the popup doesn't lose a result you've paid for. Results are cached per site, and the toolbar badge shows `!`, `?` or `✓`.

**Cost:** a typical policy costs a few cents on your key. The popup shows the cost of each check.

## Privacy

When you click the icon, the extension sends the policy text and its URLs (with query strings removed) to Anthropic using your API key. There is no server and no analytics. Your key is stored unencrypted in Chrome's local extension storage. See [PRIVACY.md](PRIVACY.md).

## Known limits

- **Policies on another domain** (for example policies.google.com), and pages built entirely with JavaScript, can't be fetched from the site you're on. The popup lists the links instead: open one and click again.
- Cookie banners inside cross-origin iframes or shadow DOM (Sourcepoint, TrustArc, Usercentrics) aren't read directly. The linked policies are.
- **Not legal advice.** AI can miss clauses. Click any point to see the exact sentence it's based on.

## Development

```bash
npm install        # dev tools only: the SDK and esbuild
npm test           # logic tests: link picking, quote verification, verdict rules
npm run vendor     # rebuild extension/vendor/anthropic.js after an SDK upgrade
npm run zip        # should-i-agree.zip, ready to upload to the Chrome Web Store
```

Everything Chrome loads is in `extension/`: `background.js` (does the work) · `popup.html` / `popup.js` (displays the result) · `lib.js` (prompt, schema, pure helpers).

## License

MIT
