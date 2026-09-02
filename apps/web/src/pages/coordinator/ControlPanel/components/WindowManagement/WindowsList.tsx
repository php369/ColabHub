import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Plus, ChevronDown, ChevronRight, Calendar } from 'lucide-react';
import { Window, TrackOption } from '../../types';
import { getWorkflowOrder, getWindowStatus } from '../../utils/windowHelpers';
import { WindowCard } from './WindowCard';
import { WindowsListSkeleton } from '../LoadingSkeletons';
import { AnimatedCheckbox } from './AnimatedCheckbox';
import { DashedEmptyRegion } from '../../../../../components/ui/DashedEmptyRegion';
import { Button } from '../../../../../components/ui/Button';

interface WindowsListProps {
  windows: Window[];
  trackOptions: TrackOption[];
  windowsLoading: boolean;
  showInactiveWindows: boolean;
  onShowInactiveToggle: (show: boolean) => void;
  onEditWindow: (window: Window) => void;
  onDeleteWindow: (window: Window) => void;
  onEndWindow: (window: Window) => void;
  onReopenWindow: (window: Window) => void;
  onCreateWindow: () => void;
  selectedIds?: string[];
  onSelectChange?: (id: string, selected: boolean) => void;
  onSelectAll?: (ids: string[], selected: boolean) => void;
}

export function WindowsList({
  windows,
  trackOptions,
  windowsLoading,
  showInactiveWindows,
  onShowInactiveToggle,
  onEditWindow,
  onDeleteWindow,
  onEndWindow,
  onReopenWindow,
  onCreateWindow,
  selectedIds = [],
  onSelectChange,
  onSelectAll
}: WindowsListProps) {
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});

  if (windowsLoading) {
    return <WindowsListSkeleton />;
  }

  const toggleGroup = (group: string) => {
    setCollapsedGroups(prev => ({
      ...prev,
      [group]: !prev[group]
    }));
  };

  const filteredWindows = windows.filter(w => {
    const now = new Date();
    const start = new Date(w.startDate);
    const end = new Date(w.endDate);
    const isActive = now >= start && now <= end;
    const hasEnded = now > end;

    return showInactiveWindows || isActive || !hasEnded;
  });

  return (
    <div className="space-y-6">
      {/* Show/Hide Inactive Windows Toggle — this is one control (a label +
          a switch), not a form section, so it doesn't need the "Window
          Display Options:" category heading or 3-row `flex-col` stack that
          made it a tall, mostly-empty card on mobile. One row at every
          width; the count shrinks to "N/M" instead of the fuller desktop
          phrase, which doesn't fit next to the label + switch at 320–375px. */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        className="flex items-center justify-between gap-3 px-4 py-2.5 bg-surface/50 border border-border rounded-lg"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="text-sm text-text whitespace-nowrap">Show inactive windows</span>
          {/* Toggle Switch */}
          <button
            onClick={() => onShowInactiveToggle(!showInactiveWindows)}
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus:outline-none ${showInactiveWindows ? 'bg-primary' : 'bg-border'
              }`}
          >
            <span
              className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${showInactiveWindows ? 'translate-x-6' : 'translate-x-1'
                }`}
            />
          </button>
        </div>
        <span className="text-xs text-textSecondary shrink-0">
          {windowsLoading ? 'Loading…' : `${filteredWindows.length}/${windows.length} shown`}
        </span>
      </motion.div>

      {/* Windows organized by track */}
      {
        trackOptions.map((option, trackIndex) => {
          const track = option.track;
          const trackWindows = filteredWindows
            .filter(window => window.trackId === track._id)
            .sort((a, b) => {
              // First, sort by the track's DOM-derived workflow order
              const aWorkflowOrder = getWorkflowOrder(a.windowType, a.componentKey, track.dom.components);
              const bWorkflowOrder = getWorkflowOrder(b.windowType, b.componentKey, track.dom.components);

              if (aWorkflowOrder !== bWorkflowOrder) {
                return aWorkflowOrder - bWorkflowOrder; // Ascending workflow order
              }

              // Within same workflow step, sort by start time (earliest first - ascending order)
              const aStart = new Date(a.startDate);
              const bStart = new Date(b.startDate);
              return aStart.getTime() - bStart.getTime();
            });

          if (trackWindows.length === 0) return null;

          // "Latest" and "has an open window" are judged against every window on
          // the track (not just the filtered/visible set) so hiding closed
          // windows never changes which card stays editable.
          const orderOf = (w: Window) =>
            getWorkflowOrder(w.windowType, w.componentKey, track.dom.components) * 1e13
            + new Date(w.startDate).getTime();
          const allTrackWindows = windows.filter(w => w.trackId === track._id);
          const latestWindowId = allTrackWindows.length
            ? allTrackWindows.reduce((a, b) => (orderOf(b) >= orderOf(a) ? b : a))._id
            : undefined;
          const trackHasActiveWindow = allTrackWindows.some(w => getWindowStatus(w).isActive);

          const trackWindowIds = trackWindows.map(w => w._id);
          const allTrackSelected = trackWindowIds.every(id => selectedIds.includes(id));
          const someTrackSelected = trackWindowIds.some(id => selectedIds.includes(id)) && !allTrackSelected;
          const isCollapsed = collapsedGroups[track._id] || false;

          return (
            <motion.div
              key={track._id}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.1 + trackIndex * 0.1 }}
              className="space-y-3"
            >
              <div
                className="flex items-center justify-between group/header cursor-pointer select-none py-2 px-1 hover:bg-black/5 dark:hover:bg-white/5 rounded-lg transition-colors"
                onClick={() => toggleGroup(track._id)}
              >
                <div className="flex items-center space-x-3">
                  {onSelectAll && (
                    <div onClick={(e) => e.stopPropagation()} className="flex items-center">
                      <AnimatedCheckbox
                        checked={allTrackSelected}
                        indeterminate={someTrackSelected}
                        onChange={(checked) => onSelectAll(trackWindowIds, checked)}
                      />
                    </div>
                  )}
                  <div className="flex items-center gap-2 flex-wrap min-w-0">
                    {isCollapsed ? (
                      <ChevronRight className="w-5 h-5 text-textSecondary group-hover/header:text-primary transition-colors shrink-0" />
                    ) : (
                      <ChevronDown className="w-5 h-5 text-textSecondary group-hover/header:text-primary transition-colors shrink-0" />
                    )}
                    <h2 className="text-xl font-bold text-text">{option.label}</h2>
                    <span className="px-2 py-1 text-xs bg-surface border border-border text-textSecondary rounded-full shrink-0">
                      {trackWindows.length} window{trackWindows.length !== 1 ? 's' : ''}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-4">
                  {onSelectAll && (someTrackSelected || allTrackSelected) ? (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectAll?.(trackWindowIds, false);
                      }}
                      className="text-xs text-primary hover:text-primary/80 font-medium"
                    >
                      Deselect {trackWindows.filter(w => selectedIds.includes(w._id)).length} windows
                    </button>
                  ) : null}
                  {/* Hover-only affordance (`opacity-0` until `:hover`) is meaningless
                      on touch, but without `hidden` below `sm:` it still reserved its
                      own layout width unconditionally — squeezing the title+badge on
                      mobile into wrapping onto 3 lines for no visible benefit. */}
                  <span className="hidden sm:inline-block text-[10px] font-bold uppercase tracking-wider text-textSecondary opacity-0 group-hover/header:opacity-100 transition-opacity">
                    {isCollapsed ? 'Expand' : 'Collapse'}
                  </span>
                </div>
              </div>

              <AnimatePresence initial={false}>
                {!isCollapsed && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: "auto", opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.2, ease: "easeInOut" }}
                    className="overflow-hidden"
                  >
                    <div className="space-y-3 pt-1">
                      {trackWindows.map((window, windowIndex) => (
                        <motion.div
                          key={window._id}
                          initial={{ opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ delay: 0.05 * windowIndex }}
                        >
                          <WindowCard
                            window={window}
                            componentName={window.componentKey
                              ? track.dom.components.find(c => c.key === window.componentKey)?.name
                              : undefined}
                            isLatestForTrack={window._id === latestWindowId}
                            trackHasActiveWindow={trackHasActiveWindow}
                            onEdit={onEditWindow}
                            onDelete={onDeleteWindow}
                            onEndNow={onEndWindow}
                            onReopen={onReopenWindow}
                            isSelected={selectedIds.includes(window._id)}
                            onSelect={onSelectChange}
                          />
                        </motion.div>
                      ))}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.div>
          );
        })
      }

      {
        windows.length === 0 && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.3 }}
          >
            <DashedEmptyRegion
              icon={Calendar}
              title="No windows created"
              description="Create your first assessment window, or set up a complete semester plan for a track."
              action={
                <Button onClick={onCreateWindow} className="gap-2">
                  <Plus className="w-4 h-4" />
                  Create window
                </Button>
              }
            />
          </motion.div>
        )
      }
    </div >
  );
}
