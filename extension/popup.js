// The popup only renders what background.js writes to storage. All model output goes through textContent.
const h = (tag, props = {}, ...kids) => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids.filter(k => k != null && k !== false));
  return e;
};

const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
const host = /^https?:/.test(tab?.url ?? '') ? new URL(tab.url).hostname : null;
const key = 'r:' + host;
let editingKey = false;

const HEAD = { bad: ['⛔', 'Red flag'], caution: ['⚠️', 'Read with care'], ok: ['✅', 'No major red flags found'] };
const ICON = { bad: '⛔', meh: '⚠️', good: '✅' };

const run = force => chrome.runtime.sendMessage({ analyze: { tabId: tab.id, host }, force });

async function render() {
  document.getElementById('host').textContent = host ?? '';
  const store = await chrome.storage.local.get(['apiKey', key]);
  document.getElementById('app').replaceChildren(...view(store.apiKey, store[key]).filter(Boolean));
}

function view(apiKey, r) {
  if (!host) return [h('p', { className: 'muted', textContent: 'Open a website, then click me.' })];
  if (!apiKey || editingKey) return keyForm(apiKey);
  if (!r) { run(); return [h('p', {}, h('span', { className: 'spin' }), 'Starting…')]; }
  if (r.status === 'working' && Date.now() - r.at > 120_000) r = { status: 'error', error: 'That took too long.' };
  if (r.status === 'working') return [h('p', {}, h('span', { className: 'spin' }), r.step)];
  if (r.status === 'error') return [
    h('p', { className: 'error', textContent: r.error }),
    ...(r.links ?? []).map(url => h('button', { className: 'link', textContent: '→ ' + url, onclick: () => { chrome.tabs.update(tab.id, { url }); window.close(); } })),
    h('button', { textContent: 'Try again', onclick: () => run(true) }),
  ];
  return done(r);
}

function keyForm(current) {
  const input = h('input', { type: 'password', placeholder: 'sk-ant-…', autocomplete: 'off' });
  return [
    h('p', {}, 'Paste your Anthropic API key. It stays on this device and is only ever sent to api.anthropic.com.'),
    input,
    h('button', {
      textContent: 'Save key',
      onclick: async () => {
        const v = input.value.trim();
        if (!v) return;
        editingKey = false;
        await chrome.storage.local.set({ apiKey: v });
        run();
      },
    }),
    current ? h('button', { className: 'link', style: 'display:inline;width:auto', textContent: 'Cancel', onclick: () => { editingKey = false; render(); } }) : null,
    h('p', { className: 'muted' }, 'Get a key at ', h('a', { href: 'https://console.anthropic.com/settings/keys', target: '_blank', textContent: 'console.anthropic.com' }), '. One check usually costs a few cents.'),
  ];
}

const flag = f => h('li', {}, h('details', {},
  h('summary', { className: f.level, textContent: `${ICON[f.level]} ${f.text}` }),
  h('blockquote', { textContent: `“${f.quote}”` })));

function done(r) {
  const [icon, word] = HEAD[r.level];
  const top = r.flags.filter(f => f.level !== 'good').slice(0, 3);
  const rest = r.flags.filter(f => !top.includes(f));
  const link = (text, onclick) => h('a', { href: '#', textContent: text, onclick: e => { e.preventDefault(); onclick(); } });
  return [
    h('div', { className: 'head ' + r.level },
      h('div', { className: 'word', textContent: `${icon} ${word}` }),
      h('div', { className: 'headline', textContent: r.headline })),
    top.length ? h('ul', {}, ...top.map(flag)) : null,
    r.action ? h('p', { className: 'action', textContent: '👉 ' + r.action }) : null,
    rest.length ? h('details', { className: 'more' }, h('summary', { textContent: `+${rest.length} more` }), h('ul', {}, ...rest.map(flag))) : null,
    h('footer', {},
      h('div', {}, 'Read: ', ...r.docs.flatMap((u, i) => {
        const p = new URL(u);
        return [i ? ' · ' : '', h('a', { href: u, target: '_blank', textContent: p.pathname.length > 1 ? p.pathname : p.hostname })];
      })),
      r.dropped ? h('div', { textContent: `${r.dropped} point${r.dropped > 1 ? 's' : ''} hidden: quote not found in the policy text.` }) : null,
      r.truncated ? h('div', { textContent: 'Very long policy: only the first part was read.' }) : null,
      h('div', {}, `Checked ${new Date(r.at).toLocaleDateString()}${r.cost ? ` · ≈$${r.cost.toFixed(2)}` : ''} · `,
        link('Re-check', () => run(true)), ' · ', link('API key', () => { editingKey = true; render(); })),
      h('div', { className: 'muted', textContent: 'Not legal advice. AI can miss things. Click any point to see the exact quote.' })),
  ];
}

chrome.storage.onChanged.addListener(changes => { if (changes[key] || changes.apiKey) render(); });
render();
