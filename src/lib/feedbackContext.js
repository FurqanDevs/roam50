export const FEEDBACK_CATEGORIES = Object.freeze(['bug', 'idea', 'data']);

export const FEEDBACK_MIN_MESSAGE_LENGTH = 10;
export const FEEDBACK_MAX_MESSAGE_LENGTH = 1500;
export const FEEDBACK_MAX_EMAIL_LENGTH = 254;
export const FEEDBACK_EMAIL_REGEX =
  /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/;

export function countCodePoints(str) {
  if (typeof str !== 'string' || !str) return 0;
  let count = 0;
  for (const _ of str) count++;
  return count;
}

export function sliceCodePoints(str, maxCodePoints) {
  if (typeof str !== 'string' || !str) return '';
  if (countCodePoints(str) <= maxCodePoints) return str;
  return Array.from(str).slice(0, maxCodePoints).join('');
}

export const INITIAL_FEEDBACK_DRAFT = Object.freeze({
  category: 'bug',
  message: '',
  appArea: 'states',
  areaManuallyChosen: false,
  allowContact: false,
  demoReplyEmail: '',
});

export const FEEDBACK_APP_AREAS = Object.freeze([
  'states',
  'parks',
  'cities',
  'leaderboard',
  'optimizer',
  'profile',
  'other',
]);

const VALID_SYNC_STATUSES = new Set([
  'idle',
  'syncing',
  'synced',
  'offline',
  'error',
  'demo',
]);

const VALID_APP_AREA_SET = new Set(FEEDBACK_APP_AREAS);

export function detectViewportCategory(width) {
  const resolvedWidth =
    typeof width === 'number' && Number.isFinite(width)
      ? width
      : typeof window !== 'undefined' && typeof window.innerWidth === 'number'
        ? window.innerWidth
        : 1024;

  if (resolvedWidth < 640) return 'mobile';
  if (resolvedWidth < 1024) return 'tablet';
  return 'desktop';
}

// Strict allowlist classifier — NEVER stores or returns raw navigator.userAgent
export function detectBrowserFamily(userAgent) {
  const ua =
    typeof userAgent === 'string'
      ? userAgent
      : typeof navigator !== 'undefined' && typeof navigator.userAgent === 'string'
        ? navigator.userAgent
        : '';

  if (!ua) return 'Other';

  // Check Edge first (includes Chrome and Safari tokens)
  if (/\b(?:Edg|EdgiOS|EdgA|Edge)\//i.test(ua)) return 'Edge';

  // Check Firefox before Safari (FxiOS includes Safari token)
  if (/\b(?:Firefox|FxiOS)\//i.test(ua)) return 'Firefox';

  // Exclude Chromium wrappers that should map to Other
  if (/\b(?:OPR|Opera|SamsungBrowser)\//i.test(ua)) return 'Other';

  // Chrome (desktop, Android, iOS)
  if (/\b(?:Chrome|CriOS|Chromium)\//i.test(ua)) return 'Chrome';

  // Safari (desktop macOS & iOS WebKit)
  if (/\bSafari\//i.test(ua)) return 'Safari';

  return 'Other';
}

export function detectStandalonePwa() {
  if (typeof window === 'undefined') return false;
  try {
    const displayModeStandalone = Boolean(
      typeof window.matchMedia === 'function' &&
        window.matchMedia('(display-mode: standalone)').matches
    );
    const iosStandalone = window.navigator?.standalone === true;
    return displayModeStandalone || iosStandalone;
  } catch {
    return false;
  }
}

function resolveAppVersion() {
  const fromEnv =
    typeof import.meta !== 'undefined' && import.meta.env?.VITE_APP_VERSION
      ? String(import.meta.env.VITE_APP_VERSION)
      : '';
  const fromDefine = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '';
  const raw = (fromEnv || fromDefine || '1.0.0')
    .trim()
    .replace(/[^0-9A-Za-z._+-]/g, '')
    .slice(0, 40);
  return raw || '1.0.0';
}

/**
 * Returns ONLY the 8 whitelisted, non-invasive context fields.
 * Never reads URL query/hash, raw UA, localStorage travel notes, or visited data.
 */
export function getFeedbackContext({ currentTab, authMode, syncStatus } = {}) {
  const normalizedAuthMode = authMode === 'cloud' ? 'cloud' : 'demo';
  const normalizedTab = VALID_APP_AREA_SET.has(currentTab) ? currentTab : 'other';
  const normalizedSyncStatus = VALID_SYNC_STATUSES.has(syncStatus)
    ? syncStatus
    : normalizedAuthMode === 'cloud'
      ? 'idle'
      : 'demo';
  const isOnline =
    typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean'
      ? navigator.onLine
      : true;

  return {
    current_tab: normalizedTab,
    app_version: resolveAppVersion(),
    viewport_category: detectViewportCategory(),
    browser_family: detectBrowserFamily(),
    is_standalone_pwa: detectStandalonePwa(),
    auth_mode: normalizedAuthMode,
    sync_status: normalizedSyncStatus,
    is_online: isOnline,
  };
}
