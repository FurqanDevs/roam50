import { createClient } from '@supabase/supabase-js';
import {
  normalizeHandle,
  normalizeAirport,
  sanitizeStateCodes,
  sanitizeParkIds,
  sanitizeCityIds,
  sanitizeExplorerProfile,
} from '../data/communityData';
import {
  FEEDBACK_CATEGORIES,
  FEEDBACK_APP_AREAS,
  FEEDBACK_MIN_MESSAGE_LENGTH,
  FEEDBACK_MAX_MESSAGE_LENGTH,
  FEEDBACK_MAX_EMAIL_LENGTH,
  FEEDBACK_EMAIL_REGEX,
  countCodePoints,
  getFeedbackContext,
} from './feedbackContext';

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL || '').trim();
const supabasePublishableKey = (
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  import.meta.env.VITE_SUPABASE_ANON_KEY ||
  ''
).trim();

export const isSupabaseConfigured = Boolean(supabaseUrl && supabasePublishableKey);

export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl, supabasePublishableKey, {
      auth: {
        // Implicit flow works directly with Supabase's default Magic Link email template
        // and works even when opened in a different browser/tab on mobile.
        flowType: 'implicit',
        detectSessionInUrl: true,
        persistSession: true,
        autoRefreshToken: true,
      },
    })
  : null;

const AVATAR_PALETTE = ['#1B4332', '#2D6A4F', '#C85A32', '#40916C', '#6B4226', '#264653', '#52796F'];

function pickAvatarColor(seed = '') {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return AVATAR_PALETTE[hash % AVATAR_PALETTE.length];
}

function randomHandleSuffix() {
  return Math.random().toString(36).slice(2, 6);
}

function appendHandleSuffix(handle, suffix) {
  const base = handle.replace(/^@+/, '').slice(0, Math.max(1, 23 - suffix.length - 1));
  return `@${base}_${suffix}`;
}

export function mapExplorerRow(row) {
  if (!row || typeof row !== 'object' || !row.id) return null;
  const sanitized = sanitizeExplorerProfile({
    id: row.id,
    name: row.display_name,
    handle: row.handle,
    homeAirport: row.home_airport || '',
    avatarColor: row.avatar_color || '#1B4332',
    isPublic: row.is_public !== false,
    visitedStates: row.visited_states || [],
    visitedParks: row.visited_parks || [],
    visitedCities: row.visited_cities || [],
  });
  if (!sanitized) return null;
  return {
    ...sanitized,
    isLocalAccount: false,
    isImportedFriend: false,
    isCloudAccount: true,
    updatedAt: row.updated_at || null,
  };
}

function extractVisitedArrays(accountData) {
  const visitedStates = [];
  if (accountData?.states && typeof accountData.states === 'object') {
    for (const [code, entry] of Object.entries(accountData.states)) {
      if (entry?.status === 'visited') visitedStates.push(code);
    }
  }
  const visitedParks = [];
  if (accountData?.parks && typeof accountData.parks === 'object') {
    for (const [id, entry] of Object.entries(accountData.parks)) {
      if (entry?.visited) visitedParks.push(id);
    }
  }
  const visitedCities = [];
  if (accountData?.cities && typeof accountData.cities === 'object') {
    for (const [id, entry] of Object.entries(accountData.cities)) {
      if (entry?.visited) visitedCities.push(id);
    }
  }
  return {
    visitedStates: sanitizeStateCodes(visitedStates),
    visitedParks: sanitizeParkIds(visitedParks),
    visitedCities: sanitizeCityIds(visitedCities),
  };
}

function hasAnyProgress(accountData) {
  if (!accountData) return false;
  const { visitedStates, visitedParks, visitedCities } = extractVisitedArrays(accountData);
  const hasStatesMeta = accountData.states && Object.keys(accountData.states).length > 0;
  const hasBriefs = Array.isArray(accountData.savedBriefs) && accountData.savedBriefs.length > 0;
  const hasFriends = Array.isArray(accountData.importedFriends) && accountData.importedFriends.length > 0;
  return (
    visitedStates.length > 0 ||
    visitedParks.length > 0 ||
    visitedCities.length > 0 ||
    hasStatesMeta ||
    hasBriefs ||
    hasFriends
  );
}

function buildAccountDataFromRows(explorerRow, privateRow, followRows, sanitizeAccountData) {
  const states = { ...(privateRow?.states_meta && typeof privateRow.states_meta === 'object' ? privateRow.states_meta : {}) };
  const visitedStates = sanitizeStateCodes(explorerRow.visited_states || []);
  for (let i = 0; i < visitedStates.length; i++) {
    const code = visitedStates[i];
    states[code] = { ...(states[code] || {}), status: 'visited' };
  }

  const parks = { ...(privateRow?.parks_meta && typeof privateRow.parks_meta === 'object' ? privateRow.parks_meta : {}) };
  const visitedParks = sanitizeParkIds(explorerRow.visited_parks || []);
  for (let i = 0; i < visitedParks.length; i++) {
    const id = visitedParks[i];
    parks[id] = { ...(parks[id] || {}), visited: true };
  }

  const cities = { ...(privateRow?.cities_meta && typeof privateRow.cities_meta === 'object' ? privateRow.cities_meta : {}) };
  const visitedCities = sanitizeCityIds(explorerRow.visited_cities || []);
  for (let i = 0; i < visitedCities.length; i++) {
    const id = visitedCities[i];
    cities[id] = { ...(cities[id] || {}), visited: true };
  }

  const importedFriends = Array.isArray(privateRow?.imported_friends) ? privateRow.imported_friends : [];
  const cloudFollowingIds = Array.isArray(followRows) ? followRows.map((r) => r.following_id).filter(Boolean) : [];
  const importedFriendIds = importedFriends
    .map((f) => f?.id)
    .filter((id) => typeof id === 'string' && id.startsWith('friend_'));

  return sanitizeAccountData({
    states,
    parks,
    cities,
    savedBriefs: Array.isArray(privateRow?.saved_briefs) ? privateRow.saved_briefs : [],
    importedFriends,
    followingIds: [...new Set([...cloudFollowingIds, ...importedFriendIds])],
    profile: {
      name: explorerRow.display_name || '',
      handle: explorerRow.handle || '',
      homeAirport: explorerRow.home_airport || '',
      isPublic: explorerRow.is_public !== false,
    },
  });
}

export async function loadOrCreateCloudAccount({
  userId,
  email,
  defaultName,
  defaultHandle,
  localFallbackData,
  sanitizeAccountData,
}) {
  if (!supabase || !userId) {
    throw new Error('Supabase client is not configured');
  }

  const [explorerRes, privateRes, followsRes] = await Promise.all([
    supabase
      .from('explorers')
      .select('id, display_name, handle, home_airport, avatar_color, is_public, visited_states, visited_parks, visited_cities, updated_at')
      .eq('id', userId)
      .maybeSingle(),
    supabase
      .from('explorer_private_data')
      .select('user_id, states_meta, parks_meta, cities_meta, saved_briefs, imported_friends')
      .eq('user_id', userId)
      .maybeSingle(),
    supabase
      .from('explorer_follows')
      .select('following_id')
      .eq('follower_id', userId),
  ]);

  if (explorerRes.error) throw explorerRes.error;
  if (privateRes.error) throw privateRes.error;
  if (followsRes.error) throw followsRes.error;

  if (explorerRes.data) {
    const accountData = buildAccountDataFromRows(
      explorerRes.data,
      privateRes.data,
      followsRes.data,
      sanitizeAccountData
    );
    return {
      data: accountData,
      confirmedHandle: explorerRes.data.handle,
      avatarColor: explorerRes.data.avatar_color || '#1B4332',
      migratedFromLocal: false,
      handleAdjusted: false,
    };
  }

  // First-time cloud sign-in: provision profile + auto-migrate any local progress
  const seed = localFallbackData || {};
  const displayName = (seed.profile?.name || '').trim().slice(0, 40) || defaultName;
  const baseHandle = normalizeHandle(seed.profile?.handle || defaultHandle, displayName);
  const homeAirport = normalizeAirport(seed.profile?.homeAirport || '', '');
  const isPublic = seed.profile?.isPublic !== false;
  const avatarColor = pickAvatarColor(userId || email || displayName);
  const { visitedStates, visitedParks, visitedCities } = extractVisitedArrays(seed);

  let createdExplorer = null;
  let candidateHandle = baseHandle;
  let handleAdjusted = false;

  for (let attempt = 0; attempt < 5; attempt++) {
    const { data: inserted, error: insertError } = await supabase
      .from('explorers')
      .insert({
        id: userId,
        display_name: displayName,
        handle: candidateHandle,
        home_airport: homeAirport,
        avatar_color: avatarColor,
        is_public: isPublic,
        visited_states: visitedStates,
        visited_parks: visitedParks,
        visited_cities: visitedCities,
      })
      .select('id, display_name, handle, home_airport, avatar_color, is_public, visited_states, visited_parks, visited_cities, updated_at')
      .single();

    if (!insertError && inserted) {
      createdExplorer = inserted;
      break;
    }

    if (insertError?.code === '23505') {
      // Could be concurrent tab creating same user id, or handle taken by another explorer
      const { data: existingOwn } = await supabase
        .from('explorers')
        .select('id, display_name, handle, home_airport, avatar_color, is_public, visited_states, visited_parks, visited_cities, updated_at')
        .eq('id', userId)
        .maybeSingle();
      if (existingOwn) {
        createdExplorer = existingOwn;
        break;
      }
      candidateHandle = appendHandleSuffix(baseHandle, randomHandleSuffix());
      handleAdjusted = true;
      continue;
    }

    throw insertError;
  }

  if (!createdExplorer) {
    throw new Error('Could not create your Roam50 cloud profile. Please try again.');
  }

  const privatePayload = {
    user_id: userId,
    states_meta: seed.states || {},
    parks_meta: seed.parks || {},
    cities_meta: seed.cities || {},
    saved_briefs: Array.isArray(seed.savedBriefs) ? seed.savedBriefs : [],
    imported_friends: Array.isArray(seed.importedFriends) ? seed.importedFriends : [],
  };

  const { error: privateInsertErr } = await supabase
    .from('explorer_private_data')
    .upsert(privatePayload, { onConflict: 'user_id' });

  if (privateInsertErr) throw privateInsertErr;

  const accountData = buildAccountDataFromRows(
    createdExplorer,
    privatePayload,
    [],
    sanitizeAccountData
  );

  return {
    data: accountData,
    confirmedHandle: createdExplorer.handle,
    avatarColor: createdExplorer.avatar_color || avatarColor,
    migratedFromLocal: hasAnyProgress(seed),
    handleAdjusted,
  };
}

export async function syncCloudAccount({
  userId,
  accountData,
  displayName,
  handle,
  fallbackHandle,
  homeAirport,
  avatarColor,
}) {
  if (!supabase || !userId) return { ok: false, code: 'NOT_CONFIGURED' };

  const { visitedStates, visitedParks, visitedCities } = extractVisitedArrays(accountData);
  const safeDisplayName = (displayName || 'Explorer').trim().slice(0, 40) || 'Explorer';
  const safeHandle = normalizeHandle(handle, safeDisplayName);
  const safeAirport = normalizeAirport(homeAirport, '');
  const isPublic = accountData.profile?.isPublic !== false;

  const privatePromise = supabase
    .from('explorer_private_data')
    .upsert(
      {
        user_id: userId,
        states_meta: accountData.states || {},
        parks_meta: accountData.parks || {},
        cities_meta: accountData.cities || {},
        saved_briefs: Array.isArray(accountData.savedBriefs) ? accountData.savedBriefs : [],
        imported_friends: Array.isArray(accountData.importedFriends) ? accountData.importedFriends : [],
      },
      { onConflict: 'user_id' }
    );

  const explorerPayload = {
    id: userId,
    display_name: safeDisplayName,
    handle: safeHandle,
    home_airport: safeAirport,
    avatar_color: avatarColor || '#1B4332',
    is_public: isPublic,
    visited_states: visitedStates,
    visited_parks: visitedParks,
    visited_cities: visitedCities,
  };

  const [explorerRes, privateRes] = await Promise.all([
    supabase.from('explorers').upsert(explorerPayload, { onConflict: 'id' }).select('handle').maybeSingle(),
    privatePromise,
  ]);

  if (privateRes.error) {
    return { ok: false, code: 'SYNC_ERROR', error: privateRes.error };
  }

  if (explorerRes.error) {
    if (explorerRes.error.code === '23505') {
      // Handle already taken: still save progress using last confirmed handle so visits are never lost
      if (fallbackHandle && fallbackHandle !== safeHandle) {
        await supabase
          .from('explorers')
          .upsert({ ...explorerPayload, handle: fallbackHandle }, { onConflict: 'id' });
      }
      return { ok: false, code: 'HANDLE_TAKEN', handle: safeHandle };
    }
    return { ok: false, code: 'SYNC_ERROR', error: explorerRes.error };
  }

  return { ok: true, confirmedHandle: explorerRes.data?.handle || safeHandle };
}

export async function fetchPublicExplorers() {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('explorers')
    .select('id, display_name, handle, home_airport, avatar_color, is_public, visited_states, visited_parks, visited_cities, updated_at')
    .eq('is_public', true)
    .order('updated_at', { ascending: false })
    .limit(500);

  if (error) throw error;
  return (data || []).map(mapExplorerRow).filter(Boolean);
}

export async function setCloudFollow(followerId, followingId, shouldFollow) {
  if (!supabase || !followerId || !followingId) return { ok: false };
  if (shouldFollow) {
    const { error } = await supabase
      .from('explorer_follows')
      .upsert(
        { follower_id: followerId, following_id: followingId },
        { onConflict: 'follower_id,following_id', ignoreDuplicates: true }
      );
    if (error) return { ok: false, error };
    return { ok: true };
  }
  const { error } = await supabase
    .from('explorer_follows')
    .delete()
    .eq('follower_id', followerId)
    .eq('following_id', followingId);
  if (error) return { ok: false, error };
  return { ok: true };
}

export function subscribeToExplorersRealtime(onUpsert, onRemove) {
  if (!supabase) return () => {};
  const channel = supabase
    .channel('roam50-explorers-live')
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'explorers' },
      (payload) => {
        if (payload.eventType === 'DELETE') {
          if (payload.old?.id) onRemove(payload.old.id);
          return;
        }
        const row = payload.new;
        if (!row?.id) return;
        if (row.is_public === false) {
          onRemove(row.id);
          return;
        }
        const mapped = mapExplorerRow(row);
        if (mapped) onUpsert(mapped);
      }
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}

const FEEDBACK_COOLDOWN_KEY = 'roam50_feedback_last_sent_at';
const FEEDBACK_COOLDOWN_MS = 20_000;
const FEEDBACK_TIMEOUT_MS = 12_000;
const VALID_FEEDBACK_CATEGORIES = new Set(FEEDBACK_CATEGORIES);
const VALID_FEEDBACK_APP_AREAS = new Set(FEEDBACK_APP_AREAS);
const VALID_VIEWPORT_CATEGORIES = new Set(['mobile', 'tablet', 'desktop']);
const VALID_BROWSER_FAMILIES = new Set(['Safari', 'Chrome', 'Firefox', 'Edge', 'Other']);

export async function submitUserFeedback({
  category,
  appArea,
  message,
  allowContact = false,
  replyEmail = '',
  honeypot = '',
  website = '',
  context = {},
} = {}) {
  // 1. Honeypot short-circuit (never hits network or cooldown storage)
  const trapValue = (typeof honeypot === 'string' && honeypot) || (typeof website === 'string' && website) || '';
  if (trapValue.trim().length > 0) {
    return { ok: true, silentlyIgnored: true };
  }

  // 2. Offline check
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {
      ok: false,
      code: 'OFFLINE',
      message: 'You appear to be offline. Your draft is safe here—reconnect and tap Try Again.',
    };
  }

  // 3. Supabase configuration check
  if (!isSupabaseConfigured || !supabase) {
    return {
      ok: false,
      code: 'NOT_CONFIGURED',
      message: 'Feedback submission is unavailable in this local build. Your draft is preserved.',
    };
  }

  // 4. Client-side validation matching DB CHECK constraints
  if (!VALID_FEEDBACK_CATEGORIES.has(category)) {
    return {
      ok: false,
      code: 'VALIDATION_ERROR',
      field: 'category',
      message: 'Please choose a feedback category.',
    };
  }

  if (!VALID_FEEDBACK_APP_AREAS.has(appArea)) {
    return {
      ok: false,
      code: 'VALIDATION_ERROR',
      field: 'appArea',
      message: 'Please choose an app area.',
    };
  }

  const trimmedMessage = typeof message === 'string' ? message.trim() : '';
  const trimmedCodePoints = countCodePoints(trimmedMessage);
  if (trimmedCodePoints < FEEDBACK_MIN_MESSAGE_LENGTH) {
    return {
      ok: false,
      code: 'VALIDATION_ERROR',
      field: 'message',
      message: `Please write at least ${FEEDBACK_MIN_MESSAGE_LENGTH} characters so we have enough detail.`,
    };
  }
  if (trimmedCodePoints > FEEDBACK_MAX_MESSAGE_LENGTH) {
    return {
      ok: false,
      code: 'VALIDATION_ERROR',
      field: 'message',
      message: `Feedback must be ${FEEDBACK_MAX_MESSAGE_LENGTH.toLocaleString()} characters or fewer.`,
    };
  }

  const normalizedAllowContact = Boolean(allowContact);
  const normalizedEmail =
    normalizedAllowContact && typeof replyEmail === 'string'
      ? replyEmail.trim().toLowerCase()
      : '';

  const safeContext = getFeedbackContext({
    currentTab: context?.current_tab ?? appArea,
    authMode: context?.auth_mode,
    syncStatus: context?.sync_status,
  });

  if (normalizedAllowContact && safeContext.auth_mode === 'demo' && !normalizedEmail) {
    return {
      ok: false,
      code: 'VALIDATION_ERROR',
      field: 'replyEmail',
      message: 'Enter an email address if you want a follow-up, or leave it blank to send anonymously.',
    };
  }

  if (normalizedAllowContact && normalizedEmail) {
    if (normalizedEmail.length > FEEDBACK_MAX_EMAIL_LENGTH || !FEEDBACK_EMAIL_REGEX.test(normalizedEmail)) {
      return {
        ok: false,
        code: 'VALIDATION_ERROR',
        field: 'replyEmail',
        message: 'Please enter a valid email address.',
      };
    }
  }

  // 5. 20-second localStorage cooldown (UX guard only; DB trigger enforces real rate limits)
  const nowMs = Date.now();
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const lastSentRaw = window.localStorage.getItem(FEEDBACK_COOLDOWN_KEY);
      const lastSentMs = lastSentRaw ? Number(lastSentRaw) : 0;
      if (Number.isFinite(lastSentMs) && lastSentMs > 0 && nowMs - lastSentMs < FEEDBACK_COOLDOWN_MS) {
        const retryAfterSec = Math.max(
          1,
          Math.ceil((FEEDBACK_COOLDOWN_MS - (nowMs - lastSentMs)) / 1000)
        );
        return {
          ok: false,
          code: 'COOLDOWN',
          retryAfterSec,
          message: `Please wait ${retryAfterSec}s before sending another note. Your draft is safe here.`,
        };
      }
    }
  } catch {
    // Ignore localStorage access errors
  }

  // 6. Insert ONLY the 13 granted columns, with NO .select() (write-only RLS)
  const appVersion =
    typeof context?.app_version === 'string' && context.app_version.trim().length > 0
      ? context.app_version
          .trim()
          .replace(/[^0-9A-Za-z._+-]/g, '')
          .slice(0, 40) || safeContext.app_version
      : safeContext.app_version;

  const row = {
    category,
    app_area: appArea,
    message: trimmedMessage,
    allow_contact: normalizedAllowContact,
    reply_email: normalizedAllowContact && normalizedEmail ? normalizedEmail : null,
    current_tab: safeContext.current_tab,
    app_version: appVersion,
    viewport_category: VALID_VIEWPORT_CATEGORIES.has(context?.viewport_category)
      ? context.viewport_category
      : safeContext.viewport_category,
    browser_family: VALID_BROWSER_FAMILIES.has(context?.browser_family)
      ? context.browser_family
      : safeContext.browser_family,
    is_standalone_pwa:
      typeof context?.is_standalone_pwa === 'boolean'
        ? context.is_standalone_pwa
        : safeContext.is_standalone_pwa,
    auth_mode: safeContext.auth_mode,
    sync_status: safeContext.sync_status,
    is_online:
      typeof context?.is_online === 'boolean' ? context.is_online : safeContext.is_online,
  };

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  let timeoutId = null;

  try {
    const insertQuery = controller
      ? supabase.from('user_feedback').insert(row).abortSignal(controller.signal)
      : supabase.from('user_feedback').insert(row);

    const timeoutPromise = new Promise((_, reject) => {
      timeoutId = setTimeout(() => {
        try {
          controller?.abort();
        } catch {
          // ignore abort errors
        }
        const abortErr = new Error('FEEDBACK_TIMEOUT');
        abortErr.name = 'AbortError';
        reject(abortErr);
      }, FEEDBACK_TIMEOUT_MS);
    });

    const { error } = await Promise.race([insertQuery, timeoutPromise]);

    if (error) {
      const errCode = error.code || '';
      const errMsg = String(error.message || '');

      if (error.name === 'AbortError' || /abort|timed out|timeout/i.test(errMsg)) {
        return {
          ok: false,
          code: 'TIMEOUT',
          message: 'This is taking longer than expected. Your draft is safe—check your connection and tap Try Again.',
        };
      }

      if (errCode === 'P0429' || errMsg.includes('RATE_LIMITED')) {
        return {
          ok: false,
          code: 'RATE_LIMITED',
          message: 'You’ve sent a few notes recently—please wait a bit before sending another. Your draft is still here.',
        };
      }

      if (errCode === '23514') {
        if (errMsg.includes('user_feedback_reply_email_chk')) {
          return {
            ok: false,
            code: 'VALIDATION_ERROR',
            field: 'replyEmail',
            message: 'Please enter a valid email address, or leave it blank to send anonymously.',
          };
        }
        if (errMsg.includes('user_feedback_message_check')) {
          return {
            ok: false,
            code: 'VALIDATION_ERROR',
            field: 'message',
            message: `Feedback must be between ${FEEDBACK_MIN_MESSAGE_LENGTH} and ${FEEDBACK_MAX_MESSAGE_LENGTH.toLocaleString()} characters.`,
          };
        }
        return {
          ok: false,
          code: 'VALIDATION_ERROR',
          message: 'Please review your feedback details and try again.',
        };
      }

      if (/failed to fetch|networkerror|load failed|fetch failed/i.test(errMsg)) {
        return {
          ok: false,
          code: 'NETWORK_ERROR',
          message: 'Could not reach Roam50 right now. Check your connection and tap Try Again.',
        };
      }

      return {
        ok: false,
        code: 'SUBMIT_ERROR',
        message: 'Could not send feedback right now. Your draft is safe—please try again in a moment.',
      };
    }

    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(FEEDBACK_COOLDOWN_KEY, String(Date.now()));
      }
    } catch {
      // Ignore localStorage write errors
    }

    return { ok: true };
  } catch (err) {
    const errMsg = String(err?.message || '');
    if (err?.name === 'AbortError' || errMsg === 'FEEDBACK_TIMEOUT' || /abort|timed out|timeout/i.test(errMsg)) {
      return {
        ok: false,
        code: 'TIMEOUT',
        message: 'This is taking longer than expected. Your draft is safe—check your connection and tap Try Again.',
      };
    }
    if (
      err instanceof TypeError ||
      /failed to fetch|networkerror|load failed|fetch failed/i.test(errMsg)
    ) {
      return {
        ok: false,
        code: 'NETWORK_ERROR',
        message: 'Could not reach Roam50 right now. Check your connection and tap Try Again.',
      };
    }
    return {
      ok: false,
      code: 'SUBMIT_ERROR',
      message: 'Could not send feedback right now. Your draft is safe—please try again in a moment.',
    };
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
}
