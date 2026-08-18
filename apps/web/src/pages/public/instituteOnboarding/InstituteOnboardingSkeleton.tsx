import { motion, Variants } from 'framer-motion';
import { Loader2 } from 'lucide-react';
import { Skeleton } from '../../../components/ui/skeleton';
import { Wordmark } from '../../../components/common/Wordmark';

/** Hardcoded shimmer tints — never theme tokens, so this stays cream/light even before forceLight applies. */
const SHIMMER = 'bg-[#E7E0D4]/70';
const SHIMMER_SOFT = 'bg-[#E7E0D4]/45';

const containerVariants: Variants = {
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: { staggerChildren: 0.07, delayChildren: 0.03 } },
};

const itemVariants: Variants = {
  hidden: { opacity: 0, y: -12 },
  show: { opacity: 1, y: 0, transition: { duration: 0.35, ease: [0.25, 0.1, 0.25, 1.0] as const } },
};

export type InstituteOnboardingSkeletonVariant = 'resolving' | 'enroll' | 'wizard' | 'checkout';

interface InstituteOnboardingSkeletonProps {
  variant?: InstituteOnboardingSkeletonVariant;
  /** Shown under the wordmark on the enroll / turnstile waiting screen. */
  statusMessage?: string;
  statusHint?: string;
  statusSlot?: React.ReactNode;
}

/** Default for /institute-onboarding/:token — neutral cream loader (not wizard or checkout shaped). */
function ResolvingSkeleton() {
  return (
    <div className="flex min-h-screen flex-col bg-[#FAF7F2]">
      <div className="flex flex-1 flex-col items-center justify-center px-6 py-12">
        <Wordmark />
        <div className="mt-10 w-full max-w-[320px] space-y-3">
          <Skeleton className={`mx-auto h-3.5 w-40 rounded-md ${SHIMMER}`} />
          <Skeleton className={`h-3.5 w-full rounded-md ${SHIMMER_SOFT}`} />
          <Skeleton className={`mx-auto h-3.5 w-[88%] rounded-md ${SHIMMER_SOFT}`} />
        </div>
      </div>
    </div>
  );
}

/** /enroll preselected tier — matches the Turnstile waiting screen shell. */
function EnrollSkeleton({ statusMessage, statusHint, statusSlot }: InstituteOnboardingSkeletonProps) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#FAF7F2] px-4">
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: 'easeOut' }}
        className="flex flex-col items-center gap-5 text-center"
      >
        <Wordmark />
        <Loader2 className="h-6 w-6 animate-spin text-[#B85C38]" aria-hidden />
        <div>
          {statusMessage && (
            <p className="text-sm font-semibold text-[#2E2A26]">{statusMessage}</p>
          )}
          {statusHint && (
            <p className="mt-1 text-xs text-[#A8A094]">{statusHint}</p>
          )}
        </div>
        {statusSlot}
      </motion.div>
    </div>
  );
}

/** Wizard split-pane — only when the wizard itself is not yet mounted. */
function WizardSkeleton() {
  return (
    <div className="flex min-h-screen bg-[#FAF7F2]">
      <aside className="relative hidden w-[40%] min-w-[360px] max-w-[540px] shrink-0 flex-col justify-between bg-[#1C3641] px-10 py-9 lg:flex xl:px-12">
        <Skeleton className="h-10 w-40 rounded-xl bg-white/10" />
        <Skeleton className="mx-auto h-48 w-48 rounded-full bg-white/5" />
        <Skeleton className="h-5 w-56 rounded-md bg-white/10" />
      </aside>

      <section className="flex flex-1 items-center justify-center px-6 py-10">
        <motion.div variants={containerVariants} initial="hidden" animate="show" className="w-full max-w-[480px] space-y-5">
          <motion.div variants={itemVariants} className="space-y-2">
            <Skeleton className={`h-7 w-64 rounded-xl ${SHIMMER}`} />
            <Skeleton className={`h-4 w-80 rounded-md ${SHIMMER_SOFT}`} />
          </motion.div>
          {Array.from({ length: 3 }).map((_, i) => (
            <motion.div key={i} variants={itemVariants}>
              <Skeleton className={`h-14 w-full rounded-xl ${SHIMMER_SOFT}`} />
            </motion.div>
          ))}
          <motion.div variants={itemVariants} className="flex gap-3">
            <Skeleton className={`h-14 flex-1 rounded-xl ${SHIMMER_SOFT}`} />
            <Skeleton className={`h-14 flex-1 rounded-xl ${SHIMMER_SOFT}`} />
          </motion.div>
          <motion.div variants={itemVariants}>
            <Skeleton className={`h-12 w-full rounded-xl ${SHIMMER}`} />
          </motion.div>
        </motion.div>
      </section>
    </div>
  );
}

/** Checkout split — cream summary + lifted white payment pane. */
function CheckoutSkeleton() {
  return (
    <div className="flex min-h-screen flex-col bg-[#f7efe3] lg:flex-row">
      <div className="flex-1 px-6 py-10 sm:px-10 lg:px-14 lg:py-14">
        <div className="mx-auto w-full max-w-md space-y-6">
          <Skeleton className={`h-8 w-36 rounded-md ${SHIMMER}`} />
          <Skeleton className={`h-4 w-28 rounded-md ${SHIMMER_SOFT}`} />
          <Skeleton className={`h-10 w-56 rounded-md ${SHIMMER}`} />
          <Skeleton className={`h-12 w-40 rounded-md ${SHIMMER}`} />
          <div className="space-y-2.5 pt-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className={`h-4 w-full rounded-md ${SHIMMER_SOFT}`} />
            ))}
          </div>
          <div className="space-y-2 border-t border-[#E7E0D4] pt-6">
            <Skeleton className={`h-4 w-full rounded-md ${SHIMMER_SOFT}`} />
            <Skeleton className={`h-4 w-full rounded-md ${SHIMMER_SOFT}`} />
            <Skeleton className={`h-6 w-full rounded-md ${SHIMMER}`} />
          </div>
        </div>
      </div>
      <div className="relative z-10 flex-1 bg-white px-6 py-10 shadow-[0_-8px_24px_-12px_rgba(46,42,38,0.06)] sm:px-10 lg:px-14 lg:py-14 lg:shadow-[-12px_0_28px_-16px_rgba(46,42,38,0.08)]">
        <div className="mx-auto w-full max-w-md space-y-4">
          <Skeleton className={`h-5 w-32 rounded-md ${SHIMMER}`} />
          <Skeleton className={`h-14 w-full rounded-xl ${SHIMMER_SOFT}`} />
          <Skeleton className={`h-14 w-full rounded-xl ${SHIMMER_SOFT}`} />
          <Skeleton className={`h-12 w-full rounded-xl ${SHIMMER}`} />
        </div>
      </div>
    </div>
  );
}

export function InstituteOnboardingSkeleton({
  variant = 'resolving',
  statusMessage,
  statusHint,
  statusSlot,
}: InstituteOnboardingSkeletonProps) {
  switch (variant) {
    case 'enroll':
      return (
        <EnrollSkeleton
          statusMessage={statusMessage}
          statusHint={statusHint}
          statusSlot={statusSlot}
        />
      );
    case 'wizard':
      return <WizardSkeleton />;
    case 'checkout':
      return <CheckoutSkeleton />;
    default:
      return <ResolvingSkeleton />;
  }
}
