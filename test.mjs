// node test.mjs — checks the logic that decides what gets sent and what gets shown.
import assert from 'node:assert/strict';
import { looksLikePolicy, pickLinks, isVerified, finalize, buildPrompt, MAX_CHARS } from './extension/lib.js';

assert.ok(looksLikePolicy('https://x.com/en/privacy', 'X'));
assert.ok(looksLikePolicy('https://shop.com/p/123', 'Terms of Service | Shop'));
assert.ok(!looksLikePolicy('https://mail.google.com/mail/u/0/#inbox', 'Inbox (3)'));

const links = [
  { href: 'https://shop.com/cart', text: 'Cart' },
  { href: 'https://shop.com/legal/terms?ref=footer', text: 'Terms' },
  { href: 'https://shop.com/legal/terms#top', text: 'Terms of use' },
  { href: 'https://policies.other.com/privacy', text: 'Privacy' },
  { href: 'https://shop.com/p/9', text: 'Privacy Notice' },
  { href: 'javascript:void(0)', text: 'Cookie settings' },
  { href: 'https://shop.com/x', text: 'Data', rel: 'privacy-policy' },
];
assert.deepEqual(pickLinks(links, 'https://www.shop.com/'), [
  'https://shop.com/x', 'https://shop.com/p/9', 'https://shop.com/legal/terms',
]);

const src = 'We may share   your “personal information” with advertising partners. You agree to binding arbitration.';
assert.ok(isVerified('share your "personal information" with advertising partners', src));
assert.ok(isVerified('We may share … binding arbitration', src));
assert.ok(!isVerified('We sell your data to brokers', src));
assert.ok(!isVerified('', src));

const out = finalize({
  headline: { level: 'ok', text: 'Mostly standard' },
  action: '',
  flags: [
    { level: 'good', text: 'Easy deletion', quote: 'binding arbitration' },
    { level: 'bad', text: 'Shares with advertisers', quote: 'with advertising partners' },
    { level: 'bad', text: 'Made up', quote: 'sells your soul' },
  ],
}, src, false);
assert.equal(out.flags[0].level, 'bad');  // worst first
assert.equal(out.dropped, 1);             // unquotable claim hidden
assert.equal(out.level, 'caution');       // never "ok" next to a verified red flag

assert.equal(finalize({ headline: { level: 'ok', text: '' }, action: '', flags: [] }, src, true).level, 'caution');

const big = buildPrompt([{ url: 'https://a.com/privacy', text: 'a'.repeat(MAX_CHARS + 10) }, { url: 'https://a.com/terms', text: 'b' }]);
assert.ok(big.truncated && big.prompt.length < MAX_CHARS + 200 && big.prompt.includes('<document source="https://a.com/terms">'));

console.log('ok');
