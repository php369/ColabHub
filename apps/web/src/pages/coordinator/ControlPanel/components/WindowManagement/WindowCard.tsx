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
      className={`relative p-4 bg-white rounded-lg shadow-sm border border-slate-200 overflow-hidden transition-all duration-200 hover:shadow-md flex items-center gap-4
        ${isActive ? 'border-l-[6px] border-l-green-500' : ''}
        ${isUpcoming ? 'border-l-[6px] border-l-blue-500' : ''}
        ${hasEnded ? 'border-l-[6px] border-l-slate-300 opacity-75' : ''}
        ${isSelected ? 'bg-blue-50/50 ring-1 ring-blue-200' : ''}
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
            <h3 className="font-bold text-slate-900 capitalize text-lg truncate">
              {window.windowType.replace('_', ' ')}
            </h3>

            {/* Track Badge */}
            <span className="px-2 py-0.5 bg-slate-100 text-slate-600 rounded text-xs font-semibold border border-slate-200">
              {trackLabel}
            </span>

            {/* DOM Component Badge */}
            {componentName && (
              <span className="px-2 py-0.5 bg-indigo-50 text-indigo-700 rounded text-xs font-semibold border border-indigo-100">
                {componentName}
              </span>
            )}

            {/* Status Pills */}
            <div className="flex items-center gap-2">
              {isActive && (
                <span className="px-2 py-0.5 bg-green-100 text-green-700 rounded-full text-xs font-bold uppercase tracking-wide flex items-center gap-1.5 shadow-sm border border-green-200">
                  <span className="w-1.5 h-1.5 bg-green-600 rounded-full animate-pulse"></span>
                  Active
                </span>
              )}
              {isUpcoming && (
                <span className="px-2 py-0.5 bg-blue-50 text-blue-700 rounded-full text-xs font-bold uppercase tracking-wide border border-blue-200">
                  Upcoming
                </span>
              )}
              {hasEnded && (
                <span className="px-2 py-0.5 bg-slate-100 text-slate-500 rounded-full text-xs font-bold uppercase tracking-wide border border-slate-200">
                  Closed
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-y-1 sm:gap-x-6 text-sm text-slate-600">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Start</span>
              <span className="font-medium">{formatDateForDisplay(window.startDate)}</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">End</span>
              <span className="font-medium">{formatDateForDisplay(window.endDate)}</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 pl-4 border-l border-slate-100 ml-4">
          <button
            onClick={() => onEdit(window)}
            disabled={!canEdit}
            className="p-2 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg disabled:opacity-30 disabled:cursor-not-allowed transition-all"
            title={!canEdit ? 'Cannot edit ended window' : 'Edit window'}
          >
            <Edit2 className="w-4 h-4" />
          </button>
          <button
            onClick={() => onDelete(window)}
            className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-all"
            title="Delete window"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
