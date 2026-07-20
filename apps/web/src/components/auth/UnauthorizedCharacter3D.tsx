import { useState, useRef } from 'react';
import { motion, useMotionValue, useSpring, useTransform } from 'framer-motion';
import { Sparkles, ShieldX, Key, Search, HelpCircle, Lock } from 'lucide-react';

interface UnauthorizedCharacter3DProps {
  onInteraction?: () => void;
}

const COMIC_QUOTES = [
  "Hmm... Let me check your credentials! 🔍",
  "Oops! Restricted Zone ahead 🛑",
  "Access Denied... but you're still awesome! ✨",
  "Want ColabHub for your campus? Email hello@colabhub.in! 💌",
  "Who goes there? Show me your badge! 🤖",
];

export function UnauthorizedCharacter3D({ onInteraction }: UnauthorizedCharacter3DProps) {
  const [quoteIndex, setQuoteIndex] = useState(0);
  const [isHovered, setIsHovered] = useState(false);
  const [isClicked, setIsClicked] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);

  // Mouse tilt effect values
  const x = useMotionValue(0);
  const y = useMotionValue(0);

  const mouseXSpring = useSpring(x, { stiffness: 150, damping: 15 });
  const mouseYSpring = useSpring(y, { stiffness: 150, damping: 15 });

  const rotateX = useTransform(mouseYSpring, [-0.5, 0.5], ["15deg", "-15deg"]);
  const rotateY = useTransform(mouseXSpring, [-0.5, 0.5], ["-15deg", "15deg"]);

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!cardRef.current) return;
    const rect = cardRef.current.getBoundingClientRect();
    const width = rect.width;
    const height = rect.height;

    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;

    const xPct = mouseX / width - 0.5;
    const yPct = mouseY / height - 0.5;

    x.set(xPct);
    y.set(yPct);
  };

  const handleMouseLeave = () => {
    x.set(0);
    y.set(0);
    setIsHovered(false);
  };

  const handleCharacterClick = () => {
    setIsClicked(true);
    setQuoteIndex((prev) => (prev + 1) % COMIC_QUOTES.length);
    if (onInteraction) onInteraction();
    setTimeout(() => setIsClicked(false), 400);
  };

  return (
    <div
      ref={cardRef}
      onMouseMove={handleMouseMove}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={handleMouseLeave}
      className="relative w-full max-w-[340px] sm:max-w-[380px] h-[320px] sm:h-[360px] mx-auto flex flex-col items-center justify-center cursor-pointer select-none perspective-1000"
    >
      <motion.div
        style={{
          rotateX,
          rotateY,
          transformStyle: "preserve-3d",
        }}
        animate={{
          y: isHovered ? [0, -8, 0] : [0, -5, 0],
        }}
        transition={{
          y: {
            duration: 3,
            repeat: Infinity,
            ease: "easeInOut",
          },
        }}
        onClick={handleCharacterClick}
        className="relative w-full h-full flex items-center justify-center"
      >
        {/* Background Ambient Glow Halo */}
        <div className="absolute w-64 h-64 bg-gradient-to-tr from-amber-400/20 via-rose-500/20 to-indigo-500/20 rounded-full blur-3xl opacity-70 animate-pulse pointer-events-none" />

        {/* 3D Floating Shadow Base */}
        <motion.div
          animate={{
            scale: isHovered ? [0.85, 0.95, 0.85] : [0.9, 1, 0.9],
            opacity: [0.3, 0.5, 0.3],
          }}
          transition={{ duration: 3, repeat: Infinity, ease: "easeInOut" }}
          className="absolute bottom-6 w-48 h-10 bg-slate-900/20 dark:bg-black/40 rounded-full blur-md"
          style={{ transform: "translateZ(-30px)" }}
        />

        {/* Comic Speech Bubble */}
        <motion.div
          initial={{ opacity: 0, y: 10, scale: 0.8 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          key={quoteIndex}
          transition={{ type: "spring", stiffness: 300, damping: 20 }}
          className="absolute -top-2 z-40 px-4 py-2 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs sm:text-sm font-semibold rounded-2xl shadow-xl border border-slate-200 dark:border-slate-700 flex items-center gap-2 max-w-[280px] text-center"
          style={{ transform: "translateZ(50px)" }}
        >
          <Sparkles className="w-4 h-4 text-amber-500 flex-shrink-0 animate-spin" style={{ animationDuration: '4s' }} />
          <span>{COMIC_QUOTES[quoteIndex]}</span>
          <div className="absolute -bottom-2 left-1/2 -translate-x-1/2 w-4 h-4 bg-white dark:bg-slate-800 rotate-45 border-r border-b border-slate-200 dark:border-slate-700" />
        </motion.div>

        {/* Floating Ambient Accessories (Key, Magnifying Glass, Question Marks) */}
        <motion.div
          animate={{
            y: [0, -12, 0],
            rotate: [0, -15, 0],
          }}
          transition={{ duration: 3.5, repeat: Infinity, ease: "easeInOut", delay: 0.2 }}
          className="absolute -left-2 top-20 z-30 p-2.5 bg-gradient-to-br from-amber-400 to-amber-500 text-white rounded-2xl shadow-lg shadow-amber-500/30 border border-amber-300/40"
          style={{ transform: "translateZ(35px)" }}
        >
          <Key className="w-5 h-5" />
        </motion.div>

        <motion.div
          animate={{
            y: [0, 10, 0],
            rotate: [0, 12, 0],
          }}
          transition={{ duration: 4, repeat: Infinity, ease: "easeInOut", delay: 0.5 }}
          className="absolute -right-2 top-16 z-30 p-2.5 bg-gradient-to-br from-indigo-500 to-purple-600 text-white rounded-2xl shadow-lg shadow-indigo-500/30 border border-indigo-300/40"
          style={{ transform: "translateZ(40px)" }}
        >
          <Search className="w-5 h-5" />
        </motion.div>

        <motion.div
          animate={{
            scale: [1, 1.2, 1],
            opacity: [0.6, 1, 0.6],
          }}
          transition={{ duration: 2.5, repeat: Infinity, ease: "easeInOut" }}
          className="absolute right-4 bottom-14 z-30 p-2 bg-gradient-to-br from-rose-500 to-pink-600 text-white rounded-full shadow-md"
          style={{ transform: "translateZ(30px)" }}
        >
          <HelpCircle className="w-4 h-4" />
        </motion.div>

        {/* MAIN 3D CHARACTER BODY */}
        <motion.div
          animate={{
            scale: isClicked ? 0.92 : isHovered ? 1.05 : 1,
            rotateZ: isClicked ? [-4, 4, 0] : 0,
          }}
          transition={{ type: "spring", stiffness: 400, damping: 18 }}
          className="relative z-20 w-44 h-44 sm:w-48 sm:h-48 flex items-center justify-center"
          style={{ transform: "translateZ(20px)" }}
        >
          {/* Outer Pedestal/Orb Ring */}
          <div className="absolute inset-0 rounded-full bg-gradient-to-b from-slate-100/80 via-white/50 to-slate-200/90 dark:from-slate-800/80 dark:to-slate-900/90 p-1 shadow-2xl backdrop-blur-sm border border-white/60 dark:border-slate-700/60" />

          {/* Inner Character Sphere Body */}
          <div className="relative w-full h-full rounded-full bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 overflow-hidden flex flex-col items-center justify-center p-4 shadow-inner">

            {/* Glowing Antenna */}
            <motion.div
              animate={{
                scale: [1, 1.25, 1],
              }}
              transition={{ duration: 1.5, repeat: Infinity }}
              className="absolute top-3 w-3 h-3 bg-amber-400 rounded-full shadow-[0_0_12px_#fbbf24] z-20"
            >
              <div className="w-full h-full rounded-full bg-amber-300 animate-ping opacity-75" />
            </motion.div>
            <div className="absolute top-5 w-1 h-3 bg-slate-600 z-10" />

            {/* Visor / Face Display Screen */}
            <div className="relative w-36 h-20 sm:w-40 sm:h-22 bg-slate-950 rounded-2xl border-2 border-indigo-500/40 p-2 flex flex-col items-center justify-center shadow-[inset_0_0_15px_rgba(99,102,241,0.3)]">
              {/* Visor Glare Effect */}
              <div className="absolute top-1 left-2 w-12 h-2 bg-white/20 rounded-full transform -rotate-12 pointer-events-none" />

              {/* Eyes */}
              <div className="flex items-center justify-center gap-6 mb-1">
                {/* Left Eye */}
                <motion.div
                  animate={{
                    scaleY: isHovered ? [1, 0.1, 1] : [1, 1, 0.1, 1],
                  }}
                  transition={{ duration: 3, repeat: Infinity, times: [0, 0.9, 0.95, 1] }}
                  className="w-5 h-6 bg-gradient-to-b from-cyan-300 to-cyan-500 rounded-full shadow-[0_0_10px_#22d3ee] flex items-center justify-center"
                >
                  <div className="w-2 h-2 bg-white rounded-full -mt-1 -ml-1" />
                </motion.div>

                {/* Right Eye */}
                <motion.div
                  animate={{
                    scaleY: isHovered ? [1, 0.1, 1] : [1, 1, 0.1, 1],
                  }}
                  transition={{ duration: 3, repeat: Infinity, times: [0, 0.9, 0.95, 1] }}
                  className="w-5 h-6 bg-gradient-to-b from-cyan-300 to-cyan-500 rounded-full shadow-[0_0_10px_#22d3ee] flex items-center justify-center"
                >
                  <div className="w-2 h-2 bg-white rounded-full -mt-1 -ml-1" />
                </motion.div>
              </div>

              {/* Expressive Mouth */}
              <motion.div
                animate={{
                  width: isHovered ? "24px" : "18px",
                  borderRadius: isHovered ? "9999px" : "4px",
                }}
                className="h-2 bg-amber-400/90 rounded-full shadow-[0_0_6px_#fbbf24] mt-1"
              />
            </div>

            {/* Glowing Chest Badge / Shield */}
            <motion.div
              animate={{
                scale: [1, 1.08, 1],
              }}
              transition={{ duration: 2, repeat: Infinity }}
              className="mt-3 px-3 py-1 bg-gradient-to-r from-rose-500 to-amber-500 rounded-full text-[10px] font-bold text-white tracking-widest uppercase flex items-center gap-1.5 shadow-[0_0_12px_rgba(244,63,94,0.5)] border border-white/30"
            >
              <ShieldX className="w-3 h-3" />
              <span>GUEST</span>
            </motion.div>
          </div>
        </motion.div>

        {/* Floating Action Hint */}
        <div className="absolute -bottom-1 z-30 text-[11px] font-medium text-slate-400 dark:text-slate-500 flex items-center gap-1.5 bg-slate-100 dark:bg-slate-800/80 px-3 py-1 rounded-full border border-slate-200 dark:border-slate-700">
          <Lock className="w-3 h-3 text-amber-500" />
          <span>Click character to interact!</span>
        </div>
      </motion.div>
    </div>
  );
}
