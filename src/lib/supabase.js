import { createClient } from '@supabase/supabase-js';
import {
  normalizeHandle,
  normalizeAirport,
  sanitizeStateCodes,
  sanitizeParkIds,
  sanitizeCityIds,
  sanitizeExplorerProfile,
} from '../data/communityData';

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
