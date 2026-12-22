import React, { useState, useEffect, useMemo } from 'react';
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
} from 'lucide-react';
import { US_STATES, REMAINING_11_CODES } from './data/statesData';
import { NATIONAL_PARKS } from './data/parksData';

const STORAGE_KEY = 'roam50_user_data_v1';

const DEFAULT_DATA = {
  states: {}, // { [code]: { status: 'visited' | 'next' | 'remaining', notes: '' } }
  parks: {}, // { [id]: { visited: boolean, date: '', notes: '' } }
  savedBriefs: [],
};

const POINTS_OPTIONS = ['Chase UR', 'Capital One', 'Amex MR', 'Delta SkyMiles', 'Marriott Bonvoy'];

function ProgressRing({ value, total, color = '#C85A32', size = 34 }) {
  const pct = total > 0 ? Math.min(1, value / total) : 0;
  const r = (size - 6) / 2;
  const c = 2 * Math.PI * r;
  return (
    <svg width={size} height={size} className="-rotate-90">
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
      const saved = localStorage.getItem('roam50_auth_user');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [activeTab, setActiveTab] = useState('states');
  const [data, setData] = useState(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? { ...DEFAULT_DATA, ...JSON.parse(raw) } : DEFAULT_DATA;
    } catch {
      return DEFAULT_DATA;
    }
  });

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

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch {
      // ignore storage errors
    }
  }, [data]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setSelectedState(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const showToast = (message, withUndo = false) => {
    setToast({ message, withUndo });
    setTimeout(() => setToast(null), 5000);
  };

  const handleLogin = (e) => {
    e.preventDefault();
    if (!emailInput.trim()) return;
    const u = { email: emailInput.trim(), mode: 'email' };
    setUser(u);
    localStorage.setItem('roam50_auth_user', JSON.stringify(u));
  };

  const handleDemoLogin = () => {
    const u = { email: 'demo@roam50.furqan.one', mode: 'demo' };
    setUser(u);
    localStorage.setItem('roam50_auth_user', JSON.stringify(u));
  };

  const handleLogout = () => {
    setUser(null);
    localStorage.removeItem('roam50_auth_user');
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

  const updateStateStatus = (code, status) => {
    setData((prev) => ({
      ...prev,
      states: {
        ...prev.states,
        [code]: { ...(prev.states[code] || {}), status },
      },
    }));
  };

  const updateStateNotes = (code, notes) => {
    setData((prev) => ({
      ...prev,
      states: {
        ...prev.states,
        [code]: { status: prev.states[code]?.status || 'remaining', notes },
      },
    }));
  };

  const togglePark = (id) => {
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
  };

  const visitedStatesCount = useMemo(
    () => US_STATES.filter((s) => data.states[s.code]?.status === 'visited').length,
    [data.states]
  );

  const visitedParksCount = useMemo(
    () => NATIONAL_PARKS.filter((p) => data.parks[p.id]?.visited).length,
    [data.parks]
  );

  const remainingStates = useMemo(
    () => US_STATES.filter((s) => data.states[s.code]?.status !== 'visited'),
    [data.states]
  );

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
    const st = US_STATES.find((s) => s.code === optTarget) || US_STATES[0];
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
      savedBriefs: [generatedBrief, ...(prev.savedBriefs || [])],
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
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        setData({ ...DEFAULT_DATA, ...parsed });
        showToast('Backup restored successfully.');
      } catch {
        showToast('Invalid JSON backup file.');
      }
    };
    reader.readAsText(file);
  };

  const copyText = (key, text) => {
    navigator.clipboard?.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  // Auth Screen
  if (!user) {
    return (
      <div className="min-h-screen bg-[#FAF8F5] flex items-center justify-center p-5 topo-bg">
        <div className="w-full max-w-md bg-white rounded-3xl shadow-xl border border-[#1B4332]/10 overflow-hidden">
          <div className="bg-[#1B4332] text-[#FAF8F5] p-8 relative">
            <div className="flex items-center gap-2 text-[#D4A373] text-xs font-semibold uppercase tracking-widest mb-2">
              <Compass className="w-4 h-4" /> National Park Field Guide
            </div>
            <h1 className="font-serif text-4xl font-bold tracking-tight">Roam50</h1>
            <p className="text-sm text-[#FAF8F5]/80 mt-2">
              Track all 50 U.S. states, stamp all 63 National Parks, and plan points-optimized trips from Tampa.
            </p>
          </div>
          <form onSubmit={handleLogin} className="p-7 space-y-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#1B4332]/70 mb-1.5">
                Email
              </label>
              <input
                type="email"
                required
                value={emailInput}
                onChange={(e) => setEmailInput(e.target.value)}
                placeholder="you@furqan.one"
                className="w-full px-4 py-3 rounded-xl border border-[#1B4332]/15 bg-[#FAF8F5] focus:outline-none focus:ring-2 focus:ring-[#1B4332]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#1B4332]/70 mb-1.5">
                Password
              </label>
              <input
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
              className="w-full py-3.5 rounded-xl bg-[#1B4332] text-white font-semibold hover:bg-[#2D6A4F] transition"
            >
              Sign In / Create Account
            </button>
            <button
              type="button"
              onClick={handleDemoLogin}
              className="w-full py-3 rounded-xl border border-[#1B4332]/20 text-[#1B4332] font-semibold hover:bg-[#1B4332]/5 transition"
            >
              Preview Demo
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FAF8F5] pb-24 md:pb-10">
      {/* Desktop Top Bar */}
      <header className="sticky top-0 z-30 bg-[#FAF8F5]/90 backdrop-blur-md border-b border-[#1B4332]/10">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#1B4332] text-[#FAF8F5] flex items-center justify-center font-serif font-bold text-lg">
              R
            </div>
            <div>
              <span className="font-serif text-xl font-bold text-[#1B4332]">Roam50</span>
              <span className="ml-2 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#1B4332]/10 text-[#1B4332]">
                {user.mode === 'demo' ? 'Demo' : 'Synced'}
              </span>
            </div>
          </div>

          <nav className="hidden md:flex items-center gap-1 bg-white p-1 rounded-2xl border border-[#1B4332]/10">
            {[
              { id: 'states', label: '50 States', icon: Map },
              { id: 'parks', label: '63 Parks', icon: Trees },
              { id: 'optimizer', label: 'Trip Optimizer', icon: Sparkles },
              { id: 'profile', label: 'Profile & DNS', icon: User },
            ].map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition ${
                    active ? 'bg-[#1B4332] text-white' : 'text-[#1F2933]/70 hover:text-[#1B4332]'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {tab.label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2">
              <ProgressRing value={visitedStatesCount} total={50} color="#C85A32" />
              <div className="leading-tight">
                <div className="text-xs font-bold text-[#1B4332]">{visitedStatesCount}/50</div>
                <div className="text-[10px] text-[#1F2933]/60">States</div>
              </div>
            </div>
            <div className="hidden sm:flex items-center gap-2">
              <ProgressRing value={visitedParksCount} total={63} color="#1B4332" />
              <div className="leading-tight">
                <div className="text-xs font-bold text-[#1B4332]">{visitedParksCount}/63</div>
                <div className="text-[10px] text-[#1F2933]/60">Parks</div>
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
                <h2 className="font-serif text-3xl font-bold mt-1">
                  {visitedStatesCount} Visited · {50 - visitedStatesCount} Remaining
                </h2>
                <p className="text-sm text-[#FAF8F5]/80 mt-1">
                  Tap any state tile to log status, notes, warm-weather windows, and TPA/PIE nonstop flights.
                </p>
              </div>
              <button
                onClick={load39Preset}
                className="shrink-0 px-4 py-2.5 rounded-xl bg-[#C85A32] hover:bg-[#b54e29] text-white text-sm font-semibold transition"
              >
                Load 39-State Preset
              </button>
            </section>

            {/* Cartogram */}
            <section className="bg-white rounded-3xl p-4 sm:p-6 border border-[#1B4332]/10 overflow-x-auto">
              <div className="min-w-[640px] grid grid-cols-12 gap-1.5">
                {Array.from({ length: 8 * 12 }).map((_, idx) => {
                  const r = Math.floor(idx / 12);
                  const c = idx % 12;
                  const st = US_STATES.find((s) => s.row === r && s.col === c);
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
                      onClick={() => setSelectedState(st)}
                      className={`aspect-square rounded-xl flex flex-col items-center justify-center font-bold text-xs transition relative ${bg}`}
                      title={`${st.name} (${status})`}
                    >
                      <span>{st.code}</span>
                      {st.nonstop && status !== 'visited' && (
                        <span className="w-1.5 h-1.5 rounded-full bg-[#D4A373] absolute top-1.5 right-1.5" />
                      )}
                    </button>
                  );
                })}
              </div>
              <div className="flex flex-wrap items-center gap-4 mt-4 text-xs text-[#1F2933]/70">
                <span className="flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded bg-[#1B4332]" /> Visited
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded bg-[#C85A32]" /> Next Up
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded bg-[#FAF8F5] border border-[#1B4332]/20" /> Remaining
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-[#D4A373]" /> Nonstop from TPA/PIE
                </span>
              </div>
            </section>

            {/* Filter & List */}
            <div className="flex flex-wrap gap-2">
              {[
                { id: 'all', label: 'All (50)' },
                { id: 'remaining', label: 'Remaining' },
                { id: 'nonstop', label: 'Remaining + TPA/PIE Nonstop' },
                { id: 'next', label: 'Next Up' },
                { id: 'visited', label: 'Visited' },
              ].map((f) => (
                <button
                  key={f.id}
                  onClick={() => setStateFilter(f.id)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition ${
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
                      <p className="text-xs text-[#1F2933]/65 mt-1">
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
              <h2 className="font-serif text-3xl font-bold mt-1">{visitedParksCount} of 63 Parks Stamped</h2>
              <div className="mt-4 flex flex-col sm:flex-row gap-3">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 absolute left-3.5 top-3.5 text-[#1B4332]/50" />
                  <input
                    value={parkSearch}
                    onChange={(e) => setParkSearch(e.target.value)}
                    placeholder="Search park, state, or region..."
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-white text-[#1F2933] text-sm focus:outline-none"
                  />
                </div>
                <div className="flex gap-2">
                  {['all', 'visited', 'remaining'].map((f) => (
                    <button
                      key={f}
                      onClick={() => setParkFilter(f)}
                      className={`px-3.5 py-2 rounded-xl text-xs font-semibold capitalize ${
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
                    onClick={() => togglePark(park.id)}
                    className={`text-left p-4 rounded-2xl border transition flex items-center justify-between gap-3 ${
                      visited
                        ? 'bg-[#1B4332] text-white border-[#1B4332]'
                        : 'bg-white text-[#1F2933] border-[#1B4332]/10 hover:border-[#C85A32]'
                    }`}
                  >
                    <div>
                      <div className="font-serif font-bold text-base">{park.name}</div>
                      <div className={`text-xs mt-0.5 ${visited ? 'text-white/75' : 'text-[#1F2933]/60'}`}>
                        {park.state} · {park.region} · {park.season}
                      </div>
                    </div>
                    <div
                      className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
                        visited ? 'bg-[#C85A32] text-white' : 'bg-[#FAF8F5] text-[#1B4332]/40'
                      }`}
                    >
                      <Check className="w-4 h-4" />
                    </div>
                  </button>
                );
              })}
            </div>
          </>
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
                <label className="block text-xs font-semibold uppercase text-[#1B4332]/70 mb-1.5">
                  Target State
                </label>
                <select
                  value={optTarget}
                  onChange={(e) => setOptTarget(e.target.value)}
                  className="w-full px-3.5 py-3 rounded-xl bg-[#FAF8F5] border border-[#1B4332]/15 text-sm font-medium"
                >
                  {(remainingStates.length ? remainingStates : US_STATES).map((s) => (
                    <option key={s.code} value={s.code}>
                      {s.name} ({s.code}) {s.nonstop ? '· Nonstop TPA/PIE' : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase text-[#1B4332]/70 mb-1.5">
                  Trip Length
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {['3', '4', '5'].map((d) => (
                    <button
                      key={d}
                      onClick={() => setOptDays(d)}
                      className={`py-2.5 rounded-xl text-sm font-semibold border ${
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
                <label className="block text-xs font-semibold uppercase text-[#1B4332]/70 mb-1.5">
                  Points Currencies
                </label>
                <div className="flex flex-wrap gap-2">
                  {POINTS_OPTIONS.map((pt) => {
                    const active = optPoints.includes(pt);
                    return (
                      <button
                        key={pt}
                        onClick={() =>
                          setOptPoints((prev) =>
                            prev.includes(pt) ? prev.filter((x) => x !== pt) : [...prev, pt]
                          )
                        }
                        className={`px-3 py-1.5 rounded-full text-xs font-semibold transition ${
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
                onClick={generateTripBrief}
                className="w-full py-3.5 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white font-semibold flex items-center justify-center gap-2 transition"
              >
                <Sparkles className="w-4 h-4" /> Generate Trip Brief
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
                      onClick={saveBrief}
                      className="px-3.5 py-2 rounded-xl bg-[#FAF8F5] border border-[#1B4332]/15 text-xs font-semibold text-[#1B4332] flex items-center gap-1.5 hover:border-[#C85A32]"
                    >
                      <Bookmark className="w-3.5 h-3.5" /> Save Brief
                    </button>
                  </div>

                  <div className="grid sm:grid-cols-2 gap-3">
                    <div className="p-4 rounded-2xl bg-[#FAF8F5]">
                      <div className="flex items-center gap-2 text-xs font-bold text-[#1B4332] mb-1">
                        <Plane className="w-4 h-4 text-[#C85A32]" /> Flight Routing
                      </div>
                      <p className="text-sm text-[#1F2933]/80">{generatedBrief.flight}</p>
                    </div>
                    <div className="p-4 rounded-2xl bg-[#FAF8F5]">
                      <div className="flex items-center gap-2 text-xs font-bold text-[#1B4332] mb-1">
                        <Mountain className="w-4 h-4 text-[#C85A32]" /> Signature Hike & Window
                      </div>
                      <p className="text-sm text-[#1F2933]/80">
                        {generatedBrief.hike} ({generatedBrief.window})
                      </p>
                    </div>
                    <div className="p-4 rounded-2xl bg-[#FAF8F5]">
                      <div className="flex items-center gap-2 text-xs font-bold text-[#1B4332] mb-1">
                        <Coffee className="w-4 h-4 text-[#C85A32]" /> Coffee & Dining Filter
                      </div>
                      <p className="text-sm text-[#1F2933]/80">{generatedBrief.coffeeAndDining}</p>
                    </div>
                    <div className="p-4 rounded-2xl bg-[#FAF8F5]">
                      <div className="flex items-center gap-2 text-xs font-bold text-[#1B4332] mb-1">
                        <Utensils className="w-4 h-4 text-[#C85A32]" /> Points Strategy
                      </div>
                      <p className="text-sm text-[#1F2933]/80">{generatedBrief.pointsStrategy}</p>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="bg-white rounded-3xl p-10 border border-dashed border-[#1B4332]/20 text-center text-sm text-[#1F2933]/60">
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
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="font-serif text-2xl font-bold text-[#1B4332]">Account & Backup</h2>
                  <p className="text-xs text-[#1F2933]/65 mt-0.5">{user.email}</p>
                </div>
                <button
                  onClick={handleLogout}
                  className="px-3.5 py-2 rounded-xl border border-[#1B4332]/15 text-xs font-semibold text-[#1B4332] flex items-center gap-1.5"
                >
                  <LogOut className="w-3.5 h-3.5" /> Sign Out
                </button>
              </div>
              <div className="flex flex-wrap gap-3 pt-2">
                <button
                  onClick={exportBackup}
                  className="px-4 py-2.5 rounded-xl bg-[#1B4332] text-white text-xs font-semibold flex items-center gap-2"
                >
                  <Download className="w-4 h-4" /> Export JSON Backup
                </button>
                <label className="px-4 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#1B4332]/15 text-[#1B4332] text-xs font-semibold flex items-center gap-2 cursor-pointer">
                  <Upload className="w-4 h-4" /> Import JSON Backup
                  <input type="file" accept="application/json" onChange={importBackup} className="hidden" />
                </label>
              </div>
            </section>

            <section className="bg-white rounded-3xl p-6 border border-[#1B4332]/10 space-y-3">
              <h2 className="font-serif text-2xl font-bold text-[#1B4332]">Host on roam50.furqan.one</h2>
              <p className="text-xs text-[#1F2933]/70">
                Add this CNAME record in Spaceship DNS Management after importing the repo into Vercel:
              </p>
              <div className="p-3.5 rounded-2xl bg-[#FAF8F5] border border-[#1B4332]/10 text-xs font-mono space-y-1.5">
                <div className="flex justify-between items-center">
                  <span>Type: CNAME | Host: roam50</span>
                  <button
                    onClick={() => copyText('host', 'roam50')}
                    className="text-[#C85A32] font-sans font-semibold flex items-center gap-1"
                  >
                    {copiedKey === 'host' ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    Copy
                  </button>
                </div>
                <div className="flex justify-between items-center">
                  <span>Value: cname.vercel-dns.com</span>
                  <button
                    onClick={() => copyText('val', 'cname.vercel-dns.com')}
                    className="text-[#C85A32] font-sans font-semibold flex items-center gap-1"
                  >
                    {copiedKey === 'val' ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    Copy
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
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setSelectedState(null)}
        >
          <div
            className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between">
              <div>
                <span className="text-xs font-semibold uppercase tracking-wider text-[#C85A32]">
                  {selectedState.region} · {selectedState.window}
                </span>
                <h3 className="font-serif text-3xl font-bold text-[#1B4332]">{selectedState.name}</h3>
              </div>
              <button
                onClick={() => setSelectedState(null)}
                className="p-2 rounded-full bg-[#FAF8F5] text-[#1B4332]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-sm text-[#1F2933]/75">
              <strong>Top Hike:</strong> {selectedState.hike}
            </p>

            <div className="grid grid-cols-3 gap-2">
              {['visited', 'next', 'remaining'].map((st) => {
                const active = (data.states[selectedState.code]?.status || 'remaining') === st;
                return (
                  <button
                    key={st}
                    onClick={() => updateStateStatus(selectedState.code, st)}
                    className={`py-2.5 rounded-xl text-xs font-semibold capitalize border transition ${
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
              <label className="block text-xs font-semibold uppercase text-[#1B4332]/70 mb-1">
                Trip Notes
              </label>
              <textarea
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
        <div className="fixed bottom-20 md:bottom-6 right-4 z-50 bg-[#1B4332] text-white px-4 py-3 rounded-2xl shadow-xl flex items-center gap-3 text-sm">
          <span>{toast.message}</span>
          {toast.withUndo && (
            <button
              onClick={undoPreset}
              className="px-2.5 py-1 rounded-lg bg-[#C85A32] text-white text-xs font-semibold flex items-center gap-1"
            >
              <RotateCcw className="w-3 h-3" /> Undo
            </button>
          )}
        </div>
      )}

      {/* Mobile Bottom Nav */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white/90 backdrop-blur-md border-t border-[#1B4332]/10 pb-safe">
        <div className="grid grid-cols-4 px-2 pt-2">
          {[
            { id: 'states', label: 'States', icon: Map },
            { id: 'parks', label: 'Parks', icon: Trees },
            { id: 'optimizer', label: 'Plan', icon: Sparkles },
            { id: 'profile', label: 'Profile', icon: User },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`flex flex-col items-center justify-center py-1.5 gap-1 text-[11px] font-semibold ${
                  active ? 'text-[#C85A32]' : 'text-[#1B4332]/60'
                }`}
              >
                <Icon className="w-5 h-5" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
