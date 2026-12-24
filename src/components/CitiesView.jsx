import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { Building2, Search, Check, Square, CheckSquare } from 'lucide-react';
import { TOP_50_CITIES } from '../data/citiesData';
import BulkSelectToolbar from './BulkSelectToolbar';

const REGION_FILTERS = ['All Regions', 'Northeast', 'Midwest', 'South', 'West'];
const CITY_ITEM_LABEL = { singular: 'city', plural: 'cities' };

// Precompute lowercase search text once at module load
const CITY_SEARCH_INDEX = new Map(
  TOP_50_CITIES.map((c) => [c.id, `${c.name} ${c.metro} ${c.state} ${c.region}`.toLowerCase()])
);

const CitiesView = React.memo(function CitiesView({
  citiesData,
  visitedCount,
  onToggleCity,
  onBulkUpdateCities,
  onBulkBarChange,
}) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [regionFilter, setRegionFilter] = useState('All Regions');
  const [multiSelectMode, setMultiSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState(() => new Set());

  const isFiltered = statusFilter !== 'all' || regionFilter !== 'All Regions' || Boolean(search.trim());
  const remainingCount = TOP_50_CITIES.length - visitedCount;

  const filteredCities = useMemo(() => {
    const q = search.trim().toLowerCase();
    return TOP_50_CITIES.filter((city) => {
      const visited = Boolean(citiesData[city.id]?.visited);
      if (statusFilter === 'visited' && !visited) return false;
      if (statusFilter === 'remaining' && visited) return false;
      if (regionFilter !== 'All Regions' && city.region !== regionFilter) return false;
      if (q && !CITY_SEARCH_INDEX.get(city.id).includes(q)) return false;
      return true;
    });
  }, [citiesData, statusFilter, regionFilter, search]);

  // Prune selections to visible items whenever filter/search changes so bulk apply never mutates hidden cities
  useEffect(() => {
    setSelectedIds((prev) => {
      if (prev.size === 0) return prev;
      const visibleSet = new Set(filteredCities.map((c) => c.id));
      let changed = false;
      const next = new Set();
      prev.forEach((id) => {
        if (visibleSet.has(id)) next.add(id);
        else changed = true;
      });
      return changed ? next : prev;
    });
  }, [filteredCities]);

  const hasBulkBar = multiSelectMode && selectedIds.size > 0 && filteredCities.length > 0;

  useEffect(() => {
    onBulkBarChange?.(hasBulkBar);
  }, [hasBulkBar, onBulkBarChange]);

  useEffect(() => () => onBulkBarChange?.(false), [onBulkBarChange]);

  const allVisibleSelected = useMemo(
    () => filteredCities.length > 0 && filteredCities.every((c) => selectedIds.has(c.id)),
    [filteredCities, selectedIds]
  );

  const toggleSelected = useCallback((id) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const handleToggleMultiSelect = useCallback(() => {
    if (multiSelectMode) {
      setMultiSelectMode(false);
      setSelectedIds(new Set());
    } else {
      setMultiSelectMode(true);
    }
  }, [multiSelectMode]);

  const handleSelectAllVisible = useCallback(() => {
    setMultiSelectMode(true);
    const next = new Set();
    for (let i = 0; i < filteredCities.length; i++) {
      next.add(filteredCities[i].id);
    }
    setSelectedIds(next);
  }, [filteredCities]);

  const handleClearSelection = useCallback(() => setSelectedIds(new Set()), []);

  const handleApplyBulk = useCallback(
    (visited) => {
      const visibleSet = new Set(filteredCities.map((c) => c.id));
      const ids = Array.from(selectedIds).filter((id) => visibleSet.has(id));
      if (ids.length === 0) return;
      onBulkUpdateCities(ids, visited);
      setSelectedIds(new Set());
      setMultiSelectMode(false);
    },
    [filteredCities, selectedIds, onBulkUpdateCities]
  );

  const bulkActions = useMemo(
    () => [
      { id: 'visited', label: 'Mark Visited', variant: 'primary', onClick: () => handleApplyBulk(true) },
      { id: 'remaining', label: 'Mark Remaining', variant: 'ghost', onClick: () => handleApplyBulk(false) },
    ],
    [handleApplyBulk]
  );

  const resetFilters = () => {
    setSearch('');
    setStatusFilter('all');
    setRegionFilter('All Regions');
  };

  const progressPct = Math.round((visitedCount / TOP_50_CITIES.length) * 100);

  return (
    <div className="space-y-5">
      {/* Hero */}
      <section className="bg-[#1B4332] text-[#FAF8F5] rounded-3xl p-6 sm:p-8 topo-bg space-y-4">
        <div>
          <p className="text-xs uppercase tracking-widest text-[#D4A373] font-semibold flex items-center gap-1.5">
            <Building2 className="w-4 h-4" aria-hidden="true" /> Top 50 U.S. Cities
          </p>
          <h2 className="font-serif text-3xl font-bold mt-1 tabular-nums">
            {visitedCount} of 50 Metro Cities Visited
          </h2>
          <p className="text-sm text-[#FAF8F5]/80 mt-1">
            America’s 50 largest metropolitan areas (MSAs) by U.S. Census population—counted equally in your Field Score.
          </p>
          <div
            className="h-1.5 rounded-full bg-white/15 mt-3 overflow-hidden max-w-md"
            role="progressbar"
            aria-label="Top 50 U.S. cities progress"
            aria-valuenow={visitedCount}
            aria-valuemin={0}
            aria-valuemax={50}
          >
            <div
              className="h-full rounded-full bg-[#D4A373] transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute left-3.5 top-3.5 text-[#1B4332]/50" aria-hidden="true" />
            <input
              type="search"
              aria-label="Search Top 50 U.S. metro cities by name, metro area, or state"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search city, metro area, or state..."
              className="w-full min-h-[44px] pl-10 pr-4 py-2.5 rounded-xl bg-white text-[#1F2933] text-sm focus:outline-none focus:ring-2 focus:ring-[#D4A373]"
            />
          </div>
          <div className="flex gap-2">
            {[
              { id: 'all', label: `All (${TOP_50_CITIES.length})` },
              { id: 'visited', label: `Visited (${visitedCount})` },
              { id: 'remaining', label: `Remaining (${remainingCount})` },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                aria-pressed={statusFilter === f.id}
                onClick={() => setStatusFilter(f.id)}
                className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold tabular-nums ${
                  statusFilter === f.id ? 'bg-[#C85A32] text-white' : 'bg-white/15 text-white'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Region Filters */}
      <div className="flex flex-wrap gap-2">
        {REGION_FILTERS.map((r) => (
          <button
            key={r}
            type="button"
            aria-pressed={regionFilter === r}
            onClick={() => setRegionFilter(r)}
            className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold transition ${
              regionFilter === r
                ? 'bg-[#1B4332] text-white'
                : 'bg-white border border-[#1B4332]/15 text-[#1B4332]'
            }`}
          >
            {r}
          </button>
        ))}
      </div>

      {/* Multi-Select & Select All Toolbar */}
      <BulkSelectToolbar
        itemLabel={CITY_ITEM_LABEL}
        visibleCount={filteredCities.length}
        isFiltered={isFiltered}
        multiSelectMode={multiSelectMode}
        selectedCount={selectedIds.size}
        allVisibleSelected={allVisibleSelected}
        onToggleMultiSelect={handleToggleMultiSelect}
        onSelectAllVisible={handleSelectAllVisible}
        onClearSelection={handleClearSelection}
        actions={bulkActions}
      />

      {/* City Grid */}
      {filteredCities.length === 0 ? (
        <div className="bg-white rounded-3xl p-10 border border-dashed border-[#1B4332]/20 text-center space-y-3">
          <p className="text-sm font-semibold text-[#1B4332]">No metro cities match your current filter</p>
          <p className="text-xs text-[#1F2933]/70">Try clearing your search or switching regions to see all 50 metros.</p>
          <button
            type="button"
            onClick={resetFilters}
            className="min-h-[40px] px-4 py-2 rounded-xl bg-[#1B4332] text-white text-xs font-semibold"
          >
            Clear Filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {filteredCities.map((city) => {
            const visited = Boolean(citiesData[city.id]?.visited);
            const isSelected = selectedIds.has(city.id);
            return (
              <button
                key={city.id}
                type="button"
                aria-pressed={multiSelectMode ? isSelected : visited}
                onClick={() => (multiSelectMode ? toggleSelected(city.id) : onToggleCity(city.id))}
                className={`text-left p-4 rounded-2xl border transition active:scale-[0.98] flex items-center justify-between gap-3 ${
                  visited
                    ? 'bg-[#1B4332] text-white border-[#1B4332]'
                    : 'bg-white text-[#1F2933] border-[#1B4332]/10 hover:border-[#C85A32]'
                } ${multiSelectMode && isSelected ? 'ring-2 ring-[#C85A32] ring-offset-2' : ''}`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span
                      className={`text-[11px] font-bold tabular-nums px-2 py-0.5 rounded-full ${
                        visited ? 'bg-white/15 text-[#D4A373]' : 'bg-[#FAF8F5] text-[#1B4332]/75'
                      }`}
                    >
                      #{city.rank}
                    </span>
                    <span className="font-serif font-bold text-base truncate">{city.name}</span>
                  </div>
                  <div className={`text-xs mt-1 truncate ${visited ? 'text-white/80' : 'text-[#1F2933]/70'}`}>
                    {city.state} · {city.population} · {city.region}
                  </div>
                  <div className={`text-[11px] truncate ${visited ? 'text-white/65' : 'text-[#1F2933]/55'}`}>
                    {city.metro}
                  </div>
                </div>

                {multiSelectMode ? (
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
    </div>
  );
});

export default CitiesView;
