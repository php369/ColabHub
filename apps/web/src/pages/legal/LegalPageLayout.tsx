import { ReactNode, useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Printer, Share2, Check, ShieldCheck, Clock, FileText, ChevronRight } from 'lucide-react';
import { motion, useScroll, useSpring, Variants } from 'framer-motion';
import { toast } from 'sonner';
import { useLenis } from '../../components/ui/ScrollProvider';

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

export function LegalPageLayout({
  title,
  lastUpdated,
  badge = 'Official Document',
  tocItems = [],
  children,
}: LegalPageLayoutProps) {
  const [copied, setCopied] = useState(false);
  const [activeSectionId, setActiveSectionId] = useState<string>('');
  const lenis = useLenis();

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

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    if (!el) return;

    const offset = 100;
    const bodyRect = document.body.getBoundingClientRect().top;
    const elementRect = el.getBoundingClientRect().top;
    const elementPosition = elementRect - bodyRect;
    const offsetPosition = elementPosition - offset;

    // Lenis owns scroll on this route (see ScrollProvider.tsx) — it drives
    // its own RAF loop and resets scrollTop to its internal target every
    // frame, so a native window.scrollTo gets silently fought/reverted
    // (this was the "click once, nothing happens; click again, it works"
    // bug). lenis.scrollTo() updates that internal target instead.
    if (lenis) {
      lenis.scrollTo(offsetPosition, { duration: 1 });
    } else {
      window.scrollTo({ top: offsetPosition, behavior: 'smooth' });
    }
    setActiveSectionId(id);
  };

  return (
    <div className="min-h-screen bg-background text-text relative selection:bg-chart-3/20 selection:text-chart-3">
      {/* Top Scroll Reading Progress Line */}
      <motion.div
        className="fixed top-0 left-0 right-0 h-1 bg-gradient-to-r from-chart-3 via-chart-5 to-chart-3 z-50 origin-left"
        style={{ scaleX }}
      />

      {/* Ambient Gradient Background Glow */}
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-full max-w-7xl h-96 bg-gradient-to-b from-chart-3/5 via-chart-5/5 to-transparent blur-3xl pointer-events-none" />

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
            className="group inline-flex items-center gap-2 px-4 py-2 rounded-full bg-surface/80 border border-border/80 text-xs font-semibold text-textSecondary hover:text-text transition-all shadow-sm hover:shadow"
          >
            <ArrowLeft className="w-4 h-4 transition-transform group-hover:-translate-x-0.5 text-chart-3" />
            Back to Home
          </Link>

          <div className="flex items-center gap-2 print:hidden">
            <button
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-surface/80 border border-border/80 text-xs font-medium text-textSecondary hover:text-text transition-colors shadow-sm"
              title="Print Document"
            >
              <Printer className="w-3.5 h-3.5 text-textSecondary" />
              <span className="hidden sm:inline">Print</span>
            </button>
            <button
              onClick={handleCopyLink}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-surface/80 border border-border/80 text-xs font-medium text-textSecondary hover:text-text transition-colors shadow-sm"
              title="Share Page"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-success" /> : <Share2 className="w-3.5 h-3.5 text-textSecondary" />}
              <span className="hidden sm:inline">{copied ? 'Copied!' : 'Share'}</span>
            </button>
          </div>
        </motion.div>

        {/* Hero Document Title Card */}
        <motion.div
          variants={topToBottomVariants}
          className="rounded-lg bg-surface/80 border border-border/80 p-6 sm:p-10 shadow-lg backdrop-blur-md relative overflow-hidden"
        >
          <div className="absolute top-0 right-0 w-64 h-64 bg-chart-3/5 rounded-full blur-3xl pointer-events-none" />

          <div className="flex flex-wrap items-center gap-2.5 mb-4">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-chart-3/10 text-chart-3 border border-chart-3/20">
              <ShieldCheck className="w-3.5 h-3.5" />
              {badge}
            </span>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-surfaceAlt text-textSecondary">
              <Clock className="w-3.5 h-3.5 text-textSecondary" />
              Updated {lastUpdated}
            </span>
          </div>

          <h1 className="text-3xl sm:text-4xl md:text-5xl font-extrabold tracking-tight bg-clip-text text-transparent bg-gradient-to-r from-text via-chart-5 to-text">
            {title}
          </h1>

          <p className="text-textSecondary text-sm sm:text-base font-medium mt-3 max-w-2xl">
            Please read these terms carefully. They define institutional compliance, user expectations, and privacy parameters for portal access.
          </p>
        </motion.div>

        {/* Main Grid: Sticky Sidebar TOC + Document Content */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Sticky Table of Contents Sidebar (Desktop) */}
          {tocItems.length > 0 && (
            <motion.div
              variants={topToBottomVariants}
              className="lg:col-span-4 hidden lg:block sticky top-8 space-y-4 rounded-lg bg-surface/70 border border-border/80 p-6 shadow-md backdrop-blur-md print:hidden"
            >
              <div className="flex items-center gap-2 pb-3 border-b border-border">
                <FileText className="w-4 h-4 text-chart-3" />
                <h3 className="text-xs font-bold uppercase tracking-wider text-textSecondary">
                  Contents
                </h3>
              </div>

              <nav className="space-y-0.5 max-h-[calc(100vh-14rem)] overflow-y-auto pr-1 text-xs">
                {tocItems.map((item) => {
                  const isActive = activeSectionId === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => scrollToSection(item.id)}
                      className={`w-full text-left pl-3 pr-2 py-2 border-l-2 transition-colors duration-150 flex items-center justify-between font-medium ${
                        isActive
                          ? 'border-chart-3 text-chart-3 font-semibold'
                          : 'border-transparent text-textSecondary hover:text-text'
                      }`}
                    >
                      <span className="truncate">{item.heading}</span>
                      {isActive && <ChevronRight className="w-3.5 h-3.5 text-chart-3 shrink-0" />}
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
      className="scroll-mt-24 rounded-lg bg-surface/80 border border-border/80 p-6 sm:p-8 shadow-sm hover:shadow-md transition-shadow backdrop-blur-md space-y-4"
    >
      <div className="flex items-center gap-3">
        {Icon ? (
          <div className="p-2 rounded-xl bg-chart-3/10 text-chart-3 border border-chart-3/20 shrink-0">
            <Icon className="w-5 h-5" />
          </div>
        ) : null}
        <h2 className="text-lg sm:text-xl font-bold tracking-tight text-text">
          {heading}
        </h2>
      </div>

      <div className="space-y-3.5 text-sm sm:text-[15px] leading-relaxed text-textSecondary">
        {children}
      </div>
    </motion.section>
  );
}
