import { motion, Variants } from 'framer-motion';
import { Skeleton } from '../../components/ui/skeleton';

const containerVariants: Variants = {
  hidden: { opacity: 0 },
  show: {
    opacity: 1,
    transition: {
      staggerChildren: 0.07,
      delayChildren: 0.03,
    },
  },
};

const itemVariants: Variants = {
  hidden: { opacity: 0, y: -16 },
  show: {
    opacity: 1,
    y: 0,
    transition: {
      duration: 0.35,
      ease: [0.25, 0.1, 0.25, 1.0] as const,
    },
  },
};

export function LegalPageSkeleton() {
  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 relative overflow-hidden">
      {/* Decorative gradient blur background */}
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-full max-w-7xl h-96 bg-gradient-to-b from-indigo-500/5 via-amber-500/5 to-transparent blur-3xl pointer-events-none" />

      <motion.div
        variants={containerVariants}
        initial="hidden"
        animate="show"
        className="max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-14 relative z-10 space-y-8"
      >
        {/* Top Bar / Navigation Skeleton */}
        <motion.div variants={itemVariants} className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Skeleton className="h-9 w-32 rounded-full" />
            <Skeleton className="h-6 w-24 rounded-full hidden sm:block" />
          </div>
          <div className="flex items-center gap-2">
            <Skeleton className="h-9 w-24 rounded-xl" />
            <Skeleton className="h-9 w-24 rounded-xl" />
          </div>
        </motion.div>

        {/* Hero Banner Header Skeleton */}
        <motion.div
          variants={itemVariants}
          className="rounded-3xl bg-white/70 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800/80 p-6 sm:p-10 shadow-sm backdrop-blur-md space-y-4"
        >
          <div className="flex items-center gap-2">
            <Skeleton className="h-5 w-28 rounded-full" />
            <Skeleton className="h-5 w-36 rounded-full" />
          </div>
          <Skeleton className="h-10 sm:h-12 w-3/4 max-w-md rounded-2xl" />
          <div className="flex flex-wrap items-center gap-4 pt-1">
            <Skeleton className="h-4 w-44 rounded-md" />
            <Skeleton className="h-4 w-32 rounded-md" />
          </div>
        </motion.div>

        {/* Main Content Layout: Sidebar TOC + Sections */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Sticky Sidebar Navigation Skeleton (Desktop) */}
          <motion.div
            variants={itemVariants}
            className="lg:col-span-4 hidden lg:block sticky top-8 space-y-4 rounded-3xl bg-white/60 dark:bg-slate-900/60 border border-slate-200/60 dark:border-slate-800/60 p-6 shadow-sm backdrop-blur-md"
          >
            <div className="flex items-center gap-2 mb-2">
              <Skeleton className="h-4 w-4 rounded-full" />
              <Skeleton className="h-4 w-36 rounded-md" />
            </div>
            <div className="space-y-3 pt-2">
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="flex items-center gap-3">
                  <Skeleton className="h-3 w-3 rounded-full shrink-0" />
                  <Skeleton className="h-4 w-full rounded-md" style={{ width: `${85 - (i % 3) * 15}%` }} />
                </div>
              ))}
            </div>
          </motion.div>

          {/* Main Legal Sections Column */}
          <motion.div variants={itemVariants} className="lg:col-span-8 space-y-6">
            {Array.from({ length: 5 }).map((_, secIdx) => (
              <motion.div
                key={secIdx}
                variants={itemVariants}
                className="rounded-3xl bg-white/80 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800/80 p-6 sm:p-8 shadow-sm space-y-4"
              >
                {/* Section Title Skeleton */}
                <div className="flex items-center gap-3">
                  <Skeleton className="h-7 w-7 rounded-lg shrink-0" />
                  <Skeleton className="h-7 w-56 rounded-xl" />
                </div>

                {/* Paragraphs Skeleton */}
                <div className="space-y-2.5 pt-2">
                  <Skeleton className="h-4 w-full rounded-md" />
                  <Skeleton className="h-4 w-[94%] rounded-md" />
                  <Skeleton className="h-4 w-[88%] rounded-md" />
                </div>

                {secIdx % 2 === 1 && (
                  <div className="space-y-2 pt-2">
                    <Skeleton className="h-4 w-[96%] rounded-md" />
                    <Skeleton className="h-4 w-[75%] rounded-md" />
                  </div>
                )}
              </motion.div>
            ))}
          </motion.div>
        </div>
      </motion.div>
    </div>
  );
}
