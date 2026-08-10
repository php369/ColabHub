import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, BookOpen, Users, GraduationCap, CalendarCheck2, ClipboardEdit, Warehouse } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { ROUTES } from '../../utils/constants';
import { ScrollReveal as Reveal } from '../../components/ui/ScrollReveal';
import { Badge } from '../../components/ui';
import { getAcademicYear } from '../../utils/academicYear';
import { Footer } from '../../components/layout/Footer';

export function LandingPage() {
  const { isAuthenticated, isLoading } = useAuth();
  const navigate = useNavigate();
  const [isTransitioning, setIsTransitioning] = useState(false);

  const handleNavigate = (e: React.MouseEvent<HTMLAnchorElement>, path: string) => {
    e.preventDefault();
    if (isTransitioning) return;
    setIsTransitioning(true);
    setTimeout(() => {
      navigate(path);
    }, 400); // 400ms soft transition fade
  };

  return (
    <div className={`min-h-screen bg-background font-sans text-text flex flex-col overflow-x-hidden relative transition-opacity duration-500 ${isTransitioning ? 'opacity-0' : 'opacity-100'}`} style={{ transitionTimingFunction: 'cubic-bezier(0.4, 0, 0.2, 1)' }}>

      {/* 
        --- BACKGROUND LAYER (z-0) --- 
        Global background pattern for the top area. 
        Stops visually when the bottom image covers it.
      */}
      <div className="absolute top-0 left-0 right-0 h-[150vh] z-0 pointer-events-none overflow-hidden">
        <div className="absolute inset-0 opacity-60">
          {/* A real <img> (not a CSS background-image) so the browser
              decodes/rasterizes the whole thing up front instead of lazily
              tiling it in as new regions scroll into view — that lazy
              tiling is what caused "smooth on a re-scroll, friction the
              first time through a given region" (tiles get cached after
              their first rasterization, hence never janking again once
              visited). loading="eager" + decoding="sync" front-loads that
              cost to mount time (behind the page's own fade-in) instead of
              spreading it across the user's actual scroll gesture. */}
          <img
            src="/7063.webp"
            alt=""
            loading="eager"
            decoding="sync"
            // @ts-expect-error - fetchPriority isn't in this TS lib's JSX.IntrinsicElements yet, but is valid HTML/supported by evergreen browsers
            fetchpriority="high"
            className="absolute inset-0 w-full h-full object-cover object-top"
          />
          {/* Gradient Overlay for Readability */}
          <div className="absolute inset-0 bg-gradient-to-b from-background/90 via-background/60 to-transparent"></div>
        </div>
      </div>

      {/* 
        --- CONTENT LAYER --- 
        Flattened z-index context to allow interlacing.
      */}
      <div className="relative flex flex-col w-full">

        {/* 1. Navigation (z-10) — brand left, links right (VD4). Pricing/FAQs
            join this list in V2 once those sections exist; shipping their
            anchors now would be dead links. */}
        <nav className="w-full px-6 py-8 lg:px-12 flex items-center justify-between bg-transparent z-10 relative">
          <div className="flex items-center gap-1.5">
            <img
              src="/branding/ColabHub-Logo.svg"
              alt=""
              className="h-8 w-8 object-contain animate-fade-in"
            />
            <span className="font-geist font-bold text-2xl tracking-tight text-text leading-none">
              ColabHub
            </span>
          </div>

          <div className="hidden md:flex items-center gap-8 text-sm font-semibold text-textSecondary">
            <a href="#features" className="rounded-sm transition-colors hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50">
              Features
            </a>
            <a
              href={isAuthenticated ? ROUTES.DASHBOARD : ROUTES.LOGIN}
              onClick={(e) => handleNavigate(e, isAuthenticated ? ROUTES.DASHBOARD : ROUTES.LOGIN)}
              className="rounded-sm transition-colors hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
            >
              {isAuthenticated ? 'Dashboard' : 'Login'}
            </a>
          </div>
        </nav>

        {/* 2. Hero Content (z-10) */}
        <div className="relative z-10 w-full max-w-5xl mx-auto px-6 lg:px-8 text-center pt-12 md:pt-16 pb-20">
          <Badge variant="outline" className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-surface/80 backdrop-blur-sm shadow-sm border-border/50 text-textSecondary text-xs font-semibold mb-8 animate-fade-in-up hover:bg-surface/80">
            <span className="h-1.5 w-1.5 rounded-full bg-chart-3 animate-pulse"></span>
            Academic Year {getAcademicYear()}
          </Badge>

          <Reveal duration={1.2} direction="up" initiallyInView fullWidth>
            <h1 className="text-5xl sm:text-6xl md:text-7xl font-bold tracking-tight text-text mb-8 leading-[1.1]">
              Excellence in
              {/*
                Gradient text layer trick:
                - Base span: solid primary color, fully selectable & visible on highlight
                - Overlay span: gradient visual only — aria-hidden, pointer-events-none,
                  select-none — so it never participates in selection.
                This works around the browser limitation where ::selection cannot
                override -webkit-text-fill-color:transparent set by bg-clip-text.
              */}
              <span className="block relative pb-4">
                {/* Selectable base — solid primary color so selected text is always readable */}
                <span className="text-chart-3">Academic Research</span>
                {/* Gradient visual overlay — purely decorative, invisible to selection */}
                <span
                  aria-hidden="true"
                  className="absolute inset-0 text-transparent bg-clip-text bg-gradient-to-br from-chart-3 to-chart-5 pointer-events-none select-none"
                >
                  Academic Research
                </span>
              </span>
            </h1>
          </Reveal>

          <Reveal duration={1.1} direction="up" initiallyInView fullWidth>
            <p className="text-xl md:text-2xl text-textSecondary mb-4 max-w-3xl mx-auto leading-relaxed font-light">
              ColabHub is a secure academic collaboration platform connecting universities, students, faculty, and administrators in a single place.
            </p>
          </Reveal>

          <Reveal duration={1.0} direction="up" initiallyInView fullWidth delay={0.1}>
            <p className="text-sm text-textSecondary mb-12 max-w-2xl mx-auto leading-relaxed">
              Sign in securely with Google to verify your identity and access your institution's dashboard.
            </p>
          </Reveal>

          <Reveal duration={1.0} direction="up" initiallyInView fullWidth>
            <div className="flex flex-col sm:flex-row gap-8 justify-center items-center mb-12 relative z-30">
              <a
                href={isAuthenticated ? ROUTES.DASHBOARD : ROUTES.LOGIN}
                onClick={(e) => handleNavigate(e, isAuthenticated ? ROUTES.DASHBOARD : ROUTES.LOGIN)}
                className="group inline-flex cursor-pointer items-center justify-center gap-2 rounded-full border border-border bg-surface px-8 py-4 text-sm font-bold text-text shadow-sm transition-all duration-300 hover:-translate-y-0.5 hover:border-chart-3/50 hover:text-chart-3 hover:shadow-[0_8px_24px_oklch(65%_0.15_75/0.2)] active:translate-y-0 active:scale-95"
              >
                {isLoading ? (
                  <span className="w-5 h-5 border-2 border-text/20 border-t-text rounded-full animate-spin" />
                ) : isAuthenticated ? (
                  'Go to Dashboard'
                ) : (
                  'Sign In'
                )}
                {!isLoading && <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-1" />}
              </a>
            </div>
          </Reveal>
        </div>

        {/* 3. Features Section (z-30) - Overlaps Image */}
        <section id="features" className="relative z-30 w-full max-w-7xl mx-auto px-6 lg:px-8 pb-12">
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
            {[
              {
                icon: BookOpen,
                title: 'Academic Projects',
                desc: 'Manage project lifecycles from proposal to final evaluation.'
              },
              {
                icon: Users,
                title: 'Team Formation',
                desc: 'Create teams, invite members, and collaborate efficiently.'
              },
              {
                icon: GraduationCap,
                title: 'Faculty Mentorship',
                desc: 'Connect students with supervisors, schedule meetings, and track progress.'
              },
              {
                icon: CalendarCheck2,
                title: 'Meetings & Reviews',
                desc: 'Schedule reviews, maintain meeting minutes, approvals, and action items.'
              },
              {
                icon: ClipboardEdit,
                title: 'Assessments & Evaluation',
                desc: 'Rubrics, grading, reviewer assignments, approvals, and academic decisions.'
              },
              {
                icon: Warehouse,
                title: 'Research Repository',
                desc: 'Store reports, presentations, and project documentation.'
              }
            ].map((feature, i) => (
              <Reveal key={i} delay={i * 0.09} duration={0.8} direction="up" className="h-full">
                {/* Was wrapped in TiltedCard (mousemove-driven 3D tilt via
                    framer-motion springs) — scrolling with a stationary
                    cursor still fires real mouseenter/mousemove/mouseleave
                    as each card passes under it, so all 6 cards' spring
                    physics were recomputing continuously while Lenis also
                    drove the scroll RAF loop. A real, landing-page-specific
                    jank source legal pages (no TiltedCard) never had. Plain
                    CSS hover (already applied below) gives the same lift/
                    glow feedback without a mousemove listener. */}
                <div className="w-full h-full group flex flex-col items-start p-6 rounded-2xl bg-surface border border-border transition-all duration-300 hover:border-chart-3/30 hover:-translate-y-[3px] hover:shadow-[0_8px_30px_oklch(65%_0.15_75/0.15)]">
                  <div className="w-12 h-12 rounded-xl flex items-center justify-center mb-4 transition-all duration-300 bg-chart-3/10 text-chart-3 border border-chart-3/10 group-hover:scale-110 group-hover:rotate-3 group-hover:shadow-[0_4px_15px_oklch(65%_0.15_75/0.25)]">
                    <feature.icon className="h-6 w-6" />
                  </div>
                  <h3 className="text-lg font-bold text-text mb-2 group-hover:text-chart-3 transition-colors">{feature.title}</h3>
                  <p className="text-sm text-textSecondary leading-relaxed">
                    {feature.desc}
                  </p>
                </div>
              </Reveal>
            ))}
          </div>
        </section>

        {/* 4. Bottom Image Section (z-20) - Overlaps Background (z-0) */}
        {/* Negative margin pulls it up behind features. Mask fades it in smoothly. */}
        <div className="relative w-full z-20 -mt-24 sm:-mt-48 pointer-events-none">
          <div className="w-full h-[600px] lg:h-[800px] relative">
            <div
              className="w-full h-full absolute inset-0"
              style={{
                // Precise Fade: 0-15% transparent, 15-50% fade in, 50-100% visible
                maskImage: 'linear-gradient(to bottom, transparent 0%, transparent 15%, black 50%, black 100%)',
                WebkitMaskImage: 'linear-gradient(to bottom, transparent 0%, transparent 15%, black 50%, black 100%)'
              }}
            >
              {/* Real <img>, eager+sync decode — see the top hero image's
                  comment for why (front-loads rasterization instead of
                  lazily tiling it in during scroll). */}
              <img
                src="/background.webp"
                alt=""
                loading="eager"
                decoding="sync"
                // @ts-expect-error - fetchPriority isn't in this TS lib's JSX.IntrinsicElements yet, but is valid HTML/supported by evergreen browsers
                fetchpriority="high"
                className="absolute inset-0 w-full h-full object-cover object-bottom"
              />
              {/* Optional Tint — plain opacity, no blend-mode. A CSS mask
                  (above) stacked with mix-blend-mode on a large, ~700px-tall
                  section is an expensive compositing combination in Chrome;
                  during Lenis's continuously-updating scroll position it was
                  a real contributor to the reported scroll jank/friction on
                  this page (alongside the feature cards' backdrop-blur-xl,
                  removed separately) — same visual tint, plain opacity only. */}
              <div className="absolute inset-0 bg-black/10"></div>
            </div>
          </div>
        </div>

        {/* 5. Footer (z-20) — V2 replaces this with VD4's full multi-column
            footer once the pricing/FAQ sections it links to exist. */}
        <Footer variant="links" className="relative z-20 w-full px-6 py-8 lg:px-12" />

      </div>
    </div>
  );
}