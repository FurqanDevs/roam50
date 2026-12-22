import { US_STATES } from './statesData.js';
import { NATIONAL_PARKS } from './parksData.js';

export const TOTAL_STATES = 50;
export const TOTAL_PARKS = 63;
export const MAX_PASSPORT_CODE_LENGTH = 8192;

export const VALID_STATE_CODES = new Set(US_STATES.map((s) => s.code));
export const VALID_PARK_IDS = new Set(NATIONAL_PARKS.map((p) => p.id));

// Curated sample explorers spanning beginners to seasoned travelers so newcomers
// see approachable stepping stones and can test passport comparisons immediately.
export const SEED_COMMUNITY_PROFILES = [
  {
    id: 'seed_samira',
    name: 'Samira Patel',
    handle: '@samirajournals',
    homeAirport: 'AUS',
    bio: 'Just started my 50-state travel journal with weekend road trips.',
    avatarColor: '#52796F',
    isSeed: true,
    visitedStates: ['TX', 'LA', 'OK', 'NM', 'CO', 'FL', 'GA', 'NY'],
    visitedParks: ['bibe', 'whsa', 'grsm'],
  },
  {
    id: 'seed_jordan',
    name: 'Jordan Reyes',
    handle: '@jordanloops',
    homeAirport: 'PHX',
    bio: 'Long-weekend national park loops and desert sunrises.',
    avatarColor: '#9C6644',
    isSeed: true,
    visitedStates: [
      'AZ', 'CA', 'NV', 'UT', 'CO', 'NM', 'TX', 'OR', 'WA', 'ID', 'MT', 'FL', 'NC', 'VA', 'NY',
    ],
    visitedParks: ['grca', 'sagu', 'pefo', 'zion', 'brca', 'jotr', 'yose'],
  },
  {
    id: 'seed_priya',
    name: 'Priya Nair',
    handle: '@priyaexplores',
    homeAirport: 'ORD',
    bio: 'Midwest basecamp, chasing coastal hikes & autumn foliage.',
    avatarColor: '#4A5D4E',
    isSeed: true,
    visitedStates: [
      'IL', 'WI', 'MI', 'IN', 'OH', 'MN', 'IA', 'MO', 'KY', 'TN', 'NY', 'MA',
      'VT', 'NH', 'ME', 'CT', 'RI', 'PA', 'NJ', 'VA', 'NC', 'FL', 'TX', 'CO',
      'CA', 'WA', 'HI',
    ],
    visitedParks: [
      'indu', 'cuva', 'isro', 'voya', 'jeff', 'maca', 'grsm', 'shen', 'acad',
      'ever', 'romo', 'yose', 'mora', 'olym', 'hale', 'havo', 'zion', 'grca',
    ],
  },
  {
    id: 'seed_devon',
    name: 'Devon Brooks',
    handle: '@devonparks',
    homeAirport: 'ATL',
    bio: 'Collecting NPS cancellation stamps one road trip at a time.',
    avatarColor: '#8B5E3C',
    isSeed: true,
    visitedStates: [
      'GA', 'FL', 'AL', 'MS', 'TN', 'NC', 'SC', 'VA', 'WV', 'KY', 'OH', 'IN',
      'IL', 'MO', 'AR', 'LA', 'TX', 'CO', 'UT', 'AZ', 'CA', 'NY', 'PA', 'NJ',
      'MA', 'ME', 'MD', 'DE',
    ],
    visitedParks: [
      'grsm', 'cong', 'ever', 'bisc', 'drto', 'maca', 'shen', 'neri', 'hosp',
      'jeff', 'cuva', 'indu', 'acad', 'romo', 'zion', 'brca', 'arch', 'cany',
      'grca', 'sagu', 'yose', 'jotr', 'bibe', 'cave', 'whsa', 'viis', 'badl',
      'yell', 'grte',
    ],
  },
  {
    id: 'seed_tariq',
    name: 'Tariq Hassan',
    handle: '@tariqflies',
    homeAirport: 'TPA',
    bio: 'Long-weekend warrior out of TPA. Points + specialty coffee.',
    avatarColor: '#C85A32',
    isSeed: true,
    visitedStates: [
      'FL', 'GA', 'AL', 'SC', 'NC', 'TN', 'VA', 'MD', 'PA', 'NJ', 'NY', 'MA',
      'VT', 'NH', 'ME', 'OH', 'MI', 'IL', 'IN', 'KY', 'MO', 'TX', 'LA', 'CO',
      'UT', 'AZ', 'NV', 'CA', 'WA', 'OR', 'MT', 'WY', 'NM', 'HI', 'MN', 'WV',
    ],
    visitedParks: [
      'ever', 'bisc', 'drto', 'grsm', 'cong', 'shen', 'maca', 'neri', 'acad',
      'cuva', 'indu', 'romo', 'zion', 'brca', 'arch', 'grca', 'yose', 'jotr',
      'mora', 'olym', 'yell', 'grte', 'hale', 'bibe',
    ],
  },
  {
    id: 'seed_maya',
    name: 'Maya Lin',
    handle: '@mayaroams',
    homeAirport: 'SEA',
    bio: 'Chasing alpine lakes and every western National Park.',
    avatarColor: '#1B4332',
    isSeed: true,
    visitedStates: [
      'WA', 'OR', 'CA', 'NV', 'ID', 'MT', 'WY', 'UT', 'CO', 'AZ', 'NM', 'TX',
      'AK', 'HI', 'MN', 'WI', 'IL', 'MI', 'OH', 'NY', 'VT', 'NH', 'ME', 'MA',
      'PA', 'VA', 'NC', 'SC', 'GA', 'FL', 'TN', 'KY', 'MO', 'SD', 'ND', 'NE',
      'KS', 'OK', 'LA', 'AL', 'MD',
    ],
    visitedParks: [
      'olym', 'mora', 'noca', 'crla', 'redw', 'yose', 'sequ', 'kica', 'jotr',
      'deva', 'lavo', 'pinn', 'chis', 'glac', 'yell', 'grte', 'zion', 'brca',
      'arch', 'cany', 'care', 'grca', 'sagu', 'pefo', 'romo', 'meve', 'grsa',
      'blca', 'dena', 'kefj', 'glba', 'hale', 'havo', 'acad', 'grsm', 'shen',
      'ever', 'badl', 'wica', 'thro', 'bibe', 'cave', 'whsa',
    ],
  },
  {
    id: 'seed_lucas',
    name: 'Lucas Vance',
    handle: '@lucasvanlife',
    homeAirport: 'SLC',
    bio: 'Full-time campervan. 63 parks is the North Star.',
    avatarColor: '#B5653A',
    isSeed: true,
    visitedStates: [
      'UT', 'CO', 'WY', 'MT', 'ID', 'NV', 'AZ', 'NM', 'CA', 'OR', 'WA', 'TX',
      'SD', 'ND', 'NE', 'KS', 'OK', 'MO', 'AR', 'MN', 'WI', 'MI', 'IL', 'IN',
      'OH', 'KY', 'TN', 'WV', 'VA', 'NC', 'SC', 'GA', 'FL', 'PA', 'NY', 'VT',
      'NH', 'ME', 'AK',
    ],
    visitedParks: [
      'zion', 'brca', 'arch', 'cany', 'care', 'grca', 'sagu', 'pefo', 'grba',
      'deva', 'jotr', 'yose', 'sequ', 'kica', 'pinn', 'lavo', 'redw', 'chis',
      'crla', 'mora', 'olym', 'noca', 'glac', 'yell', 'grte', 'romo', 'grsa',
      'blca', 'meve', 'whsa', 'cave', 'gumo', 'bibe', 'badl', 'wica', 'thro',
      'voya', 'isro', 'indu', 'cuva', 'jeff', 'hosp', 'maca', 'grsm', 'neri',
      'shen', 'cong', 'ever', 'bisc', 'acad', 'dena', 'kefj', 'wrst', 'katm',
    ],
  },
  {
    id: 'seed_elena',
    name: 'Elena Rostova',
    handle: '@elenatrails',
    homeAirport: 'DEN',
    bio: 'Trail runner working toward 50/50 before turning 40.',
    avatarColor: '#2D6A4F',
    isSeed: true,
    visitedStates: [
      'CO', 'UT', 'WY', 'MT', 'ID', 'NM', 'AZ', 'NV', 'CA', 'OR', 'WA', 'TX',
      'OK', 'KS', 'NE', 'SD', 'ND', 'MN', 'IA', 'MO', 'AR', 'WI', 'IL', 'IN',
      'MI', 'OH', 'KY', 'TN', 'NC', 'SC', 'GA', 'FL', 'VA', 'WV', 'PA', 'NY',
      'MA', 'VT', 'NH', 'ME', 'CT', 'RI', 'NJ', 'DE', 'MD', 'LA', 'MS', 'AL',
    ],
    visitedParks: [
      'romo', 'grsa', 'blca', 'meve', 'arch', 'cany', 'care', 'brca', 'zion',
      'yell', 'grte', 'glac', 'badl', 'wica', 'thro', 'grca', 'sagu', 'pefo',
      'whsa', 'cave', 'gumo', 'bibe', 'yose', 'sequ', 'kica', 'deva', 'jotr',
      'grba', 'crla', 'mora', 'olym', 'noca', 'grsm', 'shen', 'neri', 'maca',
      'hosp', 'jeff', 'cuva', 'indu', 'voya', 'acad', 'ever', 'cong',
    ],
  },
];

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

export function normalizeHandle(raw, fallbackName = 'explorer') {
  const source = typeof raw === 'string' && raw.trim() ? raw.trim() : fallbackName;
  const slug = source
    .replace(/^@+/, '')
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '')
    .slice(0, 23);
  return `@${slug || 'explorer'}`;
}

export function normalizeAirport(raw, fallback = 'USA') {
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
    homeAirport: normalizeAirport(entry.homeAirport, 'USA'),
    bio: typeof entry.bio === 'string' ? entry.bio.trim().slice(0, 120) : '',
    avatarColor:
      typeof entry.avatarColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(entry.avatarColor)
        ? entry.avatarColor
        : '#1B4332',
    isPublic: entry.isPublic !== false,
    isSeed: Boolean(entry.isSeed),
    isLocalAccount: Boolean(entry.isLocalAccount),
    isImportedFriend: Boolean(entry.isImportedFriend),
    visitedStates: sanitizeStateCodes(entry.visitedStates),
    visitedParks: sanitizeParkIds(entry.visitedParks),
  };
}

export function computeExplorerScore(statesCount, parksCount) {
  const safeStates = Math.max(0, Math.min(TOTAL_STATES, statesCount || 0));
  const safeParks = Math.max(0, Math.min(TOTAL_PARKS, parksCount || 0));
  const statePct = (safeStates / TOTAL_STATES) * 50;
  const parkPct = (safeParks / TOTAL_PARKS) * 50;
  return Math.round((statePct + parkPct) * 10) / 10;
}

export function getExplorerTier(statesCount, parksCount) {
  const score = computeExplorerScore(statesCount, parksCount);
  if (score >= 80) return 'Summit Steward';
  if (score >= 55) return 'Ranger';
  if (score >= 30) return 'Pathfinder';
  if (score >= 10) return 'Wayfarer';
  return 'Trailhead';
}

export function encodePassportCode(profile) {
  const payload = {
    v: 1,
    n: (profile.name || 'Explorer').trim().slice(0, 40),
    h: normalizeHandle(profile.handle, profile.name || 'explorer'),
    a: normalizeAirport(profile.homeAirport, 'TPA'),
    s: sanitizeStateCodes(profile.visitedStates),
    p: sanitizeParkIds(profile.visitedParks),
  };
  try {
    const json = JSON.stringify(payload);
    const bytes = new TextEncoder().encode(json);
    let binary = '';
    for (let i = 0; i < bytes.length; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return 'ROAM50-' + btoa(binary);
  } catch {
    return '';
  }
}

export function decodePassportCode(raw) {
  const trimmed = (raw || '').trim();
  if (!trimmed.startsWith('ROAM50-') || trimmed.length > MAX_PASSPORT_CODE_LENGTH) return null;
  try {
    const b64 = trimmed.slice(7);
    if (!b64) return null;
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const json = new TextDecoder().decode(bytes);
    const parsed = JSON.parse(json);
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      Array.isArray(parsed) ||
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
      homeAirport: normalizeAirport(parsed.a, 'USA'),
      bio: 'Added via Roam50 Passport Code',
      avatarColor: '#1B4332',
      isImportedFriend: true,
      visitedStates: sanitizeStateCodes(parsed.s),
      visitedParks: sanitizeParkIds(parsed.p),
    };
  } catch {
    return null;
  }
}
