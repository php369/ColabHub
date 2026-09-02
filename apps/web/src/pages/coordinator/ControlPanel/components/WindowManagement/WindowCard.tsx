import { Edit2, Trash2, StopCircle, RotateCcw } from 'lucide-react';
import { Window } from '../../types';
import { getWindowStatus } from '../../utils/windowHelpers';
import { formatDateForDisplay } from '../../utils/dateTimeUtils';
import { AnimatedCheckbox } from './AnimatedCheckbox';

interface WindowCardProps {
  window: Window;
  componentName?: string;
  /** Last window in this track's workflow order — the only one that stays editable. */
  isLatestForTrack: boolean;
  /** Any window in this track is currently open — blocks reopening an earlier one. */
  trackHasActiveWindow: boolean;
  onEdit: (window: Window) => void;
  onDelete: (window: Window) => void;
  onEndNow: (window: Window) => void;
  onReopen: (window: Window) => void;
  isSelected?: boolean;
  onSelect?: (id: string, selected: boolean) => void;
}

export function WindowCard({
  window, componentName, isLatestForTrack, trackHasActiveWindow,
  onEdit, onDelete, onEndNow, onReopen, isSelected, onSelect,
}: WindowCardProps) {
  const { isActive, hasEnded, isUpcoming } = getWindowStatus(window);
  const previousRuns = window.previousRuns ?? [];

  // The latest window in the track keeps Edit in every state — extending its end
  // date is how you re-open it. Earlier windows use Reopen instead (which
  // archives the finished run), and only when the track has nothing open.
  const canReopen = !isLatestForTrack && hasEnded && !trackHasActiveWindow;
  const reopenTitle = !hasEnded
    ? 'Only a closed window can be reopened'
    : trackHasActiveWindow
      ? 'End this track’s open window before reopening an earlier one'
      : 'Reopen this window';

  return (
    <div
      className={`relative p-4 bg-surface rounded-lg shadow-sm border border-border overflow-hidden transition-all duration-200 hover:shadow-md flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4
        ${isActive ? 'border-l-[6px] border-l-success' : ''}
        ${isUpcoming ? 'border-l-[6px] border-l-info' : ''}
        ${hasEnded ? 'border-l-[6px] border-l-border opacity-75' : ''}
        ${isSelected ? 'bg-info/5 ring-1 ring-info/30' : ''}
      `}
    >
      {/* Checkbox + content stay paired on one row at every width — only the
          action buttons drop to their own row below on mobile. The old
          layout kept edit/delete pinned to a fixed-width right column
          (`border-l pl-4 ml-4`) on every screen size, which squeezed the
          title/date content into a narrow strip and forced the window-type
          `truncate` to actually truncate at mobile widths. */}
      <div className="flex items-start gap-3 sm:items-center flex-1 min-w-0">
        {onSelect && (
          <div className="flex items-center pt-0.5 sm:pt-0 shrink-0">
            <AnimatedCheckbox
              checked={!!isSelected}
              onChange={(checked) => onSelect(window._id, checked)}
            />
          </div>
        )}

        <div className="flex-1 min-w-0">
          <div className="flex items-center flex-wrap gap-2 mb-3">
            <h3 className="font-bold text-text capitalize text-lg truncate">
              {window.windowType.replace('_', ' ')}
            </h3>

            {/* DOM Component Badge */}
            {componentName && (
              <span className="px-2 py-0.5 bg-info/10 text-info rounded text-xs font-semibold border border-info/20">
                {componentName}
              </span>
            )}

            {/* Status Pills */}
            <div className="flex items-center gap-2">
              {isActive && (
                <span className="px-2 py-0.5 bg-success/10 text-success rounded-full text-xs font-bold uppercase tracking-wide flex items-center gap-1.5 shadow-sm border border-success/20">
                  <span className="w-1.5 h-1.5 bg-success rounded-full animate-pulse"></span>
                  Active
                </span>
              )}
              {isUpcoming && (
                <span className="px-2 py-0.5 bg-info/10 text-info rounded-full text-xs font-bold uppercase tracking-wide border border-info/20">
                  Upcoming
                </span>
              )}
              {hasEnded && (
                <span className="px-2 py-0.5 bg-surfaceAlt text-textSecondary rounded-full text-xs font-bold uppercase tracking-wide border border-border">
                  Closed
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-y-1 sm:gap-x-6 text-sm text-textSecondary">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-textSecondary/70 uppercase tracking-wider">Start</span>
              <span className="font-medium text-text">{formatDateForDisplay(window.startDate)}</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-textSecondary/70 uppercase tracking-wider">End</span>
              <span className="font-medium text-text">{formatDateForDisplay(window.endDate)}</span>
            </div>
          </div>

          {/* Earlier runs, when this window has been reopened at least once. */}
          {previousRuns.length > 0 && (
            <div className="mt-2 pt-2 border-t border-border/60">
              {previousRuns.map((run, i) => (
                <div key={i} className="flex items-center gap-2 text-xs text-textSecondary">
                  <span className="font-semibold text-textSecondary/70 uppercase tracking-wider">
                    Run {i + 1}
                  </span>
                  <span>
                    {formatDateForDisplay(run.startDate)} — {formatDateForDisplay(run.endDate)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2 self-end sm:self-center shrink-0 sm:pl-4 sm:border-l sm:border-border">
        <button
          onClick={() => onEndNow(window)}
          disabled={!isActive}
          className="p-2 text-textSecondary hover:text-warning hover:bg-warning/10 rounded-lg disabled:opacity-30 disabled:cursor-not-allowed transition-all"
          title={isActive ? 'End this window now' : 'Only an open window can be ended'}
        >
          <StopCircle className="w-4 h-4" />
        </button>

        {isLatestForTrack ? (
          <button
            onClick={() => onEdit(window)}
            className="p-2 text-textSecondary hover:text-primary hover:bg-primary/10 rounded-lg transition-all"
            title="Edit window"
          >
            <Edit2 className="w-4 h-4" />
          </button>
        ) : (
          <button
            onClick={() => onReopen(window)}
            disabled={!canReopen}
            className="p-2 text-textSecondary hover:text-primary hover:bg-primary/10 rounded-lg disabled:opacity-30 disabled:cursor-not-allowed transition-all"
            title={reopenTitle}
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        )}

        <button
          onClick={() => onDelete(window)}
          className="p-2 text-textSecondary hover:text-error hover:bg-error/10 rounded-lg transition-all"
          title="Delete window"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
