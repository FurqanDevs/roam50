import React, { useState, useEffect, useMemo, useRef, useCallback, lazy, Suspense } from 'react';
import {
  Map as MapIcon,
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
  X,
  RotateCcw,
  LogOut,
  Search,
  Bookmark,
  Trophy,
  Menu,
  Building2,
  Square,
  CheckSquare,
  ChevronRight,
  Trash2,
  Mail,
  MailCheck,
  Cloud,
  CloudOff,
  RefreshCw,
  Lock,
  Eye,
  EyeOff,
  MessageSquarePlus,
  Clock,
  AlertCircle,
} from 'lucide-react';
import { US_STATES } from './data/statesData';
import { NATIONAL_PARKS } from './data/parksData';
import { TOP_50_CITIES } from './data/citiesData';
import {
  VALID_STATE_CODES,
  VALID_PARK_IDS,
  VALID_CITY_IDS,
  normalizeHandle,
  normalizeAirport,
  sanitizeExplorerProfile,
} from './data/communityData';
import {
  supabase,
  isSupabaseConfigured,
  loadOrCreateCloudAccount,
  syncCloudAccount,
  fetchPublicExplorers,
  setCloudFollow,
  subscribeToExplorersRealtime,
} from './lib/supabase';
import BulkSelectToolbar from './components/BulkSelectToolbar';
import Roam50Logo, { Roam50Mark } from './components/Roam50Logo';
import FeedbackModal from './components/FeedbackModal';
import { INITIAL_FEEDBACK_DRAFT } from './lib/feedbackContext';
import {
  parseAuthRedirectError,
  stripAuthErrorFromUrl,
  mapSupabaseAuthError,
} from './lib/authErrors';
import { useDialogModal } from './hooks/useDialogModal';

const LeaderboardView = lazy(() => import('./components/LeaderboardView'));
const CitiesView = lazy(() => import('./components/CitiesView'));

const LEGACY_STORAGE_KEY = 'roam50_user_data_v1';
const LEGACY_MIGRATED_KEY = 'roam50_legacy_migrated_v1';
const DIRECTORY_KEY = 'roam50_accounts_directory_v1';
const AUTH_USER_KEY = 'roam50_auth_user';
const PENDING_FOLLOW_KEY = 'roam50_pending_follow_handle';

const EMPTY_ARRAY = [];
const EMPTY_OBJECT = {};
const STATE_ITEM_LABEL = { singular: 'state', plural: 'states' };
const PARK_ITEM_LABEL = { singular: 'park', plural: 'parks' };
const VALID_STATE_STATUSES = new Set(['visited', 'next', 'remaining']);

const DEFAULT_DATA = {
  states: {}, // { [code]: { status: 'visited' | 'next' | 'remaining', notes: '' } }
  parks: {}, // { [id]: { visited: boolean, date: '', notes: '' } }
  cities: {}, // { [id]: { visited: boolean, notes: '' } }
  savedBriefs: [],
  profile: {
    name: '',
    handle: '',
    homeAirport: '',
    isPublic: true,
  },
  followingIds: [],
  importedFriends: [],
};

const POINTS_OPTIONS = ['Chase UR', 'Capital One', 'Amex MR', 'Delta SkyMiles', 'Marriott Bonvoy'];

const PRIMARY_TABS = [
  { id: 'states', label: '50 States', shortLabel: 'States', icon: MapIcon },
  { id: 'parks', label: '63 Parks', shortLabel: 'Parks', icon: Trees },
  { id: 'leaderboard', label: 'Explorers', shortLabel: 'Explorers', icon: Trophy },
];

const MORE_TAB_IDS = new Set(['cities', 'optimizer', 'profile']);

const STATE_STATUS_OPTIONS = [
  { id: 'visited', label: 'Visited', activeClass: 'bg-[#1B4332] text-white border-[#1B4332]' },
  { id: 'next', label: 'Next Up', activeClass: 'bg-[#C85A32] text-white border-[#C85A32]' },
  { id: 'remaining', label: 'Remaining', activeClass: 'bg-[#1B4332]/15 text-[#1B4332] border-[#1B4332]' },
];

// O(50) precomputed 8x12 cartogram grid
const CARTOGRAM_GRID = (() => {
  const grid = Array(8 * 12).fill(null);
  for (let i = 0; i < US_STATES.length; i++) {
    const s = US_STATES[i];
    grid[s.row * 12 + s.col] = s;
  }
  return grid;
})();

// Precomputed lowercase search index for National Parks
const PARK_SEARCH_INDEX = new Map(
  NATIONAL_PARKS.map((p) => [p.id, `${p.name} ${p.state} ${p.region}`.toLowerCase()])
);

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

function sanitizeBrief(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const id =
    typeof raw.id === 'number' && Number.isFinite(raw.id)
      ? raw.id
      : typeof raw.id === 'string' && raw.id.trim()
      ? raw.id.trim().slice(0, 48)
      : null;
  const stateName = typeof raw.stateName === 'string' ? raw.stateName.trim().slice(0, 60) : '';
  if (id === null || !stateName) return null;
  const stateCode =
    typeof raw.stateCode === 'string' && VALID_STATE_CODES.has(raw.stateCode.trim().toUpperCase())
      ? raw.stateCode.trim().toUpperCase()
      : '';
  return {
    id,
    stateCode,
    stateName,
    days: typeof raw.days === 'string' || typeof raw.days === 'number' ? String(raw.days).slice(0, 8) : '3',
    flight: typeof raw.flight === 'string' ? raw.flight.slice(0, 500) : '',
    window: typeof raw.window === 'string' ? raw.window.slice(0, 80) : '',
    hike: typeof raw.hike === 'string' ? raw.hike.slice(0, 120) : '',
    pointsStrategy: typeof raw.pointsStrategy === 'string' ? raw.pointsStrategy.slice(0, 500) : '',
    coffeeAndDining: typeof raw.coffeeAndDining === 'string' ? raw.coffeeAndDining.slice(0, 500) : '',
  };
}

function hasRecognizedBackupKey(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
  return (
    (raw.states && typeof raw.states === 'object' && !Array.isArray(raw.states)) ||
    (raw.parks && typeof raw.parks === 'object' && !Array.isArray(raw.parks)) ||
    (raw.cities && typeof raw.cities === 'object' && !Array.isArray(raw.cities)) ||
    (raw.profile && typeof raw.profile === 'object' && !Array.isArray(raw.profile)) ||
    Array.isArray(raw.savedBriefs) ||
    Array.isArray(raw.importedFriends)
  );
}

function sanitizeAccountData(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }

  const cleanStates = {};
  if (raw.states && typeof raw.states === 'object' && !Array.isArray(raw.states)) {
    for (const [code, val] of Object.entries(raw.states)) {
      if (!VALID_STATE_CODES.has(code) || !val || typeof val !== 'object') continue;
      const status = VALID_STATE_STATUSES.has(val.status) ? val.status : 'remaining';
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

  const cleanCities = {};
  if (raw.cities && typeof raw.cities === 'object' && !Array.isArray(raw.cities)) {
    for (const [id, val] of Object.entries(raw.cities)) {
      if (!VALID_CITY_IDS.has(id) || !val || typeof val !== 'object') continue;
      cleanCities[id] = {
        visited: Boolean(val.visited),
        notes: typeof val.notes === 'string' ? val.notes.slice(0, 1000) : '',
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
        : '',
    isPublic: rawProfile.isPublic !== false,
  };

  const cleanFollowing = Array.isArray(raw.followingIds)
    ? [...new Set(raw.followingIds.filter((id) => typeof id === 'string' && id.trim() && !id.startsWith('seed_')))]
    : [];

  const cleanFriends = [];
  const seenFriendIds = new Set();
  if (Array.isArray(raw.importedFriends)) {
    for (let i = 0; i < raw.importedFriends.length; i++) {
      const friend = sanitizeExplorerProfile({ ...raw.importedFriends[i], isImportedFriend: true });
      if (friend && !friend.id.startsWith('seed_') && !seenFriendIds.has(friend.id)) {
        seenFriendIds.add(friend.id);
        cleanFriends.push(friend);
      }
    }
  }

  const cleanBriefs = [];
  const seenBriefIds = new Set();
  if (Array.isArray(raw.savedBriefs)) {
    for (let i = 0; i < raw.savedBriefs.length && cleanBriefs.length < 50; i++) {
      const brief = sanitizeBrief(raw.savedBriefs[i]);
      if (brief && !seenBriefIds.has(brief.id)) {
        seenBriefIds.add(brief.id);
        cleanBriefs.push(brief);
      }
    }
  }

  return {
    states: cleanStates,
    parks: cleanParks,
    cities: cleanCities,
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

function areArraysEqual(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function areDirectoryEntriesEqual(a, b) {
  if (!a || !b) return false;
  return (
    a.id === b.id &&
    a.name === b.name &&
    a.handle === b.handle &&
    a.homeAirport === b.homeAirport &&
    a.isPublic === b.isPublic &&
    areArraysEqual(a.visitedStates, b.visitedStates) &&
    areArraysEqual(a.visitedParks, b.visitedParks) &&
    areArraysEqual(a.visitedCities || EMPTY_ARRAY, b.visitedCities || EMPTY_ARRAY)
  );
}

function ProgressRing({ value, total, color = '#C85A32', size = 28 }) {
  const pct = total > 0 ? Math.min(1, value / total) : 0;
  const r = (size - 6) / 2;
  const c = 2 * Math.PI * r;
  return (
    <svg width={size} height={size} className="-rotate-90 shrink-0" aria-hidden="true">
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

function AuthErrorAlert({ error, onSwitchToPassword }) {
  if (!error || !error.message) return null;
  const isSoftNotice = error.kind === 'rate_limit' || error.kind === 'cooldown';

  return (
    <div
      role={isSoftNotice ? 'status' : 'alert'}
      aria-live={isSoftNotice ? 'polite' : undefined}
      className={`rounded-xl border px-3.5 py-3 text-xs ${
        isSoftNotice
          ? 'bg-amber-50 border-amber-200 text-amber-950'
          : 'bg-red-50 border-red-200 text-red-800'
      }`}
    >
      <div className="flex items-start gap-2.5">
        {isSoftNotice ? (
          <Clock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
        ) : (
          <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
        )}
        <div className="min-w-0 flex-1 space-y-2">
          <p className="font-medium leading-relaxed">{error.message}</p>
          {error.suggestPasswordFallback && typeof onSwitchToPassword === 'function' && (
            <button
              type="button"
              onClick={onSwitchToPassword}
              className={`inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3.5 py-2 rounded-lg text-xs font-semibold border transition ${
                isSoftNotice
                  ? 'border-amber-300 bg-white/90 hover:bg-white text-amber-950'
                  : 'border-red-200 bg-white/90 hover:bg-white text-red-800'
              }`}
            >
              <Lock className="w-3.5 h-3.5" aria-hidden="true" />
              Sign in with Password
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export default function App() {
  const [authLoading, setAuthLoading] = useState(isSupabaseConfigured);
  const [user, setUser] = useState(() => {
    try {
      const saved = localStorage.getItem(AUTH_USER_KEY);
      if (!saved) return null;
      const parsed = JSON.parse(saved);
      if (!parsed?.email) return null;
      // When Supabase is configured, only restore local demo sessions synchronously;
      // real cloud sessions are restored via supabase.auth.getSession().
      if (isSupabaseConfigured && parsed.mode !== 'demo') return null;
      return { ...parsed, email: normalizeEmail(parsed.email) };
    } catch {
      return null;
    }
  });

  const [emailInput, setEmailInput] = useState('');
  const [authMethod, setAuthMethod] = useState('magic'); // 'magic' | 'password'
  const [passwordView, setPasswordView] = useState('signin'); // 'signin' | 'signup' | 'forgot'
  const [passwordInput, setPasswordInput] = useState('');
  const [confirmPasswordInput, setConfirmPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [authNotice, setAuthNotice] = useState(null); // { kind: 'magic' | 'signup' | 'reset', email: string }
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [authError, setAuthError] = useState(null); // null | { kind, code?, message, suggestPasswordFallback? }
  const [authRedirectError, setAuthRedirectError] = useState(() =>
    parseAuthRedirectError(typeof window !== 'undefined' ? window.location : {})
  );
  const [resendCooldown, setResendCooldown] = useState(0);
  const [passwordRecoveryMode, setPasswordRecoveryMode] = useState(false);
  const [recoveryPassword, setRecoveryPassword] = useState('');
  const [recoveryConfirm, setRecoveryConfirm] = useState('');
  const [recoverySaving, setRecoverySaving] = useState(false);
  const [recoveryError, setRecoveryError] = useState('');
  const [profilePasswordOpen, setProfilePasswordOpen] = useState(false);
  const [profileNewPassword, setProfileNewPassword] = useState('');
  const [profileConfirmPassword, setProfileConfirmPassword] = useState('');
  const [profileShowPassword, setProfileShowPassword] = useState(false);
  const [profilePasswordSaving, setProfilePasswordSaving] = useState(false);
  const [profilePasswordError, setProfilePasswordError] = useState('');

  const [cloudReady, setCloudReady] = useState(false);
  const [syncStatus, setSyncStatus] = useState('idle'); // 'idle' | 'syncing' | 'synced' | 'offline' | 'error'
  const [handleError, setHandleError] = useState('');
  const [cloudAvatarColor, setCloudAvatarColor] = useState('#C85A32');
  const [cloudExplorers, setCloudExplorers] = useState([]);
  const [explorersLoading, setExplorersLoading] = useState(false);

  const [activeTab, setActiveTab] = useState('states');
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [feedbackDraft, setFeedbackDraft] = useState(INITIAL_FEEDBACK_DRAFT);

  const [data, setData] = useState(() => (user?.email ? loadAccountData(user.email) : DEFAULT_DATA));
  const [directoryAccounts, setDirectoryAccounts] = useState(loadDirectoryAccounts);

  const [selectedState, setSelectedState] = useState(null);
  const [stateNoteDraft, setStateNoteDraft] = useState('');
  const [stateFilter, setStateFilter] = useState('all');
  const [parkSearch, setParkSearch] = useState('');
  const [parkFilter, setParkFilter] = useState('all');

  const [stateMultiSelect, setStateMultiSelect] = useState(false);
  const [selectedStateCodes, setSelectedStateCodes] = useState(() => new Set());
  const [parkMultiSelect, setParkMultiSelect] = useState(false);
  const [selectedParkIds, setSelectedParkIds] = useState(() => new Set());
  const [citiesBulkBarOpen, setCitiesBulkBarOpen] = useState(false);

  // Granular Undo patch ({ kind: 'states' | 'parks' | 'cities' | 'friends' | 'full', ... })
  const [undoPatch, setUndoPatch] = useState(null);
  const [toast, setToast] = useState(null);

  const [optTarget, setOptTarget] = useState('CO');
  const [optDays, setOptDays] = useState('3');
  const [optPoints, setOptPoints] = useState(['Chase UR', 'Delta SkyMiles', 'Marriott Bonvoy']);
  const [generatedBrief, setGeneratedBrief] = useState(null);

  // Live refs for stable callbacks without re-creating handlers on every data edit
  const dataRef = useRef(data);
  dataRef.current = data;
  const userRef = useRef(user);
  userRef.current = user;
  const userEmailRef = useRef(user?.email || null);
  userEmailRef.current = user?.email || null;
  const confirmedHandleRef = useRef('');
  const lastSyncedCloudDataRef = useRef(null);
  const loadedCloudUserIdRef = useRef(null);

  const lastSavedDataRef = useRef(data);
  const lastSavedDirRef = useRef(directoryAccounts);
  const toastTimerRef = useRef(null);
  const noteDebounceRef = useRef(null);
  const stateDialogRef = useRef(null);
  const stateCloseRef = useRef(null);
  const moreDialogRef = useRef(null);
  const moreMenuCloseRef = useRef(null);
  const desktopMoreBtnRef = useRef(null);
  const mobileMoreBtnRef = useRef(null);
  const profileFeedbackBtnRef = useRef(null);
  const feedbackFallbackFocusRef = useRef(null);
  const loginEmailInputRef = useRef(null);
  const loginPasswordInputRef = useRef(null);
  const demoRedirectToastShownRef = useRef(false);

  const isCloudMode = user?.mode === 'cloud' && Boolean(user?.id) && isSupabaseConfigured;

  // Magic Link resend cooldown countdown
  useEffect(() => {
    if (resendCooldown <= 0) return undefined;
    const id = setTimeout(() => setResendCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearTimeout(id);
  }, [resendCooldown]);

  // Single-pass derivations for States, Parks, Cities
  const { visitedStateCodes, nextStateCodes, remainingStatesCount } = useMemo(() => {
    const visited = [];
    const next = [];
    let remaining = 0;
    for (let i = 0; i < US_STATES.length; i++) {
      const code = US_STATES[i].code;
      const st = data.states[code]?.status || 'remaining';
      if (st === 'visited') visited.push(code);
      else if (st === 'next') next.push(code);
      else remaining++;
    }
    return { visitedStateCodes: visited, nextStateCodes: next, remainingStatesCount: remaining };
  }, [data.states]);

  const visitedParkIds = useMemo(() => {
    const ids = [];
    for (let i = 0; i < NATIONAL_PARKS.length; i++) {
      const id = NATIONAL_PARKS[i].id;
      if (data.parks[id]?.visited) ids.push(id);
    }
    return ids;
  }, [data.parks]);

  const visitedCityIds = useMemo(() => {
    const ids = [];
    const citiesMap = data.cities || EMPTY_OBJECT;
    for (let i = 0; i < TOP_50_CITIES.length; i++) {
      const id = TOP_50_CITIES[i].id;
      if (citiesMap[id]?.visited) ids.push(id);
    }
    return ids;
  }, [data.cities]);

  const currentUserProfile = useMemo(() => {
    const email = user?.email || 'demo@roam50.furqan.one';
    const displayName = (data.profile?.name || '').trim() || defaultNameFromEmail(email);
    const handle = (data.profile?.handle || '').trim()
      ? normalizeHandle(data.profile.handle, displayName)
      : defaultHandleFromEmail(email);
    return {
      id: isCloudMode ? user.id : `acct_${email}`,
      name: displayName,
      handle,
      homeAirport: normalizeAirport(data.profile?.homeAirport, ''),
      isPublic: data.profile?.isPublic !== false,
      avatarColor: isCloudMode ? cloudAvatarColor : '#C85A32',
      isCurrentUser: true,
      isLocalAccount: !isCloudMode,
      isCloudAccount: isCloudMode,
      visitedStates: visitedStateCodes,
      visitedParks: visitedParkIds,
      visitedCities: visitedCityIds,
    };
  }, [user?.id, user?.email, isCloudMode, cloudAvatarColor, data.profile, visitedStateCodes, visitedParkIds, visitedCityIds]);

  const showToast = useCallback((message, withUndo = false) => {
    setToast({ message, withUndo });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      setToast(null);
      setUndoPatch(null);
    }, withUndo ? 7000 : 5000);
  }, []);

  // Capture optional ?follow=@handle invite link & strip auth redirect error params cleanly
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const followParam = params.get('follow');
      let searchChanged = false;
      if (followParam && followParam.trim()) {
        sessionStorage.setItem(PENDING_FOLLOW_KEY, normalizeHandle(followParam, 'explorer'));
        params.delete('follow');
        searchChanged = true;
      }
      const nextSearch = searchChanged
        ? params.toString()
          ? `?${params.toString()}`
          : ''
        : window.location.search;
      const stripped = stripAuthErrorFromUrl({
        pathname: window.location.pathname,
        search: nextSearch,
        hash: window.location.hash,
      });
      if (searchChanged || stripped.changed) {
        window.history.replaceState({}, '', stripped.cleanUrl);
      }
    } catch {
      // ignore URL/sessionStorage errors
    }

    if (userRef.current?.mode === 'demo' && authRedirectError && !demoRedirectToastShownRef.current) {
      demoRedirectToastShownRef.current = true;
      setAuthRedirectError(null);
      showToast('That sign-in link expired. Sign out of Demo mode to request a new link.');
    }
    // Intentionally inspect initial redirect state once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showToast]);

  // Supabase Auth session restore & listener (handles Magic Link return seamlessly)
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      setAuthLoading(false);
      return undefined;
    }

    let active = true;

    const applySession = (session, eventName = '') => {
      if (!active) return;
      const hashHasRecovery = Boolean(window.location.hash && window.location.hash.includes('type=recovery'));
      if (eventName === 'PASSWORD_RECOVERY' || (hashHasRecovery && session?.user?.id)) {
        setPasswordRecoveryMode(true);
      }
      if (session?.user?.id) {
        setAuthRedirectError(null);
        setAuthError(null);
      }
      if (session?.user?.id && session.user.email) {
        const cloudUser = {
          id: session.user.id,
          email: normalizeEmail(session.user.email),
          mode: 'cloud',
        };
        try {
          localStorage.removeItem(AUTH_USER_KEY);
        } catch {
          // ignore
        }
        // Clean hash tokens out of address bar after Magic Link / recovery sign-in
        if (window.location.hash && window.location.hash.includes('access_token=')) {
          window.history.replaceState({}, '', `${window.location.pathname}${window.location.search}`);
        }
        setAuthNotice(null);
        setAuthRedirectError(null);
        setAuthError(null);
        setPasswordInput('');
        setConfirmPasswordInput('');
        setUser((prev) =>
          prev?.mode === 'cloud' && prev.id === cloudUser.id && prev.email === cloudUser.email ? prev : cloudUser
        );
      } else {
        loadedCloudUserIdRef.current = null;
        setCloudReady(false);
        setSyncStatus('idle');
        setCloudExplorers([]);
        setPasswordRecoveryMode(false);
        if (userRef.current?.mode !== 'demo') {
          setFeedbackOpen(false);
          setFeedbackDraft(INITIAL_FEEDBACK_DRAFT);
        }
        setUser((prev) => (prev?.mode === 'demo' ? prev : null));
      }
      setAuthLoading(false);
    };

    supabase.auth
      .getSession()
      .then(({ data: sessionData }) => applySession(sessionData?.session || null))
      .catch(() => {
        if (active) setAuthLoading(false);
      });

    const { data: authListener } = supabase.auth.onAuthStateChange((eventName, session) => {
      applySession(session, eventName);
    });

    return () => {
      active = false;
      authListener?.subscription?.unsubscribe();
    };
  }, []);

  // Refresh public explorers from Supabase
  const refreshCloudExplorers = useCallback(async (silent = false) => {
    if (!isSupabaseConfigured || !supabase || userRef.current?.mode !== 'cloud') return;
    setExplorersLoading(true);
    try {
      const rows = await fetchPublicExplorers();
      setCloudExplorers(rows);
    } catch {
      if (!silent) {
        showToast('Could not refresh live explorers — check your connection.');
      }
    } finally {
      setExplorersLoading(false);
    }
  }, [showToast]);

  // Hydrate cloud account & auto-migrate local progress on first cloud sign-in
  useEffect(() => {
    if (!isCloudMode || !user?.id || !user?.email) return undefined;
    if (loadedCloudUserIdRef.current === user.id) return undefined;

    let cancelled = false;
    loadedCloudUserIdRef.current = user.id;
    setCloudReady(false);
    setSyncStatus('syncing');
    setHandleError('');

    // Show cached local data immediately while cloud loads
    const cachedLocal = loadAccountData(user.email);
    lastSavedDataRef.current = cachedLocal;
    setData(cachedLocal);

    loadOrCreateCloudAccount({
      userId: user.id,
      email: user.email,
      defaultName: defaultNameFromEmail(user.email),
      defaultHandle: defaultHandleFromEmail(user.email),
      localFallbackData: cachedLocal,
      sanitizeAccountData,
    })
      .then((res) => {
        if (cancelled) return;
        const hydrated = res.data || DEFAULT_DATA;
        confirmedHandleRef.current = res.confirmedHandle || hydrated.profile?.handle || '';
        setCloudAvatarColor(res.avatarColor || '#C85A32');
        lastSyncedCloudDataRef.current = hydrated;
        lastSavedDataRef.current = hydrated;
        setData(hydrated);
        try {
          localStorage.setItem(accountStorageKey(user.email), JSON.stringify(hydrated));
        } catch {
          // ignore
        }
        setCloudReady(true);
        setSyncStatus('synced');
        if (res.migratedFromLocal) {
          showToast('Synced your existing local progress to your Roam50 cloud account!');
        } else if (res.handleAdjusted) {
          showToast(`Cloud account ready! Assigned handle ${res.confirmedHandle} (customizable in Profile).`);
        }
        refreshCloudExplorers(true);
      })
      .catch(() => {
        if (cancelled) return;
        loadedCloudUserIdRef.current = null;
        setSyncStatus('offline');
        showToast('Using cached progress offline — cloud sync will retry when reconnected.');
      });

    return () => {
      cancelled = true;
    };
  }, [isCloudMode, user?.id, user?.email, showToast, refreshCloudExplorers]);

  // Subscribe to Realtime updates on public.explorers while signed in to Cloud
  useEffect(() => {
    if (!isCloudMode || !cloudReady) return undefined;

    const unsubscribe = subscribeToExplorersRealtime(
      (updatedExplorer) => {
        setCloudExplorers((prev) => {
          const idx = prev.findIndex((ex) => ex.id === updatedExplorer.id);
          if (idx === -1) return [updatedExplorer, ...prev];
          const next = [...prev];
          next[idx] = updatedExplorer;
          return next;
        });
      },
      (removedId) => {
        setCloudExplorers((prev) => prev.filter((ex) => ex.id !== removedId));
      }
    );

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        refreshCloudExplorers(true);
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      unsubscribe();
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [isCloudMode, cloudReady, refreshCloudExplorers]);

  // Process pending ?follow=@handle invite link once cloud explorers are loaded
  useEffect(() => {
    if (!isCloudMode || !cloudReady || cloudExplorers.length === 0) return;
    let targetHandle = '';
    try {
      targetHandle = sessionStorage.getItem(PENDING_FOLLOW_KEY) || '';
    } catch {
      return;
    }
    if (!targetHandle) return;

    const match = cloudExplorers.find(
      (ex) => ex.id !== user.id && ex.handle.toLowerCase() === targetHandle.toLowerCase()
    );
    if (!match) return;

    try {
      sessionStorage.removeItem(PENDING_FOLLOW_KEY);
    } catch {
      // ignore
    }

    setActiveTab('leaderboard');
    const alreadyFollowing = (dataRef.current.followingIds || EMPTY_ARRAY).includes(match.id);
    if (!alreadyFollowing) {
      setData((prev) => ({
        ...prev,
        followingIds: [...new Set([...(prev.followingIds || EMPTY_ARRAY), match.id])],
      }));
      setCloudFollow(user.id, match.id, true);
      showToast(`Now following ${match.name} (${match.handle}) on your Field Board!`);
    } else {
      showToast(`Viewing ${match.name} (${match.handle}) on your Field Board.`);
    }
  }, [isCloudMode, cloudReady, cloudExplorers, user?.id, showToast]);

  // Debounced per-account local cache persistence with pagehide flush
  useEffect(() => {
    if (!user?.email) return undefined;
    if (lastSavedDataRef.current === data) return undefined;

    const email = user.email;
    const timer = setTimeout(() => {
      try {
        localStorage.setItem(accountStorageKey(email), JSON.stringify(data));
        lastSavedDataRef.current = data;
      } catch {
        // ignore storage errors
      }
    }, 250);

    const flush = () => {
      try {
        localStorage.setItem(accountStorageKey(email), JSON.stringify(dataRef.current));
        lastSavedDataRef.current = dataRef.current;
      } catch {
        // ignore storage errors
      }
    };

    window.addEventListener('pagehide', flush);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('pagehide', flush);
    };
  }, [data, user?.email]);

  // Debounced Cloud sync to Supabase (skips initial hydrated snapshot)
  useEffect(() => {
    if (!isCloudMode || !cloudReady || !user?.id) return undefined;
    if (lastSyncedCloudDataRef.current === data) return undefined;

    let cancelled = false;
    setSyncStatus('syncing');

    const timer = setTimeout(async () => {
      const res = await syncCloudAccount({
        userId: user.id,
        accountData: data,
        displayName: currentUserProfile.name,
        handle: currentUserProfile.handle,
        fallbackHandle: confirmedHandleRef.current,
        homeAirport: currentUserProfile.homeAirport,
        avatarColor: cloudAvatarColor,
      });

      if (cancelled) return;

      if (res.ok) {
        confirmedHandleRef.current = res.confirmedHandle || currentUserProfile.handle;
        lastSyncedCloudDataRef.current = data;
        setHandleError('');
        setSyncStatus('synced');
        // Keep local cloudExplorers cache aligned immediately
        setCloudExplorers((prev) => {
          const filtered = prev.filter((ex) => ex.id !== user.id);
          if (!currentUserProfile.isPublic) return filtered;
          return [
            {
              ...currentUserProfile,
              handle: confirmedHandleRef.current,
              isCurrentUser: false,
            },
            ...filtered,
          ];
        });
      } else if (res.code === 'HANDLE_TAKEN') {
        lastSyncedCloudDataRef.current = data;
        setHandleError(`${res.handle} is already taken — choose another handle.`);
        setSyncStatus('synced');
      } else {
        setSyncStatus('offline');
      }
    }, 600);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [
    isCloudMode,
    cloudReady,
    user?.id,
    data,
    currentUserProfile,
    cloudAvatarColor,
  ]);

  // Sync current account snapshot into local in-memory directory in Demo/Local mode only
  useEffect(() => {
    if (!user?.email || isCloudMode) return;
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
      visitedCities: currentUserProfile.visitedCities,
    };
    setDirectoryAccounts((prev) => {
      if (areDirectoryEntriesEqual(prev[entry.id], entry)) return prev;
      return { ...prev, [entry.id]: entry };
    });
  }, [
    user?.email,
    isCloudMode,
    currentUserProfile.id,
    currentUserProfile.name,
    currentUserProfile.handle,
    currentUserProfile.homeAirport,
    currentUserProfile.isPublic,
    currentUserProfile.visitedStates,
    currentUserProfile.visitedParks,
    currentUserProfile.visitedCities,
  ]);

  // Debounced local directory persistence
  useEffect(() => {
    if (lastSavedDirRef.current === directoryAccounts) return undefined;
    const timer = setTimeout(() => {
      try {
        localStorage.setItem(DIRECTORY_KEY, JSON.stringify(directoryAccounts));
        lastSavedDirRef.current = directoryAccounts;
      } catch {
        // ignore storage errors
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [directoryAccounts]);

  // Keep State Detail Drawer note draft synced when opening a state
  useEffect(() => {
    if (selectedState) {
      setStateNoteDraft(dataRef.current.states[selectedState.code]?.notes || '');
    }
  }, [selectedState]);

  const commitStateNotes = useCallback((code, notes) => {
    const trimmedNotes = notes.slice(0, 2000);
    setData((prev) => {
      const existing = prev.states[code];
      if ((existing?.notes || '') === trimmedNotes) return prev;
      return {
        ...prev,
        states: {
          ...prev.states,
          [code]: { status: existing?.status || 'remaining', notes: trimmedNotes },
        },
      };
    });
  }, []);

  const closeStateDrawer = useCallback(() => {
    if (noteDebounceRef.current) {
      clearTimeout(noteDebounceRef.current);
      noteDebounceRef.current = null;
    }
    if (selectedState) {
      commitStateNotes(selectedState.code, stateNoteDraft);
    }
    setSelectedState(null);
  }, [selectedState, stateNoteDraft, commitStateNotes]);

  const closeMoreMenu = useCallback(() => setMoreMenuOpen(false), []);
  const closeFeedbackModal = useCallback(() => setFeedbackOpen(false), []);
  const resetFeedbackDraft = useCallback(() => setFeedbackDraft(INITIAL_FEEDBACK_DRAFT), []);

  const openFeedbackModal = useCallback((source = 'more') => {
    if (source === 'profile') {
      feedbackFallbackFocusRef.current = profileFeedbackBtnRef.current;
    } else {
      const desktopVisible =
        desktopMoreBtnRef.current && desktopMoreBtnRef.current.offsetParent !== null;
      feedbackFallbackFocusRef.current = desktopVisible
        ? desktopMoreBtnRef.current
        : mobileMoreBtnRef.current;
    }
    setMoreMenuOpen(false);
    setFeedbackOpen(true);
  }, []);

  const handleFeedbackSuccess = useCallback(
    (category) => {
      if (category === 'bug') {
        showToast('Thanks for the bug report—we’ll take a look!');
      } else if (category === 'idea') {
        showToast('Thanks for the idea—added to our Roam50 field notes!');
      } else if (category === 'data') {
        showToast('Thanks for the data tip—we’ll verify and update it!');
      } else {
        showToast('Thanks for sharing your feedback!');
      }
    },
    [showToast]
  );

  useDialogModal({
    isOpen: Boolean(selectedState) && !moreMenuOpen && !feedbackOpen,
    onClose: closeStateDrawer,
    dialogRef: stateDialogRef,
    initialFocusRef: stateCloseRef,
  });

  useDialogModal({
    isOpen: moreMenuOpen,
    onClose: closeMoreMenu,
    dialogRef: moreDialogRef,
    initialFocusRef: moreMenuCloseRef,
  });

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      if (noteDebounceRef.current) clearTimeout(noteDebounceRef.current);
    };
  }, []);

  const navigateToTab = useCallback(
    (tabId) => {
      setActiveTab(tabId);
      setMoreMenuOpen(false);
      setStateMultiSelect(false);
      setSelectedStateCodes(new Set());
      setParkMultiSelect(false);
      setSelectedParkIds(new Set());
      if (tabId === 'leaderboard' && userRef.current?.mode === 'cloud') {
        refreshCloudExplorers(true);
      }
    },
    [refreshCloudExplorers]
  );

  const completeLocalFallbackLogin = (email) => {
    const u = { email, mode: 'demo' };
    try {
      localStorage.setItem(AUTH_USER_KEY, JSON.stringify(u));
    } catch {
      // ignore
    }
    const loaded = loadAccountData(email);
    lastSavedDataRef.current = loaded;
    setUser(u);
    setData(loaded);
    setEmailInput('');
    setPasswordInput('');
    setConfirmPasswordInput('');
  };

  const applyMappedAuthError = (error, context) => {
    const mapped = mapSupabaseAuthError(error, context);
    setAuthError(mapped);
    if (mapped.retryAfterSeconds) {
      setResendCooldown((prev) => Math.max(prev, mapped.retryAfterSeconds));
    }
  };

  const sendMagicLink = async (emailRaw) => {
    const email = normalizeEmail(emailRaw);
    if (!email) return;

    if (!isSupabaseConfigured || !supabase) {
      completeLocalFallbackLogin(email);
      return;
    }

    setAuthSubmitting(true);
    setAuthError(null);
    try {
      const { error } = await supabase.auth.signInWithOtp({
        email,
        options: {
          emailRedirectTo: window.location.origin,
          shouldCreateUser: true,
        },
      });
      if (error) {
        applyMappedAuthError(error, 'magic');
        return;
      }
      setAuthNotice({ kind: 'magic', email });
      setResendCooldown(60);
    } catch (err) {
      applyMappedAuthError(err, 'magic');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const sendPasswordReset = async (emailRaw) => {
    const email = normalizeEmail(emailRaw);
    if (!email) {
      setAuthError({
        kind: 'auth',
        message: 'Enter your email address first so we know where to send the reset link.',
        suggestPasswordFallback: false,
      });
      return;
    }
    if (!isSupabaseConfigured || !supabase) {
      setAuthError({
        kind: 'auth',
        message: 'Password reset requires cloud sync to be configured.',
        suggestPasswordFallback: false,
      });
      return;
    }

    setAuthSubmitting(true);
    setAuthError(null);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: window.location.origin,
      });
      if (error) {
        applyMappedAuthError(error, 'reset');
        return;
      }
      setAuthNotice({ kind: 'reset', email });
      setResendCooldown(60);
    } catch (err) {
      applyMappedAuthError(err, 'reset');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const resendSignupConfirmation = async (emailRaw) => {
    const email = normalizeEmail(emailRaw);
    if (!email || !isSupabaseConfigured || !supabase) return;

    setAuthSubmitting(true);
    setAuthError(null);
    try {
      const { error } = await supabase.auth.resend({
        type: 'signup',
        email,
        options: { emailRedirectTo: window.location.origin },
      });
      if (error) {
        applyMappedAuthError(error, 'resend');
        return;
      }
      setResendCooldown(60);
    } catch (err) {
      applyMappedAuthError(err, 'resend');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handlePasswordSubmit = async () => {
    const email = normalizeEmail(emailInput);
    if (!email) return;

    if (passwordView === 'forgot') {
      await sendPasswordReset(email);
      return;
    }

    if (!isSupabaseConfigured || !supabase) {
      completeLocalFallbackLogin(email);
      return;
    }

    if (!passwordInput) {
      setAuthError({
        kind: 'auth',
        message: 'Please enter your password.',
        suggestPasswordFallback: false,
      });
      return;
    }

    if (passwordView === 'signup') {
      if (passwordInput.length < 8) {
        setAuthError({
          kind: 'auth',
          message: 'Password must be at least 8 characters long.',
          suggestPasswordFallback: false,
        });
        return;
      }
      if (passwordInput !== confirmPasswordInput) {
        setAuthError({
          kind: 'auth',
          message: 'Passwords do not match.',
          suggestPasswordFallback: false,
        });
        return;
      }
      setAuthSubmitting(true);
      setAuthError(null);
      try {
        const { data: signUpData, error } = await supabase.auth.signUp({
          email,
          password: passwordInput,
          options: {
            emailRedirectTo: window.location.origin,
          },
        });
        if (error) {
          applyMappedAuthError(error, 'signup');
          return;
        }
        setPasswordInput('');
        setConfirmPasswordInput('');
        // If email confirmation is disabled, Supabase returns an active session immediately
        if (signUpData?.session) {
          return;
        }
        // Supabase returns empty identities when an account already exists (anti-enumeration)
        if (signUpData?.user && Array.isArray(signUpData.user.identities) && signUpData.user.identities.length === 0) {
          setAuthError({
            kind: 'auth',
            code: 'user_exists',
            message:
              'An account with this email already exists. Try signing in with Password, using Forgot Password, or signing in with a Magic Link.',
            suggestPasswordFallback: false,
          });
          setPasswordView('signin');
          return;
        }
        setAuthNotice({ kind: 'signup', email });
        setResendCooldown(60);
      } catch (err) {
        applyMappedAuthError(err, 'signup');
      } finally {
        setAuthSubmitting(false);
      }
      return;
    }

    // Sign in with existing email + password
    setAuthSubmitting(true);
    setAuthError(null);
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email,
        password: passwordInput,
      });
      if (error) {
        applyMappedAuthError(error, 'signin');
        return;
      }
      setPasswordInput('');
    } catch (err) {
      applyMappedAuthError(err, 'signin');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleRequestFreshLink = () => {
    setAuthRedirectError(null);
    setAuthError(null);
    setAuthMethod('magic');
    setPasswordInput('');
    setConfirmPasswordInput('');
    requestAnimationFrame(() => {
      loginEmailInputRef.current?.focus();
    });
  };

  const handleFallbackToPassword = () => {
    const preservedEmail = emailInput.trim() || authNotice?.email || '';
    if (preservedEmail && !emailInput.trim()) {
      setEmailInput(preservedEmail);
    }
    setAuthNotice(null);
    setAuthRedirectError(null);
    setAuthError(null);
    setAuthMethod('password');
    setPasswordView('signin');
    requestAnimationFrame(() => {
      if (preservedEmail) {
        loginPasswordInputRef.current?.focus();
      } else {
        loginEmailInputRef.current?.focus();
      }
    });
  };

  const handleDismissRedirectError = () => {
    setAuthRedirectError(null);
    requestAnimationFrame(() => {
      loginEmailInputRef.current?.focus();
    });
  };

  const handleLogin = (e) => {
    e.preventDefault();
    setAuthRedirectError(null);
    if (authMethod === 'password') {
      handlePasswordSubmit();
    } else {
      sendMagicLink(emailInput);
    }
  };

  const handleCompletePasswordRecovery = async (e) => {
    e.preventDefault();
    if (!supabase) return;
    if (recoveryPassword.length < 8) {
      setRecoveryError('Password must be at least 8 characters long.');
      return;
    }
    if (recoveryPassword !== recoveryConfirm) {
      setRecoveryError('Passwords do not match.');
      return;
    }
    setRecoverySaving(true);
    setRecoveryError('');
    try {
      const { error } = await supabase.auth.updateUser({ password: recoveryPassword });
      if (error) {
        setRecoveryError(mapSupabaseAuthError(error, 'recovery').message);
        return;
      }
      setRecoveryPassword('');
      setRecoveryConfirm('');
      setPasswordRecoveryMode(false);
      showToast('Password updated! You can now sign in with email & password.');
    } catch (err) {
      setRecoveryError(mapSupabaseAuthError(err, 'recovery').message);
    } finally {
      setRecoverySaving(false);
    }
  };

  const handleProfilePasswordUpdate = async (e) => {
    e.preventDefault();
    if (!supabase || !isCloudMode) return;
    if (profileNewPassword.length < 8) {
      setProfilePasswordError('Password must be at least 8 characters long.');
      return;
    }
    if (profileNewPassword !== profileConfirmPassword) {
      setProfilePasswordError('Passwords do not match.');
      return;
    }
    setProfilePasswordSaving(true);
    setProfilePasswordError('');
    try {
      const { error } = await supabase.auth.updateUser({ password: profileNewPassword });
      if (error) {
        setProfilePasswordError(mapSupabaseAuthError(error, 'profile_password').message);
        return;
      }
      setProfileNewPassword('');
      setProfileConfirmPassword('');
      setProfileShowPassword(false);
      setProfilePasswordOpen(false);
      showToast('Password saved! You can now sign in with Password or Magic Link.');
    } catch (err) {
      setProfilePasswordError(mapSupabaseAuthError(err, 'profile_password').message);
    } finally {
      setProfilePasswordSaving(false);
    }
  };

  const handleDemoLogin = () => {
    const email = 'demo@roam50.furqan.one';
    const u = { email, mode: 'demo' };
    try {
      localStorage.setItem(AUTH_USER_KEY, JSON.stringify(u));
    } catch {
      // ignore storage errors
    }
    const loaded = loadAccountData(email);
    lastSavedDataRef.current = loaded;
    setAuthRedirectError(null);
    setAuthError(null);
    setUser(u);
    setData(loaded);
  };

  const handleLogout = async () => {
    // Flush any pending local cache before signing out
    if (userEmailRef.current && lastSavedDataRef.current !== dataRef.current) {
      try {
        localStorage.setItem(accountStorageKey(userEmailRef.current), JSON.stringify(dataRef.current));
      } catch {
        // ignore storage errors
      }
    }
    if (isCloudMode && supabase) {
      try {
        // Flush any unsynced edits before ending session on this device
        if (cloudReady && lastSyncedCloudDataRef.current !== dataRef.current) {
          await syncCloudAccount({
            userId: user.id,
            accountData: dataRef.current,
            displayName: currentUserProfile.name,
            handle: currentUserProfile.handle,
            fallbackHandle: confirmedHandleRef.current,
            homeAirport: currentUserProfile.homeAirport,
            avatarColor: cloudAvatarColor,
          });
        }
        await supabase.auth.signOut({ scope: 'local' });
      } catch {
        // proceed with local cleanup even if offline
      }
    }
    try {
      localStorage.removeItem(AUTH_USER_KEY);
    } catch {
      // ignore storage errors
    }
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    loadedCloudUserIdRef.current = null;
    confirmedHandleRef.current = '';
    lastSyncedCloudDataRef.current = null;
    lastSavedDataRef.current = DEFAULT_DATA;
    setCloudReady(false);
    setSyncStatus('idle');
    setHandleError('');
    setCloudExplorers([]);
    setUser(null);
    setData(DEFAULT_DATA);
    setSelectedState(null);
    setMoreMenuOpen(false);
    setFeedbackOpen(false);
    setFeedbackDraft(INITIAL_FEEDBACK_DRAFT);
    setStateMultiSelect(false);
    setSelectedStateCodes(new Set());
    setParkMultiSelect(false);
    setSelectedParkIds(new Set());
    setStateFilter('all');
    setParkSearch('');
    setParkFilter('all');
    setUndoPatch(null);
    setToast(null);
    setGeneratedBrief(null);
    setEmailInput('');
    setPasswordInput('');
    setConfirmPasswordInput('');
    setShowPassword(false);
    setAuthNotice(null);
    setAuthRedirectError(null);
    setAuthError(null);
    setPasswordRecoveryMode(false);
    setRecoveryPassword('');
    setRecoveryConfirm('');
    setRecoveryError('');
    setProfilePasswordOpen(false);
    setProfileNewPassword('');
    setProfileConfirmPassword('');
    setProfilePasswordError('');
    setActiveTab('states');
  };

  // Granular Undo: restores only the keys mutated by the bulk/comparison action
  const handleUndo = useCallback(() => {
    if (!undoPatch) return;
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }

    setData((prev) => {
      if (undoPatch.kind === 'full') {
        return undoPatch.snapshot;
      }
      if (undoPatch.kind === 'friends') {
        return {
          ...prev,
          importedFriends: undoPatch.importedFriends,
          followingIds: undoPatch.followingIds,
        };
      }
      const field = undoPatch.kind; // 'states' | 'parks' | 'cities'
      const restored = { ...(prev[field] || EMPTY_OBJECT) };
      for (const [key, prevVal] of Object.entries(undoPatch.previousEntries)) {
        if (prevVal === undefined) {
          delete restored[key];
        } else {
          // Preserve any notes written after the bulk action while restoring status/visited
          const currentNotes = restored[key]?.notes;
          restored[key] =
            currentNotes !== undefined && prevVal.notes !== currentNotes
              ? { ...prevVal, notes: currentNotes }
              : prevVal;
        }
      }
      return { ...prev, [field]: restored };
    });

    setUndoPatch(null);
    setToast(null);
  }, [undoPatch]);

  const updateStateStatus = useCallback((code, status) => {
    setData((prev) => ({
      ...prev,
      states: {
        ...prev.states,
        [code]: { ...(prev.states[code] || {}), status },
      },
    }));
  }, []);

  const bulkUpdateStates = useCallback(
    (codes, status) => {
      if (!codes || codes.length === 0) return;
      const previousEntries = {};
      const currentStates = dataRef.current.states;
      for (let i = 0; i < codes.length; i++) {
        const code = codes[i];
        previousEntries[code] = currentStates[code];
      }
      setUndoPatch({ kind: 'states', previousEntries });
      setData((prev) => {
        const nextStates = { ...prev.states };
        for (let i = 0; i < codes.length; i++) {
          const code = codes[i];
          nextStates[code] = { ...(nextStates[code] || {}), status };
        }
        return { ...prev, states: nextStates };
      });
      const label = status === 'visited' ? 'visited' : status === 'next' ? 'Next Up' : 'remaining';
      showToast(`Marked ${codes.length} ${codes.length === 1 ? 'state' : 'states'} as ${label}.`, true);
    },
    [showToast]
  );

  const handleStateNoteChange = (val) => {
    const nextVal = val.slice(0, 2000);
    setStateNoteDraft(nextVal);
    if (!selectedState) return;
    const code = selectedState.code;
    if (noteDebounceRef.current) clearTimeout(noteDebounceRef.current);
    noteDebounceRef.current = setTimeout(() => {
      commitStateNotes(code, nextVal);
    }, 400);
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

  const bulkUpdateParks = useCallback(
    (ids, visited) => {
      if (!ids || ids.length === 0) return;
      const previousEntries = {};
      const currentParks = dataRef.current.parks;
      for (let i = 0; i < ids.length; i++) {
        previousEntries[ids[i]] = currentParks[ids[i]];
      }
      setUndoPatch({ kind: 'parks', previousEntries });
      setData((prev) => {
        const nextParks = { ...prev.parks };
        for (let i = 0; i < ids.length; i++) {
          const id = ids[i];
          nextParks[id] = { ...(nextParks[id] || {}), visited };
        }
        return { ...prev, parks: nextParks };
      });
      showToast(
        visited
          ? `Stamped ${ids.length} National ${ids.length === 1 ? 'Park' : 'Parks'} as visited.`
          : `Marked ${ids.length} National ${ids.length === 1 ? 'Park' : 'Parks'} as remaining.`,
        true
      );
    },
    [showToast]
  );

  const toggleCity = useCallback((id) => {
    setData((prev) => {
      const current = prev.cities?.[id]?.visited || false;
      return {
        ...prev,
        cities: {
          ...(prev.cities || {}),
          [id]: { ...(prev.cities?.[id] || {}), visited: !current },
        },
      };
    });
  }, []);

  const bulkUpdateCities = useCallback(
    (ids, visited) => {
      if (!ids || ids.length === 0) return;
      const previousEntries = {};
      const currentCities = dataRef.current.cities || EMPTY_OBJECT;
      for (let i = 0; i < ids.length; i++) {
        previousEntries[ids[i]] = currentCities[ids[i]];
      }
      setUndoPatch({ kind: 'cities', previousEntries });
      setData((prev) => {
        const nextCities = { ...(prev.cities || {}) };
        for (let i = 0; i < ids.length; i++) {
          const id = ids[i];
          nextCities[id] = { ...(nextCities[id] || {}), visited };
        }
        return { ...prev, cities: nextCities };
      });
      showToast(
        visited
          ? `Marked ${ids.length} metro ${ids.length === 1 ? 'city' : 'cities'} as visited.`
          : `Marked ${ids.length} metro ${ids.length === 1 ? 'city' : 'cities'} as remaining.`,
        true
      );
    },
    [showToast]
  );

  const toggleParkFromComparison = useCallback(
    (id, name) => {
      const prevEntry = dataRef.current.parks[id];
      const wasVisited = Boolean(prevEntry?.visited);
      setUndoPatch({ kind: 'parks', previousEntries: { [id]: prevEntry } });
      togglePark(id);
      showToast(wasVisited ? `Removed ${name} stamp.` : `Stamped ${name} National Park!`, true);
    },
    [togglePark, showToast]
  );

  const toggleCityFromComparison = useCallback(
    (id, name) => {
      const prevEntry = (dataRef.current.cities || EMPTY_OBJECT)[id];
      const wasVisited = Boolean(prevEntry?.visited);
      setUndoPatch({ kind: 'cities', previousEntries: { [id]: prevEntry } });
      toggleCity(id);
      showToast(wasVisited ? `Removed ${name} from visited cities.` : `Marked ${name} as visited!`, true);
    },
    [toggleCity, showToast]
  );

  const visitedStatesCount = visitedStateCodes.length;
  const visitedParksCount = visitedParkIds.length;
  const visitedCitiesCount = visitedCityIds.length;

  const leaderboardExplorers = useMemo(() => {
    const imported = Array.isArray(data.importedFriends) ? data.importedFriends : EMPTY_ARRAY;
    if (isCloudMode) {
      const othersFromCloud = cloudExplorers.filter(
        (acct) => acct && acct.id !== currentUserProfile.id && acct.isPublic !== false
      );
      const cloudHandles = new Set(othersFromCloud.map((ex) => ex.handle.toLowerCase()));
      const uniqueImported = imported.filter(
        (f) => f && !cloudHandles.has((f.handle || '').toLowerCase())
      );
      return [
        ...(currentUserProfile.isPublic ? [currentUserProfile] : []),
        ...othersFromCloud,
        ...uniqueImported,
      ];
    }
    const othersFromDirectory = Object.values(directoryAccounts).filter(
      (acct) => acct && acct.id !== currentUserProfile.id && acct.isPublic !== false
    );
    return [
      ...(currentUserProfile.isPublic ? [currentUserProfile] : []),
      ...othersFromDirectory,
      ...imported,
    ];
  }, [isCloudMode, cloudExplorers, directoryAccounts, currentUserProfile, data.importedFriends]);

  const toggleFollow = useCallback(
    (id) => {
      const current = dataRef.current.followingIds || EMPTY_ARRAY;
      const exists = current.includes(id);
      const shouldFollow = !exists;

      setData((prev) => {
        const prevList = prev.followingIds || EMPTY_ARRAY;
        return {
          ...prev,
          followingIds: shouldFollow
            ? [...new Set([...prevList, id])]
            : prevList.filter((x) => x !== id),
        };
      });

      const activeUser = userRef.current;
      if (activeUser?.mode === 'cloud' && activeUser.id && !id.startsWith('friend_') && !id.startsWith('acct_')) {
        setCloudFollow(activeUser.id, id, shouldFollow).then((res) => {
          if (!res.ok) {
            // Roll back optimistic toggle if cloud write failed
            setData((prev) => {
              const prevList = prev.followingIds || EMPTY_ARRAY;
              return {
                ...prev,
                followingIds: exists
                  ? [...new Set([...prevList, id])]
                  : prevList.filter((x) => x !== id),
              };
            });
            showToast('Could not update follow status — please check your connection.');
          }
        });
      }
    },
    [showToast]
  );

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
      setUndoPatch({
        kind: 'friends',
        importedFriends: dataRef.current.importedFriends || EMPTY_ARRAY,
        followingIds: dataRef.current.followingIds || EMPTY_ARRAY,
      });
      setData((prev) => ({
        ...prev,
        importedFriends: (prev.importedFriends || EMPTY_ARRAY).filter((f) => f.id !== id),
        followingIds: (prev.followingIds || EMPTY_ARRAY).filter((x) => x !== id),
      }));
      showToast(`Removed ${name} from your Field Board.`, true);
    },
    [showToast]
  );

  const toggleLeaderboardVisibility = useCallback(() => {
    const nextPublic = dataRef.current.profile?.isPublic === false;
    setData((prev) => ({
      ...prev,
      profile: { ...(prev.profile || {}), isPublic: nextPublic },
    }));
    showToast(
      nextPublic
        ? userRef.current?.mode === 'cloud'
          ? 'Discoverable Mode on — other explorers can now find and follow you live.'
          : 'Your profile is now shown on this device’s Field Board.'
        : 'Private Mode enabled — your profile is hidden from other explorers.'
    );
  }, [showToast]);

  const updateProfileField = (field, value) => {
    if (field === 'handle') setHandleError('');
    setData((prev) => ({
      ...prev,
      profile: { ...(prev.profile || {}), [field]: value },
    }));
  };

  const toggleStateNextFromComparison = useCallback(
    (code, name) => {
      const prevEntry = dataRef.current.states[code];
      const isAlreadyNext = prevEntry?.status === 'next';
      setUndoPatch({ kind: 'states', previousEntries: { [code]: prevEntry } });
      updateStateStatus(code, isAlreadyNext ? 'remaining' : 'next');
      showToast(
        isAlreadyNext
          ? `Removed ${name} from Next Up.`
          : `Bookmarked ${name} as Next Up in your 50-State Atlas.`,
        true
      );
    },
    [updateStateStatus, showToast]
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
    if (stateFilter === 'all') return US_STATES;
    return US_STATES.filter((s) => (data.states[s.code]?.status || 'remaining') === stateFilter);
  }, [data.states, stateFilter]);

  const filteredStateCodeSet = useMemo(() => new Set(filteredStates.map((s) => s.code)), [filteredStates]);

  const filteredParks = useMemo(() => {
    const q = parkSearch.trim().toLowerCase();
    return NATIONAL_PARKS.filter((p) => {
      const visited = Boolean(data.parks[p.id]?.visited);
      if (parkFilter === 'visited' && !visited) return false;
      if (parkFilter === 'remaining' && visited) return false;
      if (q && !PARK_SEARCH_INDEX.get(p.id).includes(q)) return false;
      return true;
    });
  }, [data.parks, parkFilter, parkSearch]);

  // Prune selections whenever filteredStates / filteredParks change so bulk apply never mutates hidden items
  useEffect(() => {
    setSelectedStateCodes((prev) => {
      if (prev.size === 0) return prev;
      let changed = false;
      const next = new Set();
      prev.forEach((code) => {
        if (filteredStateCodeSet.has(code)) next.add(code);
        else changed = true;
      });
      return changed ? next : prev;
    });
  }, [filteredStateCodeSet]);

  useEffect(() => {
    setSelectedParkIds((prev) => {
      if (prev.size === 0) return prev;
      const visibleSet = new Set(filteredParks.map((p) => p.id));
      let changed = false;
      const next = new Set();
      prev.forEach((id) => {
        if (visibleSet.has(id)) next.add(id);
        else changed = true;
      });
      return changed ? next : prev;
    });
  }, [filteredParks]);

  // Multi-select helpers for States (pure, StrictMode-safe)
  const allVisibleStatesSelected = useMemo(
    () => filteredStates.length > 0 && filteredStates.every((s) => selectedStateCodes.has(s.code)),
    [filteredStates, selectedStateCodes]
  );

  const toggleStateSelected = useCallback((code) => {
    setSelectedStateCodes((prev) => {
      const next = new Set(prev);
      if (next.has(code)) next.delete(code);
      else next.add(code);
      return next;
    });
  }, []);

  const handleToggleStateMultiSelect = useCallback(() => {
    if (stateMultiSelect) {
      setStateMultiSelect(false);
      setSelectedStateCodes(new Set());
    } else {
      setStateMultiSelect(true);
    }
  }, [stateMultiSelect]);

  const handleSelectAllVisibleStates = useCallback(() => {
    setStateMultiSelect(true);
    const next = new Set();
    for (let i = 0; i < filteredStates.length; i++) next.add(filteredStates[i].code);
    setSelectedStateCodes(next);
  }, [filteredStates]);

  const handleClearStatesSelection = useCallback(() => setSelectedStateCodes(new Set()), []);

  const handleApplyStatesBulk = useCallback(
    (status) => {
      const codes = Array.from(selectedStateCodes).filter((code) => filteredStateCodeSet.has(code));
      if (codes.length === 0) return;
      bulkUpdateStates(codes, status);
      setSelectedStateCodes(new Set());
      setStateMultiSelect(false);
    },
    [selectedStateCodes, filteredStateCodeSet, bulkUpdateStates]
  );

  const stateBulkActions = useMemo(
    () => [
      { id: 'visited', label: 'Mark Visited', variant: 'primary', onClick: () => handleApplyStatesBulk('visited') },
      { id: 'next', label: 'Mark Next Up', variant: 'accent', onClick: () => handleApplyStatesBulk('next') },
      { id: 'remaining', label: 'Mark Remaining', variant: 'ghost', onClick: () => handleApplyStatesBulk('remaining') },
    ],
    [handleApplyStatesBulk]
  );

  // Multi-select helpers for Parks (pure, StrictMode-safe)
  const allVisibleParksSelected = useMemo(
    () => filteredParks.length > 0 && filteredParks.every((p) => selectedParkIds.has(p.id)),
    [filteredParks, selectedParkIds]
  );

  const toggleParkSelected = useCallback((id) => {
    setSelectedParkIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const handleToggleParkMultiSelect = useCallback(() => {
    if (parkMultiSelect) {
      setParkMultiSelect(false);
      setSelectedParkIds(new Set());
    } else {
      setParkMultiSelect(true);
    }
  }, [parkMultiSelect]);

  const handleSelectAllVisibleParks = useCallback(() => {
    setParkMultiSelect(true);
    const next = new Set();
    for (let i = 0; i < filteredParks.length; i++) next.add(filteredParks[i].id);
    setSelectedParkIds(next);
  }, [filteredParks]);

  const handleClearParksSelection = useCallback(() => setSelectedParkIds(new Set()), []);

  const handleApplyParksBulk = useCallback(
    (visited) => {
      const visibleSet = new Set(filteredParks.map((p) => p.id));
      const ids = Array.from(selectedParkIds).filter((id) => visibleSet.has(id));
      if (ids.length === 0) return;
      bulkUpdateParks(ids, visited);
      setSelectedParkIds(new Set());
      setParkMultiSelect(false);
    },
    [filteredParks, selectedParkIds, bulkUpdateParks]
  );

  const parkBulkActions = useMemo(
    () => [
      { id: 'visited', label: 'Stamp Visited', variant: 'primary', onClick: () => handleApplyParksBulk(true) },
      { id: 'remaining', label: 'Mark Remaining', variant: 'ghost', onClick: () => handleApplyParksBulk(false) },
    ],
    [handleApplyParksBulk]
  );

  const generateTripBrief = () => {
    const st = US_STATES.find((s) => s.code === effectiveOptTarget) || US_STATES[0];
    const originText = currentUserProfile.homeAirport
      ? `from ${currentUserProfile.homeAirport}`
      : 'from your home airport';
    const brief = {
      id: Date.now(),
      stateCode: st.code,
      stateName: st.name,
      days: optDays,
      flight: `Fly ${originText} into ${st.gateway} (${st.name} primary gateway), or pair nearby regional hubs for lower award pricing.`,
      window: st.window,
      hike: st.hike,
      pointsStrategy: optPoints.length
        ? `Prioritize ${optPoints.join(', ')} for flexible award flights & boutique or points-friendly stays.`
        : 'Compare cash vs. flexible transfer partners for peak-season availability.',
      coffeeAndDining:
        'Seek out local specialty coffee roasters and top-rated neighborhood spots near your trailhead.',
    };
    setGeneratedBrief(brief);
  };

  const saveBrief = () => {
    if (!generatedBrief) return;
    setData((prev) => ({
      ...prev,
      savedBriefs: [
        generatedBrief,
        ...(prev.savedBriefs || EMPTY_ARRAY).filter((b) => b.id !== generatedBrief.id),
      ].slice(0, 50),
    }));
    showToast(`Saved ${generatedBrief.stateName} trip brief.`);
  };

  const removeSavedBrief = (id) => {
    setData((prev) => ({
      ...prev,
      savedBriefs: (prev.savedBriefs || EMPTY_ARRAY).filter((b) => b.id !== id),
    }));
  };

  const exportBackup = () => {
    const blob = new Blob([JSON.stringify(dataRef.current, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `roam50-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const importBackup = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      showToast('Backup file is too large (2 MB max).');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        if (!hasRecognizedBackupKey(parsed)) {
          showToast('Not a valid Roam50 backup file.');
          return;
        }
        const sanitized = sanitizeAccountData(parsed);
        if (!sanitized) {
          showToast('Invalid JSON backup structure.');
          return;
        }
        setUndoPatch({ kind: 'full', snapshot: dataRef.current });
        setData(sanitized);
        showToast('Backup restored successfully.', true);
      } catch {
        showToast('Invalid JSON backup file.');
      }
    };
    reader.readAsText(file);
  };

  const isMoreSectionActive = MORE_TAB_IDS.has(activeTab);
  const activeMoreLabel =
    activeTab === 'cities'
      ? 'Cities'
      : activeTab === 'optimizer'
      ? 'Optimizer'
      : activeTab === 'profile'
      ? 'Profile'
      : 'More';

  const anyBulkBarOpen =
    (activeTab === 'states' && stateMultiSelect && selectedStateCodes.size > 0 && filteredStates.length > 0) ||
    (activeTab === 'parks' && parkMultiSelect && selectedParkIds.size > 0 && filteredParks.length > 0) ||
    (activeTab === 'cities' && citiesBulkBarOpen);

  const statesProgressPct = Math.round((visitedStatesCount / 50) * 100);
  const parksProgressPct = Math.round((visitedParksCount / 63) * 100);

  // Initial session restore loading screen (prevents flash when returning from a Magic Link)
  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#FAF8F5] flex items-center justify-center p-5 topo-bg">
        <div className="bg-white rounded-3xl px-7 py-6 shadow-xl border border-[#1B4332]/10 flex items-center gap-3.5 text-[#1B4332]">
          <Roam50Mark size={36} tone="default" className="shrink-0" />
          <div className="flex items-center gap-2.5">
            <RefreshCw className="w-4 h-4 animate-spin text-[#C85A32]" aria-hidden="true" />
            <span className="font-serif text-lg font-bold">Opening your Roam50 passport…</span>
          </div>
        </div>
      </div>
    );
  }

  // Password Recovery Screen (shown when returning from a password reset email link)
  if (passwordRecoveryMode && user) {
    return (
      <div className="min-h-screen bg-[#FAF8F5] flex items-center justify-center p-5 topo-bg">
        <div className="w-full max-w-md bg-white rounded-3xl shadow-xl border border-[#1B4332]/10 overflow-hidden">
          <div className="bg-[#1B4332] text-[#FAF8F5] p-8 relative overflow-hidden">
            <Roam50Mark
              size={128}
              tone="stamp"
              className="text-[#FAF8F5]/[0.07] absolute -right-5 -bottom-6 pointer-events-none rotate-12"
            />
            <div className="relative z-10">
              <Roam50Logo
                variant="horizontal"
                tone="inverse"
                size="lg"
                showTagline
                tagline="Reset Your Password"
                as="h1"
              />
              <p className="text-sm text-[#FAF8F5]/85 mt-3.5">
                Choose a new password for <strong className="text-white">{user.email}</strong>.
              </p>
            </div>
          </div>

          <form onSubmit={handleCompletePasswordRecovery} className="p-7 space-y-4">
            <div>
              <label
                htmlFor="recovery-password"
                className="block text-xs font-semibold uppercase tracking-wider text-[#1B4332]/75 mb-1.5"
              >
                New Password
              </label>
              <div className="relative">
                <input
                  id="recovery-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={recoveryPassword}
                  onChange={(e) => {
                    setRecoveryPassword(e.target.value);
                    if (recoveryError) setRecoveryError('');
                  }}
                  placeholder="At least 8 characters"
                  className="w-full min-h-[44px] pl-4 pr-11 py-3 rounded-xl border border-[#1B4332]/15 bg-[#FAF8F5] focus:outline-none focus:ring-2 focus:ring-[#1B4332]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 w-9 h-9 rounded-lg text-[#1B4332]/70 hover:text-[#1B4332] flex items-center justify-center"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" aria-hidden="true" /> : <Eye className="w-4 h-4" aria-hidden="true" />}
                </button>
              </div>
            </div>

            <div>
              <label
                htmlFor="recovery-confirm"
                className="block text-xs font-semibold uppercase tracking-wider text-[#1B4332]/75 mb-1.5"
              >
                Confirm New Password
              </label>
              <input
                id="recovery-confirm"
                type={showPassword ? 'text' : 'password'}
                required
                minLength={8}
                autoComplete="new-password"
                value={recoveryConfirm}
                onChange={(e) => {
                  setRecoveryConfirm(e.target.value);
                  if (recoveryError) setRecoveryError('');
                }}
                placeholder="Re-enter your new password"
                className="w-full min-h-[44px] px-4 py-3 rounded-xl border border-[#1B4332]/15 bg-[#FAF8F5] focus:outline-none focus:ring-2 focus:ring-[#1B4332]"
              />
            </div>

            {recoveryError && (
              <p role="alert" className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5">
                {recoveryError}
              </p>
            )}

            <button
              type="submit"
              disabled={recoverySaving}
              className="w-full min-h-[44px] py-3.5 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] disabled:opacity-60 text-white font-semibold flex items-center justify-center gap-2 transition"
            >
              <Lock className="w-4 h-4" aria-hidden="true" />
              {recoverySaving ? 'Updating Password…' : 'Save New Password'}
            </button>

            <button
              type="button"
              onClick={() => {
                setPasswordRecoveryMode(false);
                setRecoveryPassword('');
                setRecoveryConfirm('');
                setRecoveryError('');
              }}
              className="w-full min-h-[44px] py-3 rounded-xl border border-[#1B4332]/20 text-[#1B4332] text-sm font-semibold hover:bg-[#1B4332]/5 transition"
            >
              Continue to Passport
            </button>
          </form>
        </div>
      </div>
    );
  }

  // Auth Screen (Email Magic Link + Email/Password + Optional Local Demo)
  if (!user) {
    const noticeTitle =
      authNotice?.kind === 'signup'
        ? 'Confirm Your Email'
        : authNotice?.kind === 'reset'
        ? 'Password Reset Sent'
        : 'Check Your Inbox';
    const noticeLead =
      authNotice?.kind === 'signup'
        ? 'We sent a confirmation link to'
        : authNotice?.kind === 'reset'
        ? 'If an account exists for'
        : 'We sent a one-tap magic sign-in link to';
    const noticeDetail =
      authNotice?.kind === 'signup'
        ? 'Click the link in your inbox to activate your account, then sign in with your email and password.'
        : authNotice?.kind === 'reset'
        ? 'Open the reset link from your inbox to choose a new password. Don’t see it? Check Spam or Promotions.'
        : 'Open the link on this device to sign in and sync your progress to the cloud. Don’t see it? Check Spam or Promotions.';
    const noticeResendLabel =
      authNotice?.kind === 'signup'
        ? 'Resend Confirmation Email'
        : authNotice?.kind === 'reset'
        ? 'Resend Reset Link'
        : 'Resend Magic Link';

    return (
      <div className="min-h-screen bg-[#FAF8F5] flex items-center justify-center p-5 topo-bg">
        <div className="w-full max-w-md bg-white rounded-3xl shadow-xl border border-[#1B4332]/10 overflow-hidden">
          <div className="bg-[#1B4332] text-[#FAF8F5] p-8 relative overflow-hidden">
            <Roam50Mark
              size={128}
              tone="stamp"
              className="text-[#FAF8F5]/[0.07] absolute -right-5 -bottom-6 pointer-events-none rotate-12"
            />
            <div className="relative z-10">
              <Roam50Logo
                variant="horizontal"
                tone="inverse"
                size="lg"
                showTagline
                tagline="National Park Field Guide"
                as="h1"
              />
              <p className="text-sm text-[#FAF8F5]/85 mt-3.5">
                Track all 50 U.S. states, stamp all 63 National Parks, check off the Top 50 U.S. cities, and follow friends & family live across devices.
              </p>
            </div>
          </div>

          {authNotice ? (
            <div className="p-7 space-y-5">
              <div className="rounded-2xl bg-[#1B4332]/[0.06] border border-[#1B4332]/15 p-5 text-center space-y-2.5">
                <div className="w-12 h-12 rounded-2xl bg-[#1B4332] text-[#D4A373] flex items-center justify-center mx-auto">
                  <MailCheck className="w-6 h-6" aria-hidden="true" />
                </div>
                <h2 className="font-serif text-2xl font-bold text-[#1B4332]">{noticeTitle}</h2>
                <p className="text-sm text-[#1F2933]/80">
                  {noticeLead}{' '}
                  <strong className="text-[#1B4332] break-all">{authNotice.email}</strong>
                  {authNotice.kind === 'reset' ? ', we sent a password reset link.' : '.'}
                </p>
                <p className="text-xs text-[#1F2933]/70">{noticeDetail}</p>
              </div>

              <AuthErrorAlert error={authError} onSwitchToPassword={handleFallbackToPassword} />

              <div className="space-y-2.5">
                <button
                  type="button"
                  disabled={authSubmitting || resendCooldown > 0}
                  onClick={() => {
                    if (authNotice.kind === 'signup') resendSignupConfirmation(authNotice.email);
                    else if (authNotice.kind === 'reset') sendPasswordReset(authNotice.email);
                    else sendMagicLink(authNotice.email);
                  }}
                  className="w-full min-h-[44px] py-3 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-semibold transition"
                >
                  {authSubmitting
                    ? 'Sending…'
                    : resendCooldown > 0
                    ? `${noticeResendLabel} (${resendCooldown}s)`
                    : noticeResendLabel}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthNotice(null);
                    setAuthError(null);
                    if (authNotice.kind === 'signup' || authNotice.kind === 'reset') {
                      setAuthMethod('password');
                      setPasswordView('signin');
                    }
                  }}
                  className="w-full min-h-[44px] py-3 rounded-xl border border-[#1B4332]/20 text-[#1B4332] text-sm font-semibold hover:bg-[#1B4332]/5 transition"
                >
                  {authNotice.kind === 'signup' || authNotice.kind === 'reset'
                    ? 'Back to Sign In'
                    : 'Use a Different Email'}
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleLogin} className="p-7 space-y-4">
              {authRedirectError && (
                <div
                  role="status"
                  aria-live="polite"
                  className="rounded-2xl bg-amber-50 border border-amber-200/90 p-4 text-amber-950 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5 min-w-0">
                      {authRedirectError.kind === 'expired_link' ? (
                        <Clock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
                      ) : (
                        <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
                      )}
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-amber-950 leading-snug">
                          {authRedirectError.title}
                        </p>
                        <p className="text-xs text-amber-900/90 leading-relaxed mt-1">
                          {authRedirectError.message}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleDismissRedirectError}
                      aria-label="Dismiss sign-in link notice"
                      className="w-11 h-11 -mr-2 -mt-2 shrink-0 rounded-xl text-amber-800/80 hover:text-amber-950 hover:bg-amber-100/80 flex items-center justify-center transition focus:outline-none focus:ring-2 focus:ring-amber-600"
                    >
                      <X className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    {authRedirectError.code !== 'otp_disabled' && (
                      <button
                        type="button"
                        onClick={handleRequestFreshLink}
                        className="flex-1 min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition"
                      >
                        <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                        Request a fresh link
                      </button>
                    )}
                    {authRedirectError.suggestPasswordFallback && (
                      <button
                        type="button"
                        onClick={handleFallbackToPassword}
                        className="flex-1 min-h-[44px] px-3.5 py-2.5 rounded-xl border border-amber-300 bg-white hover:bg-amber-100/50 text-[#1B4332] text-xs font-semibold flex items-center justify-center gap-1.5 transition"
                      >
                        <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                        Sign in with Password
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Sign-In Method Toggle: Magic Link vs Password */}
              <div
                role="tablist"
                aria-label="Sign-in method"
                className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-[#FAF8F5] border border-[#1B4332]/10"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={authMethod === 'magic'}
                  onClick={() => {
                    setAuthMethod('magic');
                    setAuthError(null);
                    setPasswordInput('');
                    setConfirmPasswordInput('');
                  }}
                  className={`min-h-[40px] rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition ${
                    authMethod === 'magic'
                      ? 'bg-[#1B4332] text-white shadow-sm'
                      : 'text-[#1B4332]/75 hover:text-[#1B4332]'
                  }`}
                >
                  <Mail className="w-3.5 h-3.5" aria-hidden="true" /> Magic Link
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={authMethod === 'password'}
                  onClick={() => {
                    setAuthMethod('password');
                    setPasswordView('signin');
                    setAuthError(null);
                  }}
                  className={`min-h-[40px] rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition ${
                    authMethod === 'password'
                      ? 'bg-[#1B4332] text-white shadow-sm'
                      : 'text-[#1B4332]/75 hover:text-[#1B4332]'
                  }`}
                >
                  <Lock className="w-3.5 h-3.5" aria-hidden="true" /> Password
                </button>
              </div>

              <div>
                <label
                  htmlFor="login-email"
                  className="block text-xs font-semibold uppercase tracking-wider text-[#1B4332]/75 mb-1.5"
                >
                  Email Address
                </label>
                <input
                  ref={loginEmailInputRef}
                  id="login-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={emailInput}
                  onChange={(e) => {
                    setEmailInput(e.target.value);
                    if (authError) setAuthError(null);
                  }}
                  placeholder="you@example.com"
                  className="w-full min-h-[44px] px-4 py-3 rounded-xl border border-[#1B4332]/15 bg-[#FAF8F5] focus:outline-none focus:ring-2 focus:ring-[#1B4332]"
                />
                {authMethod === 'magic' && (
                  <p className="text-[11px] text-[#1F2933]/70 mt-1.5">
                    No password to remember — we’ll email you a one-tap link to sign in and sync your passport across devices.
                  </p>
                )}
              </div>

              {authMethod === 'password' && passwordView !== 'forgot' && (
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label
                      htmlFor="login-password"
                      className="block text-xs font-semibold uppercase tracking-wider text-[#1B4332]/75"
                    >
                      Password
                    </label>
                    {passwordView === 'signin' && (
                      <button
                        type="button"
                        onClick={() => {
                          setPasswordView('forgot');
                          setPasswordInput('');
                          setAuthError(null);
                        }}
                        className="text-[11px] font-semibold text-[#C85A32] hover:underline"
                      >
                        Forgot password?
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <input
                      ref={loginPasswordInputRef}
                      id="login-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={passwordView === 'signup' ? 8 : undefined}
                      autoComplete={passwordView === 'signup' ? 'new-password' : 'current-password'}
                      value={passwordInput}
                      onChange={(e) => {
                        setPasswordInput(e.target.value);
                        if (authError) setAuthError(null);
                      }}
                      placeholder={passwordView === 'signup' ? 'At least 8 characters' : 'Enter your password'}
                      className="w-full min-h-[44px] pl-4 pr-11 py-3 rounded-xl border border-[#1B4332]/15 bg-[#FAF8F5] focus:outline-none focus:ring-2 focus:ring-[#1B4332]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2 top-1/2 -translate-y-1/2 w-9 h-9 rounded-lg text-[#1B4332]/70 hover:text-[#1B4332] flex items-center justify-center"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" aria-hidden="true" /> : <Eye className="w-4 h-4" aria-hidden="true" />}
                    </button>
                  </div>
                </div>
              )}

              {authMethod === 'password' && passwordView === 'signup' && (
                <div>
                  <label
                    htmlFor="login-confirm-password"
                    className="block text-xs font-semibold uppercase tracking-wider text-[#1B4332]/75 mb-1.5"
                  >
                    Confirm Password
                  </label>
                  <input
                    id="login-confirm-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={confirmPasswordInput}
                    onChange={(e) => {
                      setConfirmPasswordInput(e.target.value);
                      if (authError) setAuthError(null);
                    }}
                    placeholder="Re-enter your password"
                    className="w-full min-h-[44px] px-4 py-3 rounded-xl border border-[#1B4332]/15 bg-[#FAF8F5] focus:outline-none focus:ring-2 focus:ring-[#1B4332]"
                  />
                </div>
              )}

              {authMethod === 'password' && passwordView === 'forgot' && (
                <p className="text-[11px] text-[#1F2933]/75 bg-[#FAF8F5] border border-[#1B4332]/10 rounded-xl px-3.5 py-2.5">
                  Enter your account email above and we’ll send a secure link to set or reset your password.
                </p>
              )}

              <AuthErrorAlert
                error={authError}
                onSwitchToPassword={
                  authMethod === 'password' && passwordView === 'signin' ? undefined : handleFallbackToPassword
                }
              />

              <button
                type="submit"
                disabled={authSubmitting}
                className="w-full min-h-[44px] py-3.5 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] disabled:opacity-60 text-white font-semibold flex items-center justify-center gap-2 transition"
              >
                {authMethod === 'magic' ? (
                  <>
                    <Mail className="w-4 h-4" aria-hidden="true" />
                    {authSubmitting ? 'Sending Magic Link…' : 'Send Magic Link'}
                  </>
                ) : passwordView === 'signup' ? (
                  <>
                    <Lock className="w-4 h-4" aria-hidden="true" />
                    {authSubmitting ? 'Creating Account…' : 'Create Account'}
                  </>
                ) : passwordView === 'forgot' ? (
                  <>
                    <Mail className="w-4 h-4" aria-hidden="true" />
                    {authSubmitting ? 'Sending Reset Link…' : 'Send Password Reset Link'}
                  </>
                ) : (
                  <>
                    <Lock className="w-4 h-4" aria-hidden="true" />
                    {authSubmitting ? 'Signing In…' : 'Sign In with Password'}
                  </>
                )}
              </button>

              {authMethod === 'password' && (
                <div className="text-center text-xs text-[#1F2933]/75 pt-0.5">
                  {passwordView === 'signin' ? (
                    <>
                      New to Roam50?{' '}
                      <button
                        type="button"
                        onClick={() => {
                          setPasswordView('signup');
                          setAuthError(null);
                          setConfirmPasswordInput('');
                        }}
                        className="font-semibold text-[#C85A32] hover:underline"
                      >
                        Create an account
                      </button>
                    </>
                  ) : (
                    <>
                      Already have a password?{' '}
                      <button
                        type="button"
                        onClick={() => {
                          setPasswordView('signin');
                          setAuthError(null);
                          setConfirmPasswordInput('');
                        }}
                        className="font-semibold text-[#C85A32] hover:underline"
                      >
                        Back to Sign In
                      </button>
                    </>
                  )}
                </div>
              )}

              <button
                type="button"
                onClick={handleDemoLogin}
                className="w-full min-h-[44px] py-3 rounded-xl border border-[#1B4332]/20 text-[#1B4332] font-semibold hover:bg-[#1B4332]/5 transition"
              >
                Preview Demo (Local Only)
              </button>
            </form>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FAF8F5] pb-24 lg:pb-10">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 bg-[#FAF8F5]/95 backdrop-blur-md border-b border-[#1B4332]/10">
        <div className="max-w-6xl mx-auto px-3 sm:px-6 h-16 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => navigateToTab('states')}
              aria-label="Roam50 Home"
              className="rounded-xl focus:outline-none focus:ring-2 focus:ring-[#1B4332]/40 transition hover:opacity-90"
            >
              <Roam50Logo variant="horizontal" tone="default" size="md" />
            </button>
            <span
              className={`hidden sm:inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full ${
                  isCloudMode
                    ? syncStatus === 'offline'
                      ? 'bg-[#C85A32]/15 text-[#C85A32]'
                      : 'bg-[#1B4332]/10 text-[#1B4332]'
                    : 'bg-[#D4A373]/30 text-[#1B4332]'
                }`}
              >
                {isCloudMode ? (
                  syncStatus === 'offline' ? (
                    <>
                      <CloudOff className="w-3 h-3" aria-hidden="true" /> Offline Cache
                    </>
                  ) : syncStatus === 'syncing' ? (
                    <>
                      <RefreshCw className="w-3 h-3 animate-spin" aria-hidden="true" /> Syncing…
                    </>
                  ) : (
                    <>
                      <Cloud className="w-3 h-3" aria-hidden="true" /> Cloud Synced
                    </>
                  )
                ) : (
                  'Demo (Local)'
                )}
              </span>
          </div>

          <nav
            className="hidden lg:flex items-center gap-1 bg-white p-1 rounded-2xl border border-[#1B4332]/10"
            aria-label="Main navigation"
          >
            {PRIMARY_TABS.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  onClick={() => navigateToTab(tab.id)}
                  className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-sm font-semibold transition ${
                    active ? 'bg-[#1B4332] text-white' : 'text-[#1F2933]/75 hover:text-[#1B4332]'
                  }`}
                >
                  <Icon className="w-4 h-4" aria-hidden="true" />
                  {tab.label}
                </button>
              );
            })}
            <button
              ref={desktopMoreBtnRef}
              type="button"
              aria-expanded={moreMenuOpen}
              aria-haspopup="dialog"
              onClick={() => setMoreMenuOpen(true)}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-sm font-semibold transition ${
                isMoreSectionActive ? 'bg-[#1B4332] text-white' : 'text-[#1F2933]/75 hover:text-[#1B4332]'
              }`}
            >
              <Menu className="w-4 h-4" aria-hidden="true" />
              {activeMoreLabel}
            </button>
          </nav>

          {/* Always-Discoverable 3-Pillar Progress Counters */}
          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0 tabular-nums">
            {[
              { id: 'states', label: 'States', value: visitedStatesCount, total: 50, color: '#C85A32' },
              { id: 'parks', label: 'Parks', value: visitedParksCount, total: 63, color: '#1B4332' },
              { id: 'cities', label: 'Cities', value: visitedCitiesCount, total: 50, color: '#D4A373' },
            ].map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateToTab(item.id)}
                  aria-label={`Go to ${item.label}: ${item.value} of ${item.total}`}
                  className={`flex items-center gap-1.5 px-2 py-1 rounded-xl border transition ${
                    active
                      ? 'bg-white border-[#C85A32] shadow-sm'
                      : 'border-transparent hover:bg-white/80 hover:border-[#1B4332]/15'
                  }`}
                >
                  <span className="hidden sm:inline-flex">
                    <ProgressRing value={item.value} total={item.total} color={item.color} size={28} />
                  </span>
                  <div className="leading-tight text-left">
                    <div className="text-[11px] sm:text-xs font-bold text-[#1B4332]">
                      {item.value}/{item.total}
                    </div>
                    <div className="text-[9px] sm:text-[10px] text-[#1F2933]/70">{item.label}</div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </header>

      <main className={`max-w-6xl mx-auto px-4 sm:px-6 pt-6 space-y-6 ${anyBulkBarOpen ? 'pb-28 lg:pb-24' : ''}`}>
        {/* STATES TAB */}
        {activeTab === 'states' && (
          <>
            <section className="bg-[#1B4332] text-[#FAF8F5] rounded-3xl p-6 sm:p-8 topo-bg">
              <p className="text-xs uppercase tracking-widest text-[#D4A373] font-semibold">50-State Atlas</p>
              <h2 className="font-serif text-3xl font-bold mt-1 tabular-nums">
                {visitedStatesCount} Visited · {50 - visitedStatesCount} Remaining
              </h2>
              <p className="text-sm text-[#FAF8F5]/80 mt-1">
                Tap any state tile to log status, trip notes, and best seasons—or use Multi-Select to check off states in bulk.
              </p>
              <div
                className="h-1.5 rounded-full bg-white/15 mt-3 overflow-hidden max-w-md"
                role="progressbar"
                aria-label="50 states progress"
                aria-valuenow={visitedStatesCount}
                aria-valuemin={0}
                aria-valuemax={50}
              >
                <div
                  className="h-full rounded-full bg-[#D4A373] transition-all duration-300"
                  style={{ width: `${statesProgressPct}%` }}
                />
              </div>
            </section>

            {/* Cartogram */}
            <section className="bg-white rounded-3xl p-4 sm:p-6 border border-[#1B4332]/10 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                {stateMultiSelect ? (
                  <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-[#C85A32]/15 text-[#C85A32]">
                    Multi-Select On · Tap states on the map or list below
                  </span>
                ) : (
                  <span className="text-xs font-semibold text-[#1B4332]/75">Interactive U.S. State Grid</span>
                )}
                <span className="text-[11px] font-medium text-[#1F2933]/65 sm:hidden">Swipe map →</span>
              </div>

              <div className="overflow-x-auto pb-1">
                <div className="min-w-[640px] grid grid-cols-12 gap-1.5">
                  {CARTOGRAM_GRID.map((st, idx) => {
                    if (!st) return <div key={idx} className="aspect-square" />;
                    const status = data.states[st.code]?.status || 'remaining';
                    const matchesFilter = filteredStateCodeSet.has(st.code);
                    const isSelected = selectedStateCodes.has(st.code);
                    const statusLabel = status === 'next' ? 'Next Up' : status === 'visited' ? 'Visited' : 'Remaining';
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
                        disabled={!matchesFilter}
                        aria-label={`${st.name} (${st.code}) — ${statusLabel}`}
                        aria-pressed={stateMultiSelect ? isSelected : undefined}
                        onClick={() => (stateMultiSelect ? toggleStateSelected(st.code) : setSelectedState(st))}
                        className={`aspect-square rounded-xl flex flex-col items-center justify-center font-bold text-xs transition active:scale-95 relative ${bg} ${
                          !matchesFilter ? 'opacity-25 cursor-not-allowed' : ''
                        } ${stateMultiSelect && isSelected ? 'ring-2 ring-[#C85A32] ring-offset-2' : ''}`}
                        title={`${st.name} (${statusLabel})`}
                      >
                        <span aria-hidden="true">{st.code}</span>
                        {stateMultiSelect && isSelected && (
                          <span
                            className="w-4 h-4 rounded-full bg-[#C85A32] text-white flex items-center justify-center absolute -top-1 -right-1 shadow"
                            aria-hidden="true"
                          >
                            <Check className="w-2.5 h-2.5" />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-4 text-xs text-[#1F2933]/75">
                <span className="flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded bg-[#1B4332]" aria-hidden="true" /> Visited
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded bg-[#C85A32]" aria-hidden="true" /> Next Up
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded bg-[#FAF8F5] border border-[#1B4332]/20" aria-hidden="true" /> Remaining
                </span>
              </div>
            </section>

            {/* Filter Strip with Live Counts */}
            <div className="flex flex-wrap gap-2">
              {[
                { id: 'all', label: `All (${US_STATES.length})` },
                { id: 'remaining', label: `Remaining (${remainingStatesCount})` },
                { id: 'next', label: `Next Up (${nextStateCodes.length})` },
                { id: 'visited', label: `Visited (${visitedStatesCount})` },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={stateFilter === f.id}
                  onClick={() => setStateFilter(f.id)}
                  className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold tabular-nums transition ${
                    stateFilter === f.id
                      ? 'bg-[#1B4332] text-white'
                      : 'bg-white border border-[#1B4332]/15 text-[#1B4332]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            {/* Multi-Select & Select All Toolbar for States */}
            <BulkSelectToolbar
              itemLabel={STATE_ITEM_LABEL}
              visibleCount={filteredStates.length}
              isFiltered={stateFilter !== 'all'}
              multiSelectMode={stateMultiSelect}
              selectedCount={selectedStateCodes.size}
              allVisibleSelected={allVisibleStatesSelected}
              onToggleMultiSelect={handleToggleStateMultiSelect}
              onSelectAllVisible={handleSelectAllVisibleStates}
              onClearSelection={handleClearStatesSelection}
              actions={stateBulkActions}
            />

            {filteredStates.length === 0 ? (
              <div className="bg-white rounded-3xl p-10 border border-dashed border-[#1B4332]/20 text-center space-y-3">
                <p className="text-sm font-semibold text-[#1B4332]">No states match this filter yet</p>
                <button
                  type="button"
                  onClick={() => setStateFilter('all')}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-[#1B4332] text-white text-xs font-semibold"
                >
                  Show All 50 States
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {filteredStates.map((st) => {
                  const status = data.states[st.code]?.status || 'remaining';
                  const isSelected = selectedStateCodes.has(st.code);
                  return (
                    <button
                      key={st.code}
                      type="button"
                      aria-pressed={stateMultiSelect ? isSelected : undefined}
                      onClick={() => (stateMultiSelect ? toggleStateSelected(st.code) : setSelectedState(st))}
                      className={`text-left bg-white p-4 rounded-2xl border border-[#1B4332]/10 hover:border-[#C85A32] transition active:scale-[0.98] flex items-start justify-between gap-3 ${
                        stateMultiSelect && isSelected ? 'ring-2 ring-[#C85A32] ring-offset-2 border-[#C85A32]' : ''
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-serif font-bold text-lg text-[#1B4332]">{st.name}</span>
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#FAF8F5] text-[#1B4332]/75">
                            {st.region}
                          </span>
                          {stateMultiSelect && status !== 'remaining' && (
                            <span
                              className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                                status === 'visited' ? 'bg-[#1B4332] text-white' : 'bg-[#C85A32] text-white'
                              }`}
                            >
                              {status === 'next' ? 'Next Up' : 'Visited'}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-[#1F2933]/70 mt-1">
                          {st.window} · {st.hike}
                        </p>
                      </div>
                      {stateMultiSelect ? (
                        <div
                          className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                            isSelected ? 'bg-[#C85A32] text-white' : 'bg-[#FAF8F5] text-[#1B4332]/50'
                          }`}
                          aria-hidden="true"
                        >
                          {isSelected ? <CheckSquare className="w-4 h-4" /> : <Square className="w-4 h-4" />}
                        </div>
                      ) : (
                        <span
                          className={`text-[11px] font-semibold px-2.5 py-1 rounded-full shrink-0 ${
                            status === 'visited'
                              ? 'bg-[#1B4332] text-white'
                              : status === 'next'
                              ? 'bg-[#C85A32] text-white'
                              : 'bg-[#FAF8F5] text-[#1B4332]'
                          }`}
                        >
                          {status === 'next' ? 'Next Up' : status === 'visited' ? 'Visited' : 'Remaining'}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </>
        )}

        {/* PARKS TAB */}
        {activeTab === 'parks' && (
          <>
            <section className="bg-[#1B4332] text-[#FAF8F5] rounded-3xl p-6 sm:p-8 topo-bg space-y-4">
              <div>
                <p className="text-xs uppercase tracking-widest text-[#D4A373] font-semibold">National Park Passport</p>
                <h2 className="font-serif text-3xl font-bold mt-1 tabular-nums">{visitedParksCount} of 63 Parks Stamped</h2>
                <div
                  className="h-1.5 rounded-full bg-white/15 mt-3 overflow-hidden max-w-md"
                  role="progressbar"
                  aria-label="63 National Parks progress"
                  aria-valuenow={visitedParksCount}
                  aria-valuemin={0}
                  aria-valuemax={63}
                >
                  <div
                    className="h-full rounded-full bg-[#D4A373] transition-all duration-300"
                    style={{ width: `${parksProgressPct}%` }}
                  />
                </div>
              </div>
              <div className="flex flex-col sm:flex-row gap-3">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 absolute left-3.5 top-3.5 text-[#1B4332]/50" aria-hidden="true" />
                  <input
                    type="search"
                    aria-label="Search National Parks by name, state, or region"
                    value={parkSearch}
                    onChange={(e) => setParkSearch(e.target.value)}
                    placeholder="Search park, state, or region..."
                    className="w-full min-h-[44px] pl-10 pr-4 py-2.5 rounded-xl bg-white text-[#1F2933] text-sm focus:outline-none focus:ring-2 focus:ring-[#D4A373]"
                  />
                </div>
                <div className="flex gap-2">
                  {[
                    { id: 'all', label: `All (${NATIONAL_PARKS.length})` },
                    { id: 'visited', label: `Visited (${visitedParksCount})` },
                    { id: 'remaining', label: `Remaining (${NATIONAL_PARKS.length - visitedParksCount})` },
                  ].map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      aria-pressed={parkFilter === f.id}
                      onClick={() => setParkFilter(f.id)}
                      className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold tabular-nums ${
                        parkFilter === f.id ? 'bg-[#C85A32] text-white' : 'bg-white/15 text-white'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>
            </section>

            {/* Multi-Select & Select All Toolbar for National Parks */}
            <BulkSelectToolbar
              itemLabel={PARK_ITEM_LABEL}
              visibleCount={filteredParks.length}
              isFiltered={parkFilter !== 'all' || Boolean(parkSearch.trim())}
              multiSelectMode={parkMultiSelect}
              selectedCount={selectedParkIds.size}
              allVisibleSelected={allVisibleParksSelected}
              onToggleMultiSelect={handleToggleParkMultiSelect}
              onSelectAllVisible={handleSelectAllVisibleParks}
              onClearSelection={handleClearParksSelection}
              actions={parkBulkActions}
            />

            {filteredParks.length === 0 ? (
              <div className="bg-white rounded-3xl p-10 border border-dashed border-[#1B4332]/20 text-center space-y-3">
                <p className="text-sm font-semibold text-[#1B4332]">No National Parks match your current filter</p>
                <p className="text-xs text-[#1F2933]/70">
                  Clear your search or switch back to All to browse all 63 U.S. National Parks.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setParkSearch('');
                    setParkFilter('all');
                  }}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-[#1B4332] text-white text-xs font-semibold"
                >
                  Clear Filters
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {filteredParks.map((park) => {
                  const visited = Boolean(data.parks[park.id]?.visited);
                  const isSelected = selectedParkIds.has(park.id);
                  return (
                    <button
                      key={park.id}
                      type="button"
                      aria-pressed={parkMultiSelect ? isSelected : visited}
                      onClick={() => (parkMultiSelect ? toggleParkSelected(park.id) : togglePark(park.id))}
                      className={`text-left p-4 rounded-2xl border transition active:scale-[0.98] flex items-center justify-between gap-3 ${
                        visited
                          ? 'bg-[#1B4332] text-white border-[#1B4332]'
                          : 'bg-white text-[#1F2933] border-[#1B4332]/10 hover:border-[#C85A32]'
                      } ${parkMultiSelect && isSelected ? 'ring-2 ring-[#C85A32] ring-offset-2' : ''}`}
                    >
                      <div>
                        <div className="font-serif font-bold text-base">{park.name}</div>
                        <div className={`text-xs mt-0.5 ${visited ? 'text-white/80' : 'text-[#1F2933]/70'}`}>
                          {park.state} · {park.region} · {park.season}
                        </div>
                      </div>
                      {parkMultiSelect ? (
                        <div
                          className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                            isSelected
                              ? 'bg-[#C85A32] text-white'
                              : visited
                              ? 'bg-white/15 text-white/75'
                              : 'bg-[#FAF8F5] text-[#1B4332]/50'
                          }`}
                          aria-hidden="true"
                        >
                          {isSelected ? <CheckSquare className="w-4 h-4" /> : <Square className="w-4 h-4" />}
                        </div>
                      ) : (
                        <div
                          className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
                            visited ? 'bg-[#C85A32] text-white' : 'bg-[#FAF8F5] text-[#1B4332]/40'
                          }`}
                          aria-hidden="true"
                        >
                          <Check className="w-4 h-4" />
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </>
        )}

        {/* CITIES TAB (Code-split) */}
        {activeTab === 'cities' && (
          <Suspense
            fallback={
              <div className="bg-white rounded-3xl p-10 border border-[#1B4332]/10 text-center text-sm text-[#1B4332]/70">
                Loading Top 50 U.S. Cities...
              </div>
            }
          >
            <CitiesView
              citiesData={data.cities || EMPTY_OBJECT}
              visitedCount={visitedCitiesCount}
              onToggleCity={toggleCity}
              onBulkUpdateCities={bulkUpdateCities}
              onBulkBarChange={setCitiesBulkBarOpen}
            />
          </Suspense>
        )}

        {/* LEADERBOARD TAB (Code-split) */}
        {activeTab === 'leaderboard' && (
          <Suspense
            fallback={
              <div className="bg-white rounded-3xl p-10 border border-[#1B4332]/10 text-center text-sm text-[#1B4332]/70">
                Loading Explorers Field Board...
              </div>
            }
          >
            <LeaderboardView
              currentUserProfile={currentUserProfile}
              explorers={leaderboardExplorers}
              followingIds={data.followingIds || EMPTY_ARRAY}
              nextStateCodes={nextStateCodes}
              isCloudMode={isCloudMode}
              explorersLoading={explorersLoading}
              onRefreshExplorers={() => refreshCloudExplorers(false)}
              onToggleFollow={toggleFollow}
              onImportFriend={importFriendProfile}
              onRemoveFriend={removeImportedFriend}
              onToggleVisibility={toggleLeaderboardVisibility}
              onToggleStateNext={toggleStateNextFromComparison}
              onTogglePark={toggleParkFromComparison}
              onToggleCity={toggleCityFromComparison}
              onNavigateTab={navigateToTab}
              showToast={showToast}
            />
          </Suspense>
        )}

        {/* OPTIMIZER TAB */}
        {activeTab === 'optimizer' && (
          <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
            <section className="lg:col-span-2 bg-white rounded-3xl p-6 border border-[#1B4332]/10 space-y-5">
              <div>
                <p className="text-xs uppercase tracking-widest text-[#C85A32] font-semibold">
                  Points & Route Planner
                </p>
                <h2 className="font-serif text-2xl font-bold text-[#1B4332] mt-1">Plan Your Next State</h2>
              </div>

              {!currentUserProfile.homeAirport && (
                <div className="rounded-xl bg-[#FAF8F5] border border-[#1B4332]/10 px-3.5 py-2.5 text-xs text-[#1F2933]/75 flex items-center justify-between gap-2">
                  <span>Set your home airport for personalized flight routing.</span>
                  <button
                    type="button"
                    onClick={() => navigateToTab('profile')}
                    className="font-semibold text-[#C85A32] hover:underline shrink-0"
                  >
                    Set in Profile
                  </button>
                </div>
              )}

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
                      {s.name} ({s.code}) · {s.gateway}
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
                        <Coffee className="w-4 h-4 text-[#C85A32]" aria-hidden="true" /> Coffee & Local Picks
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

              {/* Saved Trip Briefs */}
              {Array.isArray(data.savedBriefs) && data.savedBriefs.length > 0 && (
                <div className="bg-white rounded-3xl p-6 border border-[#1B4332]/10 space-y-3">
                  <h3 className="font-serif text-xl font-bold text-[#1B4332]">
                    Saved Trip Briefs ({data.savedBriefs.length})
                  </h3>
                  <div className="space-y-2.5">
                    {data.savedBriefs.map((brief) => (
                      <div
                        key={brief.id}
                        className="p-3.5 rounded-2xl bg-[#FAF8F5] border border-[#1B4332]/10 flex items-start justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="font-serif font-bold text-base text-[#1B4332]">
                            {brief.stateName} · {brief.days} Days
                          </div>
                          <p className="text-xs text-[#1F2933]/75 mt-0.5">
                            {brief.hike} ({brief.window})
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => setGeneratedBrief(brief)}
                            className="min-h-[36px] px-3 py-1 rounded-xl bg-white border border-[#1B4332]/15 text-xs font-semibold text-[#1B4332] hover:border-[#C85A32]"
                          >
                            View
                          </button>
                          <button
                            type="button"
                            onClick={() => removeSavedBrief(brief.id)}
                            aria-label={`Delete saved brief for ${brief.stateName}`}
                            className="w-9 h-9 rounded-xl bg-white border border-[#1B4332]/15 text-[#1B4332]/65 hover:text-red-700 hover:border-red-300 flex items-center justify-center"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          </div>
        )}

        {/* PROFILE TAB */}
        {activeTab === 'profile' && (
          <div className="max-w-2xl space-y-4">
            <section className="bg-white rounded-3xl p-6 border border-[#1B4332]/10 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="font-serif text-2xl font-bold text-[#1B4332]">Account & Cloud Sync</h2>
                  <p className="text-xs text-[#1F2933]/70 mt-0.5 flex flex-wrap items-center gap-1.5">
                    <span>{user.email}</span>
                    <span>·</span>
                    <span className="font-semibold text-[#1B4332]">
                      {isCloudMode
                        ? syncStatus === 'offline'
                          ? 'Offline (cached locally)'
                          : syncStatus === 'syncing'
                          ? 'Syncing to cloud…'
                          : 'Synced with Cloud'
                        : 'Demo Mode (local only)'}
                    </span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl border border-[#1B4332]/15 text-xs font-semibold text-[#1B4332] flex items-center gap-1.5 shrink-0"
                >
                  <LogOut className="w-3.5 h-3.5" aria-hidden="true" /> {isCloudMode ? 'Sign Out' : 'Sign In / Switch'}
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
                    aria-invalid={Boolean(handleError)}
                    className={`w-full min-h-[42px] px-3 py-2 rounded-xl bg-[#FAF8F5] border text-sm font-mono focus:outline-none focus:ring-2 focus:ring-[#1B4332] ${
                      handleError ? 'border-red-400' : 'border-[#1B4332]/15'
                    }`}
                  />
                  {handleError && (
                    <p role="alert" className="text-[11px] text-red-700 font-medium mt-1">
                      {handleError}
                    </p>
                  )}
                </div>
                <div>
                  <label
                    htmlFor="profile-airport"
                    className="block text-[11px] font-semibold uppercase text-[#1B4332]/75 mb-1"
                  >
                    Home Airport (Optional)
                  </label>
                  <input
                    id="profile-airport"
                    value={data.profile?.homeAirport || ''}
                    onChange={(e) =>
                      updateProfileField('homeAirport', e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5))
                    }
                    placeholder="e.g. ORD"
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-[#FAF8F5] border border-[#1B4332]/15 text-sm font-mono uppercase focus:outline-none focus:ring-2 focus:ring-[#1B4332]"
                  />
                </div>
              </div>
              <label className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[#FAF8F5] border border-[#1B4332]/10 cursor-pointer">
                <div>
                  <div className="text-xs font-bold text-[#1B4332]">Discoverable on Explorers Board</div>
                  <div className="text-[11px] text-[#1F2933]/75">
                    {isCloudMode
                      ? 'Other signed-in Roam50 explorers can search, follow, and compare your display name, @handle, and visited counts live (never your email or notes). Uncheck for Private Mode.'
                      : 'Share your display name & totals with other accounts on this device (never email or notes).'}
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={data.profile?.isPublic !== false}
                  onChange={toggleLeaderboardVisibility}
                  className="w-4 h-4 accent-[#1B4332] shrink-0"
                />
              </label>

              {isCloudMode && (
                <div className="p-4 rounded-2xl bg-[#FAF8F5] border border-[#1B4332]/10 space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <div className="text-xs font-bold text-[#1B4332] flex items-center gap-1.5">
                        <Lock className="w-3.5 h-3.5 text-[#C85A32]" aria-hidden="true" /> Password Sign-In
                      </div>
                      <div className="text-[11px] text-[#1F2933]/75">
                        Add or change a password so you can sign in with email & password anytime (Magic Link still works too).
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setProfilePasswordOpen((open) => !open);
                        setProfilePasswordError('');
                        setProfileNewPassword('');
                        setProfileConfirmPassword('');
                      }}
                      className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white border border-[#1B4332]/15 text-xs font-semibold text-[#1B4332] hover:border-[#1B4332]/35 shrink-0 transition"
                    >
                      {profilePasswordOpen ? 'Cancel' : 'Set / Change'}
                    </button>
                  </div>

                  {profilePasswordOpen && (
                    <form onSubmit={handleProfilePasswordUpdate} className="space-y-3 pt-2 border-t border-[#1B4332]/10">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label
                            htmlFor="profile-new-password"
                            className="block text-[11px] font-semibold uppercase text-[#1B4332]/75 mb-1"
                          >
                            New Password
                          </label>
                          <div className="relative">
                            <input
                              id="profile-new-password"
                              type={profileShowPassword ? 'text' : 'password'}
                              required
                              minLength={8}
                              autoComplete="new-password"
                              value={profileNewPassword}
                              onChange={(e) => {
                                setProfileNewPassword(e.target.value);
                                if (profilePasswordError) setProfilePasswordError('');
                              }}
                              placeholder="At least 8 characters"
                              className="w-full min-h-[42px] pl-3 pr-10 py-2 rounded-xl bg-white border border-[#1B4332]/15 text-sm focus:outline-none focus:ring-2 focus:ring-[#1B4332]"
                            />
                            <button
                              type="button"
                              onClick={() => setProfileShowPassword((v) => !v)}
                              aria-label={profileShowPassword ? 'Hide password' : 'Show password'}
                              className="absolute right-1.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg text-[#1B4332]/70 hover:text-[#1B4332] flex items-center justify-center"
                            >
                              {profileShowPassword ? (
                                <EyeOff className="w-4 h-4" aria-hidden="true" />
                              ) : (
                                <Eye className="w-4 h-4" aria-hidden="true" />
                              )}
                            </button>
                          </div>
                        </div>
                        <div>
                          <label
                            htmlFor="profile-confirm-password"
                            className="block text-[11px] font-semibold uppercase text-[#1B4332]/75 mb-1"
                          >
                            Confirm Password
                          </label>
                          <input
                            id="profile-confirm-password"
                            type={profileShowPassword ? 'text' : 'password'}
                            required
                            minLength={8}
                            autoComplete="new-password"
                            value={profileConfirmPassword}
                            onChange={(e) => {
                              setProfileConfirmPassword(e.target.value);
                              if (profilePasswordError) setProfilePasswordError('');
                            }}
                            placeholder="Re-enter password"
                            className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-white border border-[#1B4332]/15 text-sm focus:outline-none focus:ring-2 focus:ring-[#1B4332]"
                          />
                        </div>
                      </div>

                      {profilePasswordError && (
                        <p role="alert" className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                          {profilePasswordError}
                        </p>
                      )}

                      <button
                        type="submit"
                        disabled={profilePasswordSaving}
                        className="min-h-[40px] px-4 py-2 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] disabled:opacity-60 text-white text-xs font-semibold flex items-center gap-1.5 transition"
                      >
                        <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                        {profilePasswordSaving ? 'Saving Password…' : 'Save Password'}
                      </button>
                    </form>
                  )}
                </div>
              )}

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

            <section
              aria-labelledby="profile-feedback-heading"
              className="bg-white rounded-3xl p-5 border border-[#1B4332]/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="flex items-start gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-[#FAF8F5] border border-[#1B4332]/10 text-[#C85A32] flex items-center justify-center shrink-0 mt-0.5">
                  <MessageSquarePlus className="w-5 h-5" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <h3 id="profile-feedback-heading" className="font-serif text-lg font-bold text-[#1B4332]">
                    Send Feedback
                  </h3>
                  <p className="text-xs text-[#1F2933]/70 mt-0.5 leading-relaxed">
                    Spot a bug, wrong park or city fact, or an idea for Roam50? Drop us a quick note.
                  </p>
                </div>
              </div>
              <button
                ref={profileFeedbackBtnRef}
                type="button"
                onClick={() => openFeedbackModal('profile')}
                className="w-full sm:w-auto min-h-[44px] px-4 py-2.5 rounded-xl bg-[#FAF8F5] hover:border-[#C85A32] border border-[#1B4332]/15 text-[#1B4332] text-xs font-semibold flex items-center justify-center gap-2 shrink-0 transition focus:outline-none focus:ring-2 focus:ring-[#1B4332]"
              >
                <MessageSquarePlus className="w-4 h-4 text-[#C85A32]" aria-hidden="true" />
                Share Feedback
              </button>
            </section>
          </div>
        )}
      </main>

      {/* More / Hamburger Menu Sheet */}
      {moreMenuOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={closeMoreMenu}
        >
          <div
            ref={moreDialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="more-menu-title"
            className="w-full sm:max-w-md max-h-[88vh] overflow-y-auto bg-white rounded-t-3xl sm:rounded-3xl p-5 pb-modal-safe space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1 rounded-full bg-[#1B4332]/20 mx-auto -mt-1 sm:hidden" aria-hidden="true" />
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-widest text-[#C85A32] flex items-center gap-1.5">
                  <Roam50Mark size={18} tone="default" simplified /> Field Guide
                </p>
                <h3 id="more-menu-title" className="font-serif text-2xl font-bold text-[#1B4332] mt-0.5">
                  More Destinations & Tools
                </h3>
              </div>
              <button
                ref={moreMenuCloseRef}
                type="button"
                onClick={closeMoreMenu}
                aria-label="Close more menu"
                className="w-10 h-10 rounded-full bg-[#FAF8F5] text-[#1B4332] flex items-center justify-center"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="space-y-2">
              <div className="text-[10px] font-bold uppercase tracking-widest text-[#1B4332]/65 px-1">
                Collections
              </div>
              <button
                type="button"
                onClick={() => navigateToTab('cities')}
                className={`w-full text-left p-4 rounded-2xl border transition flex items-center justify-between gap-3 ${
                  activeTab === 'cities'
                    ? 'bg-[#1B4332] text-white border-[#1B4332]'
                    : 'bg-[#FAF8F5] hover:border-[#C85A32] border-[#1B4332]/15 text-[#1B4332]'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                      activeTab === 'cities' ? 'bg-white/15 text-[#D4A373]' : 'bg-white text-[#C85A32]'
                    }`}
                  >
                    <Building2 className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-serif font-bold text-base">Top 50 U.S. Cities</span>
                      <span
                        className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                          activeTab === 'cities' ? 'bg-white/15 text-[#D4A373]' : 'bg-[#D4A373]/25 text-[#1B4332]'
                        }`}
                      >
                        1/3 of Field Score
                      </span>
                    </div>
                    <div className={`text-xs mt-0.5 tabular-nums ${activeTab === 'cities' ? 'text-white/80' : 'text-[#1F2933]/70'}`}>
                      50 largest U.S. metro areas (MSAs) · {visitedCitiesCount}/50 visited
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <ProgressRing
                    value={visitedCitiesCount}
                    total={50}
                    color={activeTab === 'cities' ? '#D4A373' : '#C85A32'}
                    size={30}
                  />
                  <ChevronRight className="w-4 h-4 opacity-70" aria-hidden="true" />
                </div>
              </button>
            </div>

            <div className="space-y-2 pt-1">
              <div className="text-[10px] font-bold uppercase tracking-widest text-[#1B4332]/65 px-1">
                Tools & Account
              </div>
              <button
                type="button"
                onClick={() => navigateToTab('optimizer')}
                className={`w-full text-left p-4 rounded-2xl border transition flex items-center justify-between gap-3 ${
                  activeTab === 'optimizer'
                    ? 'bg-[#1B4332] text-white border-[#1B4332]'
                    : 'bg-[#FAF8F5] hover:border-[#C85A32] border-[#1B4332]/10 text-[#1B4332]'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                      activeTab === 'optimizer' ? 'bg-white/15 text-[#D4A373]' : 'bg-white text-[#C85A32]'
                    }`}
                  >
                    <Sparkles className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <div className="font-serif font-bold text-base">Trip Optimizer</div>
                    <div className={`text-xs ${activeTab === 'optimizer' ? 'text-white/80' : 'text-[#1F2933]/70'}`}>
                      Build tailored weekend briefs & points strategies
                    </div>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 opacity-70 shrink-0" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => navigateToTab('profile')}
                className={`w-full text-left p-4 rounded-2xl border transition flex items-center justify-between gap-3 ${
                  activeTab === 'profile'
                    ? 'bg-[#1B4332] text-white border-[#1B4332]'
                    : 'bg-[#FAF8F5] hover:border-[#C85A32] border-[#1B4332]/10 text-[#1B4332]'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                      activeTab === 'profile' ? 'bg-white/15 text-[#D4A373]' : 'bg-white text-[#C85A32]'
                    }`}
                  >
                    <User className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <div className="font-serif font-bold text-base">Profile & Backup</div>
                    <div className={`text-xs truncate ${activeTab === 'profile' ? 'text-white/80' : 'text-[#1F2933]/70'}`}>
                      {currentUserProfile.name} ({currentUserProfile.handle}) · Export/Import JSON
                    </div>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 opacity-70 shrink-0" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => openFeedbackModal('more')}
                className="w-full min-h-[44px] text-left p-4 rounded-2xl border transition flex items-center justify-between gap-3 bg-[#FAF8F5] hover:border-[#C85A32] border-[#1B4332]/10 text-[#1B4332] focus:outline-none focus:ring-2 focus:ring-[#1B4332]"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 bg-white text-[#C85A32]">
                    <MessageSquarePlus className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <div className="font-serif font-bold text-base">Send Feedback</div>
                    <div className="text-xs text-[#1F2933]/70">
                      Report a bug, suggest an idea, or flag a data fix
                    </div>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 opacity-70 shrink-0" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* State Detail Drawer */}
      {selectedState && (
        <div
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={closeStateDrawer}
        >
          <div
            ref={stateDialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="state-dialog-title"
            className="w-full sm:max-w-md max-h-[88vh] overflow-y-auto bg-white rounded-t-3xl sm:rounded-3xl p-6 pb-modal-safe space-y-4 shadow-2xl"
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
                onClick={closeStateDrawer}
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
              {STATE_STATUS_OPTIONS.map((opt) => {
                const active = (data.states[selectedState.code]?.status || 'remaining') === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => updateStateStatus(selectedState.code, opt.id)}
                    className={`min-h-[44px] py-2.5 rounded-xl text-xs font-semibold border transition ${
                      active ? opt.activeClass : 'bg-[#FAF8F5] text-[#1B4332] border-[#1B4332]/15'
                    }`}
                  >
                    {opt.label}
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
                maxLength={2000}
                value={stateNoteDraft}
                onChange={(e) => handleStateNoteChange(e.target.value)}
                onBlur={() => commitStateNotes(selectedState.code, stateNoteDraft)}
                placeholder="Cities visited, favorite roasters, hikes..."
                className="w-full p-3 rounded-xl bg-[#FAF8F5] border border-[#1B4332]/15 text-sm focus:outline-none focus:ring-2 focus:ring-[#1B4332]"
              />
            </div>
          </div>
        </div>
      )}

      {/* Feedback Modal (Statically imported for instant 100% offline-ready drafting) */}
      {feedbackOpen && (
        <FeedbackModal
          isOpen={feedbackOpen}
          onClose={closeFeedbackModal}
          onSuccess={handleFeedbackSuccess}
          activeTab={activeTab}
          isCloudMode={isCloudMode}
          syncStatus={syncStatus}
          userEmail={user?.email || null}
          draft={feedbackDraft}
          onDraftChange={setFeedbackDraft}
          onResetDraft={resetFeedbackDraft}
          fallbackFocusRef={feedbackFallbackFocusRef}
        />
      )}

      {/* Toast (Top on mobile while bulk bar is open so it never overlaps multi-row bulk controls) */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed inset-x-4 sm:left-auto sm:right-6 sm:max-w-md z-50 bg-[#1B4332] text-white px-4 py-3 rounded-2xl shadow-xl flex items-center justify-between gap-3 text-sm ${
            anyBulkBarOpen ? 'top-20 lg:top-auto lg:bottom-24' : 'bottom-above-nav lg:bottom-6'
          }`}
        >
          <span>{toast.message}</span>
          {toast.withUndo && (
            <button
              type="button"
              onClick={handleUndo}
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#C85A32] hover:bg-[#b54e29] text-white text-xs font-semibold flex items-center gap-1.5 shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" /> Undo
            </button>
          )}
        </div>
      )}

      {/* Mobile Bottom Nav */}
      <nav
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t border-[#1B4332]/10 pb-safe"
        aria-label="Mobile navigation"
      >
        <div className="grid grid-cols-4 px-1 pt-2">
          {PRIMARY_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => navigateToTab(tab.id)}
                className={`min-h-[44px] flex flex-col items-center justify-center py-1 gap-1 text-[11px] font-semibold ${
                  active ? 'text-[#C85A32]' : 'text-[#1B4332]/70'
                }`}
              >
                <Icon className="w-5 h-5" aria-hidden="true" />
                {tab.shortLabel}
              </button>
            );
          })}
          <button
            ref={mobileMoreBtnRef}
            type="button"
            aria-expanded={moreMenuOpen}
            aria-haspopup="dialog"
            onClick={() => setMoreMenuOpen(true)}
            className={`min-h-[44px] flex flex-col items-center justify-center py-1 gap-1 text-[11px] font-semibold relative ${
              isMoreSectionActive ? 'text-[#C85A32]' : 'text-[#1B4332]/70'
            }`}
          >
            <span className="relative">
              <Menu className="w-5 h-5" aria-hidden="true" />
              {isMoreSectionActive && (
                <span className="w-2 h-2 rounded-full bg-[#C85A32] absolute -top-0.5 -right-1" aria-hidden="true" />
              )}
            </span>
            {activeMoreLabel}
          </button>
        </div>
      </nav>
    </div>
  );
}
