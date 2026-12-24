import React from 'react';
import { CheckSquare, Square, CheckCheck, X } from 'lucide-react';

const BulkSelectToolbar = React.memo(function BulkSelectToolbar({
  itemLabel,
  visibleCount,
  isFiltered = false,
  multiSelectMode,
  selectedCount,
  allVisibleSelected,
  onToggleMultiSelect,
  onSelectAllVisible,
  onClearSelection,
  actions,
}) {
  const selectLabel = isFiltered ? `Select Visible (${visibleCount})` : `Select All (${visibleCount})`;

  return (
    <>
      {/* Top Action Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-white rounded-2xl px-4 py-3 border border-[#1B4332]/10">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-pressed={multiSelectMode}
            onClick={onToggleMultiSelect}
            className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition ${
              multiSelectMode
                ? 'bg-[#C85A32] text-white'
                : 'bg-[#FAF8F5] border border-[#1B4332]/15 text-[#1B4332] hover:border-[#C85A32]'
            }`}
          >
            <CheckSquare className="w-3.5 h-3.5" aria-hidden="true" />
            {multiSelectMode ? 'Done Selecting' : 'Multi-Select'}
          </button>

          <button
            type="button"
            disabled={visibleCount === 0}
            onClick={multiSelectMode && allVisibleSelected ? onClearSelection : onSelectAllVisible}
            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#FAF8F5] border border-[#1B4332]/15 hover:border-[#1B4332] disabled:opacity-45 text-[#1B4332] text-xs font-semibold flex items-center gap-1.5 transition"
          >
            {multiSelectMode && allVisibleSelected ? (
              <>
                <Square className="w-3.5 h-3.5" aria-hidden="true" /> Deselect All
              </>
            ) : (
              <>
                <CheckCheck className="w-3.5 h-3.5" aria-hidden="true" /> {selectLabel}
              </>
            )}
          </button>

          {multiSelectMode && (
            <span className="text-xs font-semibold text-[#1B4332]/80 tabular-nums px-1">
              {selectedCount} {selectedCount === 1 ? itemLabel.singular : itemLabel.plural} selected
            </span>
          )}
        </div>

        {multiSelectMode && (
          <span className="text-xs text-[#1F2933]/70">
            Tap any {itemLabel.singular} to check or uncheck, then pick an action below.
          </span>
        )}
      </div>

      {/* Viewport-Fixed Floating Bulk Action Bar */}
      {multiSelectMode && selectedCount > 0 && visibleCount > 0 && (
        <div
          className="fixed inset-x-4 lg:left-1/2 lg:right-auto lg:-translate-x-1/2 lg:w-full lg:max-w-3xl bottom-above-nav lg:bottom-5 z-40 bg-[#1B4332] text-[#FAF8F5] rounded-2xl p-3 sm:px-4 shadow-2xl border border-white/15 flex flex-wrap items-center justify-between gap-2.5"
          role="region"
          aria-label={`Bulk actions for ${selectedCount} selected ${itemLabel.plural}`}
        >
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold tabular-nums px-2.5 py-1.5 rounded-lg bg-white/15">
              {selectedCount} selected
            </span>
            <button
              type="button"
              onClick={onClearSelection}
              className="min-h-[40px] px-2.5 text-xs text-[#FAF8F5]/85 hover:text-white underline font-medium"
            >
              Clear
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {actions.map((action) => (
              <button
                key={action.id}
                type="button"
                onClick={action.onClick}
                className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold transition ${
                  action.variant === 'primary'
                    ? 'bg-[#C85A32] hover:bg-[#b54e29] text-white'
                    : action.variant === 'accent'
                    ? 'bg-[#D4A373] hover:bg-[#c89461] text-[#1B4332]'
                    : 'bg-white/15 hover:bg-white/25 text-white'
                }`}
              >
                {action.label}
              </button>
            ))}
            <button
              type="button"
              onClick={onToggleMultiSelect}
              aria-label="Exit multi-select mode"
              className="w-11 h-11 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center shrink-0"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
    </>
  );
});

export default BulkSelectToolbar;
