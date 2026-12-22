import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  Trophy,
  Users,
  Map,
  Trees,
  Search,
  UserPlus,
  UserCheck,
  ArrowLeftRight,
  Share2,
  X,
  CheckCircle2,
  Copy,
  Sparkles,
  Eye,
  EyeOff,
  Award,
  Plus,
  Check,
  Trash2,
  Compass,
  ChevronRight,
  Info,
} from 'lucide-react';
import { US_STATES } from '../data/statesData';
import { NATIONAL_PARKS } from '../data/parksData';
import {
  TOTAL_STATES,
  TOTAL_PARKS,
  computeExplorerScore,
  getExplorerTier,
  encodePassportCode,
  decodePassportCode,
} from '../data/communityData';

const METRIC_TABS = [
  { id: 'combined', label: 'All-Around', icon: Award },
  { id: 'states', label: '50 States', icon: Map },
  { id: 'parks', label: '63 Parks', icon: Trees },
];

const INITIAL_CHIP_LIMIT = 12;

function getInitials(name) {
  const parts = (name || 'R').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'R';
  return parts
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('');
}

function getMetricValue(entry, metric) {
  if (metric === 'states') return entry.statesCount;
  if (metric === 'parks') return entry.parksCount;
  return entry.combinedScore;
}

function assignCompetitionRanks(list, metric) {
  const sorted = [...list].sort((a, b) => {
    if (metric === 'states') {
      return b.statesCount - a.statesCount || b.parksCount - a.parksCount || a.name.localeCompare(b.name);
    }
    if (metric === 'parks') {
      return b.parksCount - a.parksCount || b.statesCount - a.statesCount || a.name.localeCompare(b.name);
    }
    return b.combinedScore - a.combinedScore || b.statesCount - a.statesCount || a.name.localeCompare(b.name);
  });

  let prevValue = null;
  let prevRank = 1;
  return sorted.map((entry, idx) => {
    const val = getMetricValue(entry, metric);
    const rank = idx === 0 ? 1 : val === prevValue ? prevRank : idx + 1;
    prevValue = val;
    prevRank = rank;
    return { ...entry, rank };
  });
}

function ChipSection({
  title,
  titleClass,
  items,
  emptyText,
  expanded,
  onToggleExpand,
  renderChip,
}) {
  const shown = expanded ? items : items.slice(0, INITIAL_CHIP_LIMIT);
  const hiddenCount = items.length - shown.length;

  return (
    <div>
      <h4 className={`text-xs font-bold uppercase tracking-wider mb-2.5 ${titleClass}`}>
        {title} ({items.length})
      </h4>
      {items.length === 0 ? (
        <p className="text-xs text-[#1F2933]/70">{emptyText}</p>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            {shown.map(renderChip)}
          </div>
          {hiddenCount > 0 && (
            <button
              type="button"
              onClick={onToggleExpand}
              className="mt-2.5 text-xs font-semibold text-[#C85A32] hover:underline py-1"
            >
              Show all {items.length} (+{hiddenCount} more)
            </button>
          )}
          {expanded && items.length > INITIAL_CHIP_LIMIT && (
            <button
              type="button"
              onClick={onToggleExpand}
              className="mt-2.5 text-xs font-semibold text-[#1B4332]/75 hover:underline py-1"
            >
              Show fewer
            </button>
          )}
        </>
      )}
    </div>
  );
}

export default function LeaderboardView({
  currentUserProfile,
  explorers,
  followingIds,
  nextStateCodes,
  onToggleFollow,
  onImportFriend,
  onRemoveFriend,
  onToggleVisibility,
  onToggleStateNext,
  onTogglePark,
  onNavigateTab,
  showToast,
}) {
  const [metric, setMetric] = useState('combined'); // 'combined' | 'states' | 'parks'
  const [scope, setScope] = useState('all'); // 'all' | 'following'
  const [showSampleExplorers, setShowSampleExplorers] = useState(true);
  const [search, setSearch] = useState('');
  const [compareTargetId, setCompareTargetId] = useState(null);
  const [compareTab, setCompareTab] = useState('states'); // 'states' | 'parks'
  const [expandedSections, setExpandedSections] = useState({});
  const [showShareModal, setShowShareModal] = useState(false);
  const [importCode, setImportCode] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);
  const [showPrivacyNote, setShowPrivacyNote] = useState(false);

  const copyTimerRef = useRef(null);
  const compareCloseRef = useRef(null);
  const shareCloseRef = useRef(null);
  const triggerRef = useRef(null);

  const followingSet = useMemo(() => new Set(followingIds), [followingIds]);
  const nextStateSet = useMemo(() => new Set(nextStateCodes), [nextStateCodes]);
  const myStatesSet = useMemo(
    () => new Set(currentUserProfile.visitedStates),
    [currentUserProfile.visitedStates]
  );
  const myParksSet = useMemo(
    () => new Set(currentUserProfile.visitedParks),
    [currentUserProfile.visitedParks]
  );

  const isZeroState =
    currentUserProfile.visitedStates.length === 0 &&
    currentUserProfile.visitedParks.length === 0;

  // Normalize all explorers with safe arrays & computed metrics
  const enrichedAll = useMemo(() => {
    return explorers.map((ex) => {
      const safeStates = Array.isArray(ex.visitedStates) ? ex.visitedStates : [];
      const safeParks = Array.isArray(ex.visitedParks) ? ex.visitedParks : [];
      const statesCount = safeStates.length;
      const parksCount = safeParks.length;
      const combinedScore = computeExplorerScore(statesCount, parksCount);
      const tier = getExplorerTier(statesCount, parksCount);
      return {
        ...ex,
        visitedStates: safeStates,
        visitedParks: safeParks,
        statesCount,
        parksCount,
        combinedScore,
        tier,
      };
    });
  }, [explorers]);

  // Pool respecting sample toggle
  const activePool = useMemo(
    () => (showSampleExplorers ? enrichedAll : enrichedAll.filter((ex) => !ex.isSeed)),
    [enrichedAll, showSampleExplorers]
  );

  // Count of actually visible followed explorers in activePool
  const activeFollowingCount = useMemo(
    () => activePool.filter((ex) => !ex.isCurrentUser && followingSet.has(ex.id)).length,
    [activePool, followingSet]
  );

  // Scoped pool (Everyone vs Following circle) for truthful ranking
  const scopedPool = useMemo(() => {
    if (scope === 'following') {
      return activePool.filter((ex) => ex.isCurrentUser || followingSet.has(ex.id));
    }
    return activePool;
  }, [activePool, scope, followingSet]);

  const rankedScoped = useMemo(
    () => assignCompetitionRanks(scopedPool, metric),
    [scopedPool, metric]
  );

  const myIndex = useMemo(
    () => rankedScoped.findIndex((ex) => ex.isCurrentUser),
    [rankedScoped]
  );
  const myEntry = myIndex >= 0 ? rankedScoped[myIndex] : null;

  // Nearest explorer strictly ahead on the active metric (handles competition ties accurately)
  const nextAhead = useMemo(() => {
    if (!myEntry || myIndex <= 0) return null;
    const myVal = getMetricValue(myEntry, metric);
    for (let i = myIndex - 1; i >= 0; i--) {
      if (getMetricValue(rankedScoped[i], metric) > myVal) {
        return rankedScoped[i];
      }
    }
    return rankedScoped[myIndex - 1] || null;
  }, [rankedScoped, myEntry, myIndex, metric]);

  const visibleExplorers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rankedScoped;
    return rankedScoped.filter(
      (ex) =>
        ex.name.toLowerCase().includes(q) ||
        ex.handle.toLowerCase().includes(q) ||
        (ex.homeAirport || '').toLowerCase().includes(q)
    );
  }, [rankedScoped, search]);

  const compareTarget = useMemo(
    () => (compareTargetId ? enrichedAll.find((ex) => ex.id === compareTargetId) || null : null),
    [compareTargetId, enrichedAll]
  );

  // Single-pass comparison partitioning (states & parks)
  const comparison = useMemo(() => {
    if (!compareTarget) return null;
    const theirStates = new Set(compareTarget.visitedStates);
    const theirParks = new Set(compareTarget.visitedParks);

    const sharedStates = [];
    const onlyThemStates = [];
    const onlyMeStates = [];
    for (let i = 0; i < US_STATES.length; i++) {
      const s = US_STATES[i];
      const inMe = myStatesSet.has(s.code);
      const inThem = theirStates.has(s.code);
      if (inMe && inThem) sharedStates.push(s);
      else if (!inMe && inThem) onlyThemStates.push(s);
      else if (inMe && !inThem) onlyMeStates.push(s);
    }
    // Surface nonstop-from-TPA/PIE states first in discovery list
    onlyThemStates.sort((a, b) => Number(b.nonstop) - Number(a.nonstop) || a.name.localeCompare(b.name));

    const sharedParks = [];
    const onlyThemParks = [];
    const onlyMeParks = [];
    for (let i = 0; i < NATIONAL_PARKS.length; i++) {
      const p = NATIONAL_PARKS[i];
      const inMe = myParksSet.has(p.id);
      const inThem = theirParks.has(p.id);
      if (inMe && inThem) sharedParks.push(p);
      else if (!inMe && inThem) onlyThemParks.push(p);
      else if (inMe && !inThem) onlyMeParks.push(p);
    }

    return {
      sharedStates,
      onlyThemStates,
      onlyMeStates,
      sharedParks,
      onlyThemParks,
      onlyMeParks,
    };
  }, [compareTarget, myStatesSet, myParksSet]);

  const myPassportCode = useMemo(
    () => encodePassportCode(currentUserProfile),
    [currentUserProfile]
  );

  // Live decode preview while typing/pasting a friend's code
  const importPreview = useMemo(() => {
    const trimmed = importCode.trim();
    if (!trimmed) return { status: 'empty', profile: null };
    const decoded = decodePassportCode(trimmed);
    if (!decoded) return { status: 'invalid', profile: null };
    if (decoded.handle.toLowerCase() === currentUserProfile.handle.toLowerCase()) {
      return { status: 'self', profile: decoded };
    }
    const isUpdate = explorers.some((ex) => ex.isImportedFriend && ex.id === decoded.id);
    return { status: isUpdate ? 'update' : 'valid', profile: decoded };
  }, [importCode, currentUserProfile.handle, explorers]);

  // Modal Escape key, body scroll lock, and focus management
  const anyModalOpen = Boolean(compareTarget || showShareModal);

  useEffect(() => {
    if (!anyModalOpen) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (showShareModal) setShowShareModal(false);
        else if (compareTargetId) setCompareTargetId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [anyModalOpen, showShareModal, compareTargetId]);

  useEffect(() => {
    if (showShareModal) {
      shareCloseRef.current?.focus();
    } else if (compareTargetId) {
      compareCloseRef.current?.focus();
    } else if (triggerRef.current) {
      triggerRef.current.focus();
      triggerRef.current = null;
    }
  }, [showShareModal, compareTargetId]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const openComparison = (explorer, e) => {
    triggerRef.current = e?.currentTarget || document.activeElement;
    setCompareTargetId(explorer.id);
    setCompareTab(metric === 'parks' ? 'parks' : 'states');
    setExpandedSections({});
  };

  const openShareModal = (e) => {
    triggerRef.current = e?.currentTarget || document.activeElement;
    setShowShareModal(true);
  };

  const handleCopyPassport = async () => {
    if (!myPassportCode) return;
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
      await navigator.clipboard.writeText(myPassportCode);
      setCopiedCode(true);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      showToast('Could not copy automatically — select and copy the code directly.');
    }
  };

  const handleNativeShare = async () => {
    const shareText = `Compare our 50-State & 63 National Parks progress on Roam50! Paste my Passport Code in the Explorers tab:\n\n${myPassportCode}`;
    if (navigator.share) {
      try {
        await navigator.share({
          title: `${currentUserProfile.name}'s Roam50 Passport`,
          text: shareText,
        });
        return;
      } catch (err) {
        if (err?.name === 'AbortError') return;
      }
    }
    handleCopyPassport();
  };

  const handleSubmitImport = (e) => {
    e.preventDefault();
    if (importPreview.status === 'self') {
      showToast("That's your own Passport Code — share it with a friend instead!");
      return;
    }
    if (!importPreview.profile) {
      showToast('Invalid Roam50 Passport Code. Ask your friend to copy it again.');
      return;
    }
    const isUpdate = importPreview.status === 'update';
    onImportFriend(importPreview.profile);
    setImportCode('');
    setShowShareModal(false);
    showToast(
      isUpdate
        ? `Updated ${importPreview.profile.name}'s passport on your board!`
        : `Added ${importPreview.profile.name} to your Roam50 circle!`
    );
  };

  const metricGapText = useMemo(() => {
    if (!currentUserProfile.isPublic) {
      return 'Private Mode is on — only you can see your stats here.';
    }
    if (!myEntry) {
      return 'Tap any explorer below to compare states & National Parks.';
    }
    if (!nextAhead) {
      return scope === 'following'
        ? 'You hold the #1 spot in your circle!'
        : 'You hold the #1 spot on the Field Board!';
    }
    if (metric === 'states') {
      const diff = nextAhead.statesCount - myEntry.statesCount;
      return diff <= 0
        ? `Tied on states with ${nextAhead.name} (#${nextAhead.rank})`
        : `${diff} ${diff === 1 ? 'state' : 'states'} behind ${nextAhead.name} (#${nextAhead.rank})`;
    }
    if (metric === 'parks') {
      const diff = nextAhead.parksCount - myEntry.parksCount;
      return diff <= 0
        ? `Tied on parks with ${nextAhead.name} (#${nextAhead.rank})`
        : `${diff} ${diff === 1 ? 'park' : 'parks'} behind ${nextAhead.name} (#${nextAhead.rank})`;
    }
    const rawDiff = Math.round((nextAhead.combinedScore - myEntry.combinedScore) * 10) / 10;
    if (rawDiff <= 0) {
      return `Tied on score with ${nextAhead.name} (#${nextAhead.rank})`;
    }
    return `${rawDiff}% behind ${nextAhead.name} (#${nextAhead.rank})`;
  }, [currentUserProfile.isPublic, myEntry, nextAhead, metric, scope]);

  const toggleSection = (key) => {
    setExpandedSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <div className="space-y-5">
      {/* Hero Banner */}
      <section className="bg-[#1B4332] text-[#FAF8F5] rounded-3xl p-6 sm:p-8 topo-bg space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-xs uppercase tracking-widest text-[#D4A373] font-semibold">
              <Trophy className="w-4 h-4" aria-hidden="true" /> Explorers Field Board
            </div>
            {isZeroState ? (
              <>
                <h2 className="font-serif text-3xl font-bold">Ready for Your First Stamp?</h2>
                <p className="text-sm text-[#FAF8F5]/85 max-w-2xl">
                  Log your visited states or National Parks to see your place on the Field Board—or tap any explorer below for trip inspiration.
                </p>
              </>
            ) : (
              <>
                <h2 className="font-serif text-3xl font-bold tabular-nums">
                  {myEntry
                    ? scope === 'following'
                      ? `You’re #${myEntry.rank} of ${rankedScoped.length} in Your Circle`
                      : `You’re #${myEntry.rank} of ${rankedScoped.length} Explorers`
                    : 'Explorers Field Board'}
                </h2>
                <p className="text-sm text-[#FAF8F5]/85">
                  {metricGapText} · Tap any traveler card to compare passports side-by-side.
                </p>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {isZeroState && (
              <button
                type="button"
                onClick={() => onNavigateTab('states')}
                className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#D4A373] hover:bg-[#c89461] text-[#1B4332] text-xs font-bold flex items-center gap-1.5 transition"
              >
                <Compass className="w-4 h-4" aria-hidden="true" /> Log Your States
              </button>
            )}
            <button
              type="button"
              onClick={onToggleVisibility}
              aria-pressed={currentUserProfile.isPublic}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-semibold flex items-center gap-2 transition"
            >
              {currentUserProfile.isPublic ? (
                <Eye className="w-4 h-4" aria-hidden="true" />
              ) : (
                <EyeOff className="w-4 h-4" aria-hidden="true" />
              )}
              {currentUserProfile.isPublic ? 'On This Board' : 'Private Mode'}
            </button>
            <button
              type="button"
              onClick={openShareModal}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#C85A32] hover:bg-[#b54e29] text-white text-xs font-semibold flex items-center gap-2 transition"
            >
              <Share2 className="w-4 h-4" aria-hidden="true" /> Share / Add Friend
            </button>
          </div>
        </div>

        {/* Local-first Privacy & Transparency Disclosure */}
        <div className="pt-2 border-t border-white/15 flex flex-wrap items-center justify-between gap-2 text-xs text-[#FAF8F5]/75">
          <span>
            Saved locally on this device · Sample explorers are labeled so you can explore comparisons anytime.
          </span>
          <button
            type="button"
            onClick={() => setShowPrivacyNote((v) => !v)}
            className="underline hover:text-white font-semibold flex items-center gap-1"
            aria-expanded={showPrivacyNote}
          >
            <Info className="w-3.5 h-3.5" aria-hidden="true" /> How privacy works
          </button>
        </div>

        {showPrivacyNote && (
          <div className="rounded-2xl bg-white/10 p-3.5 text-xs text-[#FAF8F5]/90 leading-relaxed">
            Your Roam50 trips stay in your browser on this device. <strong>On This Board</strong> lets other accounts
            signed in on this browser compare totals with you; <strong>Private Mode</strong> keeps your profile hidden
            from them. Shared Passport Codes include only your display name, handle, home airport, and visited state/park
            codes—never your email or personal trip notes.
          </div>
        )}
      </section>

      {/* Private Mode Reassurance Card */}
      {!currentUserProfile.isPublic && (
        <section className="bg-white rounded-2xl p-4 border border-[#1B4332]/15 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-[#1B4332]/10 text-[#1B4332] flex items-center justify-center shrink-0">
              <EyeOff className="w-4 h-4" aria-hidden="true" />
            </div>
            <div>
              <div className="text-sm font-bold text-[#1B4332]">
                Private Mode Active · {currentUserProfile.visitedStates.length}/{TOTAL_STATES} States ·{' '}
                {currentUserProfile.visitedParks.length}/{TOTAL_PARKS} Parks
              </div>
              <p className="text-xs text-[#1F2933]/75">
                You can still browse and compare passports with anyone below without appearing on the board.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onToggleVisibility}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-[#1B4332] text-white text-xs font-semibold shrink-0"
          >
            Show on Board
          </button>
        </section>
      )}

      {/* Controls: Clearly Separated Metric Group, Scope Group, Sample Toggle & Search */}
      <section className="flex flex-col gap-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            {/* Metric Segmented Control */}
            <div
              className="inline-flex items-center bg-white p-1 rounded-2xl border border-[#1B4332]/15"
              role="group"
              aria-label="Ranking metric"
            >
              {METRIC_TABS.map((tab) => {
                const Icon = tab.icon;
                const active = metric === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setMetric(tab.id)}
                    className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition ${
                      active ? 'bg-[#1B4332] text-white' : 'text-[#1B4332] hover:bg-[#FAF8F5]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {/* Scope Segmented Control */}
            <div
              className="inline-flex items-center bg-white p-1 rounded-2xl border border-[#1B4332]/15"
              role="group"
              aria-label="Explorer scope"
            >
              <button
                type="button"
                aria-pressed={scope === 'all'}
                onClick={() => setScope('all')}
                className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold tabular-nums transition ${
                  scope === 'all' ? 'bg-[#C85A32] text-white' : 'text-[#1B4332] hover:bg-[#FAF8F5]'
                }`}
              >
                Everyone ({activePool.length})
              </button>
              <button
                type="button"
                aria-pressed={scope === 'following'}
                onClick={() => setScope('following')}
                className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold tabular-nums transition ${
                  scope === 'following' ? 'bg-[#C85A32] text-white' : 'text-[#1B4332] hover:bg-[#FAF8F5]'
                }`}
              >
                Following ({activeFollowingCount})
              </button>
            </div>

            {/* Sample Explorers Toggle */}
            <label className="min-h-[44px] px-3.5 py-2 rounded-2xl bg-white border border-[#1B4332]/15 text-xs font-semibold text-[#1B4332] inline-flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={showSampleExplorers}
                onChange={(e) => setShowSampleExplorers(e.target.checked)}
                className="w-4 h-4 accent-[#1B4332]"
              />
              Show sample explorers
            </label>
          </div>

          <div className="relative w-full lg:w-64">
            <Search className="w-4 h-4 absolute left-3.5 top-3.5 text-[#1B4332]/50" aria-hidden="true" />
            <input
              type="search"
              aria-label="Search explorers by name, handle, or airport"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, @handle, airport..."
              className="w-full min-h-[44px] pl-10 pr-4 py-2 rounded-2xl bg-white border border-[#1B4332]/15 text-sm focus:outline-none focus:ring-2 focus:ring-[#1B4332]"
            />
          </div>
        </div>
      </section>

      {/* Leaderboard List */}
      <section className="space-y-3" aria-label="Explorer rankings">
        {scope === 'following' && activeFollowingCount === 0 && !search.trim() ? (
          <div className="bg-white rounded-3xl p-8 sm:p-10 border border-dashed border-[#1B4332]/20 text-center space-y-4">
            <Users className="w-9 h-9 text-[#1B4332]/35 mx-auto" aria-hidden="true" />
            <div className="space-y-1">
              <p className="font-serif text-xl font-bold text-[#1B4332]">Your Travel Circle is Ready</p>
              <p className="text-xs text-[#1F2933]/75 max-w-md mx-auto">
                Follow explorers from the board or add a real friend with their Roam50 Passport Code to compare your circle side-by-side.
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-2.5">
              <button
                type="button"
                onClick={openShareModal}
                className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#C85A32] text-white text-xs font-semibold"
              >
                Add a Friend’s Passport Code
              </button>
              <button
                type="button"
                onClick={() => setScope('all')}
                className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#1B4332]/15 text-[#1B4332] text-xs font-semibold"
              >
                Browse Explorers to Follow
              </button>
            </div>
          </div>
        ) : visibleExplorers.length === 0 ? (
          <div className="bg-white rounded-3xl p-10 border border-dashed border-[#1B4332]/20 text-center space-y-3">
            <Users className="w-8 h-8 text-[#1B4332]/30 mx-auto" aria-hidden="true" />
            <p className="text-sm font-semibold text-[#1B4332]">No explorers match this filter</p>
            <p className="text-xs text-[#1F2933]/75">
              Try clearing your search, turning on sample explorers, or adding a friend’s Roam50 Passport Code.
            </p>
          </div>
        ) : (
          visibleExplorers.map((ex) => {
            const isFollowing = followingSet.has(ex.id);
            const statePct = Math.min(100, Math.round((ex.statesCount / TOTAL_STATES) * 100));
            const parkPct = Math.min(100, Math.round((ex.parksCount / TOTAL_PARKS) * 100));

            // Warm discovery metrics instead of harsh "+48 ahead"
            let sharedStatesCount = 0;
            let newStatesCount = 0;
            let sharedParksCount = 0;
            let newParksCount = 0;
            if (!ex.isCurrentUser) {
              for (let i = 0; i < ex.visitedStates.length; i++) {
                if (myStatesSet.has(ex.visitedStates[i])) sharedStatesCount++;
                else newStatesCount++;
              }
              for (let i = 0; i < ex.visitedParks.length; i++) {
                if (myParksSet.has(ex.visitedParks[i])) sharedParksCount++;
                else newParksCount++;
              }
            }

            const cardInteractiveProps = !ex.isCurrentUser
              ? {
                  role: 'button',
                  tabIndex: 0,
                  onClick: (e) => openComparison(ex, e),
                  onKeyDown: (e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      openComparison(ex, e);
                    }
                  },
                  'aria-label': `Compare your passport with ${ex.name}`,
                }
              : {};

            return (
              <div
                key={ex.id}
                {...cardInteractiveProps}
                className={`rounded-2xl p-4 sm:p-5 border transition ${
                  ex.isCurrentUser
                    ? 'bg-[#1B4332]/[0.04] border-[#C85A32] shadow-sm'
                    : 'bg-white border-[#1B4332]/10 hover:border-[#C85A32]/70 hover:shadow-md cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#1B4332]'
                }`}
              >
                <div className="flex flex-col lg:flex-row lg:items-center gap-4">
                  {/* Rank + Identity */}
                  <div className="flex items-center gap-3.5 min-w-0 flex-1">
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center font-serif font-bold text-sm tabular-nums shrink-0 ${
                        ex.rank === 1
                          ? 'bg-[#D4A373] text-[#1B4332]'
                          : ex.rank === 2
                          ? 'bg-[#1B4332]/15 text-[#1B4332]'
                          : ex.rank === 3
                          ? 'bg-[#C85A32]/20 text-[#C85A32]'
                          : 'bg-[#FAF8F5] text-[#1B4332]/80'
                      }`}
                    >
                      #{ex.rank}
                    </div>

                    <div
                      className="w-11 h-11 rounded-full flex items-center justify-center text-white font-bold text-sm shrink-0"
                      style={{ backgroundColor: ex.avatarColor || '#1B4332' }}
                      aria-hidden="true"
                    >
                      {getInitials(ex.name)}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-serif font-bold text-lg text-[#1B4332] truncate">
                          {ex.name}
                        </span>
                        {ex.isCurrentUser && (
                          <span className="text-[11px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-[#C85A32] text-white">
                            You
                          </span>
                        )}
                        {ex.isLocalAccount && !ex.isCurrentUser && (
                          <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#1B4332]/10 text-[#1B4332]">
                            This Device
                          </span>
                        )}
                        {ex.isImportedFriend && (
                          <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#D4A373]/35 text-[#1B4332]">
                            Friend
                          </span>
                        )}
                        {ex.isSeed && (
                          <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#FAF8F5] border border-[#1B4332]/15 text-[#1B4332]/80">
                            Sample Explorer
                          </span>
                        )}
                        <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#1B4332]/[0.07] text-[#1B4332]">
                          {ex.tier}
                        </span>
                      </div>
                      <div className="text-xs text-[#1F2933]/75 truncate mt-0.5">
                        {ex.handle} · Home: {ex.homeAirport || 'USA'}
                        {ex.bio ? ` · ${ex.bio}` : ''}
                      </div>
                    </div>
                  </div>

                  {/* Progress Bars: States, Parks & Transparent Composite */}
                  <div className="grid grid-cols-2 sm:grid-cols-[1fr_1fr_auto] gap-2.5 lg:w-[22rem] shrink-0 items-stretch">
                    <div
                      className={`p-2.5 rounded-xl ${
                        metric === 'states' ? 'bg-[#1B4332]/10 ring-1 ring-[#1B4332]/20' : 'bg-[#FAF8F5]'
                      }`}
                    >
                      <div className="flex items-center justify-between text-xs font-bold text-[#1B4332] tabular-nums">
                        <span>States</span>
                        <span>
                          {ex.statesCount}/{TOTAL_STATES}
                        </span>
                      </div>
                      <div
                        className="h-1.5 rounded-full bg-[#1B4332]/15 mt-1.5 overflow-hidden"
                        role="progressbar"
                        aria-label={`${ex.name} states visited`}
                        aria-valuenow={ex.statesCount}
                        aria-valuemin={0}
                        aria-valuemax={TOTAL_STATES}
                      >
                        <div className="h-full rounded-full bg-[#C85A32]" style={{ width: `${statePct}%` }} />
                      </div>
                      {!ex.isCurrentUser && (
                        <div className="text-[11px] text-[#1F2933]/75 mt-1 tabular-nums">
                          {currentUserProfile.visitedStates.length === 0
                            ? `${ex.statesCount} to explore`
                            : `${sharedStatesCount} shared · ${newStatesCount} new`}
                        </div>
                      )}
                    </div>

                    <div
                      className={`p-2.5 rounded-xl ${
                        metric === 'parks' ? 'bg-[#1B4332]/10 ring-1 ring-[#1B4332]/20' : 'bg-[#FAF8F5]'
                      }`}
                    >
                      <div className="flex items-center justify-between text-xs font-bold text-[#1B4332] tabular-nums">
                        <span>Parks</span>
                        <span>
                          {ex.parksCount}/{TOTAL_PARKS}
                        </span>
                      </div>
                      <div
                        className="h-1.5 rounded-full bg-[#1B4332]/15 mt-1.5 overflow-hidden"
                        role="progressbar"
                        aria-label={`${ex.name} national parks visited`}
                        aria-valuenow={ex.parksCount}
                        aria-valuemin={0}
                        aria-valuemax={TOTAL_PARKS}
                      >
                        <div className="h-full rounded-full bg-[#1B4332]" style={{ width: `${parkPct}%` }} />
                      </div>
                      {!ex.isCurrentUser && (
                        <div className="text-[11px] text-[#1F2933]/75 mt-1 tabular-nums">
                          {currentUserProfile.visitedParks.length === 0
                            ? `${ex.parksCount} to explore`
                            : `${sharedParksCount} shared · ${newParksCount} new`}
                        </div>
                      )}
                    </div>

                    <div
                      className={`col-span-2 sm:col-span-1 px-3 py-2 rounded-xl flex sm:flex-col items-center justify-between sm:justify-center text-center tabular-nums ${
                        metric === 'combined'
                          ? 'bg-[#1B4332] text-[#FAF8F5]'
                          : 'bg-[#FAF8F5] text-[#1B4332]'
                      }`}
                      title="All-Around Field Progress: 50% States + 50% National Parks"
                    >
                      <span className="text-[10px] uppercase tracking-wider opacity-80">Field Score</span>
                      <span className="font-serif font-bold text-base">{ex.combinedScore}%</span>
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex items-center gap-2 shrink-0">
                    {!ex.isCurrentUser ? (
                      <>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openComparison(ex, e);
                          }}
                          className="min-h-[44px] flex-1 lg:flex-none px-3.5 py-2 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition"
                        >
                          <ArrowLeftRight className="w-3.5 h-3.5" aria-hidden="true" /> Compare
                          <ChevronRight className="w-3.5 h-3.5 opacity-75" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          aria-pressed={isFollowing}
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleFollow(ex.id);
                          }}
                          className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-semibold border flex items-center justify-center gap-1.5 transition ${
                            isFollowing
                              ? 'bg-[#D4A373]/30 border-[#D4A373] text-[#1B4332]'
                              : 'bg-[#FAF8F5] border-[#1B4332]/15 text-[#1B4332] hover:border-[#C85A32]'
                          }`}
                        >
                          {isFollowing ? (
                            <UserCheck className="w-3.5 h-3.5" aria-hidden="true" />
                          ) : (
                            <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
                          )}
                          <span>{isFollowing ? 'Following' : 'Follow'}</span>
                        </button>
                        {ex.isImportedFriend && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onRemoveFriend(ex.id, ex.name);
                            }}
                            aria-label={`Remove ${ex.name} from leaderboard`}
                            className="min-h-[44px] w-11 rounded-xl border border-[#1B4332]/15 bg-[#FAF8F5] hover:bg-red-50 hover:border-red-300 hover:text-red-700 text-[#1B4332]/70 flex items-center justify-center transition"
                          >
                            <Trash2 className="w-4 h-4" aria-hidden="true" />
                          </button>
                        )}
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={openShareModal}
                        className="min-h-[44px] w-full lg:w-auto px-4 py-2 rounded-xl bg-[#FAF8F5] border border-[#1B4332]/20 hover:border-[#C85A32] text-[#1B4332] text-xs font-semibold flex items-center justify-center gap-1.5 transition"
                      >
                        <Share2 className="w-3.5 h-3.5" aria-hidden="true" /> Share My Passport
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </section>

      {/* Head-to-Head Comparison Drawer */}
      {compareTarget && comparison && (
        <div
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setCompareTargetId(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="compare-dialog-title"
            className="w-full sm:max-w-2xl max-h-[88vh] bg-white rounded-t-3xl sm:rounded-3xl overflow-hidden flex flex-col shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="bg-[#1B4332] text-[#FAF8F5] px-5 pt-3 pb-5 sm:p-6">
              <div className="w-10 h-1 rounded-full bg-white/30 mx-auto mb-3 sm:hidden" aria-hidden="true" />
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-xs uppercase tracking-widest text-[#D4A373] font-semibold">
                    Passport Comparison · {compareTarget.tier}
                  </p>
                  <h3 id="compare-dialog-title" className="font-serif text-2xl sm:text-3xl font-bold mt-1">
                    You vs. {compareTarget.name}
                  </h3>
                  <p className="text-xs text-[#FAF8F5]/80 mt-1">
                    {compareTarget.handle} · Home: {compareTarget.homeAirport || 'USA'}
                    {compareTarget.isSeed ? ' · Sample Explorer' : ''}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {compareTarget.isImportedFriend && (
                    <button
                      type="button"
                      onClick={() => {
                        onRemoveFriend(compareTarget.id, compareTarget.name);
                        setCompareTargetId(null);
                      }}
                      className="min-h-[40px] px-3 rounded-xl bg-white/15 hover:bg-red-600/80 text-white text-xs font-semibold flex items-center gap-1.5 transition"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" /> Remove
                    </button>
                  )}
                  <button
                    ref={compareCloseRef}
                    type="button"
                    onClick={() => setCompareTargetId(null)}
                    className="w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center"
                    aria-label="Close passport comparison"
                  >
                    <X className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>

            {/* Score Summary Strip */}
            <div className="grid grid-cols-2 gap-3 p-4 bg-[#FAF8F5] border-b border-[#1B4332]/10">
              <div className="bg-white rounded-2xl p-3 sm:p-3.5 border border-[#1B4332]/10">
                <div className="text-[11px] font-semibold uppercase text-[#1B4332]/75">50 States</div>
                <div className="flex items-baseline justify-between mt-1 gap-1 tabular-nums">
                  <span className="font-serif text-xl sm:text-2xl font-bold text-[#C85A32]">
                    {currentUserProfile.visitedStates.length}
                    <span className="text-[11px] font-sans font-normal text-[#1F2933]/70"> you</span>
                  </span>
                  <span className="text-xs text-[#1F2933]/45">·</span>
                  <span className="font-serif text-xl sm:text-2xl font-bold text-[#1B4332]">
                    {compareTarget.visitedStates.length}
                    <span className="text-[11px] font-sans font-normal text-[#1F2933]/70"> them</span>
                  </span>
                </div>
              </div>
              <div className="bg-white rounded-2xl p-3 sm:p-3.5 border border-[#1B4332]/10">
                <div className="text-[11px] font-semibold uppercase text-[#1B4332]/75">63 Parks</div>
                <div className="flex items-baseline justify-between mt-1 gap-1 tabular-nums">
                  <span className="font-serif text-xl sm:text-2xl font-bold text-[#C85A32]">
                    {currentUserProfile.visitedParks.length}
                    <span className="text-[11px] font-sans font-normal text-[#1F2933]/70"> you</span>
                  </span>
                  <span className="text-xs text-[#1F2933]/45">·</span>
                  <span className="font-serif text-xl sm:text-2xl font-bold text-[#1B4332]">
                    {compareTarget.visitedParks.length}
                    <span className="text-[11px] font-sans font-normal text-[#1F2933]/70"> them</span>
                  </span>
                </div>
              </div>
            </div>

            {/* Sub-tabs + Common Ground Summary */}
            <div className="px-5 pt-4 pb-2 space-y-3 border-b border-[#1B4332]/10">
              <div className="flex gap-2" role="tablist" aria-label="Comparison category">
                <button
                  type="button"
                  role="tab"
                  aria-selected={compareTab === 'states'}
                  onClick={() => setCompareTab('states')}
                  className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 ${
                    compareTab === 'states'
                      ? 'bg-[#1B4332] text-white'
                      : 'bg-[#FAF8F5] text-[#1B4332]'
                  }`}
                >
                  <Map className="w-3.5 h-3.5" aria-hidden="true" /> States Breakdown
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={compareTab === 'parks'}
                  onClick={() => setCompareTab('parks')}
                  className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 ${
                    compareTab === 'parks'
                      ? 'bg-[#1B4332] text-white'
                      : 'bg-[#FAF8F5] text-[#1B4332]'
                  }`}
                >
                  <Trees className="w-3.5 h-3.5" aria-hidden="true" /> Parks Breakdown
                </button>
              </div>

              <div className="grid grid-cols-3 gap-2 text-center tabular-nums">
                <div className="rounded-xl bg-[#1B4332]/10 px-2 py-2">
                  <div className="font-serif font-bold text-base text-[#1B4332]">
                    {compareTab === 'states' ? comparison.sharedStates.length : comparison.sharedParks.length}
                  </div>
                  <div className="text-[11px] font-semibold text-[#1B4332]/80">In Common</div>
                </div>
                <div className="rounded-xl bg-[#C85A32]/10 px-2 py-2">
                  <div className="font-serif font-bold text-base text-[#C85A32]">
                    {compareTab === 'states' ? comparison.onlyThemStates.length : comparison.onlyThemParks.length}
                  </div>
                  <div className="text-[11px] font-semibold text-[#C85A32]">New to You</div>
                </div>
                <div className="rounded-xl bg-[#D4A373]/25 px-2 py-2">
                  <div className="font-serif font-bold text-base text-[#1B4332]">
                    {compareTab === 'states' ? comparison.onlyMeStates.length : comparison.onlyMeParks.length}
                  </div>
                  <div className="text-[11px] font-semibold text-[#1B4332]/80">Unique to You</div>
                </div>
              </div>
            </div>

            {/* Comparison Lists with Progressive Disclosure */}
            <div className="p-5 overflow-y-auto space-y-6 flex-1 pb-safe">
              {compareTab === 'states' ? (
                <>
                  <ChipSection
                    title={`Visited by Both`}
                    titleClass="text-[#1B4332]"
                    items={comparison.sharedStates}
                    emptyText="No overlapping states logged yet — mark states you've visited to see common ground."
                    expanded={Boolean(expandedSections.sharedStates)}
                    onToggleExpand={() => toggleSection('sharedStates')}
                    renderChip={(st) => (
                      <span
                        key={st.code}
                        className="px-3 py-1.5 rounded-xl bg-[#1B4332]/10 text-[#1B4332] text-xs font-semibold"
                      >
                        {st.name}
                      </span>
                    )}
                  />

                  <ChipSection
                    title={`Inspiration from ${compareTarget.name} (Tap to Queue Next Up)`}
                    titleClass="text-[#C85A32]"
                    items={comparison.onlyThemStates}
                    emptyText="You've visited every state they have!"
                    expanded={Boolean(expandedSections.onlyThemStates)}
                    onToggleExpand={() => toggleSection('onlyThemStates')}
                    renderChip={(st) => {
                      const isNext = nextStateSet.has(st.code);
                      return (
                        <button
                          key={st.code}
                          type="button"
                          aria-pressed={isNext}
                          onClick={() => onToggleStateNext(st.code, st.name)}
                          className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition ${
                            isNext
                              ? 'bg-[#C85A32] text-white border border-[#C85A32]'
                              : 'bg-[#FAF8F5] border border-[#C85A32]/35 hover:bg-[#C85A32] hover:text-white text-[#1B4332]'
                          }`}
                        >
                          {isNext ? (
                            <Check className="w-3.5 h-3.5" aria-hidden="true" />
                          ) : (
                            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                          )}
                          <span>{isNext ? `Next Up · ${st.name}` : st.name}</span>
                          {st.nonstop && !isNext && (
                            <span
                              className="w-1.5 h-1.5 rounded-full bg-[#D4A373]"
                              title="Nonstop from TPA/PIE"
                              aria-hidden="true"
                            />
                          )}
                        </button>
                      );
                    }}
                  />

                  <ChipSection
                    title={`Only You’ve Visited`}
                    titleClass="text-[#1F2933]/75"
                    items={comparison.onlyMeStates}
                    emptyText={`Log states you've visited to discover places you've been that ${compareTarget.name} hasn't yet.`}
                    expanded={Boolean(expandedSections.onlyMeStates)}
                    onToggleExpand={() => toggleSection('onlyMeStates')}
                    renderChip={(st) => (
                      <span
                        key={st.code}
                        className="px-3 py-1.5 rounded-xl bg-[#D4A373]/25 text-[#1B4332] text-xs font-semibold"
                      >
                        {st.name}
                      </span>
                    )}
                  />
                </>
              ) : (
                <>
                  <ChipSection
                    title="Stamped by Both"
                    titleClass="text-[#1B4332]"
                    items={comparison.sharedParks}
                    emptyText="No overlapping parks stamped yet."
                    expanded={Boolean(expandedSections.sharedParks)}
                    onToggleExpand={() => toggleSection('sharedParks')}
                    renderChip={(p) => (
                      <span
                        key={p.id}
                        className="px-3 py-1.5 rounded-xl bg-[#1B4332]/10 text-[#1B4332] text-xs font-semibold"
                      >
                        {p.name}
                      </span>
                    )}
                  />

                  <ChipSection
                    title={`Stamped by ${compareTarget.name} (Tap if You’ve Been)`}
                    titleClass="text-[#C85A32]"
                    items={comparison.onlyThemParks}
                    emptyText="You've stamped every National Park they have!"
                    expanded={Boolean(expandedSections.onlyThemParks)}
                    onToggleExpand={() => toggleSection('onlyThemParks')}
                    renderChip={(p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => onTogglePark(p.id, p.name)}
                        className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#FAF8F5] border border-[#C85A32]/35 hover:bg-[#1B4332] hover:text-white hover:border-[#1B4332] text-[#1B4332] text-xs font-semibold flex items-center gap-1.5 transition"
                      >
                        <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>
                          {p.name} ({p.state})
                        </span>
                      </button>
                    )}
                  />

                  <ChipSection
                    title="Only You’ve Stamped"
                    titleClass="text-[#1F2933]/75"
                    items={comparison.onlyMeParks}
                    emptyText={`Stamp parks on the 63 Parks tab to see parks you've explored that ${compareTarget.name} hasn't yet.`}
                    expanded={Boolean(expandedSections.onlyMeParks)}
                    onToggleExpand={() => toggleSection('onlyMeParks')}
                    renderChip={(p) => (
                      <span
                        key={p.id}
                        className="px-3 py-1.5 rounded-xl bg-[#D4A373]/25 text-[#1B4332] text-xs font-semibold"
                      >
                        {p.name}
                      </span>
                    )}
                  />
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Share / Add Friend Passport Code Modal */}
      {showShareModal && (
        <div
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setShowShareModal(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="share-dialog-title"
            className="w-full sm:max-w-lg max-h-[88vh] overflow-y-auto bg-white rounded-t-3xl sm:rounded-3xl p-6 pb-safe space-y-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1 rounded-full bg-[#1B4332]/20 mx-auto -mt-2 sm:hidden" aria-hidden="true" />
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="text-xs font-semibold uppercase tracking-wider text-[#C85A32] flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" aria-hidden="true" /> Roam50 Passport Exchange
                </span>
                <h3 id="share-dialog-title" className="font-serif text-2xl font-bold text-[#1B4332] mt-1">
                  Share & Compare with Friends
                </h3>
              </div>
              <button
                ref={shareCloseRef}
                type="button"
                onClick={() => setShowShareModal(false)}
                className="w-10 h-10 rounded-full bg-[#FAF8F5] text-[#1B4332] flex items-center justify-center shrink-0"
                aria-label="Close passport exchange modal"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            {/* Human-Readable Passport Preview Card */}
            <div className="rounded-2xl bg-[#1B4332] text-[#FAF8F5] p-4 topo-bg space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="font-serif font-bold text-lg">{currentUserProfile.name}</div>
                  <div className="text-xs text-[#FAF8F5]/80">
                    {currentUserProfile.handle} · Home: {currentUserProfile.homeAirport}
                  </div>
                </div>
                <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-[#D4A373] text-[#1B4332] tabular-nums">
                  {currentUserProfile.visitedStates.length}/50 · {currentUserProfile.visitedParks.length}/63
                </span>
              </div>
              <p className="text-[11px] text-[#FAF8F5]/75">
                What’s inside your code: display name, handle, home airport, and visited state/park codes. No email or private trip notes.
              </p>
            </div>

            <div className="space-y-2">
              <label
                htmlFor="my-passport-code"
                className="block text-xs font-bold uppercase tracking-wider text-[#1B4332]/75"
              >
                Your Passport Code
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  id="my-passport-code"
                  readOnly
                  value={myPassportCode}
                  onFocus={(e) => e.target.select()}
                  className="flex-1 min-h-[44px] px-3 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#1B4332]/15 text-xs font-mono text-[#1F2933] truncate"
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={handleCopyPassport}
                    className="min-h-[44px] flex-1 sm:flex-none px-4 py-2.5 rounded-xl bg-[#1B4332] text-white text-xs font-semibold flex items-center justify-center gap-1.5 shrink-0"
                  >
                    {copiedCode ? (
                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    {copiedCode ? 'Copied' : 'Copy'}
                  </button>
                  {typeof navigator !== 'undefined' && typeof navigator.share === 'function' && (
                    <button
                      type="button"
                      onClick={handleNativeShare}
                      className="min-h-[44px] flex-1 sm:flex-none px-4 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#1B4332]/20 text-[#1B4332] text-xs font-semibold flex items-center justify-center gap-1.5 shrink-0"
                    >
                      <Share2 className="w-3.5 h-3.5" aria-hidden="true" /> Share
                    </button>
                  )}
                </div>
              </div>
            </div>

            <form onSubmit={handleSubmitImport} className="space-y-3 pt-3 border-t border-[#1B4332]/10">
              <label
                htmlFor="friend-passport-code"
                className="block text-xs font-bold uppercase tracking-wider text-[#1B4332]/75"
              >
                Add or Update a Friend’s Passport Code
              </label>
              <textarea
                id="friend-passport-code"
                rows={3}
                value={importCode}
                onChange={(e) => setImportCode(e.target.value)}
                placeholder="Paste ROAM50-... code here"
                className="w-full p-3 rounded-xl bg-[#FAF8F5] border border-[#1B4332]/15 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-[#1B4332]"
              />

              {/* Live Decode Preview */}
              {importPreview.status === 'valid' || importPreview.status === 'update' ? (
                <div className="rounded-xl bg-[#1B4332]/10 border border-[#1B4332]/20 px-3.5 py-2.5 text-xs text-[#1B4332] flex items-center justify-between gap-2">
                  <span>
                    <strong>{importPreview.profile.name}</strong> ({importPreview.profile.handle}) ·{' '}
                    {importPreview.profile.visitedStates.length} states ·{' '}
                    {importPreview.profile.visitedParks.length} parks
                  </span>
                  <span className="font-bold uppercase text-[10px] px-2 py-0.5 rounded-full bg-[#1B4332] text-white shrink-0">
                    {importPreview.status === 'update' ? 'Update' : 'Ready'}
                  </span>
                </div>
              ) : importPreview.status === 'self' ? (
                <p className="text-xs text-[#C85A32] font-medium">
                  That’s your own Passport Code — send it to a friend so they can add you.
                </p>
              ) : importPreview.status === 'invalid' ? (
                <p className="text-xs text-red-700 font-medium">
                  Code not recognized yet — make sure the full ROAM50-... string is pasted.
                </p>
              ) : null}

              <button
                type="submit"
                disabled={importPreview.status !== 'valid' && importPreview.status !== 'update'}
                className="w-full min-h-[44px] py-3 rounded-xl bg-[#C85A32] hover:bg-[#b54e29] disabled:opacity-45 disabled:cursor-not-allowed text-white text-sm font-semibold transition"
              >
                {importPreview.status === 'update'
                  ? `Update ${importPreview.profile?.name}'s Passport`
                  : 'Add Friend to Field Board'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
