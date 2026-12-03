// Does the work here (not in the popup) so closing the popup doesn't throw away a paid-for answer.
import Anthropic from './vendor/anthropic.js';
import { MODEL, SYSTEM, SCHEMA, looksLikePolicy, pickLinks, stripQuery, buildPrompt, finalize } from './lib.js';

chrome.runtime.onMessage.addListener(msg => { if (msg.analyze) analyze(msg.analyze, msg.force); });

// Runs inside the page. Prefer <main>/<article> when it holds the real text: fewer tokens, no menus.
function grabPage() {
  const main = d => [...d.querySelectorAll('main,article,[role=main]')].find(e => (e.innerText ?? e.textContent).length > 1000) ?? d.body;
  return {
    url: location.href,
    title: document.title,
    text: main(document).innerText ?? '',
    links: [...document.querySelectorAll('a[href]')].map(a => ({ href: a.href, text: (a.textContent || '').trim().slice(0, 80), rel: a.rel })),
  };
}

// Runs inside the page, so same-site policy links fetch without CORS trouble. No cookies sent.
async function fetchTexts(urls) {
  return Promise.all(urls.map(async url => {
    try {
      const res = await fetch(url, { credentials: 'omit' });
      const doc = new DOMParser().parseFromString(await res.text(), 'text/html');
      doc.querySelectorAll('script,style,noscript,svg,nav,header,footer').forEach(e => e.remove());
      const body = [...doc.querySelectorAll('main,article,[role=main]')].find(e => e.textContent.length > 1000) ?? doc.body;
      return { url, text: (body?.textContent ?? '').replace(/\s+/g, ' ').trim() };
    } catch {
      return { url, text: '' };
    }
  }));
}

const inflight = new Set(); // one request per site at a time, even if the popup asks twice

async function analyze({ tabId, host }, force) {
  const key = 'r:' + host;
  if (inflight.has(host)) return;
  inflight.add(host);
  const set = v => chrome.storage.local.set({ [key]: { ...v, at: Date.now() } });

  try {
    if (!force && (await chrome.storage.local.get(key))[key]?.status === 'done') return;
    await set({ status: 'working', step: 'Finding the fine print…' });
    const { apiKey } = await chrome.storage.local.get('apiKey');
    if (!apiKey) throw new Error('Add your Anthropic API key first.');

    const [{ result: page }] = await chrome.scripting.executeScript({ target: { tabId }, func: grabPage });
    let docs;
    if (looksLikePolicy(page.url, page.title)) {
      docs = [{ url: stripQuery(page.url), text: page.text }];
    } else {
      const urls = pickLinks(page.links, page.url);
      if (!urls.length) throw new Error("No privacy policy or terms link found on this page. Open the policy itself and click again.");
      const [{ result }] = await chrome.scripting.executeScript({ target: { tabId }, func: fetchTexts, args: [urls] });
      // ponytail: JS-rendered policy pages come back near-empty here; the fix for users is opening the page itself.
      docs = result.filter(d => d.text.length > 500);
      // Cross-site or JS-rendered policies: let the user open one and click again.
      if (!docs.length) return set({ status: 'error', error: "Couldn't read the policy from here. Open it, then click the icon again:", links: urls });
    }

    await set({ status: 'working', step: `Reading ${docs.length === 1 ? 'the policy' : docs.length + ' documents'}…` });
    const { prompt, source, truncated } = buildPrompt(docs);
    const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true });
    // Streamed so the service worker isn't killed while Claude thinks (>30s with no network activity).
    const res = await client.beta.messages.stream({
      model: MODEL,
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
      system: SYSTEM,
      messages: [{ role: 'user', content: prompt }],
    }).finalMessage();
    if (res.stop_reason === 'refusal') throw new Error('Claude declined to analyze this page.');
    if (res.stop_reason === 'max_tokens') throw new Error('The answer got cut off. Try again.');
    const text = res.content.find(b => b.type === 'text')?.text;

    const out = finalize(JSON.parse(text), source, truncated);
    const cost = (res.usage.input_tokens * 4 + res.usage.output_tokens * 20) / 1e6; // Opus 5.5: $4 / $20 per MTok
    await set({ status: 'done', ...out, docs: docs.map(d => d.url), cost });
    chrome.action.setBadgeText({ tabId, text: { bad: '!', caution: '?', ok: '✓' }[out.level] });
    chrome.action.setBadgeBackgroundColor({ tabId, color: { bad: '#d92d20', caution: '#dc6803', ok: '#079455' }[out.level] });
  } catch (e) {
    await set({ status: 'error', error: explain(e) });
  } finally {
    inflight.delete(host);
  }
}

function explain(e) {
  if (e instanceof Anthropic.AuthenticationError) return 'Your API key was rejected. Check it and save it again.';
  if (e instanceof Anthropic.RateLimitError) return 'Rate limited by Anthropic. Wait a minute and retry.';
  if (e instanceof Anthropic.APIError) return `Anthropic API error ${e.status ?? ''}: ${e.message}`;
  return e.message || String(e);
}
