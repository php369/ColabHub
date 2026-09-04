import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowRight, ArrowLeft, BookOpen, Users, GraduationCap, CalendarCheck2, ClipboardEdit, Warehouse,
  Check, ChevronDown, Plus, RotateCw, Lock, X,
  LayoutDashboard, FileText, Inbox, UsersRound, Shuffle, EyeOff, Hourglass,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { ROUTES } from '../../utils/constants';
import { Reveal } from '../../components/ui/Reveal';
import { getAcademicYear } from '../../utils/academicYear';
import { Footer } from '../../components/layout/Footer';
import { PublicNav } from '../../components/layout/PublicNav';
import { scrollToId } from '../../utils/smoothScroll';
import {
  PRICING_TIERS, PRICING_INCLUDED, STANDARD_SEAT_CAP, STANDARD_MONTHLY_PRICE_INR, type PricingTier,
} from '../../utils/pricing';
import { RAIL } from '../../utils/publicLayout';
import { cn } from '../../utils/cn';

/** Roles the platform actually enforces, ordered by institutional authority.
 * The global platform `admin` is deliberately absent — that is our operator
 * account, not something an enrolling institution is given. */
const ROLES: { role: string; detail: string }[] = [
  { role: 'Institute Admin', detail: 'Your own administrator, scoped to your institution — manages users, terms, and configuration without waiting on us.' },
  { role: 'Coordinator', detail: 'Owns a track end to end: panels, windows, extensions, and grade release.' },
  { role: 'Faculty', detail: 'Supervises projects, mentors teams, runs reviews, and grades submissions.' },
  { role: 'Student', detail: 'Applies to projects, forms teams, submits work, and tracks assessments.' },
  { role: 'View-only', detail: 'Read-only performance and mark-distribution dashboards for deans, HODs, and stakeholders who need oversight, not operations.' },
];

/** Ordered as an institutional buyer reads: fit → who operates it → adoption
 * risk → configurability → commercials → commercial risk → trust. */
const FAQS: { question: string; answer: React.ReactNode }[] = [
  {
    question: 'Who is ColabHub built for?',
    answer: 'Universities running structured project programmes — final-year projects, research programmes, internships — where faculty, coordinators, and administrators need one shared workflow instead of email threads and spreadsheets.',
  },
  {
    question: 'What roles does the platform support?',
    answer: (
      <dl className="space-y-3">
        {ROLES.map((r) => (
          <div key={r.role} className="sm:flex sm:gap-4">
            <dt className="shrink-0 text-sm font-semibold text-text sm:w-36">{r.role}</dt>
            {/* Stacked below `sm`, the row's own spacing sits on the wrapper,
                so dt/dd would otherwise run flush into one another. */}
            <dd className="mt-0.5 text-sm leading-relaxed text-textSecondary sm:mt-0">{r.detail}</dd>
          </div>
        ))}
      </dl>
    ),
  },
  {
    question: 'How long does setup take?',
    answer: 'We provision your institution and verify your domain before go-live, so accounts only ever belong to your people. Most institutions are live within a few working days.',
  },
  {
    question: 'Can we configure our own project types and departments?',
    answer: 'Yes. Term tracks, project types, and assessment structures are configured per institution — your programme\'s own terminology and workflow, not a generic template.',
  },
  // {
  //   question: 'How is pricing calculated?',
  //   answer: `By seats — every active student, faculty, coordinator, institute admin, and view-only account. Standard covers up to ${STANDARD_SEAT_CAP.toLocaleString('en-IN')} seats at a fixed ₹${STANDARD_MONTHLY_PRICE_INR.toLocaleString('en-IN')}/month + GST. Institution is priced to your seat count.`,
  // },
  {
    question: 'What happens if we outgrow our seat limit?',
    answer: 'We notify you well before you reach it. Crossing the limit means we revise pricing to your new seat count and move you to Institution — no data migration, no downtime.',
  },
  {
    question: 'How is our data handled?',
    answer: 'Google sign-in for identity, encrypted storage, and a full audit trail on every record change. While the institute is active, coordinators and institute-admins can export academic data from Control Panel. After a lockout, export is available only if ColabHub grants it. Full details are in our Privacy Policy and Terms of Service, linked below.',
  },
];

/** PAS "problem + agitation" beat. Every line is a restatement of how the
 * work runs without a system — never a statistic, since we have no customer
 * data to support one. */
const PROBLEMS = [
  {
    icon: Shuffle,
    title: 'The programme lives in five places',
    desc: 'Proposals in email, teams in spreadsheets, reports in drives, grades in a file on somebody\'s laptop. No single record of who is doing what.',
  },
  {
    icon: EyeOff,
    title: 'Progress is invisible until review day',
    desc: 'Status sits in individual faculty inboxes. Nobody above them can see which teams have stalled while there is still a term left to fix it.',
  },
  {
    icon: Hourglass,
    title: 'Coordination runs on manual follow-up',
    desc: 'Chasing minutes, approvals, panel assignments, and mark sheets by hand — every review, every cohort, every term.',
  },
];

const HOW_IT_WORKS = [
  {
    step: '01',
    title: 'Enrol your institution',
    desc: 'Pick a plan and share your institution\'s name, domains, and the programmes you run.',
  },
  {
    step: '02',
    title: 'Verify your domain',
    desc: 'A DNS record proves the domain is yours, so accounts can only ever belong to your people.',
  },
  {
    step: '03',
    title: 'Invite everyone',
    desc: 'Upload your roster. Students and faculty sign in with their institution Google account — no passwords.',
  },
];

/* ------------------------------------------------------------------ */
/* Local building blocks                                              */
/* ------------------------------------------------------------------ */

/**
 * Wrapping is deliberate here, and `balance` is the wrong tool for it.
 *
 * At `max-w-2xl` these headings each spilled exactly one word onto a second
 * line — the classic orphan. `text-wrap: balance` "fixes" that by evening the
 * lines out at roughly 50/50, which on a laptop turns a nearly-full single
 * line into two half-empty ones. `pretty` instead keeps lines greedily full
 * and only pulls back enough to avoid the short last line, so the remainder
 * lands at ~20–25% rather than half.
 *
 * The title also gets a wider measure than the body copy (`max-w-4xl` vs
 * `max-w-2xl`): at 36px the headline needs the room to stay on one line on a
 * laptop, while the sub still wants a readable ~65ch measure.
 */
function SectionHeader({ eyebrow, title, sub }: { eyebrow: string; title: string; sub?: string }) {
  return (
    <div className="mx-auto mb-12 max-w-4xl text-center sm:mb-16">
      <p className="mb-3 text-xs font-semibold uppercase tracking-[0.18em] text-primary">{eyebrow}</p>
      <h2 className="text-3xl font-bold tracking-tight text-text [text-wrap:pretty] sm:text-4xl">{title}</h2>
      {sub && (
        <p className="mx-auto mt-4 max-w-2xl text-base leading-relaxed text-textSecondary [text-wrap:pretty] sm:text-lg">
          {sub}
        </p>
      )}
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
          ColabHub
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
          colabhub.in/dashboard
        </div>
        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary/15 text-[9px] font-bold text-primary">PP</span>
      </div>

      {/* App — min-height tuned to read as an actual laptop-screen aspect
          (a MacBook's display is taller relative to its width than the
          first pass's auto-height content produced); flex row's default
          stretch then carries that height into the sidebar automatically. */}
      <div className="flex min-h-[440px] sm:min-h-[500px] lg:min-h-[580px]">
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
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-primary/15 text-[8px] font-bold text-primary">PP</span>
            <span className="min-w-0">
              <span className="block truncate text-[10px] font-semibold text-text">Dr. Poojan Patel</span>
              <span className="block text-[9px] text-textSecondary">Faculty</span>
            </span>
          </div>
        </div>

        {/* Main pane */}
        <div className="min-w-0 flex-1 space-y-4 p-4 sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-text sm:text-base">Good morning, Dr. Patel</p>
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

/** M6: routes into M2's tier-mode-aware self-serve onboarding — the tier is preselected via
 * query param so the visitor doesn't have to re-choose it on /enroll. Hands the actual
 * navigation to the page-level fade transition (this page can be dark, /enroll is light-only)
 * rather than jumping there directly. */
function TierCta({ tier, onSelect }: { tier: PricingTier; onSelect: (path: string) => void }) {
  return (
    <button
      type="button"
      onClick={() => onSelect(`/enroll?tier=${tier.id}`)}
      className={cn(
        'inline-flex w-full items-center justify-center gap-2 rounded-full px-6 py-3 text-sm font-semibold transition-[transform,background-color,border-color,box-shadow] duration-200 hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-offset-2',
        tier.popular
          ? 'bg-primary text-primary-foreground shadow-sm hover:bg-primary/90 hover:shadow-md'
          : 'border border-border bg-surface text-text hover:border-text/25'
      )}
    >
      {tier.ctaLabel}
      <ArrowRight className="h-4 w-4" />
    </button>
  );
}

function FaqItem({
  id, question, answer, isOpen, onToggle,
}: { id: string; question: string; answer: React.ReactNode; isOpen: boolean; onToggle: () => void }) {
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
          {/* String answers keep the original paragraph treatment; richer
              answers (the roles list) bring their own layout. */}
          {typeof answer === 'string' ? (
            <p className="pb-5 pr-8 text-sm leading-relaxed text-textSecondary">{answer}</p>
          ) : (
            <div className="pb-5 pr-8">{answer}</div>
          )}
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
  const navigate = useNavigate();
  const [openFaqId, setOpenFaqId] = useState<string | null>('faq-0');
  // M6: this page can be dark; /enroll (and the whole onboarding funnel past it) is
  // deliberately light-only. A same-tab hard cut between those two backgrounds reads as a
  // glitch, not a page change — this is the one deliberate exception to "no artificial
  // delays" above, scoped to exactly this one theme boundary, and kept short (~180ms) so it
  // reads as a real transition, not a stall.
  const [onboardingTransitionTo, setOnboardingTransitionTo] = useState<string | null>(null);
  const handleTierSelect = (path: string) => {
    if (
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
      || document.visibilityState === 'hidden'
    ) {
      navigate(path);
      return;
    }
    setOnboardingTransitionTo(path);
  };

  // Overlay is 180ms; Chrome can suspend its completion in a background
  // tab, which used to leave the CTA as a dead click. Failsafe navigates.
  useEffect(() => {
    if (!onboardingTransitionTo) return;
    const t = window.setTimeout(() => navigate(onboardingTransitionTo), 250);
    return () => window.clearTimeout(t);
  }, [onboardingTransitionTo, navigate]);

  // Cross-page section links (legal pages route here as `/#id` via
  // PublicNav) land with a hash already in the URL — scroll to it once
  // mounted. Local same-page clicks go straight through onSectionClick
  // below and never touch the URL, so this only ever fires on a real
  // cross-page arrival.
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (!id) return;
    const raf = requestAnimationFrame(() => scrollToId(id));
    return () => cancelAnimationFrame(raf);
  }, []);

  const go = (e: React.MouseEvent<HTMLAnchorElement>, path: string) => {
    // Instant client-side navigation — no artificial fade delays.
    e.preventDefault();
    navigate(path);
  };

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

      <PublicNav onSectionClick={scrollToId} />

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
          Complete oversight of{' '}
          {/* Accent stays an atomic inline-block so the phrase can never be
              split across lines; no trailing punctuation here, so the plain
              word after it is a safe break opportunity. */}
          <span className="relative inline-block">
            {/* Selectable base in solid primary; gradient overlay is purely
                decorative (::selection can't override transparent fill). */}
            <span className="text-primary">every project</span>
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 select-none bg-gradient-to-r from-primary to-chart-4 bg-clip-text text-transparent"
            >
              every project
            </span>
          </span>{' '}
          you run.
        </h1>

        {/* max-w-3xl (not the more typical 2xl): at this copy length,
            65ch-ish measures forced a lone third line — text-wrap:balance
            only redistributes words across however many lines already
            wrapped, it can't merge a line back down. Widening the
            container is what actually fits the sentence onto two. */}
        <p className="mx-auto mt-7 max-w-3xl text-base leading-relaxed text-textSecondary opacity-0 animate-fade-in-up [animation-delay:160ms] [text-wrap:balance] sm:text-lg motion-reduce:animate-none motion-reduce:opacity-100">
          One system for proposals, mentorship, reviews, and grade release —
          with an audit trail behind every academic decision.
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
                onClick={() => scrollToId('pricing')}
                className="inline-flex items-center justify-center rounded-full border border-border bg-surface px-7 py-3 text-sm font-semibold text-text transition-[border-color,transform] duration-200 hover:-translate-y-0.5 hover:border-text/25 active:translate-y-0"
              >
                See pricing
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => scrollToId('pricing')}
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

      {/* ---------- Problem (PAS: problem + agitation) ---------- */}
      {/* Deliberately a flatter treatment than the capability bento below —
          plain bordered cards, no spotlight — so the problem beat reads as a
          different kind of section rather than more feature cards. */}
      <section className="border-t border-border">
        <div className={cn(RAIL, 'py-20 sm:py-28')}>
          <SectionHeader
            eyebrow="The problem"
            title="Project programmes outgrow email and spreadsheets"
            sub="The workflow still runs — on the goodwill of whoever is willing to chase it."
          />
          <div className="mx-auto grid max-w-5xl gap-4 sm:grid-cols-3">
            {PROBLEMS.map((p, i) => (
              <Reveal key={p.title} delay={i * 70}>
                <div className="h-full rounded-lg border border-border bg-surface/40 p-6">
                  <div className="mb-4 flex h-9 w-9 items-center justify-center rounded-md bg-muted text-textSecondary">
                    <p.icon className="h-[18px] w-[18px]" />
                  </div>
                  <h3 className="mb-1.5 text-base font-semibold text-text">{p.title}</h3>
                  <p className="text-sm leading-relaxed text-textSecondary">{p.desc}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* ---------- Features (bento) — PAS: solution ---------- */}
      <section id="features" className="scroll-mt-10 border-t border-border bg-surface/60">
        <div className={cn(RAIL, 'py-20 sm:py-28')}>
          <SectionHeader
            eyebrow="The solution"
            title="One system of record for the whole programme"
            sub="Six modules cover the full lifecycle — no plugins, nothing bolted on the side."
          />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-12">
            <Reveal className="sm:col-span-2 lg:col-span-6">
              <SpotlightCard className="h-full p-7">
                <div className="mb-4 flex h-9 w-9 items-center justify-center rounded-md bg-muted text-textSecondary transition-colors duration-200 group-hover:bg-primary/10 group-hover:text-primary">
                  <BookOpen className="h-[18px] w-[18px]" />
                </div>
                <h3 className="mb-1.5 text-base font-semibold text-text">Academic Projects</h3>
                <p className="max-w-md text-sm leading-relaxed text-textSecondary">
                  Every proposal, team, review, and final grade moves through one pipeline — so you
                  can see exactly where any project stands.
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
                  Reviews scheduled, minutes signed off with QR verification, actions tracked to
                  closure. Nothing rests on someone remembering.
                </p>
                <MeetingsMotif />
              </SpotlightCard>
            </Reveal>

            {[
              { icon: Users, title: 'Team Formation', desc: 'Teams form inside the platform, every membership on record — no side spreadsheet to reconcile.' },
              { icon: GraduationCap, title: 'Faculty Mentorship', desc: 'Supervisor allocation, meetings, and progress in one place, with supervision load visible at a glance.' },
              { icon: ClipboardEdit, title: 'Assessments & Evaluation', desc: 'Rubrics, reviewer assignment, approvals, and grade release — one defensible academic record.' },
              { icon: Warehouse, title: 'Research Repository', desc: 'Reports, presentations, and documentation held centrally against the project, not in personal drives.' },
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
            sub="No migration project. No consultants. Three steps and your first cohort is on."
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
      {/* M6: each tier's CTA routes into /enroll (MONETIZATION_PLAN.md M2's tier-mode-aware
          self-serve onboarding), tier preselected via query param. */}
      <section id="pricing" className="scroll-mt-10 border-t border-border bg-surface/60">
        <div className={cn(RAIL, 'py-20 sm:py-28')}>
          <SectionHeader
            eyebrow="Pricing"
            title="One product. Priced by scale, not by feature."
            sub="Both plans ship the entire platform. Seats are the only difference."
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
                      Institution-wide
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

                  <div className="mt-8 flex-1" />
                  <TierCta tier={tier} onSelect={handleTierSelect} />
                </div>
              </Reveal>
            ))}
          </div>

          {/* Feature set stated once, below both cards: the tiers are
              identical in capability, so two matching bullet lists would
              read as an error and cost the reader a pointless comparison. */}
          <Reveal className="mx-auto mt-10 max-w-4xl">
            <div className="rounded-lg border border-border bg-surface/40 p-8">
              <h3 className="text-sm font-semibold text-text">Every plan includes</h3>
              <ul className="mt-5 grid gap-x-8 gap-y-3 sm:grid-cols-2">
                {PRICING_INCLUDED.map((item) => (
                  <li key={item} className="flex items-start gap-2.5 text-sm text-textSecondary">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-6 border-t border-border pt-5 text-[13px] leading-relaxed text-textSecondary">
                Seats count every active account — students, faculty, coordinators, institute
                admins, and view-only. Billed billed per semester in INR, plus GST.
              </p>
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

      {/* M6: fades to the onboarding funnel's own light background before the route swap
          lands, so a dark session never sees a hard cut straight to white. */}
      <AnimatePresence>
        {onboardingTransitionTo && (
          <motion.div
            key="onboarding-transition"
            className="fixed inset-0 z-[200] bg-[#FAF7F2]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.18, ease: 'easeInOut' }}
            onAnimationComplete={() => navigate(onboardingTransitionTo)}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
