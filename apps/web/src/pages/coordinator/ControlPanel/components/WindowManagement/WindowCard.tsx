import { Edit2, Trash2 } from 'lucide-react';
import { Window } from '../../types';
import { getWindowStatus } from '../../utils/windowHelpers';
import { formatDateForDisplay } from '../../utils/dateTimeUtils';
import { AnimatedCheckbox } from './AnimatedCheckbox';
import { useUserRole } from '../../../../../stores/authStore';

interface WindowCardProps {
  window: Window;
  trackLabel: string;
  componentName?: string;
  onEdit: (window: Window) => void;
  onDelete: (window: Window) => void;
  isSelected?: boolean;
  onSelect?: (id: string, selected: boolean) => void;
}

export function WindowCard({ window, trackLabel, componentName, onEdit, onDelete, isSelected, onSelect }: WindowCardProps) {
  const { isActive, hasEnded, isUpcoming } = getWindowStatus(window);
  const userRole = useUserRole();
  const isAdmin = userRole === 'admin';
  const canEdit = !hasEnded || isAdmin;

  return (
    <div
      className={`relative p-4 bg-surface rounded-lg shadow-sm border border-border overflow-hidden transition-all duration-200 hover:shadow-md flex items-center gap-4
        ${isActive ? 'border-l-[6px] border-l-success' : ''}
        ${isUpcoming ? 'border-l-[6px] border-l-info' : ''}
        ${hasEnded ? 'border-l-[6px] border-l-border opacity-75' : ''}
        ${isSelected ? 'bg-info/5 ring-1 ring-info/30' : ''}
      `}
    >
      {onSelect && (
        <div className="flex items-center">
          <AnimatedCheckbox
            checked={!!isSelected}
            onChange={(checked) => onSelect(window._id, checked)}
          />
        </div>
      )}

      <div className="flex-1 flex items-start justify-between min-w-0">
        <div className="flex-1 min-w-0">
          <div className="flex items-center flex-wrap gap-2 mb-3">
            <h3 className="font-bold text-text capitalize text-lg truncate">
              {window.windowType.replace('_', ' ')}
            </h3>

            {/* Track Badge */}
            <span className="px-2 py-0.5 bg-surfaceAlt text-textSecondary rounded text-xs font-semibold border border-border">
              {trackLabel}
            </span>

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
        </div>

        <div className="flex items-center gap-2 pl-4 border-l border-border ml-4">
          <button
            onClick={() => onEdit(window)}
            disabled={!canEdit}
            className="p-2 text-textSecondary hover:text-primary hover:bg-primary/10 rounded-lg disabled:opacity-30 disabled:cursor-not-allowed transition-all"
            title={!canEdit ? 'Cannot edit ended window' : 'Edit window'}
          >
            <Edit2 className="w-4 h-4" />
          </button>
          <button
            onClick={() => onDelete(window)}
            className="p-2 text-textSecondary hover:text-error hover:bg-error/10 rounded-lg transition-all"
            title="Delete window"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
