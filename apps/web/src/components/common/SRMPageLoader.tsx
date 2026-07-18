import { motion } from 'framer-motion';

/**
 * Premium Branded Full Page Loader
 * Used for initial authentication checks and app-wide splash states
 */
export function SRMPageLoader() {
  return (
    <div className="fixed inset-0 z-[9999] flex flex-col items-center justify-center bg-slate-50 dark:bg-slate-950">
      <div className="relative w-32 h-32 mb-8">
        {/* Decorative Outer Rings */}
        <motion.div
          className="absolute inset-0 rounded-full border-[3px] border-slate-300/40 dark:border-slate-700/40"
          initial={{ scale: 0.8, opacity: 0 }}
          animate={{ scale: 1.2, opacity: 1 }}
          transition={{ duration: 1, repeat: Infinity, repeatType: 'reverse' }}
        />
        
        {/* Main Spinning Border */}
        <div className="absolute inset-0 rounded-full border-[4px] border-slate-200/60 dark:border-slate-800/60" />
        <motion.div
          className="absolute inset-0 rounded-full border-[4px] border-t-slate-800 dark:border-t-slate-200 border-r-transparent border-b-transparent border-l-transparent"
          animate={{ rotate: 360 }}
          transition={{ duration: 1.2, repeat: Infinity, ease: "linear" }}
        />

        {/* Inner Ring (Reverse) */}
        <motion.div
          className="absolute inset-4 rounded-full border-[2px] border-b-slate-400 dark:border-b-slate-500 border-t-transparent border-r-transparent border-l-transparent"
          animate={{ rotate: -360 }}
          transition={{ duration: 0.8, repeat: Infinity, ease: "linear" }}
        />
        
        {/* Icon Center */}
        <div className="absolute inset-0 flex items-center justify-center">
          <motion.img 
            src="/branding/ColabHub-Favicon.svg" 
            alt="ColabHub" 
            className="w-16 h-16 object-contain opacity-80"
            initial={{ scale: 0.9, opacity: 0.5 }}
            animate={{ scale: 1, opacity: 0.9 }}
            transition={{ duration: 0.6, repeat: Infinity, repeatType: 'reverse', ease: 'easeInOut' }}
          />
        </div>
      </div>

      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.3 }}
        className="flex flex-col items-center gap-2"
      >
        <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100 tracking-tight">Initializing Portal</h2>
        <div className="flex items-center gap-1.5">
          <motion.span 
            className="w-1.5 h-1.5 bg-slate-600 dark:bg-slate-400 rounded-full"
            animate={{ scale: [1, 1.5, 1], opacity: [0.5, 1, 0.5] }}
            transition={{ duration: 1, repeat: Infinity, delay: 0 }}
          />
          <motion.span 
            className="w-1.5 h-1.5 bg-slate-600 dark:bg-slate-400 rounded-full"
            animate={{ scale: [1, 1.5, 1], opacity: [0.5, 1, 0.5] }}
            transition={{ duration: 1, repeat: Infinity, delay: 0.2 }}
          />
          <motion.span 
            className="w-1.5 h-1.5 bg-slate-600 dark:bg-slate-400 rounded-full"
            animate={{ scale: [1, 1.5, 1], opacity: [0.5, 1, 0.5] }}
            transition={{ duration: 1, repeat: Infinity, delay: 0.4 }}
          />
        </div>
        <p className="text-sm text-slate-500 dark:text-slate-400 font-medium mt-1">Securing connection...</p>
      </motion.div>
    </div>
  );
}
