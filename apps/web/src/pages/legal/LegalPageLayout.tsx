import { ReactNode, useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Printer, Share2, Check, ShieldCheck, Clock, FileText, ChevronRight } from 'lucide-react';
import { motion, useScroll, useSpring, Variants } from 'framer-motion';
import { toast } from 'sonner';

export interface TocItem {
  id: string;
  heading: string;
}

interface LegalPageLayoutProps {
  title: string;
  lastUpdated: string;
  badge?: string;
  tocItems?: TocItem[];
  children: ReactNode;
}

const containerVariants: Variants = {
  hidden: { opacity: 0 },
  show: {
    opacity: 1,
    transition: {
      staggerChildren: 0.08,
      delayChildren: 0.05,
    },
  },
};

const topToBottomVariants: Variants = {
  hidden: { opacity: 0, y: -20 },
  show: {
    opacity: 1,
    y: 0,
    transition: {
      duration: 0.45,
      ease: [0.22, 1, 0.36, 1] as const,
    },
  },
};

// Same sliding "glass" active-indicator used by the app sidebar (Sidebar.tsx) —
// a single element that animates its position/size between TOC entries instead
// of each entry mounting/unmounting its own highlight.
const TocGlassSurface = ({ top, height }: { top: number; height: number }) => (
  <motion.div
    className="absolute left-0 right-0 z-0 rounded-xl border border-amber-200/60 dark:border-amber-900/50 shadow-sm pointer-events-none bg-amber-50/80 dark:bg-amber-950/40"
    style={{ backdropFilter: 'blur(8px)' }}
    initial={false}
    animate={{ top, height }}
    transition={{ type: 'spring', stiffness: 400, damping: 30 }}
  />
);

export function LegalPageLayout({
  title,
  lastUpdated,
  badge = 'Official Document',
  tocItems = [],
  children,
}: LegalPageLayoutProps) {
  const [copied, setCopied] = useState(false);
  const [activeSectionId, setActiveSectionId] = useState<string>('');
  const tocRefs = useRef<{ [key: string]: HTMLButtonElement | null }>({});
  const [tocGlass, setTocGlass] = useState({ top: 0, height: 0, opacity: 0 });

  // Scroll Progress Bar
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, {
    stiffness: 100,
    damping: 30,
    restDelta: 0.001,
  });

  const handleCopyLink = () => {
    navigator.clipboard.writeText(window.location.href);
    setCopied(true);
    toast.success('Link copied to clipboard!');
    setTimeout(() => setCopied(false), 2000);
  };

  const handlePrint = () => {
    window.print();
  };

  // Scrollspy to highlight active section in sticky TOC
  useEffect(() => {
    if (!tocItems || tocItems.length === 0) return;

    const handleScroll = () => {
      const scrollPosition = window.scrollY + 200;

      for (let i = tocItems.length - 1; i >= 0; i--) {
        const element = document.getElementById(tocItems[i].id);
        if (element && element.offsetTop <= scrollPosition) {
          setActiveSectionId(tocItems[i].id);
          break;
        }
      }
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    handleScroll(); // Initial check

    return () => window.removeEventListener('scroll', handleScroll);
  }, [tocItems]);

  // Slide the glass indicator to the active TOC entry, mirroring the sidebar's
  // active-nav-item indicator (Sidebar.tsx GlassSurface).
  useEffect(() => {
    const el = activeSectionId ? tocRefs.current[activeSectionId] : null;
    if (el) {
      setTocGlass({ top: el.offsetTop, height: el.offsetHeight, opacity: 1 });
    } else {
      setTocGlass((prev) => ({ ...prev, opacity: 0 }));
    }
  }, [activeSectionId, tocItems]);

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    if (el) {
      const offset = 100;
      const bodyRect = document.body.getBoundingClientRect().top;
      const elementRect = el.getBoundingClientRect().top;
      const elementPosition = elementRect - bodyRect;
      const offsetPosition = elementPosition - offset;

      window.scrollTo({
        top: offsetPosition,
        behavior: 'smooth',
      });
      setActiveSectionId(id);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 relative selection:bg-amber-500/20 selection:text-amber-700">
      {/* Top Scroll Reading Progress Line */}
      <motion.div
        className="fixed top-0 left-0 right-0 h-1 bg-gradient-to-r from-amber-500 via-[#154259] to-primary z-50 origin-left"
        style={{ scaleX }}
      />

      {/* Ambient Gradient Background Glow */}
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-full max-w-7xl h-96 bg-gradient-to-b from-indigo-500/5 via-amber-500/5 to-transparent blur-3xl pointer-events-none" />

      <motion.div
        variants={containerVariants}
        initial="hidden"
        animate="show"
        className="max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-14 relative z-10 space-y-8"
      >
        {/* Top Header Actions */}
        <motion.div variants={topToBottomVariants} className="flex items-center justify-between">
          <Link
            to="/"
            className="group inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/80 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800/80 text-xs font-semibold text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white transition-all shadow-sm hover:shadow"
          >
            <ArrowLeft className="w-4 h-4 transition-transform group-hover:-translate-x-0.5 text-amber-600 dark:text-amber-400" />
            Back to Home
          </Link>

          <div className="flex items-center gap-2 print:hidden">
            <button
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/80 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800/80 text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white transition-colors shadow-sm"
              title="Print Document"
            >
              <Printer className="w-3.5 h-3.5 text-slate-500" />
              <span className="hidden sm:inline">Print</span>
            </button>
            <button
              onClick={handleCopyLink}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/80 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800/80 text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white transition-colors shadow-sm"
              title="Share Page"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Share2 className="w-3.5 h-3.5 text-slate-500" />}
              <span className="hidden sm:inline">{copied ? 'Copied!' : 'Share'}</span>
            </button>
          </div>
        </motion.div>

        {/* Hero Document Title Card */}
        <motion.div
          variants={topToBottomVariants}
          className="rounded-3xl bg-white/80 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800/80 p-6 sm:p-10 shadow-lg backdrop-blur-md relative overflow-hidden"
        >
          <div className="absolute top-0 right-0 w-64 h-64 bg-amber-500/5 rounded-full blur-3xl pointer-events-none" />

          <div className="flex flex-wrap items-center gap-2.5 mb-4">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 border border-amber-200/60 dark:border-amber-900/40">
              <ShieldCheck className="w-3.5 h-3.5" />
              {badge}
            </span>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
              <Clock className="w-3.5 h-3.5 text-slate-400" />
              Updated {lastUpdated}
            </span>
          </div>

          <h1 className="text-3xl sm:text-4xl md:text-5xl font-extrabold tracking-tight bg-clip-text text-transparent bg-gradient-to-r from-slate-900 via-[#154259] to-slate-700 dark:from-white dark:via-slate-100 dark:to-slate-300">
            {title}
          </h1>

          <p className="text-slate-500 dark:text-slate-400 text-sm sm:text-base font-medium mt-3 max-w-2xl">
            Please read these terms carefully. They define institutional compliance, user expectations, and privacy parameters for portal access.
          </p>
        </motion.div>

        {/* Main Grid: Sticky Sidebar TOC + Document Content */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Sticky Table of Contents Sidebar (Desktop) */}
          {tocItems.length > 0 && (
            <motion.div
              variants={topToBottomVariants}
              className="lg:col-span-4 hidden lg:block sticky top-8 space-y-4 rounded-3xl bg-white/70 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800/80 p-6 shadow-md backdrop-blur-md print:hidden"
            >
              <div className="flex items-center gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
                <FileText className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Contents
                </h3>
              </div>

              <nav className="relative space-y-1.5 max-h-[calc(100vh-14rem)] overflow-y-auto pr-1 text-xs">
                {tocGlass.opacity > 0 && (
                  <TocGlassSurface top={tocGlass.top} height={tocGlass.height} />
                )}

                {tocItems.map((item) => {
                  const isActive = activeSectionId === item.id;
                  return (
                    <button
                      key={item.id}
                      ref={(el) => (tocRefs.current[item.id] = el)}
                      onClick={() => scrollToSection(item.id)}
                      className={`relative z-10 w-full text-left px-3 py-2 rounded-xl transition-colors duration-200 flex items-center justify-between font-medium ${
                        isActive
                          ? 'text-amber-800 dark:text-amber-300 font-semibold'
                          : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100/80 dark:hover:bg-slate-800/80 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      <span className="truncate">{item.heading}</span>
                      {isActive && <ChevronRight className="w-3.5 h-3.5 text-amber-600 shrink-0" />}
                    </button>
                  );
                })}
              </nav>
            </motion.div>
          )}

          {/* Document Content Sections */}
          <motion.div
            variants={topToBottomVariants}
            className={`${tocItems.length > 0 ? 'lg:col-span-8' : 'lg:col-span-12'} space-y-8`}
          >
            {children}
          </motion.div>
        </div>
      </motion.div>
    </div>
  );
}

export function LegalSection({
  id,
  heading,
  icon: Icon,
  children,
}: {
  id?: string;
  heading: string;
  icon?: any;
  children: ReactNode;
}) {
  return (
    <motion.section
      id={id}
      variants={topToBottomVariants}
      className="scroll-mt-24 rounded-3xl bg-white/80 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800/80 p-6 sm:p-8 shadow-sm hover:shadow-md transition-shadow backdrop-blur-md space-y-4"
    >
      <div className="flex items-center gap-3">
        {Icon ? (
          <div className="p-2 rounded-xl bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 border border-amber-100 dark:border-amber-900/40 shrink-0">
            <Icon className="w-5 h-5" />
          </div>
        ) : null}
        <h2 className="text-lg sm:text-xl font-bold tracking-tight text-slate-900 dark:text-white">
          {heading}
        </h2>
      </div>

      <div className="space-y-3.5 text-sm sm:text-[15px] leading-relaxed text-slate-600 dark:text-slate-300">
        {children}
      </div>
    </motion.section>
  );
}
