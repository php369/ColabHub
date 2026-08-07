import { motion, Variants } from 'framer-motion';
import { Skeleton } from '../../../components/ui/skeleton';

const containerVariants: Variants = {
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: { staggerChildren: 0.07, delayChildren: 0.03 } },
};

const itemVariants: Variants = {
  hidden: { opacity: 0, y: -12 },
  show: { opacity: 1, y: 0, transition: { duration: 0.35, ease: [0.25, 0.1, 0.25, 1.0] as const } },
};

/** Shaped like the wizard's own two-pane shell (illustrative panel + form column),
 * not a generic placeholder — modeled on legal/LegalPageSkeleton.tsx's stagger pattern. */
export function InstituteOnboardingSkeleton() {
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
            <Skeleton className="h-7 w-64 rounded-xl" />
            <Skeleton className="h-4 w-80 rounded-md" />
          </motion.div>
          {Array.from({ length: 3 }).map((_, i) => (
            <motion.div key={i} variants={itemVariants}>
              <Skeleton className="h-14 w-full rounded-xl" />
            </motion.div>
          ))}
          <motion.div variants={itemVariants} className="flex gap-3">
            <Skeleton className="h-14 flex-1 rounded-xl" />
            <Skeleton className="h-14 flex-1 rounded-xl" />
          </motion.div>
          <motion.div variants={itemVariants}>
            <Skeleton className="h-12 w-full rounded-xl" />
          </motion.div>
        </motion.div>
      </section>
    </div>
  );
}
