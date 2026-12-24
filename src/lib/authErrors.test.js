import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseAuthRedirectError,
  stripAuthErrorFromUrl,
  mapSupabaseAuthError,
} from './authErrors.js';

test('parseAuthRedirectError: maps otp_expired from hash and ignores error_description', () => {
  const res = parseAuthRedirectError({
    hash: '#error=access_denied&error_code=otp_expired&error_description=Phishing+<script>alert(1)</script>',
    search: '',
  });
  assert.equal(res.kind, 'expired_link');
  assert.equal(res.code, 'otp_expired');
  assert.equal(res.title, 'That sign-in link already expired');
  assert.equal(res.suggestPasswordFallback, true);
  assert.equal(JSON.stringify(res).includes('Phishing'), false);
  assert.equal(JSON.stringify(res).includes('script'), false);
});

test('parseAuthRedirectError: supports search fallback and prioritizes hash', () => {
  const fromSearch = parseAuthRedirectError({
    hash: '',
    search: '?error=access_denied&error_code=otp_expired',
  });
  assert.equal(fromSearch.kind, 'expired_link');
  assert.equal(fromSearch.code, 'otp_expired');

  const hashWins = parseAuthRedirectError({
    hash: '#error_code=otp_disabled',
    search: '?error_code=otp_expired',
  });
  assert.equal(hashWins.code, 'otp_disabled');
  assert.match(hashWins.message, /currently unavailable/i);
});

test('parseAuthRedirectError: returns null when access_token is present', () => {
  const res = parseAuthRedirectError({
    hash: '#access_token=tok123&type=magiclink&error=access_denied&error_code=otp_expired',
    search: '',
  });
  assert.equal(res, null);
});

test('parseAuthRedirectError: neutralizes unknown codes, prototype keys, and long strings', () => {
  for (const bad of ['__proto__', 'constructor', 'toString', 'x'.repeat(200), 'custom_injected_msg']) {
    const res = parseAuthRedirectError({
      hash: `#error_code=${bad}&error_description=EVIL_TEXT`,
      search: '',
    });
    assert.equal(res.kind, 'access_denied');
    assert.equal(res.code, 'unknown');
    assert.equal(JSON.stringify(res).includes('EVIL_TEXT'), false);
    assert.equal(JSON.stringify(res).includes('custom_injected_msg'), false);
  }
  assert.equal(parseAuthRedirectError({ pathname: '/', search: '?follow=@alice', hash: '' }), null);
});

test('stripAuthErrorFromUrl: preserves ?follow and unrelated params, leaves #access_token untouched', () => {
  const a = stripAuthErrorFromUrl({
    pathname: '/',
    search: '?follow=@alice&utm=1&error=access_denied',
    hash: '#error=access_denied&error_code=otp_expired&error_description=bad',
  });
  assert.equal(a.changed, true);
  assert.equal(a.cleanUrl, '/?follow=%40alice&utm=1');

  const b = stripAuthErrorFromUrl({
    pathname: '/',
    search: '?error=old',
    hash: '#access_token=abc&type=recovery',
  });
  assert.equal(b.changed, true);
  assert.equal(b.cleanUrl, '/#access_token=abc&type=recovery');

  const c = stripAuthErrorFromUrl({
    pathname: '/',
    search: '',
    hash: '#states',
  });
  assert.equal(c.changed, false);
  assert.equal(c.cleanUrl, '/#states');

  const d = stripAuthErrorFromUrl({
    pathname: '//evil.example/path',
    search: '?error_code=otp_expired',
    hash: '',
  });
  assert.equal(d.cleanUrl.startsWith('//'), false);
  assert.equal(d.cleanUrl, '/evil.example/path');
});

test('mapSupabaseAuthError: rate limit, cooldown clamping, auth contexts, network, and zero raw leak', () => {
  const rl = mapSupabaseAuthError({ code: 'over_email_send_rate_limit', status: 429 }, 'magic');
  assert.equal(rl.kind, 'rate_limit');
  assert.equal(rl.suggestPasswordFallback, true);

  const rlSignin = mapSupabaseAuthError({ status: 429, message: 'Email rate limit exceeded' }, 'signin');
  assert.equal(rlSignin.kind, 'rate_limit');
  assert.equal(rlSignin.suggestPasswordFallback, false);

  const nonEmail429 = mapSupabaseAuthError({ status: 429, code: 'over_request_rate_limit' }, 'signin');
  assert.equal(nonEmail429.kind, 'cooldown');
  assert.equal(nonEmail429.retryAfterSeconds, null);
  assert.match(nonEmail429.message, /too many attempts/i);
  assert.equal(/spam/i.test(nonEmail429.message), false);

  const cd = mapSupabaseAuthError(
    { message: 'For security purposes, you can only request this after 42 seconds.' },
    'magic'
  );
  assert.equal(cd.kind, 'cooldown');
  assert.equal(cd.retryAfterSeconds, 42);
  assert.match(cd.message, /42s/);

  const cdClamped = mapSupabaseAuthError(
    { message: 'You can only request this after 99999 seconds.' },
    'magic'
  );
  assert.equal(cdClamped.retryAfterSeconds, 300);

  const invalid = mapSupabaseAuthError({ message: 'Invalid login credentials' }, 'signin');
  assert.equal(invalid.code, 'invalid_credentials');

  const net = mapSupabaseAuthError(new TypeError('Failed to fetch'), 'magic');
  assert.equal(net.kind, 'network');

  const safariNet = mapSupabaseAuthError({ message: 'Load failed' }, 'signin');
  assert.equal(safariNet.kind, 'network');

  const smtpLeak = mapSupabaseAuthError(
    { message: '535 5.7.8 smtp.postmarkapp.com authentication failed api_key=secret123' },
    'magic'
  );
  assert.equal(smtpLeak.kind, 'auth');
  assert.equal(smtpLeak.message.includes('postmarkapp'), false);
  assert.equal(smtpLeak.message.includes('secret123'), false);
  assert.equal(smtpLeak.suggestPasswordFallback, true);
});
