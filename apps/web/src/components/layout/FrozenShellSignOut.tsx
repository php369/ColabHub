import { LogOut } from 'lucide-react';
import { useAuthStore } from '../../stores/authStore';
import { cn } from '../../lib/utils';

/** Minimal sign-out affordance for frozen / billing-lock shells where the normal sidebar is hidden. */
export function FrozenShellSignOut({ className }: { className?: string }) {
  const logout = useAuthStore((state) => state.logout);

  return (
    <button
      type="button"
      onClick={() => logout()}
      className={cn(
        'fixed right-5 top-5 z-[110] flex items-center gap-2 rounded-lg border border-border bg-surface px-3.5 py-2 text-sm font-medium text-textSecondary shadow-[0_8px_24px_-12px_rgba(0,0,0,0.28)] transition-[color,background-color,border-color,box-shadow] hover:border-destructive/35 hover:bg-destructive/5 hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 sm:right-6 sm:top-6',
        className,
      )}
    >
      <LogOut className="h-4 w-4 shrink-0" aria-hidden />
      Sign out
    </button>
  );
}
