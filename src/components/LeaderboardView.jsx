import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import {
  Trophy,
  Users,
  Map as MapIcon,
  Trees,
  Building2,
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
  Check,
  Trash2,
  Compass,
  ChevronRight,
  Info,
  Bookmark,
  ClipboardPaste,
  RefreshCw,
  Link2,
  Cloud,
} from 'lucide-react';
import { US_STATES } from '../data/statesData';
import { NATIONAL_PARKS } from '../data/parksData';
import { TOP_50_CITIES } from '../data/citiesData';
import {
  TOTAL_STATES,
  TOTAL_PARKS,
  TOTAL_CITIES,
  computeExplorerScore,
  getTierFromScore,
  encodePassportCode,
  decodePassportCode,
} from '../data/communityData';
import { useDialogModal } from '../hooks/useDialogModal';
import { Roam50Mark } from './Roam50Logo';

const METRIC_TABS = [
  { id: 'combined', label: 'All-Around', icon: Award },
  { id: 'states', label: '50 States', icon: MapIcon },
  { id: 'parks', label: '63 Parks', icon: Trees },
  { id: 'cities', label: '50 Cities', icon: Building2 },
];

const COMPARE_CATEGORY_TABS = [
  { id: 'states', label: 'States', icon: MapIcon },
  { id: 'parks', label: 'Parks', icon: Trees },
  { id: 'cities', label: 'Cities', icon: Building2 },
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
  if (metric === 'cities') return entry.citiesCount;
  return entry.combinedScore;
}

function assignCompetitionRanks(list, metric) {
  const sorted = [...list].sort((a, b) => {
    if (metric === 'states') {
      return (
        b.statesCount - a.statesCount ||
        b.parksCount - a.parksCount ||
        b.citiesCount - a.citiesCount ||
        a.name.localeCompare(b.name) ||
        a.id.localeCompare(b.id)
      );
    }
    if (metric === 'parks') {
      return (
        b.parksCount - a.parksCount ||
        b.statesCount - a.statesCount ||
        b.citiesCount - a.citiesCount ||
        a.name.localeCompare(b.name) ||
        a.id.localeCompare(b.id)
      );
    }
    if (metric === 'cities') {
      return (
        b.citiesCount - a.citiesCount ||
        b.statesCount - a.statesCount ||
        b.parksCount - a.parksCount ||
        a.name.localeCompare(b.name) ||
        a.id.localeCompare(b.id)
      );
    }
    return (
      b.combinedScore - a.combinedScore ||
      b.statesCount - a.statesCount ||
      b.parksCount - a.parksCount ||
      b.citiesCount - a.citiesCount ||
      a.name.localeCompare(b.name) ||
      a.id.localeCompare(b.id)
    );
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
          <div className="flex flex-wrap gap-2">{shown.map(renderChip)}</div>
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

const LeaderboardView = React.memo(function LeaderboardView({
  currentUserProfile,
  explorers,
  followingIds,
  nextStateCodes,
  isCloudMode = false,
  explorersLoading = false,
  onRefreshExplorers,
  onToggleFollow,
  onImportFriend,
  onRemoveFriend,
  onToggleVisibility,
  onToggleStateNext,
  onTogglePark,
  onToggleCity,
  onNavigateTab,
  showToast,
}) {
  const [metric, setMetric] = useState('combined');
  const [scope, setScope] = useState('all');
  const [search, setSearch] = useState('');
  const [compareTargetId, setCompareTargetId] = useState(null);
  const [compareTab, setCompareTab] = useState('states');
  const [expandedSections, setExpandedSections] = useState({});
  const [showShareModal, setShowShareModal] = useState(false);
  const [focusImportOnOpen, setFocusImportOnOpen] = useState(false);
  const [showOfflinePassportSection, setShowOfflinePassportSection] = useState(false);
  const [importCode, setImportCode] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [showPrivacyNote, setShowPrivacyNote] = useState(false);

  const copyTimerRef = useRef(null);
  const inviteCopyTimerRef = useRef(null);
  const heroShareBtnRef = useRef(null);
  const compareDialogRef = useRef(null);
  const compareCloseRef = useRef(null);
  const shareDialogRef = useRef(null);
  const shareCloseRef = useRef(null);
  const importTextareaRef = useRef(null);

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
  const myCitiesSet = useMemo(
    () => new Set(currentUserProfile.visitedCities),
    [currentUserProfile.visitedCities]
  );

  const isZeroState =
    currentUserProfile.visitedStates.length === 0 &&
    currentUserProfile.visitedParks.length === 0 &&
    currentUserProfile.visitedCities.length === 0;

  // Single-pass enrichment + overlap precomputation (avoids O(E*N) loops inside JSX render)
  const { enrichedAll, otherExplorersCount, activeFollowingCount, followingPool, overlapById } = useMemo(() => {
    const list = [];
    const following = [];
    const overlaps = new Map();
    let others = 0;
    let followedCount = 0;

    for (let i = 0; i < explorers.length; i++) {
      const ex = explorers[i];
      const safeStates = Array.isArray(ex.visitedStates) ? ex.visitedStates : [];
      const safeParks = Array.isArray(ex.visitedParks) ? ex.visitedParks : [];
      const safeCities = Array.isArray(ex.visitedCities) ? ex.visitedCities : [];
      const statesCount = safeStates.length;
      const parksCount = safeParks.length;
      const citiesCount = safeCities.length;
      const combinedScore = computeExplorerScore(statesCount, parksCount, citiesCount);
      const tier = getTierFromScore(combinedScore);

      const enriched = {
        ...ex,
        visitedStates: safeStates,
        visitedParks: safeParks,
        visitedCities: safeCities,
        statesCount,
        parksCount,
        citiesCount,
        combinedScore,
        tier,
      };
      list.push(enriched);

      const isFollowed = !ex.isCurrentUser && followingSet.has(ex.id);
      if (!ex.isCurrentUser) {
        others++;
        let sharedStates = 0;
        for (let j = 0; j < statesCount; j++) {
          if (myStatesSet.has(safeStates[j])) sharedStates++;
        }
        let sharedParks = 0;
        for (let j = 0; j < parksCount; j++) {
          if (myParksSet.has(safeParks[j])) sharedParks++;
        }
        let sharedCities = 0;
        for (let j = 0; j < citiesCount; j++) {
          if (myCitiesSet.has(safeCities[j])) sharedCities++;
        }
        overlaps.set(ex.id, {
          sharedStates,
          newStates: statesCount - sharedStates,
          sharedParks,
          newParks: parksCount - sharedParks,
          sharedCities,
          newCities: citiesCount - sharedCities,
        });
      }
      if (isFollowed) followedCount++;
      if (ex.isCurrentUser || isFollowed) following.push(enriched);
    }

    return {
      enrichedAll: list,
      otherExplorersCount: others,
      activeFollowingCount: followedCount,
      followingPool: following,
      overlapById: overlaps,
    };
  }, [explorers, followingSet, myStatesSet, myParksSet, myCitiesSet]);

  const isSoloBoard = otherExplorersCount === 0;

  // Auto-reset search & scope when board becomes solo so user is never trapped with hidden controls
  useEffect(() => {
    if (isSoloBoard) {
      setSearch('');
      setScope('all');
    }
  }, [isSoloBoard]);

  const scopedPool = scope === 'following' ? followingPool : enrichedAll;

  const rankedScoped = useMemo(
    () => assignCompetitionRanks(scopedPool, metric),
    [scopedPool, metric]
  );

  const myIndex = useMemo(
    () => rankedScoped.findIndex((ex) => ex.isCurrentUser),
    [rankedScoped]
  );
  const myEntry = myIndex >= 0 ? rankedScoped[myIndex] : null;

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

  // Clean up stale compareTargetId if the target was removed externally
  useEffect(() => {
    if (compareTargetId && !compareTarget) {
      setCompareTargetId(null);
    }
  }, [compareTargetId, compareTarget]);

  const comparison = useMemo(() => {
    if (!compareTarget) return null;
    const theirStates = new Set(compareTarget.visitedStates);
    const theirParks = new Set(compareTarget.visitedParks);
    const theirCities = new Set(compareTarget.visitedCities);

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

    const sharedCities = [];
    const onlyThemCities = [];
    const onlyMeCities = [];
    for (let i = 0; i < TOP_50_CITIES.length; i++) {
      const c = TOP_50_CITIES[i];
      const inMe = myCitiesSet.has(c.id);
      const inThem = theirCities.has(c.id);
      if (inMe && inThem) sharedCities.push(c);
      else if (!inMe && inThem) onlyThemCities.push(c);
      else if (inMe && !inThem) onlyMeCities.push(c);
    }

    return {
      sharedStates,
      onlyThemStates,
      onlyMeStates,
      sharedParks,
      onlyThemParks,
      onlyMeParks,
      sharedCities,
      onlyThemCities,
      onlyMeCities,
    };
  }, [compareTarget, myStatesSet, myParksSet, myCitiesSet]);

  // Lazy Passport Code generation: only compute in render while Share modal is open
  const myPassportCode = useMemo(
    () => (showShareModal ? encodePassportCode(currentUserProfile) : ''),
    [showShareModal, currentUserProfile]
  );

  const myInviteUrl = useMemo(() => {
    const origin = typeof window !== 'undefined' && window.location?.origin ? window.location.origin : 'https://roam50.furqan.one';
    const cleanHandle = (currentUserProfile.handle || '').replace(/^@+/, '');
    return cleanHandle ? `${origin}/?follow=${encodeURIComponent(cleanHandle)}` : origin;
  }, [currentUserProfile.handle]);

  const importPreview = useMemo(() => {
    const trimmed = importCode.trim();
    if (!trimmed) return { status: 'empty', profile: null };
    const decoded = decodePassportCode(trimmed);
    if (!decoded) return { status: 'invalid', profile: null };
    const decodedHandleLower = decoded.handle.toLowerCase();
    if (decodedHandleLower === currentUserProfile.handle.toLowerCase()) {
      return { status: 'self', profile: decoded };
    }
    const liveMatch = explorers.some(
      (ex) => (ex.isLocalAccount || ex.isCloudAccount) && !ex.isCurrentUser && ex.handle.toLowerCase() === decodedHandleLower
    );
    if (liveMatch) {
      return { status: 'local_exists', profile: decoded };
    }
    const isUpdate = explorers.some((ex) => ex.isImportedFriend && ex.id === decoded.id);
    return { status: isUpdate ? 'update' : 'valid', profile: decoded };
  }, [importCode, currentUserProfile.handle, explorers]);

  const closeCompare = useCallback(() => setCompareTargetId(null), []);
  const closeShare = useCallback(() => setShowShareModal(false), []);

  useDialogModal({
    isOpen: Boolean(compareTarget) && !showShareModal,
    onClose: closeCompare,
    dialogRef: compareDialogRef,
    initialFocusRef: compareCloseRef,
    fallbackFocusRef: heroShareBtnRef,
  });

  useDialogModal({
    isOpen: showShareModal,
    onClose: closeShare,
    dialogRef: shareDialogRef,
    initialFocusRef: focusImportOnOpen ? importTextareaRef : shareCloseRef,
    fallbackFocusRef: heroShareBtnRef,
  });

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      if (inviteCopyTimerRef.current) clearTimeout(inviteCopyTimerRef.current);
    };
  }, []);

  const openComparison = (explorer) => {
    setCompareTargetId(explorer.id);
    setCompareTab(metric === 'parks' ? 'parks' : metric === 'cities' ? 'cities' : 'states');
    setExpandedSections({});
  };

  const openShareModal = (focusPaste = false) => {
    setFocusImportOnOpen(focusPaste);
    if (focusPaste) setShowOfflinePassportSection(true);
    setShowShareModal(true);
  };

  const handleCopyInviteLink = async () => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
      await navigator.clipboard.writeText(myInviteUrl);
      setCopiedInvite(true);
      if (inviteCopyTimerRef.current) clearTimeout(inviteCopyTimerRef.current);
      inviteCopyTimerRef.current = setTimeout(() => setCopiedInvite(false), 1800);
      showToast('Invite link copied — friends who sign in will sync and follow live!');
    } catch {
      showToast('Could not copy automatically — open Invite / Share to copy your link.');
    }
  };

  const handleShareInviteLink = async () => {
    const shareText = `Join me on Roam50 to track our 50 States, 63 National Parks & Top 50 Cities live!`;
    if (navigator.share) {
      try {
        await navigator.share({
          title: `${currentUserProfile.name} on Roam50`,
          text: shareText,
          url: myInviteUrl,
        });
        return;
      } catch (err) {
        if (err?.name === 'AbortError') return;
      }
    }
    handleCopyInviteLink();
  };

  const handleCopyPassport = async () => {
    const code = myPassportCode || encodePassportCode(currentUserProfile);
    if (!code) return;
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
      await navigator.clipboard.writeText(code);
      setCopiedCode(true);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopiedCode(false), 1800);
      showToast('Passport Code copied — send it to a friend to compare!');
    } catch {
      showToast('Could not copy automatically — open Share / Add Friend to copy directly.');
    }
  };

  const handleNativeShare = async () => {
    const code = myPassportCode || encodePassportCode(currentUserProfile);
    const shareText = `Compare our 50 States, 63 National Parks & Top 50 Cities on Roam50! Paste this message in the Explorers tab:\n\n${code}`;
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
    if (importPreview.status === 'local_exists') {
      showToast(
        isCloudMode
          ? `${importPreview.profile.name} is already live on the cloud Field Board!`
          : `${importPreview.profile.name} is already listed via their account on this device.`
      );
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

  const isEmptyFollowingScope = !isSoloBoard && scope === 'following' && activeFollowingCount === 0;

  const metricGapText = useMemo(() => {
    if (!currentUserProfile.isPublic) {
      return 'Private Mode is on — your profile is hidden from other explorers.';
    }
    if (isSoloBoard) {
      return isCloudMode
        ? 'Invite friends & family with your Roam50 link — once they sign in, their progress updates here live automatically.'
        : 'Add friends & family with a Roam50 Passport Code or sign in with Magic Link for live cloud sync.';
    }
    if (isEmptyFollowingScope) {
      return isCloudMode
        ? 'Follow explorers from Everyone to build your personal circle — updates sync automatically.'
        : 'Follow explorers from Everyone or add a friend’s Passport Code to build your circle.';
    }
    if (!myEntry) {
      return 'Tap any explorer below to compare states, National Parks, and Top 50 cities.';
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
    if (metric === 'cities') {
      const diff = nextAhead.citiesCount - myEntry.citiesCount;
      return diff <= 0
        ? `Tied on cities with ${nextAhead.name} (#${nextAhead.rank})`
        : `${diff} ${diff === 1 ? 'city' : 'cities'} behind ${nextAhead.name} (#${nextAhead.rank})`;
    }
    const rawDiff = Math.round((nextAhead.combinedScore - myEntry.combinedScore) * 10) / 10;
    if (rawDiff <= 0) {
      return `Tied on score with ${nextAhead.name} (#${nextAhead.rank})`;
    }
    return `${rawDiff}% behind ${nextAhead.name} (#${nextAhead.rank})`;
  }, [currentUserProfile.isPublic, isSoloBoard, isCloudMode, isEmptyFollowingScope, myEntry, nextAhead, metric, scope]);

  const toggleSection = (key) => {
    setExpandedSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <div className="space-y-5">
      {/* Hero Banner */}
      <section className="bg-[#1B4332] text-[#FAF8F5] rounded-3xl p-6 sm:p-8 topo-bg space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2 text-xs uppercase tracking-widest text-[#D4A373] font-semibold">
              <Trophy className="w-4 h-4" aria-hidden="true" /> Explorers Field Board
              {isCloudMode && (
                <span className="inline-flex items-center gap-1 normal-case tracking-normal text-[11px] font-semibold px-2 py-0.5 rounded-full bg-white/15 text-[#FAF8F5]">
                  <Cloud className="w-3 h-3 text-[#D4A373]" aria-hidden="true" /> Live Cloud
                </span>
              )}
            </div>
            {isZeroState ? (
              <>
                <h2 className="font-serif text-3xl font-bold">Ready for Your First Stamp?</h2>
                <p className="text-sm text-[#FAF8F5]/85 max-w-2xl">
                  {isCloudMode
                    ? 'Log your visited states, National Parks, or Top 50 cities — your progress syncs automatically so friends & family can follow along live.'
                    : 'Log your visited states, National Parks, or Top 50 cities, then exchange Passport Codes with friends & family to compare journeys.'}
                </p>
              </>
            ) : isSoloBoard || isEmptyFollowingScope ? (
              <>
                <h2 className="font-serif text-3xl font-bold">Your Explorers Circle</h2>
                <p className="text-sm text-[#FAF8F5]/85 max-w-2xl">{metricGapText}</p>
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
                  {metricGapText} · Click any traveler card or Compare to see states, parks & cities side-by-side.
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
            {isCloudMode && onRefreshExplorers && (
              <button
                type="button"
                onClick={onRefreshExplorers}
                disabled={explorersLoading}
                aria-label="Refresh live explorers"
                title="Refresh live explorers"
                className="min-h-[44px] w-11 rounded-xl bg-white/15 hover:bg-white/25 disabled:opacity-60 text-white flex items-center justify-center transition"
              >
                <RefreshCw className={`w-4 h-4 ${explorersLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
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
              {currentUserProfile.isPublic
                ? isCloudMode
                  ? 'Discoverable'
                  : 'On This Board'
                : 'Private Mode'}
            </button>
            <button
              ref={heroShareBtnRef}
              type="button"
              onClick={() => openShareModal(false)}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#C85A32] hover:bg-[#b54e29] text-white text-xs font-semibold flex items-center gap-2 transition"
            >
              <Share2 className="w-4 h-4" aria-hidden="true" /> {isCloudMode ? 'Invite / Share' : 'Share / Add Friend'}
            </button>
          </div>
        </div>

        {/* Privacy Disclosure */}
        <div className="pt-2 border-t border-white/15 flex flex-wrap items-center justify-between gap-2 text-xs text-[#FAF8F5]/75">
          <span>
            {isCloudMode
              ? 'Live cloud explorers · Updates sync automatically across devices · Field Score averages States, Parks & Cities.'
              : 'Real explorers only · Field Score averages your 50 States, 63 Parks & Top 50 Cities progress.'}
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
            {isCloudMode ? (
              <>
                Your progress syncs to your Roam50 cloud account. <strong>Discoverable</strong> mode lets other
                signed-in explorers search, follow, and compare your display name, handle, optional home airport, and
                visited state/park/city counts live. Switch on <strong>Private Mode</strong> anytime to hide your
                profile from everyone else. Your email address, trip notes, and saved briefs are always strictly private.
              </>
            ) : (
              <>
                Demo mode saves trips locally in your browser. Sign in with an Email Magic Link to sync across devices
                and follow friends live. Shared Passport Codes include only your display name, handle, optional home
                airport, and visited state/park/city codes—never your email or personal trip notes.
              </>
            )}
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
              <div className="text-sm font-bold text-[#1B4332] tabular-nums">
                Private Mode Active · {currentUserProfile.visitedStates.length}/{TOTAL_STATES} States ·{' '}
                {currentUserProfile.visitedParks.length}/{TOTAL_PARKS} Parks ·{' '}
                {currentUserProfile.visitedCities.length}/{TOTAL_CITIES} Cities
              </div>
              <p className="text-xs text-[#1F2933]/75">
                {isCloudMode
                  ? 'Your profile is hidden from all other Roam50 explorers. You can still follow and compare with discoverable friends below.'
                  : isSoloBoard
                  ? 'Your profile is hidden from other accounts on this device. You can still paste friends’ codes below.'
                  : 'You can still compare passports with friends below without appearing on the board.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onToggleVisibility}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-[#1B4332] text-white text-xs font-semibold shrink-0"
          >
            {isCloudMode ? 'Make Discoverable' : 'Show on Board'}
          </button>
        </section>
      )}

      {/* Controls: Shown once at least one other explorer is on the board */}
      {!isSoloBoard && (
        <section className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <div
              className="inline-flex flex-wrap items-center bg-white p-1 rounded-2xl border border-[#1B4332]/15"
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
                    className={`min-h-[40px] px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition ${
                      active ? 'bg-[#1B4332] text-white' : 'text-[#1B4332] hover:bg-[#FAF8F5]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                    {tab.label}
                  </button>
                );
              })}
            </div>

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
                Everyone ({enrichedAll.length})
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
        </section>
      )}

      {/* Leaderboard List */}
      <section className="space-y-3" aria-label="Explorer rankings">
        {isEmptyFollowingScope && !search.trim() ? (
          <div className="bg-white rounded-3xl p-8 sm:p-10 border border-dashed border-[#1B4332]/20 text-center space-y-4">
            <Users className="w-9 h-9 text-[#1B4332]/35 mx-auto" aria-hidden="true" />
            <div className="space-y-1">
              <p className="font-serif text-xl font-bold text-[#1B4332]">No Followed Explorers Yet</p>
              <p className="text-xs text-[#1F2933]/75 max-w-md mx-auto">
                Follow explorers from Everyone or add a friend’s Roam50 Passport Code to build your personal travel circle.
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-2.5">
              <button
                type="button"
                onClick={() => openShareModal(true)}
                className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#C85A32] text-white text-xs font-semibold"
              >
                Add a Friend’s Passport Code
              </button>
              <button
                type="button"
                onClick={() => setScope('all')}
                className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#1B4332]/15 text-[#1B4332] text-xs font-semibold"
              >
                View Everyone
              </button>
            </div>
          </div>
        ) : visibleExplorers.length === 0 && search.trim() ? (
          <div className="bg-white rounded-3xl p-10 border border-dashed border-[#1B4332]/20 text-center space-y-3">
            <Users className="w-8 h-8 text-[#1B4332]/30 mx-auto" aria-hidden="true" />
            <p className="text-sm font-semibold text-[#1B4332]">No explorers match “{search.trim()}”</p>
            <p className="text-xs text-[#1F2933]/75">
              Try clearing your search or adding a friend via Passport Code.
            </p>
            <button
              type="button"
              onClick={() => setSearch('')}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-[#1B4332] text-white text-xs font-semibold"
            >
              Clear Search
            </button>
          </div>
        ) : (
          visibleExplorers.map((ex) => {
            const isFollowing = followingSet.has(ex.id);
            const statePct = Math.min(100, Math.round((ex.statesCount / TOTAL_STATES) * 100));
            const parkPct = Math.min(100, Math.round((ex.parksCount / TOTAL_PARKS) * 100));
            const cityPct = Math.min(100, Math.round((ex.citiesCount / TOTAL_CITIES) * 100));
            const overlap = overlapById.get(ex.id);

            return (
              <div
                key={ex.id}
                onClick={!ex.isCurrentUser ? () => openComparison(ex) : undefined}
                className={`rounded-2xl p-4 sm:p-5 border transition ${
                  ex.isCurrentUser
                    ? 'bg-[#1B4332]/[0.04] border-[#C85A32] shadow-sm'
                    : 'bg-white border-[#1B4332]/10 hover:border-[#C85A32]/70 hover:shadow-md cursor-pointer'
                }`}
              >
                <div className="flex flex-col gap-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    {/* Rank (or Compass when solo) + Identity */}
                    <div className="flex items-center gap-3.5 min-w-0 flex-1">
                      {isSoloBoard ? (
                        <div
                          className="w-10 h-10 rounded-xl flex items-center justify-center bg-[#1B4332]/10 text-[#1B4332] shrink-0"
                          aria-hidden="true"
                        >
                          <Compass className="w-5 h-5" />
                        </div>
                      ) : (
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
                      )}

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
                          {ex.isCloudAccount && !ex.isCurrentUser && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#1B4332]/10 text-[#1B4332]">
                              <Cloud className="w-3 h-3" aria-hidden="true" /> Live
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
                          <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#1B4332]/[0.07] text-[#1B4332]">
                            {ex.tier}
                          </span>
                        </div>
                        <div className="text-xs text-[#1F2933]/75 truncate mt-0.5">
                          {ex.handle}
                          {ex.homeAirport ? ` · Home: ${ex.homeAirport}` : ''}
                          {ex.bio ? ` · ${ex.bio}` : ''}
                        </div>
                      </div>
                    </div>

                    {/* Actions (First-class keyboard-accessible controls — no nested interactive roles) */}
                    {(!ex.isCurrentUser || !isSoloBoard) && (
                      <div className="flex items-center gap-2 shrink-0">
                        {!ex.isCurrentUser ? (
                          <>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openComparison(ex);
                              }}
                              aria-label={`Compare your passport with ${ex.name}`}
                              className="min-h-[44px] flex-1 sm:flex-none px-3.5 py-2 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition"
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
                            onClick={() => openShareModal(false)}
                            className="min-h-[44px] w-full sm:w-auto px-4 py-2 rounded-xl bg-[#FAF8F5] border border-[#1B4332]/20 hover:border-[#C85A32] text-[#1B4332] text-xs font-semibold flex items-center justify-center gap-1.5 transition"
                          >
                            <Share2 className="w-3.5 h-3.5" aria-hidden="true" /> Share My Passport
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* 3-Pillar Progress Strip: States, Parks, Cities & Field Score */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 items-stretch">
                    <div
                      className={`p-2.5 rounded-xl ${
                        !isSoloBoard && metric === 'states'
                          ? 'bg-[#1B4332]/10 ring-1 ring-[#1B4332]/20'
                          : 'bg-[#FAF8F5]'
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
                      {overlap && (
                        <div className="text-[11px] text-[#1F2933]/75 mt-1 tabular-nums">
                          {currentUserProfile.visitedStates.length === 0
                            ? `${ex.statesCount} to explore`
                            : `${overlap.sharedStates} shared · ${overlap.newStates} new`}
                        </div>
                      )}
                    </div>

                    <div
                      className={`p-2.5 rounded-xl ${
                        !isSoloBoard && metric === 'parks'
                          ? 'bg-[#1B4332]/10 ring-1 ring-[#1B4332]/20'
                          : 'bg-[#FAF8F5]'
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
                      {overlap && (
                        <div className="text-[11px] text-[#1F2933]/75 mt-1 tabular-nums">
                          {currentUserProfile.visitedParks.length === 0
                            ? `${ex.parksCount} to explore`
                            : `${overlap.sharedParks} shared · ${overlap.newParks} new`}
                        </div>
                      )}
                    </div>

                    <div
                      className={`p-2.5 rounded-xl ${
                        !isSoloBoard && metric === 'cities'
                          ? 'bg-[#1B4332]/10 ring-1 ring-[#1B4332]/20'
                          : 'bg-[#FAF8F5]'
                      }`}
                    >
                      <div className="flex items-center justify-between text-xs font-bold text-[#1B4332] tabular-nums">
                        <span>Cities</span>
                        <span>
                          {ex.citiesCount}/{TOTAL_CITIES}
                        </span>
                      </div>
                      <div
                        className="h-1.5 rounded-full bg-[#1B4332]/15 mt-1.5 overflow-hidden"
                        role="progressbar"
                        aria-label={`${ex.name} top 50 metro cities visited`}
                        aria-valuenow={ex.citiesCount}
                        aria-valuemin={0}
                        aria-valuemax={TOTAL_CITIES}
                      >
                        <div className="h-full rounded-full bg-[#D4A373]" style={{ width: `${cityPct}%` }} />
                      </div>
                      {overlap && (
                        <div className="text-[11px] text-[#1F2933]/75 mt-1 tabular-nums">
                          {currentUserProfile.visitedCities.length === 0
                            ? `${ex.citiesCount} to explore`
                            : `${overlap.sharedCities} shared · ${overlap.newCities} new`}
                        </div>
                      )}
                    </div>

                    <div
                      className={`px-3 py-2 rounded-xl flex flex-col items-center justify-center text-center tabular-nums ${
                        !isSoloBoard && metric === 'combined'
                          ? 'bg-[#1B4332] text-[#FAF8F5]'
                          : 'bg-[#FAF8F5] text-[#1B4332]'
                      }`}
                    >
                      <span className="text-[10px] uppercase tracking-wider opacity-80">Field Score</span>
                      <span className="font-serif font-bold text-lg">{ex.combinedScore}%</span>
                      <span className="text-[10px] opacity-70">3-pillar avg</span>
                    </div>
                  </div>
                </div>
              </div>
            );
          })
        )}

        {/* Warm 2-Action Solo Onboarding Card */}
        {isSoloBoard && (
          <div className="bg-white rounded-3xl p-7 sm:p-9 border border-dashed border-[#1B4332]/25 text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-[#1B4332]/10 text-[#1B4332] flex items-center justify-center mx-auto">
              <Users className="w-6 h-6" aria-hidden="true" />
            </div>
            <div className="space-y-1.5 max-w-lg mx-auto">
              <h3 className="font-serif text-2xl font-bold text-[#1B4332]">
                {isCloudMode ? 'Invite Friends & Family' : 'Start Your Travel Circle'}
              </h3>
              <p className="text-sm text-[#1F2933]/75">
                {isCloudMode
                  ? 'Share your Roam50 invite link—once friends sign in with their email magic link, they appear here automatically and every state, park, or city update syncs live.'
                  : 'Copy your Roam50 Passport Code to text friends & family anywhere in the U.S., or paste a code they sent you to compare States, National Parks, and Top 50 Cities.'}
              </p>
            </div>
            {isCloudMode ? (
              <div className="flex flex-wrap justify-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={handleCopyInviteLink}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-xs font-semibold flex items-center gap-2 transition"
                >
                  {copiedInvite ? (
                    <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <Link2 className="w-4 h-4" aria-hidden="true" />
                  )}
                  {copiedInvite ? 'Copied Invite Link!' : 'Copy Invite Link'}
                </button>
                <button
                  type="button"
                  onClick={handleShareInviteLink}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#C85A32] hover:bg-[#b54e29] text-white text-xs font-semibold flex items-center gap-2 transition"
                >
                  <Share2 className="w-4 h-4" aria-hidden="true" /> Share Invite
                </button>
              </div>
            ) : (
              <div className="flex flex-wrap justify-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={handleCopyPassport}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-xs font-semibold flex items-center gap-2 transition"
                >
                  {copiedCode ? (
                    <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <Copy className="w-4 h-4" aria-hidden="true" />
                  )}
                  {copiedCode ? 'Copied My Code!' : 'Copy My Passport Code'}
                </button>
                <button
                  type="button"
                  onClick={() => openShareModal(true)}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#C85A32] hover:bg-[#b54e29] text-white text-xs font-semibold flex items-center gap-2 transition"
                >
                  <ClipboardPaste className="w-4 h-4" aria-hidden="true" /> Paste a Friend’s Code
                </button>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Head-to-Head Comparison Drawer */}
      {compareTarget && comparison && (
        <div
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={closeCompare}
        >
          <div
            ref={compareDialogRef}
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
                    {compareTarget.handle}
                    {compareTarget.homeAirport ? ` · Home: ${compareTarget.homeAirport}` : ''}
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
                    onClick={closeCompare}
                    className="w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center"
                    aria-label="Close passport comparison"
                  >
                    <X className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>

            {/* 3-Pillar Score Summary Strip */}
            <div className="grid grid-cols-3 gap-2.5 p-4 bg-[#FAF8F5] border-b border-[#1B4332]/10">
              {[
                {
                  label: '50 States',
                  you: currentUserProfile.visitedStates.length,
                  them: compareTarget.visitedStates.length,
                },
                {
                  label: '63 Parks',
                  you: currentUserProfile.visitedParks.length,
                  them: compareTarget.visitedParks.length,
                },
                {
                  label: '50 Cities',
                  you: currentUserProfile.visitedCities.length,
                  them: compareTarget.visitedCities.length,
                },
              ].map((col) => (
                <div key={col.label} className="bg-white rounded-2xl p-3 border border-[#1B4332]/10 tabular-nums">
                  <div className="text-[10px] sm:text-[11px] font-semibold uppercase text-[#1B4332]/75">
                    {col.label}
                  </div>
                  <div className="mt-1.5 space-y-0.5 sm:space-y-0 sm:flex sm:items-baseline sm:justify-between gap-1">
                    <div className="flex items-baseline justify-between sm:block">
                      <span className="text-[10px] font-medium text-[#1F2933]/70 sm:hidden">You</span>
                      <span className="font-serif text-lg sm:text-2xl font-bold text-[#C85A32]">
                        {col.you}
                        <span className="hidden sm:inline text-[10px] font-sans font-normal text-[#1F2933]/70"> you</span>
                      </span>
                    </div>
                    <div className="flex items-baseline justify-between sm:block">
                      <span className="text-[10px] font-medium text-[#1F2933]/70 sm:hidden">Them</span>
                      <span className="font-serif text-lg sm:text-2xl font-bold text-[#1B4332]">
                        {col.them}
                        <span className="hidden sm:inline text-[10px] font-sans font-normal text-[#1F2933]/70"> them</span>
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Sub-tabs + Common Ground Summary */}
            <div className="px-5 pt-4 pb-2 space-y-3 border-b border-[#1B4332]/10">
              <div className="flex flex-wrap gap-2" role="group" aria-label="Comparison category">
                {COMPARE_CATEGORY_TABS.map((t) => {
                  const Icon = t.icon;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      aria-pressed={compareTab === t.id}
                      onClick={() => setCompareTab(t.id)}
                      className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 ${
                        compareTab === t.id ? 'bg-[#1B4332] text-white' : 'bg-[#FAF8F5] text-[#1B4332]'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" aria-hidden="true" /> {t.label}
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-3 gap-2 text-center tabular-nums">
                <div className="rounded-xl bg-[#1B4332]/10 px-2 py-2">
                  <div className="font-serif font-bold text-base text-[#1B4332]">
                    {compareTab === 'states'
                      ? comparison.sharedStates.length
                      : compareTab === 'parks'
                      ? comparison.sharedParks.length
                      : comparison.sharedCities.length}
                  </div>
                  <div className="text-[11px] font-semibold text-[#1B4332]/80">In Common</div>
                </div>
                <div className="rounded-xl bg-[#C85A32]/10 px-2 py-2">
                  <div className="font-serif font-bold text-base text-[#C85A32]">
                    {compareTab === 'states'
                      ? comparison.onlyThemStates.length
                      : compareTab === 'parks'
                      ? comparison.onlyThemParks.length
                      : comparison.onlyThemCities.length}
                  </div>
                  <div className="text-[11px] font-semibold text-[#C85A32]">New to You</div>
                </div>
                <div className="rounded-xl bg-[#D4A373]/25 px-2 py-2">
                  <div className="font-serif font-bold text-base text-[#1B4332]">
                    {compareTab === 'states'
                      ? comparison.onlyMeStates.length
                      : compareTab === 'parks'
                      ? comparison.onlyMeParks.length
                      : comparison.onlyMeCities.length}
                  </div>
                  <div className="text-[11px] font-semibold text-[#1B4332]/80">Unique to You</div>
                </div>
              </div>
            </div>

            {/* Comparison Lists with Differentiated Action Cues */}
            <div className="p-5 overflow-y-auto space-y-6 flex-1 pb-modal-safe">
              {compareTab === 'states' ? (
                <>
                  <ChipSection
                    title="Visited by Both"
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
                    title={`Bookmark as Next Up from ${compareTarget.name}`}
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
                            <Bookmark className="w-3.5 h-3.5 text-[#C85A32]" aria-hidden="true" />
                          )}
                          <span>{isNext ? `Next Up · ${st.name}` : st.name}</span>
                        </button>
                      );
                    }}
                  />

                  <ChipSection
                    title="Only You’ve Visited"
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
              ) : compareTab === 'parks' ? (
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
                    title={`Stamped by ${compareTarget.name} — Tap to Stamp as Visited`}
                    titleClass="text-[#1B4332]"
                    items={comparison.onlyThemParks}
                    emptyText="You've stamped every National Park they have!"
                    expanded={Boolean(expandedSections.onlyThemParks)}
                    onToggleExpand={() => toggleSection('onlyThemParks')}
                    renderChip={(p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => onTogglePark(p.id, p.name)}
                        className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#FAF8F5] border border-[#1B4332]/25 hover:bg-[#1B4332] hover:text-white hover:border-[#1B4332] text-[#1B4332] text-xs font-semibold flex items-center gap-1.5 transition"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 opacity-75" aria-hidden="true" />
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
              ) : (
                <>
                  <ChipSection
                    title="Visited by Both"
                    titleClass="text-[#1B4332]"
                    items={comparison.sharedCities}
                    emptyText="No overlapping metro cities logged yet."
                    expanded={Boolean(expandedSections.sharedCities)}
                    onToggleExpand={() => toggleSection('sharedCities')}
                    renderChip={(c) => (
                      <span
                        key={c.id}
                        className="px-3 py-1.5 rounded-xl bg-[#1B4332]/10 text-[#1B4332] text-xs font-semibold"
                      >
                        #{c.rank} {c.name}
                      </span>
                    )}
                  />

                  <ChipSection
                    title={`Visited by ${compareTarget.name} — Tap to Mark Visited`}
                    titleClass="text-[#1B4332]"
                    items={comparison.onlyThemCities}
                    emptyText="You've visited every Top 50 metro city they have!"
                    expanded={Boolean(expandedSections.onlyThemCities)}
                    onToggleExpand={() => toggleSection('onlyThemCities')}
                    renderChip={(c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => onToggleCity(c.id, c.name)}
                        className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#FAF8F5] border border-[#1B4332]/25 hover:bg-[#1B4332] hover:text-white hover:border-[#1B4332] text-[#1B4332] text-xs font-semibold flex items-center gap-1.5 transition"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 opacity-75" aria-hidden="true" />
                        <span>
                          {c.name} ({c.state})
                        </span>
                      </button>
                    )}
                  />

                  <ChipSection
                    title="Only You’ve Visited"
                    titleClass="text-[#1F2933]/75"
                    items={comparison.onlyMeCities}
                    emptyText={`Log metro cities under More → Top 50 Cities to compare with ${compareTarget.name}.`}
                    expanded={Boolean(expandedSections.onlyMeCities)}
                    onToggleExpand={() => toggleSection('onlyMeCities')}
                    renderChip={(c) => (
                      <span
                        key={c.id}
                        className="px-3 py-1.5 rounded-xl bg-[#D4A373]/25 text-[#1B4332] text-xs font-semibold"
                      >
                        #{c.rank} {c.name}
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
          onClick={closeShare}
        >
          <div
            ref={shareDialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="share-dialog-title"
            className="w-full sm:max-w-lg max-h-[88vh] overflow-y-auto bg-white rounded-t-3xl sm:rounded-3xl p-6 pb-modal-safe space-y-5 shadow-2xl"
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
                onClick={closeShare}
                className="w-10 h-10 rounded-full bg-[#FAF8F5] text-[#1B4332] flex items-center justify-center shrink-0"
                aria-label="Close passport exchange modal"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            {/* Human-Readable Passport Preview Card */}
            <div className="rounded-2xl bg-[#1B4332] text-[#FAF8F5] p-4 topo-bg space-y-2.5 relative overflow-hidden">
              <Roam50Mark
                size={88}
                tone="stamp"
                className="text-[#D4A373]/[0.12] absolute -right-3 -bottom-4 pointer-events-none -rotate-12"
              />
              <div className="relative z-10 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-[#D4A373]">
                <Roam50Mark size={18} tone="inverse" simplified />
                <span>Roam50 Passport</span>
              </div>
              <div className="relative z-10 flex items-center justify-between gap-2 flex-wrap">
                <div>
                  <div className="font-serif font-bold text-lg">{currentUserProfile.name}</div>
                  <div className="text-xs text-[#FAF8F5]/80">
                    {currentUserProfile.handle}
                    {currentUserProfile.homeAirport ? ` · Home: ${currentUserProfile.homeAirport}` : ''}
                  </div>
                </div>
                <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-[#D4A373] text-[#1B4332] tabular-nums">
                  {currentUserProfile.visitedStates.length}/50 · {currentUserProfile.visitedParks.length}/63 ·{' '}
                  {currentUserProfile.visitedCities.length}/50
                </span>
              </div>
              <p className="relative z-10 text-[11px] text-[#FAF8F5]/75">
                {isCloudMode
                  ? 'Anyone who signs in via your invite link automatically follows your live passport—no file transfers needed.'
                  : 'Includes display name, handle, optional home airport, and visited state, park & city codes. No email or private notes.'}
              </p>
            </div>

            {/* Live Cloud Invite Link (Primary when signed in with Cloud Sync) */}
            {isCloudMode && (
              <div className="space-y-2">
                <label
                  htmlFor="my-invite-link"
                  className="block text-xs font-bold uppercase tracking-wider text-[#1B4332]/75"
                >
                  Live Invite Link
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    id="my-invite-link"
                    readOnly
                    value={myInviteUrl}
                    onFocus={(e) => e.target.select()}
                    className="flex-1 min-h-[44px] px-3 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#1B4332]/15 text-xs font-mono text-[#1F2933] truncate"
                  />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={handleCopyInviteLink}
                      className="min-h-[44px] flex-1 sm:flex-none px-4 py-2.5 rounded-xl bg-[#1B4332] text-white text-xs font-semibold flex items-center justify-center gap-1.5 shrink-0"
                    >
                      {copiedInvite ? (
                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                      ) : (
                        <Link2 className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      {copiedInvite ? 'Copied' : 'Copy Link'}
                    </button>
                    {typeof navigator !== 'undefined' && typeof navigator.share === 'function' && (
                      <button
                        type="button"
                        onClick={handleShareInviteLink}
                        className="min-h-[44px] flex-1 sm:flex-none px-4 py-2.5 rounded-xl bg-[#C85A32] text-white text-xs font-semibold flex items-center justify-center gap-1.5 shrink-0"
                      >
                        <Share2 className="w-3.5 h-3.5" aria-hidden="true" /> Share
                      </button>
                    )}
                  </div>
                </div>
                {!currentUserProfile.isPublic && (
                  <p className="text-[11px] text-[#C85A32] font-medium">
                    Heads up: Private Mode is currently on, so friends won’t see you until you switch back to Discoverable.
                  </p>
                )}
              </div>
            )}

            {isCloudMode && (
              <div className="pt-2 border-t border-[#1B4332]/10">
                <button
                  type="button"
                  onClick={() => setShowOfflinePassportSection((v) => !v)}
                  aria-expanded={showOfflinePassportSection}
                  className="text-xs font-semibold text-[#1B4332]/75 hover:text-[#1B4332] flex items-center gap-1.5"
                >
                  <ClipboardPaste className="w-3.5 h-3.5" aria-hidden="true" />
                  {showOfflinePassportSection
                    ? 'Hide Offline Passport Codes'
                    : 'Using Offline Passport Codes (for friends without an account)?'}
                </button>
              </div>
            )}

            {(!isCloudMode || showOfflinePassportSection) && (
              <>
                <div className="space-y-2">
                  <label
                    htmlFor="my-passport-code"
                    className="block text-xs font-bold uppercase tracking-wider text-[#1B4332]/75"
                  >
                    {isCloudMode ? 'Offline Passport Code' : 'Your Passport Code'}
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
                    Add or Update a Friend’s Offline Passport Code
                  </label>
                  <textarea
                    ref={importTextareaRef}
                    id="friend-passport-code"
                    rows={3}
                    value={importCode}
                    onChange={(e) => setImportCode(e.target.value)}
                    placeholder="Paste a ROAM50-... code or an entire shared text message here"
                    className="w-full p-3 rounded-xl bg-[#FAF8F5] border border-[#1B4332]/15 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-[#1B4332]"
                  />

                  {importPreview.status === 'valid' || importPreview.status === 'update' ? (
                    <div className="rounded-xl bg-[#1B4332]/10 border border-[#1B4332]/20 px-3.5 py-2.5 text-xs text-[#1B4332] flex items-center justify-between gap-2">
                      <span>
                        <strong>{importPreview.profile.name}</strong> ({importPreview.profile.handle}) ·{' '}
                        {importPreview.profile.visitedStates.length} states ·{' '}
                        {importPreview.profile.visitedParks.length} parks ·{' '}
                        {importPreview.profile.visitedCities.length} cities
                      </span>
                      <span className="font-bold uppercase text-[10px] px-2 py-0.5 rounded-full bg-[#1B4332] text-white shrink-0">
                        {importPreview.status === 'update' ? 'Update' : 'Ready'}
                      </span>
                    </div>
                  ) : importPreview.status === 'self' ? (
                    <p className="text-xs text-[#C85A32] font-medium">
                      That’s your own Passport Code — send it to a friend so they can add you.
                    </p>
                  ) : importPreview.status === 'local_exists' ? (
                    <p className="text-xs text-[#C85A32] font-medium">
                      {isCloudMode
                        ? `${importPreview.profile.name} (${importPreview.profile.handle}) is already live on the cloud Field Board.`
                        : `${importPreview.profile.name} (${importPreview.profile.handle}) is already on your board via their account on this device.`}
                    </p>
                  ) : importPreview.status === 'invalid' ? (
                    <p className="text-xs text-red-700 font-medium">
                      Code not recognized yet — make sure the full ROAM50-... code is included.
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
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
});

export default LeaderboardView;
