// Pure authentication error parsing, URL sanitization, and Supabase error mapping.
// Zero React or DOM dependencies so this module can be unit-tested directly in Node.

const MAX_RAW_CODE_LENGTH = 64;
const AUTH_ERROR_PARAMS = Object.freeze(['error', 'error_code', 'error_description']);

const REDIRECT_ERROR_CATALOG = Object.freeze({
  otp_expired: Object.freeze({
    kind: 'expired_link',
    code: 'otp_expired',
    title: 'That sign-in link already expired',
    message:
      'Magic links work once and expire quickly—some email apps also preview links automatically. Request a fresh link or sign in with your password.',
    suggestPasswordFallback: true,
  }),
  otp_disabled: Object.freeze({
    kind: 'access_denied',
    code: 'otp_disabled',
    title: 'Couldn’t complete that sign-in link',
    message: 'Magic link sign-in is currently unavailable. Please sign in with your password.',
    suggestPasswordFallback: true,
  }),
  access_denied: Object.freeze({
    kind: 'access_denied',
    code: 'access_denied',
    title: 'Couldn’t complete that sign-in link',
    message:
      'That link wasn’t valid or was already used. Request a fresh magic link or sign in with your password instead.',
    suggestPasswordFallback: true,
  }),
  flow_state_expired: Object.freeze({
    kind: 'access_denied',
    code: 'flow_state_expired',
    title: 'Couldn’t complete that sign-in link',
    message:
      'That link wasn’t valid or was already used. Request a fresh magic link or sign in with your password instead.',
    suggestPasswordFallback: true,
  }),
  flow_state_not_found: Object.freeze({
    kind: 'access_denied',
    code: 'flow_state_not_found',
    title: 'Couldn’t complete that sign-in link',
    message:
      'That link wasn’t valid or was already used. Request a fresh magic link or sign in with your password instead.',
    suggestPasswordFallback: true,
  }),
  bad_code_verifier: Object.freeze({
    kind: 'access_denied',
    code: 'bad_code_verifier',
    title: 'Couldn’t complete that sign-in link',
    message:
      'That link wasn’t valid or was already used. Request a fresh magic link or sign in with your password instead.',
    suggestPasswordFallback: true,
  }),
});

const DEFAULT_REDIRECT_ERROR = Object.freeze({
  kind: 'access_denied',
  code: 'unknown',
  title: 'Couldn’t complete that sign-in link',
  message:
    'That link wasn’t valid or was already used. Request a fresh magic link or sign in with your password instead.',
  suggestPasswordFallback: true,
});

const FALLBACK_AUTH_MESSAGES = Object.freeze({
  magic: 'Could not send your magic link right now. Please try again or sign in with your password.',
  reset: 'Could not send the password reset email right now. Please try again in a moment.',
  resend: 'Could not resend the confirmation email right now. Please try again in a moment.',
  signup: 'Could not create your account right now. Please check your details and try again.',
  signin: 'Could not sign in right now. Please check your email and password and try again.',
  recovery: 'Could not update your password right now. Please try again or request a fresh reset link.',
  profile_password: 'Could not save your password right now. Please try again.',
});

function sanitizeRawCode(value) {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, MAX_RAW_CODE_LENGTH).toLowerCase();
}

function toSafeRelativePathname(pathname) {
  if (typeof pathname !== 'string' || !pathname) return '/';
  if (pathname.startsWith('/') && !pathname.startsWith('//')) return pathname;
  return `/${pathname.replace(/^\/+/, '')}`;
}

function stripLeadingPrefix(value, prefix) {
  if (typeof value !== 'string' || !value) return '';
  return value.startsWith(prefix) ? value.slice(prefix.length) : value;
}

/**
 * Inspects a Location-like object (`{ hash, search }`) for Supabase Auth redirect errors.
 * Hash is primary; search query is fallback.
 * SECURITY: Never reads, returns, or reflects `error_description` or arbitrary URL text.
 */
export function parseAuthRedirectError(locationLike = {}) {
  if (!locationLike || typeof locationLike !== 'object') return null;

  const hashBody = stripLeadingPrefix(locationLike.hash, '#');
  const searchBody = stripLeadingPrefix(locationLike.search, '?');

  const hashParams = new URLSearchParams(hashBody);
  // Never interfere with a valid implicit OAuth / Magic Link / recovery token callback
  if (hashParams.has('access_token')) return null;

  const searchParams = new URLSearchParams(searchBody);

  const hashErrorCode = sanitizeRawCode(hashParams.get('error_code'));
  const hashError = sanitizeRawCode(hashParams.get('error'));
  const hasHashError = Boolean(hashErrorCode || hashError);

  const searchErrorCode = sanitizeRawCode(searchParams.get('error_code'));
  const searchError = sanitizeRawCode(searchParams.get('error'));
  const hasSearchError = Boolean(searchErrorCode || searchError);

  if (!hasHashError && !hasSearchError) return null;

  const candidates = hasHashError
    ? [hashErrorCode, hashError]
    : [searchErrorCode, searchError];

  for (const candidate of candidates) {
    if (candidate && Object.prototype.hasOwnProperty.call(REDIRECT_ERROR_CATALOG, candidate)) {
      return REDIRECT_ERROR_CATALOG[candidate];
    }
  }

  return DEFAULT_REDIRECT_ERROR;
}

/**
 * Removes ONLY `error`, `error_code`, and `error_description` from search and hash
 * while preserving unrelated params (e.g. `?follow=@handle`) and leaving `#access_token=...`
 * hashes untouched. Always returns a safe relative URL path.
 */
export function stripAuthErrorFromUrl(locationLike = {}) {
  const safePathname = toSafeRelativePathname(locationLike?.pathname);
  const rawSearch = typeof locationLike?.search === 'string' ? locationLike.search : '';
  const rawHash = typeof locationLike?.hash === 'string' ? locationLike.hash : '';

  let changed = false;

  // Clean search params only if at least one auth error param is present
  let nextSearch = rawSearch;
  if (rawSearch) {
    const searchParams = new URLSearchParams(stripLeadingPrefix(rawSearch, '?'));
    let searchMutated = false;
    for (const key of AUTH_ERROR_PARAMS) {
      if (searchParams.has(key)) {
        searchParams.delete(key);
        searchMutated = true;
      }
    }
    if (searchMutated) {
      const serialized = searchParams.toString();
      nextSearch = serialized ? `?${serialized}` : '';
      changed = true;
    }
  }

  // Clean hash params only if no access_token is present and an auth error param exists
  let nextHash = rawHash;
  if (rawHash) {
    const hashParams = new URLSearchParams(stripLeadingPrefix(rawHash, '#'));
    if (!hashParams.has('access_token')) {
      let hashMutated = false;
      for (const key of AUTH_ERROR_PARAMS) {
        if (hashParams.has(key)) {
          hashParams.delete(key);
          hashMutated = true;
        }
      }
      if (hashMutated) {
        const serialized = hashParams.toString();
        nextHash = serialized ? `#${serialized}` : '';
        changed = true;
      }
    }
  }

  return {
    changed,
    cleanUrl: `${safePathname}${nextSearch}${nextHash}`,
  };
}

/**
 * Maps Supabase Auth / network errors to clean user-facing state without leaking
 * raw upstream SMTP, GoTrue, or provider error internals.
 */
export function mapSupabaseAuthError(error, context = 'magic') {
  const safeContext = Object.prototype.hasOwnProperty.call(FALLBACK_AUTH_MESSAGES, context)
    ? context
    : 'magic';

  const code = typeof error?.code === 'string' ? error.code.trim().toLowerCase() : '';
  const status = typeof error?.status === 'number' ? error.status : Number(error?.status) || 0;
  const msg =
    typeof error === 'string'
      ? error
      : typeof error?.message === 'string'
        ? error.message
        : '';

  // 1. Project-wide or hourly email send rate limit
  if (
    code === 'over_email_send_rate_limit' ||
    (status === 429 && /email rate limit/i.test(msg)) ||
    /email rate limit exceeded/i.test(msg)
  ) {
    return {
      kind: 'rate_limit',
      code: 'over_email_send_rate_limit',
      message:
        'Too many sign-in emails were sent recently. Wait a few minutes and try again—or sign in right now with your password.',
      retryAfterSeconds: null,
      suggestPasswordFallback: safeContext !== 'signin',
    };
  }

  // 2. Per-user email cooldown or general 429 throttle
  const cooldownMatch = /only request this after\s+(\d+)\s+seconds?/i.exec(msg);
  if (cooldownMatch || code === 'over_request_rate_limit' || status === 429) {
    let seconds = null;
    if (cooldownMatch) {
      const parsed = Number.parseInt(cooldownMatch[1], 10);
      if (Number.isFinite(parsed)) {
        seconds = Math.min(300, Math.max(1, parsed));
      }
    }
    const isNonEmailFlow =
      safeContext === 'signin' || safeContext === 'recovery' || safeContext === 'profile_password';
    if (isNonEmailFlow) {
      return {
        kind: 'cooldown',
        code: 'over_request_rate_limit',
        message: seconds
          ? `Too many attempts right now. Please wait ${seconds}s and try again.`
          : 'Too many attempts right now. Please wait a moment and try again.',
        retryAfterSeconds: null,
        suggestPasswordFallback: false,
      };
    }
    return {
      kind: 'cooldown',
      code: 'over_request_rate_limit',
      message: seconds
        ? `Please wait ${seconds}s before requesting another email. Check Spam or Promotions—your link may already be there.`
        : 'Please wait a moment before requesting another email. Check Spam or Promotions—your link may already be there.',
      retryAfterSeconds: seconds || 60,
      suggestPasswordFallback: false,
    };
  }

  // 3. Sign-in specific errors
  if (
    safeContext === 'signin' &&
    (code === 'invalid_credentials' || /invalid login credentials/i.test(msg))
  ) {
    return {
      kind: 'auth',
      code: 'invalid_credentials',
      message:
        'Invalid email or password. If you signed up with a Magic Link, sign in via Magic Link or use Forgot Password to set a password.',
      retryAfterSeconds: null,
      suggestPasswordFallback: false,
    };
  }

  if (
    safeContext === 'signin' &&
    (code === 'email_not_confirmed' || /email not confirmed/i.test(msg))
  ) {
    return {
      kind: 'auth',
      code: 'email_not_confirmed',
      message:
        'Please confirm your email first using the link in your inbox, or sign in with a Magic Link.',
      retryAfterSeconds: null,
      suggestPasswordFallback: false,
    };
  }

  // 4. Sign-up specific errors
  if (
    safeContext === 'signup' &&
    (code === 'user_already_exists' || /user already registered|already exists/i.test(msg))
  ) {
    return {
      kind: 'auth',
      code: 'user_exists',
      message:
        'An account with this email already exists. Try signing in with Password, using Forgot Password, or signing in with a Magic Link.',
      retryAfterSeconds: null,
      suggestPasswordFallback: true,
    };
  }

  // 5. Password update constraints (static copy only)
  if (
    (safeContext === 'recovery' || safeContext === 'profile_password') &&
    (code === 'same_password' || /different from the old password/i.test(msg))
  ) {
    return {
      kind: 'auth',
      code: 'same_password',
      message: 'Your new password must be different from your current password.',
      retryAfterSeconds: null,
      suggestPasswordFallback: false,
    };
  }

  if (
    (safeContext === 'signup' || safeContext === 'recovery' || safeContext === 'profile_password') &&
    code === 'weak_password'
  ) {
    return {
      kind: 'auth',
      code: 'weak_password',
      message: 'Please choose a stronger password with at least 8 characters.',
      retryAfterSeconds: null,
      suggestPasswordFallback: false,
    };
  }

  // 6. Offline / network reachability failures (including iOS Safari "Load failed")
  if (
    error instanceof TypeError ||
    error?.name === 'AuthRetryableFetchError' ||
    /failed to fetch|networkerror|load failed|fetch failed/i.test(msg)
  ) {
    return {
      kind: 'network',
      code: 'network_error',
      message: 'We couldn’t reach Roam50 right now. Check your connection and try again.',
      retryAfterSeconds: null,
      suggestPasswordFallback: false,
    };
  }

  // 7. Safe static fallback (never echoes raw provider/SMTP text)
  return {
    kind: 'auth',
    code: 'auth_error',
    message: FALLBACK_AUTH_MESSAGES[safeContext],
    retryAfterSeconds: null,
    suggestPasswordFallback: safeContext === 'magic' || safeContext === 'reset',
  };
}
