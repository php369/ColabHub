import { motion } from 'framer-motion';

/**
 * Login desktop split-panel visual — the original photographic treatment,
 * restored 2026-08-11 (a same-day vector-illustration replacement was tried
 * and rejected). Same image the mobile backdrop uses; LoginPage.tsx owns
 * the preload hint for it since it's the one route-specific enough to
 * justify one (see that file's mount effect).
 */
export function AuthVisual() {
  return (
    <div className="relative w-full h-full bg-surface overflow-hidden flex flex-col items-center justify-center">
      {/* Hero Illustration */}
      <motion.div
        initial={{ opacity: 0, scale: 1.05 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 1.2, ease: "easeOut" }}
        className="absolute inset-0"
      >
        <img
          src="/branding/auth-visual.webp"
          alt=""
          fetchPriority="high"
          className="w-full h-full object-cover"
        />
        {/* Subtle Gradient Overlay */}
        <div className="absolute inset-0 bg-gradient-to-t from-black/20 to-transparent" />
      </motion.div>

      {/* Texture Overlay */}
      <div
        className="absolute inset-0 opacity-[0.03] pointer-events-none z-10"
        style={{
          backgroundImage: `url("data:image/svg+xml,%3Csvg viewBox='0 0 400 400' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noiseFilter'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noiseFilter)'/%3E%3C/svg%3E")`,
        }}
      />

      {/* Decorative Grid */}
      <div className="absolute inset-0 bg-[linear-gradient(rgba(255,255,255,0.05)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.05)_1px,transparent_1px)] bg-[size:64px_64px] [mask-image:radial-gradient(ellipse_60%_60%_at_50%_50%,black_40%,transparent_100%)] pointer-events-none z-20" />
    </div>
  );
}
