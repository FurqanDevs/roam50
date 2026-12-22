import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  Map,
  Trees,
  Sparkles,
  User,
  Check,
  Plane,
  Mountain,
  Coffee,
  Utensils,
  Download,
  Upload,
  Copy,
  X,
  RotateCcw,
  LogOut,
  Compass,
  Search,
  CheckCircle2,
  Bookmark,
  Trophy,
} from 'lucide-react';
import { US_STATES, REMAINING_11_CODES } from './data/statesData';
import { NATIONAL_PARKS } from './data/parksData';
import {
  SEED_COMMUNITY_PROFILES,
  VALID_STATE_CODES,
  VALID_PARK_IDS,
  normalizeHandle,
  normalizeAirport,
  sanitizeExplorerProfile,
} from './data/communityData';
import LeaderboardView from './components/LeaderboardView';

const LEGACY_STORAGE_KEY = 'roam50_user_data_v1';
const LEGACY_MIGRATED_KEY = 'roam50_legacy_migrated_v1';
const DIRECTORY_KEY = 'roam50_accounts_directory_v1';
const AUTH_USER_KEY = 'roam50_auth_user';

const EMPTY_ARRAY = [];

const DEFAULT_DATA = {
  states: {}, // { [code]: { status: 'visited' | 'next' | 'remaining', notes: '' } }
  parks: {}, // { [id]: { visited: boolean, date: '', notes: '' } }
  savedBriefs: [],
  profile: {
    name: '',
    handle: '',
    homeAirport: 'TPA',
    isPublic: true,
  },
  followingIds: [],
  importedFriends: [],
};

const POINTS_OPTIONS = ['Chase UR', 'Capital One', 'Amex MR', 'Delta SkyMiles', 'Marriott Bonvoy'];

const DESKTOP_TABS = [
  { id: 'states', label: '50 States', icon: Map },
  { id: 'parks', label: '63 Parks', icon: Trees },
  { id: 'leaderboard', label: 'Explorers', icon: Trophy },
  { id: 'optimizer', label: 'Trip Optimizer', icon: Sparkles },
  { id: 'profile', label: 'Profile & DNS', icon: User },
];

const MOBILE_TABS = [
  { id: 'states', label: 'States', icon: Map },
  { id: 'parks', label: 'Parks', icon: Trees },
  { id: 'leaderboard', label: 'Explorers', icon: Trophy },
  { id: 'optimizer', label: 'Plan', icon: Sparkles },
  { id: 'profile', label: 'Profile', icon: User },
];

const STATE_FILTERS = [
  { id: 'all', label: 'All (50)' },
  { id: 'remaining', label: 'Remaining' },
  { id: 'nonstop', label: 'Remaining + TPA/PIE Nonstop' },
  { id: 'next', label: 'Next Up' },
  { id: 'visited', label: 'Visited' },
];

// Precompute static 8x12 cartogram grid once (avoids 96x50 linear scans per render)
const CARTOGRAM_GRID = Array.from({ length: 8 * 12 }, (_, idx) => {
  const r = Math.floor(idx / 12);
  const c = idx % 12;
  return US_STATES.find((s) => s.row === r && s.col === c) || null;
});

function defaultNameFromEmail(email) {
  const local = (email || 'Explorer').split('@')[0];
  return (
    local
      .split(/[._-]+/)
      .filter(Boolean)
      .map((p) => p[0].toUpperCase() + p.slice(1))
      .join(' ') || 'Explorer'
  );
}

function defaultHandleFromEmail(email) {
  const local = (email || 'explorer').split('@')[0];
  return normalizeHandle(local, 'explorer');
}

function normalizeEmail(email) {
  return (email || '').trim().toLowerCase();
}

function accountStorageKey(email) {
  return `roam50_acct_${normalizeEmail(email) || 'guest'}`;
}

function sanitizeAccountData(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }

  const cleanStates = {};
  if (raw.states && typeof raw.states === 'object' && !Array.isArray(raw.states)) {
    for (const [code, val] of Object.entries(raw.states)) {
      if (!VALID_STATE_CODES.has(code) || !val || typeof val !== 'object') continue;
      const status = ['visited', 'next', 'remaining'].includes(val.status) ? val.status : 'remaining';
      cleanStates[code] = {
        status,
        notes: typeof val.notes === 'string' ? val.notes.slice(0, 2000) : '',
      };
    }
  }

  const cleanParks = {};
  if (raw.parks && typeof raw.parks === 'object' && !Array.isArray(raw.parks)) {
    for (const [id, val] of Object.entries(raw.parks)) {
      if (!VALID_PARK_IDS.has(id) || !val || typeof val !== 'object') continue;
      cleanParks[id] = {
        visited: Boolean(val.visited),
        date: typeof val.date === 'string' ? val.date.slice(0, 40) : '',
        notes: typeof val.notes === 'string' ? val.notes.slice(0, 2000) : '',
      };
    }
  }

  const rawProfile = raw.profile && typeof raw.profile === 'object' && !Array.isArray(raw.profile) ? raw.profile : {};
  const cleanProfile = {
    name: typeof rawProfile.name === 'string' ? rawProfile.name.slice(0, 40) : '',
    handle: typeof rawProfile.handle === 'string' ? rawProfile.handle.slice(0, 24) : '',
    homeAirport:
      typeof rawProfile.homeAirport === 'string'
        ? rawProfile.homeAirport.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5)
        : 'TPA',
    isPublic: rawProfile.isPublic !== false,
  };

  const cleanFollowing = Array.isArray(raw.followingIds)
    ? [...new Set(raw.followingIds.filter((id) => typeof id === 'string' && id.trim()))]
    : [];

  const cleanFriends = [];
  const seenFriendIds = new Set();
  if (Array.isArray(raw.importedFriends)) {
    for (let i = 0; i < raw.importedFriends.length; i++) {
      const friend = sanitizeExplorerProfile({ ...raw.importedFriends[i], isImportedFriend: true });
      if (friend && !seenFriendIds.has(friend.id)) {
        seenFriendIds.add(friend.id);
        cleanFriends.push(friend);
      }
    }
  }

  const cleanBriefs = Array.isArray(raw.savedBriefs)
    ? raw.savedBriefs.filter((b) => b && typeof b === 'object' && !Array.isArray(b)).slice(0, 50)
    : [];

  return {
    states: cleanStates,
    parks: cleanParks,
    savedBriefs: cleanBriefs,
    profile: cleanProfile,
    followingIds: cleanFollowing,
    importedFriends: cleanFriends,
  };
}

function loadAccountData(email) {
  const normalized = normalizeEmail(email);
  if (!normalized) return DEFAULT_DATA;

  try {
    const perAccount = localStorage.getItem(accountStorageKey(normalized));
    if (perAccount) {
      const sanitized = sanitizeAccountData(JSON.parse(perAccount));
      if (sanitized) return sanitized;
    }

    // One-time legacy migration only for the very first account after upgrading
    const alreadyMigrated = localStorage.getItem(LEGACY_MIGRATED_KEY);
    if (!alreadyMigrated) {
      const legacy = localStorage.getItem(LEGACY_STORAGE_KEY);
      localStorage.setItem(LEGACY_MIGRATED_KEY, '1');
      if (legacy) {
        localStorage.removeItem(LEGACY_STORAGE_KEY);
        const sanitized = sanitizeAccountData(JSON.parse(legacy));
        if (sanitized) {
          localStorage.setItem(accountStorageKey(normalized), JSON.stringify(sanitized));
          return sanitized;
        }
      }
    }
  } catch {
    // ignore storage errors
  }

  return DEFAULT_DATA;
}

function loadDirectoryAccounts() {
  try {
    const raw = localStorage.getItem(DIRECTORY_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const clean = {};
    for (const [key, val] of Object.entries(parsed)) {
      const sanitized = sanitizeExplorerProfile({ ...val, isLocalAccount: true });
      if (sanitized) clean[key] = sanitized;
    }
    return clean;
  } catch {
    return {};
  }
}

function areDirectoryEntriesEqual(a, b) {
  if (!a || !b) return false;
  if (
    a.id !== b.id ||
    a.name !== b.name ||
    a.handle !== b.handle ||
    a.homeAirport !== b.homeAirport ||
    a.isPublic !== b.isPublic ||
    a.visitedStates.length !== b.visitedStates.length ||
    a.visitedParks.length !== b.visitedParks.length
  ) {
    return false;
  }
  for (let i = 0; i < a.visitedStates.length; i++) {
    if (a.visitedStates[i] !== b.visitedStates[i]) return false;
  }
  for (let i = 0; i < a.visitedParks.length; i++) {
    if (a.visitedParks[i] !== b.visitedParks[i]) return false;
  }
  return true;
}

function ProgressRing({ value, total, color = '#C85A32', size = 34 }) {
  const pct = total > 0 ? Math.min(1, value / total) : 0;
  const r = (size - 6) / 2;
  const c = 2 * Math.PI * r;
  return (
    <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(27,67,50,0.12)" strokeWidth="3.5" />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke={color}
        strokeWidth="3.5"
        strokeDasharray={c}
        strokeDashoffset={c * (1 - pct)}
        strokeLinecap="round"
      />
    </svg>
  );
}

export default function App() {
  const [user, setUser] = useState(() => {
    try {
      const saved = localStorage.getItem(AUTH_USER_KEY);
      if (!saved) return null;
      const parsed = JSON.parse(saved);
      if (!parsed?.email) return null;
      return { ...parsed, email: normalizeEmail(parsed.email) };
    } catch {
      return null;
    }
  });

  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [activeTab, setActiveTab] = useState('states');
  const [data, setData] = useState(() => (user?.email ? loadAccountData(user.email) : DEFAULT_DATA));
  const [directoryAccounts, setDirectoryAccounts] = useState(loadDirectoryAccounts);

  const [selectedState, setSelectedState] = useState(null);
  const [stateFilter, setStateFilter] = useState('all');
  const [parkSearch, setParkSearch] = useState('');
  const [parkFilter, setParkFilter] = useState('all');
  const [undoSnapshot, setUndoSnapshot] = useState(null);
  const [toast, setToast] = useState(null);
  const [copiedKey, setCopiedKey] = useState(null);

  // Optimizer state
  const [optTarget, setOptTarget] = useState('AR');
  const [optDays, setOptDays] = useState('3');
  const [optPoints, setOptPoints] = useState(['Chase UR', 'Delta SkyMiles', 'Marriott Bonvoy']);
  const [generatedBrief, setGeneratedBrief] = useState(null);

  const toastTimerRef = useRef(null);
  const copyTimerRef = useRef(null);
  const stateCloseRef = useRef(null);

  const visitedStateCodes = useMemo(
    () => US_STATES.filter((s) => data.states[s.code]?.status === 'visited').map((s) => s.code),
    [data.states]
  );

  const nextStateCodes = useMemo(
    () => US_STATES.filter((s) => data.states[s.code]?.status === 'next').map((s) => s.code),
    [data.states]
  );

  const visitedParkIds = useMemo(
    () => NATIONAL_PARKS.filter((p) => data.parks[p.id]?.visited).map((p) => p.id),
    [data.parks]
  );

  const currentUserProfile = useMemo(() => {
    const email = user?.email || 'demo@roam50.furqan.one';
    const displayName = (data.profile?.name || '').trim() || defaultNameFromEmail(email);
    const handle = (data.profile?.handle || '').trim()
      ? normalizeHandle(data.profile.handle, displayName)
      : defaultHandleFromEmail(email);
    return {
      id: `acct_${email}`,
      name: displayName,
      handle,
      homeAirport: normalizeAirport(data.profile?.homeAirport, 'TPA'),
      isPublic: data.profile?.isPublic !== false,
      avatarColor: '#C85A32',
      isCurrentUser: true,
      isLocalAccount: true,
      visitedStates: visitedStateCodes,
      visitedParks: visitedParkIds,
    };
  }, [user?.email, data.profile, visitedStateCodes, visitedParkIds]);

  // Persist current account data strictly under its own key
  useEffect(() => {
    if (!user?.email) return;
    try {
      localStorage.setItem(accountStorageKey(user.email), JSON.stringify(data));
    } catch {
      // ignore storage errors
    }
  }, [data, user?.email]);

  // Sync current account snapshot into in-memory directory only when changed (StrictMode-safe)
  useEffect(() => {
    if (!user?.email) return;
    const entry = {
      id: currentUserProfile.id,
      name: currentUserProfile.name,
      handle: currentUserProfile.handle,
      homeAirport: currentUserProfile.homeAirport,
      isPublic: currentUserProfile.isPublic,
      avatarColor: '#1B4332',
      isLocalAccount: true,
      visitedStates: currentUserProfile.visitedStates,
      visitedParks: currentUserProfile.visitedParks,
    };
    setDirectoryAccounts((prev) => {
      if (areDirectoryEntriesEqual(prev[entry.id], entry)) return prev;
      return { ...prev, [entry.id]: entry };
    });
  }, [
    user?.email,
    currentUserProfile.id,
    currentUserProfile.name,
    currentUserProfile.handle,
    currentUserProfile.homeAirport,
    currentUserProfile.isPublic,
    currentUserProfile.visitedStates,
    currentUserProfile.visitedParks,
  ]);

  // Persist directory in its own effect (no side effects inside state updater)
  useEffect(() => {
    try {
      localStorage.setItem(DIRECTORY_KEY, JSON.stringify(directoryAccounts));
    } catch {
      // ignore storage errors
    }
  }, [directoryAccounts]);

  // Close State Detail Drawer on Escape & manage focus/scroll
  useEffect(() => {
    if (!selectedState) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    stateCloseRef.current?.focus();

    const onKeyDown = (e) => {
      if (e.key === 'Escape') setSelectedState(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [selectedState]);

  // Cleanup timers on unmount
  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const showToast = useCallback((message, withUndo = false) => {
    setToast({ message, withUndo });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 5000);
  }, []);

  const handleLogin = (e) => {
    e.preventDefault();
    const email = normalizeEmail(emailInput);
    if (!email) return;
    const u = { email, mode: 'email' };
    setUser(u);
    localStorage.setItem(AUTH_USER_KEY, JSON.stringify(u));
    setData(loadAccountData(email));
    setEmailInput('');
    setPasswordInput('');
  };

  const handleDemoLogin = () => {
    const email = 'demo@roam50.furqan.one';
    const u = { email, mode: 'demo' };
    setUser(u);
    localStorage.setItem(AUTH_USER_KEY, JSON.stringify(u));
    setData(loadAccountData(email));
  };

  const handleLogout = () => {
    setUser(null);
    localStorage.removeItem(AUTH_USER_KEY);
    setData(DEFAULT_DATA);
    setSelectedState(null);
    setUndoSnapshot(null);
    setGeneratedBrief(null);
    setEmailInput('');
    setPasswordInput('');
    setActiveTab('states');
  };

  const load39Preset = () => {
    setUndoSnapshot(data.states);
    const nextStates = {};
    US_STATES.forEach((s) => {
      nextStates[s.code] = {
        status: REMAINING_11_CODES.has(s.code) ? 'remaining' : 'visited',
        notes: data.states[s.code]?.notes || '',
      };
    });
    setData((prev) => ({ ...prev, states: nextStates }));
    showToast('Loaded 39-state preset (11 remaining).', true);
  };

  const undoPreset = () => {
    if (!undoSnapshot) return;
    setData((prev) => ({ ...prev, states: undoSnapshot }));
    setUndoSnapshot(null);
    setToast(null);
  };

  const updateStateStatus = useCallback((code, status) => {
    setData((prev) => ({
      ...prev,
      states: {
        ...prev.states,
        [code]: { ...(prev.states[code] || {}), status },
      },
    }));
  }, []);

  const updateStateNotes = (code, notes) => {
    setData((prev) => ({
      ...prev,
      states: {
        ...prev.states,
        [code]: { status: prev.states[code]?.status || 'remaining', notes },
      },
    }));
  };

  const togglePark = useCallback((id) => {
    setData((prev) => {
      const current = prev.parks[id]?.visited || false;
      return {
        ...prev,
        parks: {
          ...prev.parks,
          [id]: { ...(prev.parks[id] || {}), visited: !current },
        },
      };
    });
  }, []);

  const toggleParkFromComparison = useCallback(
    (id, name) => {
      const wasVisited = Boolean(data.parks[id]?.visited);
      togglePark(id);
      showToast(wasVisited ? `Removed ${name} stamp.` : `Stamped ${name} National Park!`);
    },
    [data.parks, togglePark, showToast]
  );

  const visitedStatesCount = visitedStateCodes.length;
  const visitedParksCount = visitedParkIds.length;

  const leaderboardExplorers = useMemo(() => {
    const othersFromDirectory = Object.values(directoryAccounts).filter(
      (acct) => acct && acct.id !== currentUserProfile.id && acct.isPublic !== false
    );
    const imported = Array.isArray(data.importedFriends) ? data.importedFriends : EMPTY_ARRAY;
    return [
      ...(currentUserProfile.isPublic ? [currentUserProfile] : []),
      ...othersFromDirectory,
      ...imported,
      ...SEED_COMMUNITY_PROFILES,
    ];
  }, [directoryAccounts, currentUserProfile, data.importedFriends]);

  const toggleFollow = useCallback((id) => {
    setData((prev) => {
      const current = prev.followingIds || EMPTY_ARRAY;
      const exists = current.includes(id);
      return {
        ...prev,
        followingIds: exists ? current.filter((x) => x !== id) : [...current, id],
      };
    });
  }, []);

  const importFriendProfile = useCallback((friend) => {
    setData((prev) => {
      const existing = prev.importedFriends || EMPTY_ARRAY;
      const withoutDup = existing.filter((f) => f.id !== friend.id);
      return {
        ...prev,
        importedFriends: [friend, ...withoutDup],
        followingIds: [...new Set([...(prev.followingIds || EMPTY_ARRAY), friend.id])],
      };
    });
  }, []);

  const removeImportedFriend = useCallback(
    (id, name) => {
      setData((prev) => ({
        ...prev,
        importedFriends: (prev.importedFriends || EMPTY_ARRAY).filter((f) => f.id !== id),
        followingIds: (prev.followingIds || EMPTY_ARRAY).filter((x) => x !== id),
      }));
      showToast(`Removed ${name} from your Field Board.`);
    },
    [showToast]
  );

  const toggleLeaderboardVisibility = useCallback(() => {
    const nextPublic = data.profile?.isPublic === false;
    setData((prev) => ({
      ...prev,
      profile: { ...(prev.profile || {}), isPublic: nextPublic },
    }));
    showToast(
      nextPublic
        ? 'Your profile is now shown on this device’s Field Board.'
        : 'Private Mode enabled — your profile is hidden from the board.'
    );
  }, [data.profile?.isPublic, showToast]);

  const updateProfileField = (field, value) => {
    setData((prev) => ({
      ...prev,
      profile: { ...(prev.profile || {}), [field]: value },
    }));
  };

  const toggleStateNextFromComparison = useCallback(
    (code, name) => {
      const isAlreadyNext = data.states[code]?.status === 'next';
      updateStateStatus(code, isAlreadyNext ? 'remaining' : 'next');
      showToast(
        isAlreadyNext
          ? `Removed ${name} from Next Up.`
          : `Queued ${name} as Next Up in your 50-State Atlas.`
      );
    },
    [data.states, updateStateStatus, showToast]
  );

  const remainingStates = useMemo(
    () => US_STATES.filter((s) => data.states[s.code]?.status !== 'visited'),
    [data.states]
  );

  const optimizerStateOptions = remainingStates.length ? remainingStates : US_STATES;
  const effectiveOptTarget = useMemo(() => {
    if (optimizerStateOptions.some((s) => s.code === optTarget)) return optTarget;
    return optimizerStateOptions[0]?.code || US_STATES[0].code;
  }, [optimizerStateOptions, optTarget]);

  const filteredStates = useMemo(() => {
    return US_STATES.filter((s) => {
      const st = data.states[s.code]?.status || 'remaining';
      if (stateFilter === 'all') return true;
      if (stateFilter === 'nonstop') return s.nonstop && st !== 'visited';
      return st === stateFilter;
    });
  }, [data.states, stateFilter]);

  const filteredParks = useMemo(() => {
    return NATIONAL_PARKS.filter((p) => {
      const visited = !!data.parks[p.id]?.visited;
      if (parkFilter === 'visited' && !visited) return false;
      if (parkFilter === 'remaining' && visited) return false;
      if (parkSearch.trim()) {
        const q = parkSearch.toLowerCase();
        return (
          p.name.toLowerCase().includes(q) ||
          p.state.toLowerCase().includes(q) ||
          p.region.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [data.parks, parkFilter, parkSearch]);

  const generateTripBrief = () => {
    const st = US_STATES.find((s) => s.code === effectiveOptTarget) || US_STATES[0];
    const brief = {
      id: Date.now(),
      stateCode: st.code,
      stateName: st.name,
      days: optDays,
      flight: st.nonstop
        ? `Nonstop available from TPA / PIE into ${st.name}'s primary gateway.`
        : `1-stop connection from TPA via ATL (Delta) or DFW/ORD (Chase/Capital One transfer).`,
      window: st.window,
      hike: st.hike,
      pointsStrategy: `Prioritize ${optPoints.join(', ')} for flights & boutique/Marriott Gold stays.`,
      coffeeAndDining:
        'Local specialty medium-roast espresso roasters + strictly alcohol-free & pork-free dining picks.',
    };
    setGeneratedBrief(brief);
  };

  const saveBrief = () => {
    if (!generatedBrief) return;
    setData((prev) => ({
      ...prev,
      savedBriefs: [generatedBrief, ...(prev.savedBriefs || EMPTY_ARRAY)],
    }));
    showToast(`Saved ${generatedBrief.stateName} trip brief.`);
  };

  const exportBackup = () => {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `roam50-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const importBackup = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        const sanitized = sanitizeAccountData(parsed);
        if (!sanitized) {
          showToast('Invalid JSON backup structure.');
          return;
        }
        setData(sanitized);
        showToast('Backup restored successfully.');
      } catch {
        showToast('Invalid JSON backup file.');
      }
    };
    reader.readAsText(file);
  };

  const copyText = async (key, text) => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      showToast('Unable to copy to clipboard on this browser.');
    }
  };

  // Auth Screen
  if (!user) {
    return (
      <div className="min-h-screen bg-[#FAF8F5] flex items-center justify-center p-5 topo-bg">
        <div className="w-full max-w-md bg-white rounded-3xl shadow-xl border border-[#1B4332]/10 overflow-hidden">
          <div className="bg-[#1B4332] text-[#FAF8F5] p-8 relative">
            <div className="flex items-center gap-2 text-[#D4A373] text-xs font-semibold uppercase tracking-widest mb-2">
              <Compass className="w-4 h-4" aria-hidden="true" /> National Park Field Guide
            </div>
            <h1 className="font-serif text-4xl font-bold tracking-tight">Roam50</h1>
            <p className="text-sm text-[#FAF8F5]/80 mt-2">
              Track all 50 U.S. states, stamp all 63 National Parks, and compare journeys with fellow explorers.
            </p>
          </div>
          <form onSubmit={handleLogin} className="p-7 space-y-4">
            <div>
              <label
                htmlFor="login-email"
                className="block text-xs font-semibold uppercase tracking-wider text-[#1B4332]/75 mb-1.5"
              >
                Email
              </label>
              <input
                id="login-email"
                type="email"
                required
                value={emailInput}
                onChange={(e) => setEmailInput(e.target.value)}
                placeholder="you@furqan.one"
                className="w-full px-4 py-3 rounded-xl border border-[#1B4332]/15 bg-[#FAF8F5] focus:outline-none focus:ring-2 focus:ring-[#1B4332]"
              />
            </div>
            <div>
              <label
                htmlFor="login-password"
                className="block text-xs font-semibold uppercase tracking-wider text-[#1B4332]/75 mb-1.5"
              >
                Password
              </label>
              <input
                id="login-password"
                type="password"
                required
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                placeholder="••••••••"
                className="w-full px-4 py-3 rounded-xl border border-[#1B4332]/15 bg-[#FAF8F5] focus:outline-none focus:ring-2 focus:ring-[#1B4332]"
              />
            </div>
            <button
              type="submit"
              className="w-full min-h-[44px] py-3.5 rounded-xl bg-[#1B4332] text-white font-semibold hover:bg-[#2D6A4F] transition"
            >
              Sign In / Create Account
            </button>
            <button
              type="button"
              onClick={handleDemoLogin}
              className="w-full min-h-[44px] py-3 rounded-xl border border-[#1B4332]/20 text-[#1B4332] font-semibold hover:bg-[#1B4332]/5 transition"
            >
              Preview Demo
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FAF8F5] pb-24 lg:pb-10">
      {/* Desktop Top Bar */}
      <header className="sticky top-0 z-30 bg-[#FAF8F5]/90 backdrop-blur-md border-b border-[#1B4332]/10">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 shrink-0">
            <div className="w-9 h-9 rounded-xl bg-[#1B4332] text-[#FAF8F5] flex items-center justify-center font-serif font-bold text-lg">
              R
            </div>
            <div>
              <span className="font-serif text-xl font-bold text-[#1B4332]">Roam50</span>
              <span className="ml-2 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#1B4332]/10 text-[#1B4332]">
                {user.mode === 'demo' ? 'Demo' : 'Saved Locally'}
              </span>
            </div>
          </div>

          <nav className="hidden lg:flex items-center gap-1 bg-white p-1 rounded-2xl border border-[#1B4332]/10" aria-label="Main navigation">
            {DESKTOP_TABS.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-sm font-semibold transition ${
                    active ? 'bg-[#1B4332] text-white' : 'text-[#1F2933]/75 hover:text-[#1B4332]'
                  }`}
                >
                  <Icon className="w-4 h-4" aria-hidden="true" />
                  {tab.label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-4 shrink-0 tabular-nums">
            <div className="flex items-center gap-2">
              <ProgressRing value={visitedStatesCount} total={50} color="#C85A32" />
              <div className="leading-tight">
                <div className="text-xs font-bold text-[#1B4332]">{visitedStatesCount}/50</div>
                <div className="text-[11px] text-[#1F2933]/70">States</div>
              </div>
            </div>
            <div className="hidden sm:flex items-center gap-2">
              <ProgressRing value={visitedParksCount} total={63} color="#1B4332" />
              <div className="leading-tight">
                <div className="text-xs font-bold text-[#1B4332]">{visitedParksCount}/63</div>
                <div className="text-[11px] text-[#1F2933]/70">Parks</div>
              </div>
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 pt-6 space-y-6">
        {/* STATES TAB */}
        {activeTab === 'states' && (
          <>
            <section className="bg-[#1B4332] text-[#FAF8F5] rounded-3xl p-6 sm:p-8 topo-bg flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <p className="text-xs uppercase tracking-widest text-[#D4A373] font-semibold">50-State Atlas</p>
                <h2 className="font-serif text-3xl font-bold mt-1 tabular-nums">
                  {visitedStatesCount} Visited · {50 - visitedStatesCount} Remaining
                </h2>
                <p className="text-sm text-[#FAF8F5]/80 mt-1">
                  Tap any state tile to log status, notes, warm-weather windows, and TPA/PIE nonstop flights.
                </p>
              </div>
              <button
                type="button"
                onClick={load39Preset}
                className="min-h-[44px] shrink-0 px-4 py-2.5 rounded-xl bg-[#C85A32] hover:bg-[#b54e29] text-white text-sm font-semibold transition"
              >
                Load 39-State Preset
              </button>
            </section>

            {/* Cartogram */}
            <section className="bg-white rounded-3xl p-4 sm:p-6 border border-[#1B4332]/10 overflow-x-auto">
              <div className="min-w-[640px] grid grid-cols-12 gap-1.5">
                {CARTOGRAM_GRID.map((st, idx) => {
                  if (!st) return <div key={idx} className="aspect-square" />;
                  const status = data.states[st.code]?.status || 'remaining';
                  const bg =
                    status === 'visited'
                      ? 'bg-[#1B4332] text-white'
                      : status === 'next'
                      ? 'bg-[#C85A32] text-white'
                      : 'bg-[#FAF8F5] text-[#1B4332] border border-[#1B4332]/15 hover:border-[#C85A32]';
                  return (
                    <button
                      key={st.code}
                      type="button"
                      onClick={() => setSelectedState(st)}
                      className={`aspect-square rounded-xl flex flex-col items-center justify-center font-bold text-xs transition relative ${bg}`}
                      title={`${st.name} (${status})`}
                    >
                      <span>{st.code}</span>
                      {st.nonstop && status !== 'visited' && (
                        <span className="w-1.5 h-1.5 rounded-full bg-[#D4A373] absolute top-1.5 right-1.5" aria-hidden="true" />
                      )}
                    </button>
                  );
                })}
              </div>
              <div className="flex flex-wrap items-center gap-4 mt-4 text-xs text-[#1F2933]/75">
                <span className="flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded bg-[#1B4332]" aria-hidden="true" /> Visited
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded bg-[#C85A32]" aria-hidden="true" /> Next Up
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded bg-[#FAF8F5] border border-[#1B4332]/20" aria-hidden="true" /> Remaining
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-[#D4A373]" aria-hidden="true" /> Nonstop from TPA/PIE
                </span>
              </div>
            </section>

            {/* Filter & List */}
            <div className="flex flex-wrap gap-2">
              {STATE_FILTERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={stateFilter === f.id}
                  onClick={() => setStateFilter(f.id)}
                  className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold transition ${
                    stateFilter === f.id
                      ? 'bg-[#1B4332] text-white'
                      : 'bg-white border border-[#1B4332]/15 text-[#1B4332]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {filteredStates.map((st) => {
                const status = data.states[st.code]?.status || 'remaining';
                return (
                  <button
                    key={st.code}
                    type="button"
                    onClick={() => setSelectedState(st)}
                    className="text-left bg-white p-4 rounded-2xl border border-[#1B4332]/10 hover:border-[#C85A32] transition flex items-start justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-serif font-bold text-lg text-[#1B4332]">{st.name}</span>
                        {st.nonstop && (
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#D4A373]/25 text-[#1B4332]">
                            TPA/PIE
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[#1F2933]/70 mt-1">
                        {st.window} · {st.hike}
                      </p>
                    </div>
                    <span
                      className={`text-[11px] font-semibold px-2.5 py-1 rounded-full capitalize ${
                        status === 'visited'
                          ? 'bg-[#1B4332] text-white'
                          : status === 'next'
                          ? 'bg-[#C85A32] text-white'
                          : 'bg-[#FAF8F5] text-[#1B4332]'
                      }`}
                    >
                      {status}
                    </span>
                  </button>
                );
              })}
            </div>
          </>
        )}

        {/* PARKS TAB */}
        {activeTab === 'parks' && (
          <>
            <section className="bg-[#1B4332] text-[#FAF8F5] rounded-3xl p-6 sm:p-8 topo-bg">
              <p className="text-xs uppercase tracking-widest text-[#D4A373] font-semibold">National Park Passport</p>
              <h2 className="font-serif text-3xl font-bold mt-1 tabular-nums">{visitedParksCount} of 63 Parks Stamped</h2>
              <div className="mt-4 flex flex-col sm:flex-row gap-3">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 absolute left-3.5 top-3.5 text-[#1B4332]/50" aria-hidden="true" />
                  <input
                    type="search"
                    aria-label="Search National Parks by name, state, or region"
                    value={parkSearch}
                    onChange={(e) => setParkSearch(e.target.value)}
                    placeholder="Search park, state, or region..."
                    className="w-full min-h-[44px] pl-10 pr-4 py-2.5 rounded-xl bg-white text-[#1F2933] text-sm focus:outline-none"
                  />
                </div>
                <div className="flex gap-2">
                  {['all', 'visited', 'remaining'].map((f) => (
                    <button
                      key={f}
                      type="button"
                      aria-pressed={parkFilter === f}
                      onClick={() => setParkFilter(f)}
                      className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-semibold capitalize ${
                        parkFilter === f ? 'bg-[#C85A32] text-white' : 'bg-white/15 text-white'
                      }`}
                    >
                      {f}
                    </button>
                  ))}
                </div>
              </div>
            </section>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {filteredParks.map((park) => {
                const visited = !!data.parks[park.id]?.visited;
                return (
                  <button
                    key={park.id}
                    type="button"
                    aria-pressed={visited}
                    onClick={() => togglePark(park.id)}
                    className={`text-left p-4 rounded-2xl border transition flex items-center justify-between gap-3 ${
                      visited
                        ? 'bg-[#1B4332] text-white border-[#1B4332]'
                        : 'bg-white text-[#1F2933] border-[#1B4332]/10 hover:border-[#C85A32]'
                    }`}
                  >
                    <div>
                      <div className="font-serif font-bold text-base">{park.name}</div>
                      <div className={`text-xs mt-0.5 ${visited ? 'text-white/80' : 'text-[#1F2933]/70'}`}>
                        {park.state} · {park.region} · {park.season}
                      </div>
                    </div>
                    <div
                      className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
                        visited ? 'bg-[#C85A32] text-white' : 'bg-[#FAF8F5] text-[#1B4332]/40'
                      }`}
                      aria-hidden="true"
                    >
                      <Check className="w-4 h-4" />
                    </div>
                  </button>
                );
              })}
            </div>
          </>
        )}

        {/* LEADERBOARD TAB */}
        {activeTab === 'leaderboard' && (
          <LeaderboardView
            currentUserProfile={currentUserProfile}
            explorers={leaderboardExplorers}
            followingIds={data.followingIds || EMPTY_ARRAY}
            nextStateCodes={nextStateCodes}
            onToggleFollow={toggleFollow}
            onImportFriend={importFriendProfile}
            onRemoveFriend={removeImportedFriend}
            onToggleVisibility={toggleLeaderboardVisibility}
            onToggleStateNext={toggleStateNextFromComparison}
            onTogglePark={toggleParkFromComparison}
            onNavigateTab={setActiveTab}
            showToast={showToast}
          />
        )}

        {/* OPTIMIZER TAB */}
        {activeTab === 'optimizer' && (
          <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
            <section className="lg:col-span-2 bg-white rounded-3xl p-6 border border-[#1B4332]/10 space-y-5">
              <div>
                <p className="text-xs uppercase tracking-widest text-[#C85A32] font-semibold">
                  TPA / PIE Travel Optimizer
                </p>
                <h2 className="font-serif text-2xl font-bold text-[#1B4332] mt-1">Plan Your Next State</h2>
              </div>

              <div>
                <label
                  htmlFor="opt-target-state"
                  className="block text-xs font-semibold uppercase text-[#1B4332]/75 mb-1.5"
                >
                  Target State
                </label>
                <select
                  id="opt-target-state"
                  value={effectiveOptTarget}
                  onChange={(e) => setOptTarget(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-3 rounded-xl bg-[#FAF8F5] border border-[#1B4332]/15 text-sm font-medium"
                >
                  {optimizerStateOptions.map((s) => (
                    <option key={s.code} value={s.code}>
                      {s.name} ({s.code}) {s.nonstop ? '· Nonstop TPA/PIE' : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <span className="block text-xs font-semibold uppercase text-[#1B4332]/75 mb-1.5">
                  Trip Length
                </span>
                <div className="grid grid-cols-3 gap-2">
                  {['3', '4', '5'].map((d) => (
                    <button
                      key={d}
                      type="button"
                      aria-pressed={optDays === d}
                      onClick={() => setOptDays(d)}
                      className={`min-h-[44px] py-2.5 rounded-xl text-sm font-semibold border ${
                        optDays === d
                          ? 'bg-[#1B4332] text-white border-[#1B4332]'
                          : 'bg-[#FAF8F5] text-[#1B4332] border-[#1B4332]/15'
                      }`}
                    >
                      {d} Days
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="block text-xs font-semibold uppercase text-[#1B4332]/75 mb-1.5">
                  Points Currencies
                </span>
                <div className="flex flex-wrap gap-2">
                  {POINTS_OPTIONS.map((pt) => {
                    const active = optPoints.includes(pt);
                    return (
                      <button
                        key={pt}
                        type="button"
                        aria-pressed={active}
                        onClick={() =>
                          setOptPoints((prev) =>
                            prev.includes(pt) ? prev.filter((x) => x !== pt) : [...prev, pt]
                          )
                        }
                        className={`min-h-[38px] px-3 py-1.5 rounded-full text-xs font-semibold transition ${
                          active ? 'bg-[#C85A32] text-white' : 'bg-[#FAF8F5] text-[#1B4332] border border-[#1B4332]/15'
                        }`}
                      >
                        {pt}
                      </button>
                    );
                  })}
                </div>
              </div>

              <button
                type="button"
                onClick={generateTripBrief}
                className="w-full min-h-[44px] py-3.5 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white font-semibold flex items-center justify-center gap-2 transition"
              >
                <Sparkles className="w-4 h-4" aria-hidden="true" /> Generate Trip Brief
              </button>
            </section>

            <section className="lg:col-span-3 space-y-4">
              {generatedBrief ? (
                <div className="bg-white rounded-3xl p-6 border border-[#1B4332]/10 space-y-4">
                  <div className="flex items-start justify-between">
                    <div>
                      <span className="text-xs font-semibold uppercase tracking-wider text-[#C85A32]">
                        {generatedBrief.days}-Day Long Weekend Brief
                      </span>
                      <h3 className="font-serif text-3xl font-bold text-[#1B4332]">
                        {generatedBrief.stateName}
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={saveBrief}
                      className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#FAF8F5] border border-[#1B4332]/15 text-xs font-semibold text-[#1B4332] flex items-center gap-1.5 hover:border-[#C85A32]"
                    >
                      <Bookmark className="w-3.5 h-3.5" aria-hidden="true" /> Save Brief
                    </button>
                  </div>

                  <div className="grid sm:grid-cols-2 gap-3">
                    <div className="p-4 rounded-2xl bg-[#FAF8F5]">
                      <div className="flex items-center gap-2 text-xs font-bold text-[#1B4332] mb-1">
                        <Plane className="w-4 h-4 text-[#C85A32]" aria-hidden="true" /> Flight Routing
                      </div>
                      <p className="text-sm text-[#1F2933]/80">{generatedBrief.flight}</p>
                    </div>
                    <div className="p-4 rounded-2xl bg-[#FAF8F5]">
                      <div className="flex items-center gap-2 text-xs font-bold text-[#1B4332] mb-1">
                        <Mountain className="w-4 h-4 text-[#C85A32]" aria-hidden="true" /> Signature Hike & Window
                      </div>
                      <p className="text-sm text-[#1F2933]/80">
                        {generatedBrief.hike} ({generatedBrief.window})
                      </p>
                    </div>
                    <div className="p-4 rounded-2xl bg-[#FAF8F5]">
                      <div className="flex items-center gap-2 text-xs font-bold text-[#1B4332] mb-1">
                        <Coffee className="w-4 h-4 text-[#C85A32]" aria-hidden="true" /> Coffee & Dining Filter
                      </div>
                      <p className="text-sm text-[#1F2933]/80">{generatedBrief.coffeeAndDining}</p>
                    </div>
                    <div className="p-4 rounded-2xl bg-[#FAF8F5]">
                      <div className="flex items-center gap-2 text-xs font-bold text-[#1B4332] mb-1">
                        <Utensils className="w-4 h-4 text-[#C85A32]" aria-hidden="true" /> Points Strategy
                      </div>
                      <p className="text-sm text-[#1F2933]/80">{generatedBrief.pointsStrategy}</p>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="bg-white rounded-3xl p-10 border border-dashed border-[#1B4332]/20 text-center text-sm text-[#1F2933]/70">
                  Select a remaining state and tap <strong>Generate Trip Brief</strong> to build a tailored itinerary.
                </div>
              )}
            </section>
          </div>
        )}

        {/* PROFILE & DNS TAB */}
        {activeTab === 'profile' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section className="bg-white rounded-3xl p-6 border border-[#1B4332]/10 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="font-serif text-2xl font-bold text-[#1B4332]">Account & Backup</h2>
                  <p className="text-xs text-[#1F2933]/70 mt-0.5">{user.email}</p>
                </div>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl border border-[#1B4332]/15 text-xs font-semibold text-[#1B4332] flex items-center gap-1.5"
                >
                  <LogOut className="w-3.5 h-3.5" aria-hidden="true" /> Sign Out
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-[#1B4332]/10">
                <div>
                  <label
                    htmlFor="profile-display-name"
                    className="block text-[11px] font-semibold uppercase text-[#1B4332]/75 mb-1"
                  >
                    Display Name
                  </label>
                  <input
                    id="profile-display-name"
                    value={data.profile?.name || ''}
                    onChange={(e) => updateProfileField('name', e.target.value.slice(0, 40))}
                    placeholder={defaultNameFromEmail(user.email)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-[#FAF8F5] border border-[#1B4332]/15 text-sm focus:outline-none focus:ring-2 focus:ring-[#1B4332]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="profile-handle"
                    className="block text-[11px] font-semibold uppercase text-[#1B4332]/75 mb-1"
                  >
                    Handle
                  </label>
                  <input
                    id="profile-handle"
                    value={data.profile?.handle || ''}
                    onChange={(e) => updateProfileField('handle', e.target.value.slice(0, 24))}
                    placeholder={defaultHandleFromEmail(user.email)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-[#FAF8F5] border border-[#1B4332]/15 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-[#1B4332]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="profile-airport"
                    className="block text-[11px] font-semibold uppercase text-[#1B4332]/75 mb-1"
                  >
                    Home Airport
                  </label>
                  <input
                    id="profile-airport"
                    value={data.profile?.homeAirport || ''}
                    onChange={(e) =>
                      updateProfileField('homeAirport', e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5))
                    }
                    placeholder="TPA"
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-[#FAF8F5] border border-[#1B4332]/15 text-sm font-mono uppercase focus:outline-none focus:ring-2 focus:ring-[#1B4332]"
                  />
                </div>
              </div>
              <label className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[#FAF8F5] border border-[#1B4332]/10 cursor-pointer">
                <div>
                  <div className="text-xs font-bold text-[#1B4332]">Show on Explorers Field Board</div>
                  <div className="text-[11px] text-[#1F2933]/75">
                    Share your display name & totals with other accounts on this device (never email or notes)
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={data.profile?.isPublic !== false}
                  onChange={toggleLeaderboardVisibility}
                  className="w-4 h-4 accent-[#1B4332] shrink-0"
                />
              </label>
              <div className="flex flex-wrap gap-3 pt-2">
                <button
                  type="button"
                  onClick={exportBackup}
                  className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#1B4332] text-white text-xs font-semibold flex items-center gap-2"
                >
                  <Download className="w-4 h-4" aria-hidden="true" /> Export JSON Backup
                </button>
                <label className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#1B4332]/15 text-[#1B4332] text-xs font-semibold flex items-center gap-2 cursor-pointer focus-within:ring-2 focus-within:ring-[#1B4332]">
                  <Upload className="w-4 h-4" aria-hidden="true" /> Import JSON Backup
                  <input type="file" accept="application/json" onChange={importBackup} className="sr-only" />
                </label>
              </div>
            </section>

            <section className="bg-white rounded-3xl p-6 border border-[#1B4332]/10 space-y-3">
              <h2 className="font-serif text-2xl font-bold text-[#1B4332]">Host on roam50.furqan.one</h2>
              <p className="text-xs text-[#1F2933]/75">
                DNS CNAME record configured in Spaceship for Vercel hosting:
              </p>
              <div className="p-3.5 rounded-2xl bg-[#FAF8F5] border border-[#1B4332]/10 text-xs font-mono space-y-2">
                <div className="flex justify-between items-center gap-2">
                  <span>Type: CNAME | Host: roam50</span>
                  <button
                    type="button"
                    onClick={() => copyText('host', 'roam50')}
                    className="text-[#C85A32] font-sans font-semibold flex items-center gap-1 py-1"
                  >
                    {copiedKey === 'host' ? (
                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    {copiedKey === 'host' ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <div className="flex justify-between items-center gap-2">
                  <span className="truncate">Value: 7f22db70a58920ba.vercel-dns-017.com</span>
                  <button
                    type="button"
                    onClick={() => copyText('val', '7f22db70a58920ba.vercel-dns-017.com')}
                    className="text-[#C85A32] font-sans font-semibold flex items-center gap-1 py-1 shrink-0"
                  >
                    {copiedKey === 'val' ? (
                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    {copiedKey === 'val' ? 'Copied' : 'Copy'}
                  </button>
                </div>
              </div>
            </section>
          </div>
        )}
      </main>

      {/* State Detail Drawer */}
      {selectedState && (
        <div
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setSelectedState(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="state-dialog-title"
            className="w-full sm:max-w-md max-h-[88vh] overflow-y-auto bg-white rounded-t-3xl sm:rounded-3xl p-6 pb-safe space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1 rounded-full bg-[#1B4332]/20 mx-auto -mt-2 sm:hidden" aria-hidden="true" />
            <div className="flex items-start justify-between">
              <div>
                <span className="text-xs font-semibold uppercase tracking-wider text-[#C85A32]">
                  {selectedState.region} · {selectedState.window}
                </span>
                <h3 id="state-dialog-title" className="font-serif text-3xl font-bold text-[#1B4332]">
                  {selectedState.name}
                </h3>
              </div>
              <button
                ref={stateCloseRef}
                type="button"
                onClick={() => setSelectedState(null)}
                aria-label="Close state details"
                className="w-10 h-10 rounded-full bg-[#FAF8F5] text-[#1B4332] flex items-center justify-center"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <p className="text-sm text-[#1F2933]/80">
              <strong>Top Hike:</strong> {selectedState.hike}
            </p>

            <div className="grid grid-cols-3 gap-2">
              {['visited', 'next', 'remaining'].map((st) => {
                const active = (data.states[selectedState.code]?.status || 'remaining') === st;
                return (
                  <button
                    key={st}
                    type="button"
                    aria-pressed={active}
                    onClick={() => updateStateStatus(selectedState.code, st)}
                    className={`min-h-[44px] py-2.5 rounded-xl text-xs font-semibold capitalize border transition ${
                      active
                        ? 'bg-[#1B4332] text-white border-[#1B4332]'
                        : 'bg-[#FAF8F5] text-[#1B4332] border-[#1B4332]/15'
                    }`}
                  >
                    {st}
                  </button>
                );
              })}
            </div>

            <div>
              <label
                htmlFor="state-trip-notes"
                className="block text-xs font-semibold uppercase text-[#1B4332]/75 mb-1"
              >
                Trip Notes
              </label>
              <textarea
                id="state-trip-notes"
                rows={3}
                value={data.states[selectedState.code]?.notes || ''}
                onChange={(e) => updateStateNotes(selectedState.code, e.target.value)}
                placeholder="Cities visited, favorite roasters, hikes..."
                className="w-full p-3 rounded-xl bg-[#FAF8F5] border border-[#1B4332]/15 text-sm focus:outline-none focus:ring-2 focus:ring-[#1B4332]"
              />
            </div>
          </div>
        </div>
      )}

      {/* Toast */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 lg:bottom-6 right-4 z-50 bg-[#1B4332] text-white px-4 py-3 rounded-2xl shadow-xl flex items-center gap-3 text-sm"
        >
          <span>{toast.message}</span>
          {toast.withUndo && (
            <button
              type="button"
              onClick={undoPreset}
              className="px-2.5 py-1 rounded-lg bg-[#C85A32] text-white text-xs font-semibold flex items-center gap-1"
            >
              <RotateCcw className="w-3 h-3" aria-hidden="true" /> Undo
            </button>
          )}
        </div>
      )}

      {/* Mobile Bottom Nav */}
      <nav
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t border-[#1B4332]/10 pb-safe"
        aria-label="Mobile navigation"
      >
        <div className="grid grid-cols-5 px-1 pt-2">
          {MOBILE_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-[44px] flex flex-col items-center justify-center py-1 gap-1 text-[11px] font-semibold ${
                  active ? 'text-[#C85A32]' : 'text-[#1B4332]/70'
                }`}
              >
                <Icon className="w-5 h-5" aria-hidden="true" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
