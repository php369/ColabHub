import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRight, ArrowLeft, BookOpen, Users, GraduationCap, CalendarCheck2, ClipboardEdit, Warehouse,
  Check, ChevronDown, Mail, MessageCircle, Menu, X, Sun, Moon, Plus, RotateCw, Lock,
  LayoutDashboard, FileText, Inbox, UsersRound,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useTheme } from '../../hooks/ui/useTheme';
import { ROUTES } from '../../utils/constants';
import { Reveal } from '../../components/ui/Reveal';
import { Popover, PopoverTrigger, PopoverContent } from '../../components/ui/popover';
import { getAcademicYear } from '../../utils/academicYear';
import { Footer } from '../../components/layout/Footer';
import { scrollToId } from '../../utils/smoothScroll';
import { SUPPORT_EMAIL } from '../../utils/contact';
import { PRICING_TIERS, PRICING_ROLE_FEATURES, type PricingTier } from '../../utils/pricing';
import { cn } from '../../utils/cn';

const NAV_LINKS = [
  { id: 'features', label: 'Features' },
  { id: 'how-it-works', label: 'How it works' },
  { id: 'pricing', label: 'Pricing' },
  { id: 'faq', label: 'FAQs' },
] as const;

/** Shared horizontal rail — nav, hero frame, and every section align to it. */
const RAIL = 'mx-auto w-full max-w-[1400px] px-5 sm:px-8 lg:px-12';

const FAQS: { question: string; answer: string }[] = [
  {
    question: 'Who is ColabHub built for?',
    answer: 'Universities running structured academic project programs — final-year capstones, research projects, internships — where students, faculty, coordinators, and administrators all need one shared workflow instead of email threads and spreadsheets.',
  },
  {
    question: 'How is pricing calculated?',
    answer: 'By seats — every active student, faculty, coordinator, and view-only account combined. Standard covers up to 3,000 seats at a fixed monthly price. Institution tier is custom-priced for anything larger.',
  },
  {
    question: 'How long does setup take?',
    answer: 'Our team provisions your institution and verifies your domain before go-live, so accounts are only ever created for people who actually belong to yours. Most institutions are up and running within a few working days of getting in touch.',
  },
  {
    question: 'Can we configure our own project types and departments?',
    answer: 'Yes. Term tracks, project types, and assessment structures are configured per institution, not hardcoded — your program\'s own terminology and workflow, not a generic template.',
  },
  {
    question: 'What happens if we outgrow our seat limit?',
    answer: 'You\'ll see a clear warning as you approach the cap, well before it blocks anything. Crossing it just means moving to Institution tier — no data migration, no downtime.',
  },
  {
    question: 'How is our data handled?',
    answer: 'Google sign-in for identity, encrypted storage, and a full audit trail on every record change. The details are in our Privacy Policy and Terms of Service, linked in the footer below.',
  },
];

const HOW_IT_WORKS = [
  {
    step: '01',
    title: 'Enrol your institution',
    desc: 'Pick a plan and share your institution\'s details — name, domains, and the programs you run.',
  },
  {
    step: '02',
    title: 'Verify your domain',
    desc: 'A DNS record proves the domain is yours, so accounts can only ever belong to your people.',
  },
  {
    step: '03',
    title: 'Invite everyone',
    desc: 'Upload your roster once. Students and faculty sign in with their institution Google account — no passwords.',
  },
];

/* ------------------------------------------------------------------ */
/* Local building blocks                                              */
/* ------------------------------------------------------------------ */

function SectionHeader({ eyebrow, title, sub }: { eyebrow: string; title: string; sub?: string }) {
  return (
    <div className="mx-auto mb-12 max-w-2xl text-center sm:mb-16">
      <p className="mb-3 text-xs font-semibold uppercase tracking-[0.18em] text-primary">{eyebrow}</p>
      <h2 className="text-3xl font-bold tracking-tight text-text sm:text-4xl">{title}</h2>
      {sub && <p className="mt-4 text-base leading-relaxed text-textSecondary sm:text-lg">{sub}</p>}
    </div>
  );
}

/**
 * Card with a cursor-following spotlight (radial primary tint tracking the
 * pointer). Style mutations go straight to the element — no React state, no
 * springs — and the overlay only shows on hover-capable devices.
 */
function SpotlightCard({ children, className }: { children: React.ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);

  const onMove = (e: React.MouseEvent) => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    el.style.setProperty('--spot-x', `${e.clientX - r.left}px`);
    el.style.setProperty('--spot-y', `${e.clientY - r.top}px`);
  };

  return (
    <div
      ref={ref}
      onMouseMove={onMove}
      className={cn(
        'group relative overflow-hidden rounded-lg border border-border bg-surface transition-[border-color,transform,box-shadow] duration-200 hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-[0_12px_32px_-20px_rgba(0,0,0,0.25)]',
        className
      )}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300 group-hover:opacity-100"
        style={{
          background:
            'radial-gradient(280px circle at var(--spot-x, 50%) var(--spot-y, 50%), color-mix(in oklch, var(--primary) 7%, transparent), transparent 70%)',
        }}
      />
      {children}
    </div>
  );
}

/** Tiny decorative pipeline for the "Academic Projects" bento card. */
function PipelineMotif() {
  const stages = [
    { label: 'Proposal', done: true },
    { label: 'Team', done: true },
    { label: 'Review 1', done: true },
    { label: 'Review 2', active: true },
    { label: 'Graded' },
  ];
  return (
    <div aria-hidden="true" className="mt-5 flex select-none flex-wrap items-center gap-y-2">
      {stages.map((s, i) => (
        <div key={s.label} className="flex items-center">
          <span
            className={cn(
              'inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[10px] font-medium',
              s.done && 'border-transparent bg-primary/10 text-primary',
              s.active && 'border-primary/40 bg-surface text-primary',
              !s.done && !s.active && 'border-border bg-surface text-textSecondary'
            )}
          >
            {s.done && <Check className="h-2.5 w-2.5" />}
            {s.label}
          </span>
          {i < stages.length - 1 && <span className="mx-1 h-px w-3 bg-border sm:w-4" />}
        </div>
      ))}
    </div>
  );
}

/** Tiny decorative meeting rows for the "Meetings & Reviews" bento card. */
function MeetingsMotif() {
  const rows = [
    { name: 'Team 14 — Progress Review 2', time: 'Today · 10:30' },
    { name: 'MoM approved — Team 08', time: 'Signed', ok: true },
  ];
  return (
    <div aria-hidden="true" className="mt-5 select-none space-y-1.5">
      {rows.map((r) => (
        <div key={r.name} className="flex items-center justify-between gap-2 rounded-md border border-border px-3 py-2">
          <span className="flex min-w-0 items-center gap-2 text-[11px] text-text">
            <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', r.ok ? 'bg-success' : 'bg-primary')} />
            <span className="truncate">{r.name}</span>
          </span>
          <span className={cn('shrink-0 text-[10px]', r.ok ? 'font-medium text-success' : 'text-textSecondary')}>{r.time}</span>
        </div>
      ))}
    </div>
  );
}

/**
 * Pure-DOM product mock — a macOS Chrome window running the faculty
 * dashboard. Real markup on real tokens (no screenshot, no raster): crisp
 * at every DPI, weighs nothing, theme-aware, and always matches the live
 * product's design language. Content mirrors the real FacultyDashboard
 * (stat tiles: Pending Applications / MoM Awaiting Review / Upcoming
 * Meetings / Panel Duties; "Awaiting MoM Review" + "Upcoming Meetings"
 * cards; window-notice banner).
 */
function ProductFrame() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none w-full select-none overflow-hidden rounded-xl border border-border bg-surface text-left shadow-[0_40px_80px_-40px_rgba(0,0,0,0.35)]"
    >
      {/* macOS Chrome: tab strip */}
      <div className="flex items-end gap-2 bg-muted px-4 pt-2.5">
        <div className="mb-2.5 flex items-center gap-2">
          <span className="h-3 w-3 rounded-full bg-[#ff5f57]" />
          <span className="h-3 w-3 rounded-full bg-[#febc2e]" />
          <span className="h-3 w-3 rounded-full bg-[#28c840]" />
        </div>
        <div className="ml-3 flex items-center gap-2 rounded-t-lg bg-surface px-4 py-2 text-[11px] font-medium text-text">
          <img src="/branding/ColabHub-Favicon.svg" alt="" className="h-3.5 w-3.5 object-contain" />
          ColabHub — Faculty Dashboard
          <X className="ml-2 h-3 w-3 text-textSecondary" />
        </div>
        <Plus className="mb-2.5 ml-1 h-3.5 w-3.5 text-textSecondary" />
      </div>

      {/* macOS Chrome: toolbar */}
      <div className="flex items-center gap-3 border-b border-border bg-surface px-4 py-2">
        <div className="flex items-center gap-2.5 text-textSecondary">
          <ArrowLeft className="h-3.5 w-3.5" />
          <ArrowRight className="h-3.5 w-3.5 opacity-40" />
          <RotateCw className="h-3 w-3" />
        </div>
        <div className="flex h-7 flex-1 items-center gap-1.5 rounded-full bg-muted px-3.5 text-[11px] text-textSecondary">
          <Lock className="h-3 w-3" />
          projects.university.edu/dashboard
        </div>
        <span className="flex h-5.5 w-5.5 h-6 w-6 items-center justify-center rounded-full bg-primary/15 text-[9px] font-bold text-primary">AM</span>
      </div>

      {/* App */}
      <div className="flex">
        {/* Sidebar */}
        <div className="hidden w-52 shrink-0 flex-col border-r border-border p-3 sm:flex">
          <div className="mb-3 flex items-center gap-1.5 px-2">
            <img src="/branding/ColabHub-Logo.svg" alt="" className="h-4 w-4 object-contain" />
            <span className="font-brand text-sm font-bold tracking-tight text-text">ColabHub</span>
          </div>
          <div className="flex flex-col gap-0.5">
            {[
              { icon: LayoutDashboard, label: 'Dashboard', active: true },
              { icon: BookOpen, label: 'My Projects' },
              { icon: Inbox, label: 'Applications' },
              { icon: CalendarCheck2, label: 'Meetings' },
              { icon: ClipboardEdit, label: 'Assessment' },
              { icon: UsersRound, label: 'Panel Duties' },
            ].map((item) => (
              <span
                key={item.label}
                className={cn(
                  'flex items-center gap-2 rounded-md px-2.5 py-1.5 text-[11px] font-medium',
                  item.active ? 'bg-primary/10 text-primary' : 'text-textSecondary'
                )}
              >
                <item.icon className="h-3.5 w-3.5" />
                {item.label}
              </span>
            ))}
          </div>
          <div className="mt-auto flex items-center gap-2 rounded-md border border-border px-2.5 py-2">
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-primary/15 text-[8px] font-bold text-primary">AM</span>
            <span className="min-w-0">
              <span className="block truncate text-[10px] font-semibold text-text">Dr. Ananya Mehta</span>
              <span className="block text-[9px] text-textSecondary">Faculty</span>
            </span>
          </div>
        </div>

        {/* Main pane */}
        <div className="min-w-0 flex-1 space-y-4 p-4 sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-text sm:text-base">Good morning, Dr. Mehta</p>
              <p className="mt-0.5 hidden text-[11px] text-textSecondary sm:block">Here's what needs your attention today.</p>
            </div>
            <span className="shrink-0 rounded-full border border-border px-2.5 py-1 text-[10px] font-medium text-textSecondary">
              Odd Semester · Week 9
            </span>
          </div>

          <div className="flex items-center gap-2 rounded-md border border-primary/25 bg-primary/5 px-3 py-2 text-[11px] text-text">
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
            Application window closes in 5 days — 12 applications awaiting review.
          </div>

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[
              { label: 'Pending Applications', value: '12' },
              { label: 'MoM Awaiting Review', value: '4' },
              { label: 'Upcoming Meetings', value: '6' },
              { label: 'Panel Duties', value: '3' },
            ].map((s) => (
              <div key={s.label} className="rounded-md border border-border p-3">
                <p className="font-heading text-xl font-bold text-text">{s.value}</p>
                <p className="mt-0.5 truncate text-[10px] font-medium uppercase tracking-wide text-textSecondary">{s.label}</p>
              </div>
            ))}
          </div>

          <div className="grid gap-3 lg:grid-cols-2">
            <div className="rounded-md border border-border">
              <p className="border-b border-border px-3 py-2 text-[11px] font-semibold text-text">Upcoming Meetings</p>
              {[
                { team: 'Team 14 — Progress Review 2', time: 'Today · 10:30 AM' },
                { team: 'Neural Search Group — Weekly sync', time: 'Today · 2:00 PM' },
                { team: 'Team 03 — Proposal Defence', time: 'Tue · 11:00 AM' },
              ].map((m) => (
                <div key={m.team} className="flex items-center justify-between gap-2 border-b border-border px-3 py-2 last:border-b-0">
                  <span className="flex min-w-0 items-center gap-2 text-[11px] text-text">
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
                    <span className="truncate">{m.team}</span>
                  </span>
                  <span className="shrink-0 text-[10px] text-textSecondary">{m.time}</span>
                </div>
              ))}
            </div>
            <div className="rounded-md border border-border">
              <p className="border-b border-border px-3 py-2 text-[11px] font-semibold text-text">Awaiting MoM Review</p>
              {[
                { team: 'Team 08 — Review 1 minutes', when: '2d ago' },
                { team: 'Team 21 — Weekly sync minutes', when: '4h ago' },
              ].map((m) => (
                <div key={m.team} className="flex items-center justify-between gap-2 border-b border-border px-3 py-2 last:border-b-0">
                  <span className="flex min-w-0 items-center gap-2 text-[11px] text-text">
                    <FileText className="h-3 w-3 shrink-0 text-textSecondary" />
                    <span className="truncate">{m.team}</span>
                  </span>
                  <span className="shrink-0 rounded-full bg-primary/10 px-2 py-0.5 text-[9px] font-semibold text-primary">Review</span>
                </div>
              ))}
              <div className="px-3 py-2">
                <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                  <div className="h-full w-2/3 rounded-full bg-primary" />
                </div>
                <p className="mt-1.5 text-[10px] text-textSecondary">Review 2 grading — 16 of 24 submissions</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function TierCta({ tier }: { tier: PricingTier }) {
  const [open, setOpen] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (!next) return;
    navigator.clipboard.writeText(SUPPORT_EMAIL).then(
      () => setCopyFailed(false),
      () => setCopyFailed(true)
    );
  };

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={cn(
            'inline-flex w-full items-center justify-center gap-2 rounded-full px-6 py-3 text-sm font-semibold transition-[transform,background-color,border-color,box-shadow] duration-200 hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-offset-2',
            tier.popular
              ? 'bg-primary text-primary-foreground shadow-sm hover:bg-primary/90 hover:shadow-md'
              : 'border border-border bg-surface text-text hover:border-text/25'
          )}
        >
          <MessageCircle className="h-4 w-4" />
          Talk to us
        </button>
      </PopoverTrigger>
      <PopoverContent align="center" sideOffset={10} className="w-64 rounded-lg border-border bg-surface p-4 text-center shadow-lg">
        <p className="text-xs leading-relaxed text-textSecondary">
          Self-serve sign-up is on its way. Reach out and we'll get {tier.name === 'Standard' ? 'your institution' : 'your rollout'} set up.
        </p>
        <div className="mt-3 flex items-center justify-center gap-1.5 text-xs font-semibold text-text">
          {copyFailed ? <Mail className="h-3.5 w-3.5 shrink-0 text-primary" /> : <Check className="h-3.5 w-3.5 shrink-0 text-success" />}
          <span>{copyFailed ? 'Reach us at' : 'Copied to clipboard'}</span>
        </div>
        <p className="mt-1 break-all font-mono text-[11px] text-textSecondary">{SUPPORT_EMAIL}</p>
      </PopoverContent>
    </Popover>
  );
}

function FaqItem({
  id, question, answer, isOpen, onToggle,
}: { id: string; question: string; answer: string; isOpen: boolean; onToggle: () => void }) {
  return (
    <div className="border-b border-border">
      <h3>
        <button
          id={`faq-trigger-${id}`}
          type="button"
          aria-expanded={isOpen}
          aria-controls={`faq-panel-${id}`}
          onClick={onToggle}
          className="flex w-full items-center justify-between gap-4 rounded-sm py-5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
        >
          <span className="text-[15px] font-semibold text-text sm:text-base">{question}</span>
          <ChevronDown
            className={cn(
              'h-4 w-4 shrink-0 text-textSecondary transition-transform duration-200 motion-reduce:transition-none',
              isOpen && 'rotate-180'
            )}
          />
        </button>
      </h3>
      <div
        id={`faq-panel-${id}`}
        role="region"
        aria-labelledby={`faq-trigger-${id}`}
        className="grid transition-[grid-template-rows] duration-300 ease-out-quint motion-reduce:transition-none"
        style={{ gridTemplateRows: isOpen ? '1fr' : '0fr' }}
      >
        <div className="overflow-hidden">
          <p className="pb-5 pr-8 text-sm leading-relaxed text-textSecondary">{answer}</p>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Page                                                               */
/* ------------------------------------------------------------------ */

export function LandingPage() {
  const { isAuthenticated, isLoading } = useAuth();
  const { isDark, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const [openFaqId, setOpenFaqId] = useState<string | null>('faq-0');

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMenuOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [menuOpen]);

  const go = (e: React.MouseEvent<HTMLAnchorElement>, path: string) => {
    // Instant client-side navigation — no artificial fade delays.
    e.preventDefault();
    setMenuOpen(false);
    navigate(path);
  };

  const anchor = (id: string) => {
    setMenuOpen(false);
    scrollToId(id);
  };

  // The nav entry always reads "Login" (fixed label, per product decision);
  // an already-authenticated visitor lands on the dashboard. Hero CTAs stay
  // auth-aware ("Go to Dashboard") — that's deliberate, not a mismatch.
  const loginPath = isAuthenticated ? ROUTES.DASHBOARD : ROUTES.LOGIN;

  const themeToggle = (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
      className="flex h-9 w-9 items-center justify-center rounded-full text-textSecondary transition-colors hover:bg-muted hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
    >
      {isDark ? <Sun className="h-[18px] w-[18px]" /> : <Moon className="h-[18px] w-[18px]" />}
    </button>
  );

  return (
    <div className="relative min-h-screen bg-background font-sans text-text">

      {/* Hero backdrop — pure CSS (radial brand tint + grid fade), painted
          through tokens so both themes get it for free. No rasters: the old
          full-viewport images were the landing page's main scroll-jank
          source and must not return. */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-[780px] overflow-hidden">
        <div
          className="absolute inset-0"
          style={{ background: 'radial-gradient(ellipse 60% 55% at 50% 0%, color-mix(in oklch, var(--primary) 7%, transparent), transparent 70%)' }}
        />
        <div
          className="absolute inset-0 [mask-image:radial-gradient(ellipse_75%_65%_at_50%_0%,black,transparent_78%)]"
          style={{
            backgroundImage:
              'linear-gradient(to right, color-mix(in oklch, var(--border) 60%, transparent) 1px, transparent 1px), linear-gradient(to bottom, color-mix(in oklch, var(--border) 60%, transparent) 1px, transparent 1px)',
            backgroundSize: '56px 56px',
          }}
        />
      </div>

      {/* ---------- Nav (in-flow — scrolls away with the page) ---------- */}
      <header className="relative z-40">
        <nav className={cn(RAIL, 'flex h-20 items-center justify-between')}>
          <a href="/" onClick={(e) => go(e, '/')} className="flex items-center gap-2 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50">
            <img src="/branding/ColabHub-Logo.svg" alt="" className="h-6 w-6 object-contain" />
            <span className="font-brand text-2xl font-bold leading-none tracking-tight text-text">ColabHub</span>
          </a>

          <div className="hidden items-center gap-8 md:flex">
            {NAV_LINKS.map((link) => (
              <a
                key={link.id}
                href={`#${link.id}`}
                onClick={(e) => { e.preventDefault(); anchor(link.id); }}
                className="rounded-sm text-[15px] font-medium text-textSecondary transition-colors hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
              >
                {link.label}
              </a>
            ))}
            {themeToggle}
            <a
              href={loginPath}
              onClick={(e) => go(e, loginPath)}
              className="rounded-sm text-[15px] font-semibold text-text transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
            >
              Login
            </a>
          </div>

          <div className="flex items-center gap-1 md:hidden">
            {themeToggle}
            <button
              type="button"
              aria-expanded={menuOpen}
              aria-controls="landing-mobile-menu"
              aria-label={menuOpen ? 'Close menu' : 'Open menu'}
              onClick={() => setMenuOpen((v) => !v)}
              className="flex h-9 w-9 items-center justify-center rounded-md text-text transition-colors hover:bg-muted"
            >
              {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </nav>

        {menuOpen && (
          <div id="landing-mobile-menu" className="border-y border-border bg-background md:hidden animate-in fade-in slide-in-from-top-2 duration-200">
            <div className={cn(RAIL, 'flex flex-col gap-1 py-4')}>
              {NAV_LINKS.map((link) => (
                <a
                  key={link.id}
                  href={`#${link.id}`}
                  onClick={(e) => { e.preventDefault(); anchor(link.id); }}
                  className="rounded-md px-3 py-2.5 text-sm font-medium text-text transition-colors hover:bg-muted"
                >
                  {link.label}
                </a>
              ))}
              <a
                href={loginPath}
                onClick={(e) => go(e, loginPath)}
                className="rounded-md px-3 py-2.5 text-sm font-semibold text-text transition-colors hover:bg-muted"
              >
                Login
              </a>
            </div>
          </div>
        )}
      </header>

      {/* ---------- Hero ---------- */}
      <section className={cn(RAIL, 'relative pb-24 pt-14 text-center sm:pb-32 sm:pt-20')}>
        <div className="opacity-0 animate-fade-in-up motion-reduce:animate-none motion-reduce:opacity-100">
          <span className="inline-flex items-center gap-2 rounded-full border border-border bg-surface px-3.5 py-1.5 text-xs font-semibold text-textSecondary shadow-sm">
            <span className="h-1.5 w-1.5 rounded-full bg-success" />
            Academic Year {getAcademicYear()}
          </span>
        </div>

        {/* [text-wrap:balance] keeps the headline on evenly-filled lines —
            never a one-word orphan on its own line. */}
        <h1 className="mx-auto mt-8 max-w-5xl text-[2.75rem] font-bold leading-[1.06] tracking-tight text-text opacity-0 animate-fade-in-up [animation-delay:80ms] [text-wrap:balance] sm:text-6xl lg:text-7xl motion-reduce:animate-none motion-reduce:opacity-100">
          From proposal to{' '}
          {/* The comma lives inside the accent span: the wrapper is an
              atomic inline-block, and a bare comma after it becomes a legal
              break opportunity — the exact orphaned-", on" line break this
              guards against. */}
          <span className="relative inline-block">
            {/* Selectable base in solid primary; gradient overlay is purely
                decorative (::selection can't override transparent fill). */}
            <span className="text-primary">final grade,</span>
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 select-none bg-gradient-to-r from-primary to-chart-4 bg-clip-text text-transparent"
            >
              final grade,
            </span>
          </span>{' '}
          on one platform.
        </h1>

        <p className="mx-auto mt-7 max-w-2xl text-base leading-relaxed text-textSecondary opacity-0 animate-fade-in-up [animation-delay:160ms] [text-wrap:balance] sm:text-lg motion-reduce:animate-none motion-reduce:opacity-100">
          ColabHub is where universities run academic projects — students, faculty, coordinators,
          and administrators in one secure workflow, not a hundred email threads.
        </p>

        <div className="mt-10 flex flex-col items-center justify-center gap-3 opacity-0 animate-fade-in-up [animation-delay:240ms] sm:flex-row motion-reduce:animate-none motion-reduce:opacity-100">
          {isAuthenticated ? (
            <>
              <a
                href={ROUTES.DASHBOARD}
                onClick={(e) => go(e, ROUTES.DASHBOARD)}
                className="group inline-flex items-center justify-center gap-2 rounded-full bg-primary px-7 py-3 text-sm font-semibold text-primary-foreground shadow-sm transition-[transform,box-shadow,background-color] duration-200 hover:-translate-y-0.5 hover:bg-primary/90 hover:shadow-md active:translate-y-0 active:scale-[0.98]"
              >
                {isLoading ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-primary-foreground/30 border-t-primary-foreground" /> : 'Go to Dashboard'}
                {!isLoading && <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5" />}
              </a>
              <button
                type="button"
                onClick={() => anchor('pricing')}
                className="inline-flex items-center justify-center rounded-full border border-border bg-surface px-7 py-3 text-sm font-semibold text-text transition-[border-color,transform] duration-200 hover:-translate-y-0.5 hover:border-text/25 active:translate-y-0"
              >
                See pricing
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => anchor('pricing')}
                className="group inline-flex items-center justify-center gap-2 rounded-full bg-primary px-7 py-3 text-sm font-semibold text-primary-foreground shadow-sm transition-[transform,box-shadow,background-color] duration-200 hover:-translate-y-0.5 hover:bg-primary/90 hover:shadow-md active:translate-y-0 active:scale-[0.98]"
              >
                Enrol your institution
                <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5" />
              </button>
              <a
                href={ROUTES.LOGIN}
                onClick={(e) => go(e, ROUTES.LOGIN)}
                className="inline-flex items-center justify-center rounded-full border border-border bg-surface px-7 py-3 text-sm font-semibold text-text transition-[border-color,transform] duration-200 hover:-translate-y-0.5 hover:border-text/25 active:translate-y-0"
              >
                {isLoading ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-text/20 border-t-text" /> : 'Sign in'}
              </a>
            </>
          )}
        </div>

        <p className="mt-5 text-[13px] text-textSecondary opacity-0 animate-fade-in-up [animation-delay:300ms] motion-reduce:animate-none motion-reduce:opacity-100">
          Google sign-in with institution accounts — no passwords to manage.
        </p>

        <div className="mt-16 opacity-0 animate-fade-in-up [animation-delay:380ms] motion-reduce:animate-none motion-reduce:opacity-100">
          <ProductFrame />
        </div>
      </section>

      {/* ---------- Features (bento) ---------- */}
      <section id="features" className="scroll-mt-10 border-t border-border bg-surface/60">
        <div className={cn(RAIL, 'py-20 sm:py-28')}>
          <SectionHeader
            eyebrow="Capabilities"
            title="Everything a project program needs"
            sub="Six core modules cover the full lifecycle — no plugins, no spreadsheets on the side."
          />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-12">
            <Reveal className="sm:col-span-2 lg:col-span-6">
              <SpotlightCard className="h-full p-7">
                <div className="mb-4 flex h-9 w-9 items-center justify-center rounded-md bg-muted text-textSecondary transition-colors duration-200 group-hover:bg-primary/10 group-hover:text-primary">
                  <BookOpen className="h-[18px] w-[18px]" />
                </div>
                <h3 className="mb-1.5 text-base font-semibold text-text">Academic Projects</h3>
                <p className="max-w-md text-sm leading-relaxed text-textSecondary">
                  Manage the entire lifecycle — proposals, team formation, staged reviews, and final
                  evaluation — with every hand-off tracked.
                </p>
                <PipelineMotif />
              </SpotlightCard>
            </Reveal>

            <Reveal delay={70} className="sm:col-span-2 lg:col-span-6">
              <SpotlightCard className="h-full p-7">
                <div className="mb-4 flex h-9 w-9 items-center justify-center rounded-md bg-muted text-textSecondary transition-colors duration-200 group-hover:bg-primary/10 group-hover:text-primary">
                  <CalendarCheck2 className="h-[18px] w-[18px]" />
                </div>
                <h3 className="mb-1.5 text-base font-semibold text-text">Meetings & Reviews</h3>
                <p className="max-w-md text-sm leading-relaxed text-textSecondary">
                  Schedule reviews, keep minutes of meeting with sign-off and QR verification, and
                  track approvals and action items.
                </p>
                <MeetingsMotif />
              </SpotlightCard>
            </Reveal>

            {[
              { icon: Users, title: 'Team Formation', desc: 'Create teams, invite members, and collaborate efficiently.' },
              { icon: GraduationCap, title: 'Faculty Mentorship', desc: 'Connect students with supervisors, schedule meetings, and track progress.' },
              { icon: ClipboardEdit, title: 'Assessments & Evaluation', desc: 'Rubrics, grading, reviewer assignments, approvals, and academic decisions.' },
              { icon: Warehouse, title: 'Research Repository', desc: 'Store reports, presentations, and project documentation.' },
            ].map((feature, i) => (
              <Reveal key={feature.title} delay={(i % 4) * 60} className="lg:col-span-3">
                <SpotlightCard className="h-full p-6">
                  <div className="mb-4 flex h-9 w-9 items-center justify-center rounded-md bg-muted text-textSecondary transition-colors duration-200 group-hover:bg-primary/10 group-hover:text-primary">
                    <feature.icon className="h-[18px] w-[18px]" />
                  </div>
                  <h3 className="mb-1.5 text-base font-semibold text-text">{feature.title}</h3>
                  <p className="text-sm leading-relaxed text-textSecondary">{feature.desc}</p>
                </SpotlightCard>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* ---------- How it works ---------- */}
      <section id="how-it-works" className="scroll-mt-10 border-t border-border">
        <div className={cn(RAIL, 'py-20 sm:py-28')}>
          <SectionHeader
            eyebrow="Getting started"
            title="Live in a few working days"
            sub="Enrolment to first sign-in is a short, guided path — no migration project, no consultants."
          />
          <div className="mx-auto grid max-w-5xl gap-10 sm:grid-cols-3 sm:gap-8">
            {HOW_IT_WORKS.map((item, i) => (
              <Reveal key={item.step} delay={i * 80}>
                <div className="relative text-center sm:text-left">
                  <span className="font-heading text-4xl font-bold text-primary/20">{item.step}</span>
                  <h3 className="mt-3 text-base font-semibold text-text">{item.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-textSecondary">{item.desc}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* ---------- Pricing ---------- */}
      {/* CTAs open a "talk to us" popover rather than routing into self-serve
          onboarding: that flow is MONETIZATION_PLAN.md M2, and M6 swaps
          TierCta for real routing once it exists. Label matches behavior. */}
      <section id="pricing" className="scroll-mt-10 border-t border-border bg-surface/60">
        <div className={cn(RAIL, 'py-20 sm:py-28')}>
          <SectionHeader
            eyebrow="Pricing"
            title="Simple, seat-based pricing"
            sub="One plan for a single institution's rollout, one for anything larger. No per-role add-ons."
          />

          <div className="mx-auto grid max-w-4xl gap-6 sm:grid-cols-2">
            {PRICING_TIERS.map((tier, i) => (
              <Reveal key={tier.id} delay={i * 80}>
                <div
                  className={cn(
                    'relative flex h-full flex-col rounded-lg border bg-surface p-8',
                    tier.popular
                      ? 'border-primary/40 shadow-[0_20px_48px_-28px_color-mix(in_oklch,var(--primary)_40%,transparent)]'
                      : 'border-border'
                  )}
                >
                  {tier.popular && (
                    <span className="absolute -top-2.5 left-8 rounded-full bg-primary px-2.5 py-0.5 text-[11px] font-semibold text-primary-foreground">
                      Popular
                    </span>
                  )}

                  <h3 className="text-base font-semibold text-text">{tier.name}</h3>
                  <p className="mt-1 text-sm leading-relaxed text-textSecondary">{tier.tagline}</p>

                  <div className="mt-6 flex items-baseline gap-1.5">
                    <span className="font-heading text-3xl font-bold tracking-tight text-text">{tier.priceLabel}</span>
                    {tier.priceSuffix && <span className="text-sm text-textSecondary">{tier.priceSuffix}</span>}
                  </div>
                  <span className="mt-3 w-fit rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-textSecondary">
                    {tier.seatLabel}
                  </span>

                  <ul className="mt-6 flex-1 space-y-3">
                    {tier.highlights.map((item) => (
                      <li key={item} className="flex items-start gap-2.5 text-sm text-textSecondary">
                        <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>

                  <div className="mt-8">
                    <TierCta tier={tier} />
                  </div>
                </div>
              </Reveal>
            ))}
          </div>

          {/* Same six capabilities, recast by who uses them day to day. */}
          <Reveal className="mx-auto mt-16 max-w-6xl">
            <div className="grid grid-cols-2 gap-x-8 gap-y-8 lg:grid-cols-4">
              {PRICING_ROLE_FEATURES.map((f) => (
                <div key={f.role} className="border-l-2 border-border pl-4">
                  <h4 className="text-sm font-semibold text-text">{f.role}</h4>
                  <p className="mt-1.5 text-[13px] leading-relaxed text-textSecondary">{f.detail}</p>
                </div>
              ))}
            </div>
          </Reveal>
        </div>
      </section>

      {/* ---------- FAQ ---------- */}
      <section id="faq" className="scroll-mt-10 border-t border-border">
        <div className="mx-auto w-full max-w-3xl px-5 py-20 sm:px-8 sm:py-28">
          <SectionHeader eyebrow="FAQ" title="Frequently asked questions" />
          <Reveal>
            <div className="border-t border-border">
              {FAQS.map((faq, i) => {
                const id = `faq-${i}`;
                return (
                  <FaqItem
                    key={id}
                    id={id}
                    question={faq.question}
                    answer={faq.answer}
                    isOpen={openFaqId === id}
                    onToggle={() => setOpenFaqId((current) => (current === id ? null : id))}
                  />
                );
              })}
            </div>
          </Reveal>
        </div>
      </section>

      {/* ---------- Footer (VD4) ---------- */}
      <Footer variant="links" isAuthenticated={isAuthenticated} />
    </div>
  );
}
