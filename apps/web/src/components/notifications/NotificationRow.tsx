import { ArrowUpRight } from 'lucide-react';
import { NotificationItem } from '../../hooks/api/useNotifications';
import {
  formatNotificationArrivedAt,
  formatNotificationBody,
} from '../../utils/notificationDisplay';
import { cn } from '../../utils/cn';

interface NotificationRowProps {
  item: NotificationItem;
  onOpen: (item: NotificationItem) => void;
  /** Larger padding and text on the full notifications page. */
  variant?: 'compact' | 'full';
}

export function NotificationRow({ item, onOpen, variant = 'compact' }: NotificationRowProps) {
  const isUnread = !item.readAt;
  const isFull = variant === 'full';

  return (
    <button
      type="button"
      onClick={() => onOpen(item)}
      className={cn(
        'group w-full rounded-lg border text-left transition-colors duration-150',
        isFull ? 'px-4 py-3.5 sm:px-5 sm:py-4' : 'px-3 py-2.5',
        isUnread
          ? 'border-primary/15 bg-primary/[0.05] hover:bg-primary/[0.09]'
          : 'border-border/50 bg-surface hover:bg-surfaceAlt/80'
      )}
    >
      <div className="flex items-start gap-2.5 sm:gap-3">
        <span
          className={cn(
            'mt-1.5 shrink-0 rounded-full',
            isFull ? 'h-2.5 w-2.5' : 'h-2 w-2',
            isUnread ? 'bg-primary shadow-[0_0_0_3px] shadow-primary/20' : 'bg-border'
          )}
          aria-hidden
        />
        <div className="min-w-0 flex-1">
          <p
            className={cn(
              'line-clamp-2 leading-snug text-text',
              isFull ? 'text-sm sm:text-base' : 'line-clamp-1 text-sm',
              isUnread ? 'font-semibold' : 'font-medium text-text/85'
            )}
          >
            {item.subject || item.templateKey}
          </p>
          <p
            className={cn(
              'mt-1 line-clamp-3 leading-relaxed text-textSecondary',
              isFull ? 'text-sm' : 'line-clamp-2 text-xs'
            )}
          >
            {formatNotificationBody(item.body)}
          </p>
          {item.createdAt && (
            <p className={cn('mt-1.5 font-medium text-muted-foreground', isFull ? 'text-xs' : 'text-[10px]')}>
              {formatNotificationArrivedAt(item.createdAt)}
            </p>
          )}
        </div>
        <ArrowUpRight
          className={cn(
            'shrink-0 text-muted-foreground/0 transition-all duration-150 group-hover:text-muted-foreground',
            isFull ? 'mt-1 h-4 w-4' : 'mt-0.5 h-3.5 w-3.5'
          )}
          aria-hidden
        />
      </div>
    </button>
  );
}
