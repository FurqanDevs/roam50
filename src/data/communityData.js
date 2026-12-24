import { US_STATES } from './statesData.js';
import { NATIONAL_PARKS } from './parksData.js';
import { TOP_50_CITIES } from './citiesData.js';

export const TOTAL_STATES = 50;
export const TOTAL_PARKS = 63;
export const TOTAL_CITIES = 50;
export const MAX_PASSPORT_CODE_LENGTH = 10240;

export const VALID_STATE_CODES = new Set(US_STATES.map((s) => s.code));
export const VALID_PARK_IDS = new Set(NATIONAL_PARKS.map((p) => p.id));
export const VALID_CITY_IDS = new Set(TOP_50_CITIES.map((c) => c.id));

const TEXT_ENCODER = new TextEncoder();
const TEXT_DECODER = new TextDecoder('utf-8', { fatal: true });
const SINGLE_LINE_CANDIDATE_REGEX = /ROAM50-[A-Za-z0-9+/]+={0,2}/g;
const WRAPPED_CANDIDATE_REGEX = /ROAM50-[A-Za-z0-9+/\r\n=]+/g;

function shortHash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36).slice(0, 6);
}

function bytesToBinaryString(bytes) {
  const CHUNK = 4096;
  if (bytes.length <= CHUNK) {
    return String.fromCharCode.apply(null, bytes);
  }
  const parts = [];
  for (let i = 0; i < bytes.length; i += CHUNK) {
    parts.push(String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK)));
  }
  return parts.join('');
}

export function sanitizeStateCodes(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const clean = [];
  for (let i = 0; i < list.length; i++) {
    const raw = list[i];
    if (typeof raw !== 'string') continue;
    const code = raw.trim().toUpperCase();
    if (VALID_STATE_CODES.has(code) && !seen.has(code)) {
      seen.add(code);
      clean.push(code);
    }
  }
  return clean;
}

export function sanitizeParkIds(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const clean = [];
  for (let i = 0; i < list.length; i++) {
    const raw = list[i];
    if (typeof raw !== 'string') continue;
    const id = raw.trim().toLowerCase();
    if (VALID_PARK_IDS.has(id) && !seen.has(id)) {
      seen.add(id);
      clean.push(id);
    }
  }
  return clean;
}

export function sanitizeCityIds(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const clean = [];
  for (let i = 0; i < list.length; i++) {
    const raw = list[i];
    if (typeof raw !== 'string') continue;
    const id = raw.trim().toLowerCase();
    if (VALID_CITY_IDS.has(id) && !seen.has(id)) {
      seen.add(id);
      clean.push(id);
    }
  }
  return clean;
}

export function normalizeHandle(raw, fallbackName = 'explorer') {
  const source = typeof raw === 'string' && raw.trim() ? raw.trim() : fallbackName;
  const slug = source
    .replace(/^@+/, '')
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '')
    .slice(0, 23);
  if (slug) return `@${slug}`;
  const seed = (typeof fallbackName === 'string' && fallbackName.trim()) || source || 'explorer';
  return `@explorer_${shortHash(seed)}`;
}

export function normalizeAirport(raw, fallback = '') {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  return /^[A-Z0-9]{2,5}$/.test(cleaned) ? cleaned : fallback;
}

export function sanitizeExplorerProfile(entry) {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return null;
  const name = typeof entry.name === 'string' ? entry.name.trim().slice(0, 40) : '';
  if (!name) return null;
  const handle = normalizeHandle(entry.handle, name);
  const handleKey = handle.slice(1);
  return {
    id: typeof entry.id === 'string' && entry.id.trim() ? entry.id.trim().slice(0, 64) : `friend_${handleKey}`,
    name,
    handle,
    homeAirport: normalizeAirport(entry.homeAirport, ''),
    bio: typeof entry.bio === 'string' ? entry.bio.trim().slice(0, 120) : '',
    avatarColor:
      typeof entry.avatarColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(entry.avatarColor)
        ? entry.avatarColor
        : '#1B4332',
    isPublic: entry.isPublic !== false,
    isLocalAccount: Boolean(entry.isLocalAccount),
    isImportedFriend: Boolean(entry.isImportedFriend),
    visitedStates: sanitizeStateCodes(entry.visitedStates),
    visitedParks: sanitizeParkIds(entry.visitedParks),
    visitedCities: sanitizeCityIds(entry.visitedCities),
  };
}

export function computeExplorerScore(statesCount, parksCount, citiesCount = 0) {
  const safeStates = Math.max(0, Math.min(TOTAL_STATES, statesCount || 0));
  const safeParks = Math.max(0, Math.min(TOTAL_PARKS, parksCount || 0));
  const safeCities = Math.max(0, Math.min(TOTAL_CITIES, citiesCount || 0));
  const avgPct = ((safeStates / TOTAL_STATES) + (safeParks / TOTAL_PARKS) + (safeCities / TOTAL_CITIES)) / 3;
  return Math.round(avgPct * 1000) / 10;
}

export function getTierFromScore(score) {
  if (score >= 80) return 'Summit Steward';
  if (score >= 55) return 'Ranger';
  if (score >= 30) return 'Pathfinder';
  if (score >= 10) return 'Wayfarer';
  return 'Trailhead';
}

export function getExplorerTier(statesCount, parksCount, citiesCount = 0) {
  return getTierFromScore(computeExplorerScore(statesCount, parksCount, citiesCount));
}

export function encodePassportCode(profile) {
  const payload = {
    v: 2,
    n: (profile.name || 'Explorer').trim().slice(0, 40),
    h: normalizeHandle(profile.handle, profile.name || 'explorer'),
    a: normalizeAirport(profile.homeAirport, ''),
    s: sanitizeStateCodes(profile.visitedStates),
    p: sanitizeParkIds(profile.visitedParks),
    c: sanitizeCityIds(profile.visitedCities),
  };
  try {
    const json = JSON.stringify(payload);
    const bytes = TEXT_ENCODER.encode(json);
    return 'ROAM50-' + btoa(bytesToBinaryString(bytes));
  } catch {
    return '';
  }
}

function tryDecodeCandidate(token) {
  const compact = token.replace(/[\r\n]/g, '');
  if (compact.length > MAX_PASSPORT_CODE_LENGTH) return null;
  const b64 = compact.slice(7);
  if (!b64) return null;
  try {
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const json = TEXT_DECODER.decode(bytes);
    const parsed = JSON.parse(json);
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      Array.isArray(parsed) ||
      (parsed.v !== undefined && parsed.v !== 1 && parsed.v !== 2) ||
      typeof parsed.n !== 'string' ||
      !Array.isArray(parsed.s) ||
      !Array.isArray(parsed.p)
    ) {
      return null;
    }
    const name = parsed.n.trim().slice(0, 40);
    if (!name) return null;
    const handle = normalizeHandle(parsed.h, name);
    const handleKey = handle.slice(1);
    return {
      id: `friend_${handleKey}`,
      name,
      handle,
      homeAirport: normalizeAirport(parsed.a, ''),
      bio: 'Added via Roam50 Passport Code',
      avatarColor: '#1B4332',
      isImportedFriend: true,
      visitedStates: sanitizeStateCodes(parsed.s),
      visitedParks: sanitizeParkIds(parsed.p),
      visitedCities: sanitizeCityIds(Array.isArray(parsed.c) ? parsed.c : []),
    };
  } catch {
    return null;
  }
}

export function decodePassportCode(raw) {
  if (typeof raw !== 'string') return null;
  if (raw.length > MAX_PASSPORT_CODE_LENGTH * 2) return null;

  // 1. Try clean single-line tokens first (and trim trailing "/..." suffix if attached without whitespace)
  const singleMatches = raw.match(SINGLE_LINE_CANDIDATE_REGEX);
  if (singleMatches) {
    for (let i = 0; i < singleMatches.length; i++) {
      const token = singleMatches[i];
      const decoded = tryDecodeCandidate(token);
      if (decoded) return decoded;
      const slashIdx = token.lastIndexOf('/');
      if (slashIdx > 7) {
        const trimmed = tryDecodeCandidate(token.slice(0, slashIdx));
        if (trimmed) return trimmed;
      }
    }
  }

  // 2. Fallback for email/SMS-wrapped codes: progressively trim trailing non-code lines
  const wrappedMatches = raw.match(WRAPPED_CANDIDATE_REGEX);
  if (wrappedMatches) {
    for (let i = 0; i < wrappedMatches.length; i++) {
      const lines = wrappedMatches[i].split(/\r?\n/).filter(Boolean);
      for (let len = lines.length; len >= 1; len--) {
        const candidate = lines.slice(0, len).join('');
        const eqIdx = candidate.indexOf('=');
        const trimmed = eqIdx >= 0 ? candidate.slice(0, candidate.lastIndexOf('=') + 1) : candidate;
        const decoded = tryDecodeCandidate(trimmed);
        if (decoded) return decoded;
      }
    }
  }

  return null;
}
