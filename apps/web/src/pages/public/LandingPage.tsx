import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, BookOpen, Users, Globe } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { ROUTES } from '../../utils/constants';
import { ScrollReveal as Reveal } from '../../components/ui/ScrollReveal';
import TiltedCard from '../../components/ui/TiltedCard';
import { Badge } from '../../components/ui';
import { getAcademicYear } from '../../utils/academicYear';

export function LandingPage() {
  const { isAuthenticated, isLoading } = useAuth();
  const navigate = useNavigate();
  const [isTransitioning, setIsTransitioning] = useState(false);
  const CONTACT_EMAIL = 'support@colabhub.in';

  const handleNavigate = (e: React.MouseEvent<HTMLAnchorElement>, path: string) => {
    e.preventDefault();
    if (isTransitioning) return;
    setIsTransitioning(true);
    setTimeout(() => {
      navigate(path);
    }, 400); // 400ms soft transition fade
  };

  return (
    <div className={`min-h-screen bg-slate-50 font-sans text-slate-900 dark:bg-slate-950 dark:text-slate-100 flex flex-col overflow-x-hidden relative transition-opacity duration-500 ${isTransitioning ? 'opacity-0' : 'opacity-100'}`} style={{ willChange: 'scroll-position', transitionTimingFunction: 'cubic-bezier(0.4, 0, 0.2, 1)' }}>

      {/* 
        --- BACKGROUND LAYER (z-0) --- 
        Global background pattern for the top area. 
        Stops visually when the bottom image covers it.
      */}
      <div className="absolute top-0 left-0 right-0 h-[150vh] z-0 pointer-events-none overflow-hidden">
        <div
          className="absolute inset-0 bg-cover bg-top bg-no-repeat opacity-60 dark:opacity-20"
          style={{ backgroundImage: 'url(/7063.webp)' }}
        >
          {/* Gradient Overlay for Readability */}
          <div className="absolute inset-0 bg-gradient-to-b from-white/90 via-white/60 to-transparent dark:from-slate-950/90 dark:via-slate-950/60"></div>
        </div>
      </div>

      {/* 
        --- CONTENT LAYER --- 
        Flattened z-index context to allow interlacing.
      */}
      <div className="relative flex flex-col w-full">

        {/* 1. Navigation (z-10) */}
        <nav className="w-full px-6 py-8 lg:px-12 flex items-center justify-between bg-transparent z-10 relative">
          <div />

          <div className="flex items-center gap-1.5">
            <img
              src="/branding/ColabHub-Logo.svg"
              alt="ColabHub"
              className="h-8 w-8 object-contain animate-fade-in"
            />
            <span className="font-geist font-bold text-2xl tracking-tight text-slate-900 dark:text-white leading-none">
              ColabHub
            </span>
          </div>
        </nav>

        {/* 2. Hero Content (z-10) */}
        <div className="relative z-10 w-full max-w-5xl mx-auto px-6 lg:px-8 text-center pt-12 md:pt-16 pb-20">
          <Badge variant="outline" className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-white/80 backdrop-blur-sm shadow-sm border-slate-200/50 text-slate-600 text-xs font-semibold mb-8 animate-fade-in-up dark:bg-slate-900/80 dark:border-slate-800/50 dark:text-slate-400 hover:bg-white/80">
            <span className="h-1.5 w-1.5 rounded-full bg-srm-500 animate-pulse"></span>
            Academic Year {getAcademicYear()}
          </Badge>

          <Reveal duration={1.2} direction="up" initiallyInView fullWidth>
            <h1 className="text-5xl sm:text-6xl md:text-7xl font-bold tracking-tight text-slate-900 mb-8 leading-[1.1] dark:text-white">
              Excellence in
              {/*
                Gradient text layer trick:
                - Base span: solid amber color, fully selectable & visible on highlight
                - Overlay span: gradient visual only — aria-hidden, pointer-events-none,
                  select-none — so it never participates in selection.
                This works around the browser limitation where ::selection cannot
                override -webkit-text-fill-color:transparent set by bg-clip-text.
              */}
              <span className="block relative pb-4">
                {/* Selectable base — solid amber so selected text is always readable */}
                <span className="text-amber-700 dark:text-amber-500">Academic Research</span>
                {/* Gradient visual overlay — purely decorative, invisible to selection */}
                <span
                  aria-hidden="true"
                  className="absolute inset-0 text-transparent bg-clip-text bg-gradient-to-br from-srm-500 to-amber-700 pointer-events-none select-none"
                >
                  Academic Research
                </span>
              </span>
            </h1>
          </Reveal>

          <Reveal duration={1.1} direction="up" initiallyInView fullWidth>
            <p className="text-xl md:text-2xl text-slate-600 mb-4 max-w-3xl mx-auto leading-relaxed font-light dark:text-slate-400">
              ColabHub is a secure academic collaboration platform connecting universities, students, faculty, and administrators in a single place.
            </p>
          </Reveal>

          <Reveal duration={1.0} direction="up" initiallyInView fullWidth delay={0.1}>
            <p className="text-sm text-slate-500 mb-12 max-w-2xl mx-auto leading-relaxed dark:text-slate-500">
              Sign in securely with Google to verify your identity and access your institution's dashboard.
            </p>
          </Reveal>

          <Reveal duration={1.0} direction="up" initiallyInView fullWidth>
            <div className="flex flex-col sm:flex-row gap-8 justify-center items-center mb-12 relative z-30">
              <a
                href={isAuthenticated ? ROUTES.DASHBOARD : ROUTES.LOGIN}
                onClick={(e) => handleNavigate(e, isAuthenticated ? ROUTES.DASHBOARD : ROUTES.LOGIN)}
                className="relative inline-flex group overflow-hidden rounded-full p-[2px] transition-transform duration-300 active:scale-95"
              >
                <div className="absolute inset-[-1000%] animate-[spin_3s_linear_infinite] bg-[conic-gradient(from_90deg_at_50%_50%,transparent_0%,#f5bb3e_50%,transparent_100%)] opacity-0 transition-opacity duration-500 group-hover:opacity-100" />
                <div className="absolute inset-[-1000%] animate-[spin_3s_linear_infinite] bg-[conic-gradient(from_90deg_at_50%_50%,transparent_0%,#f5bb3e_50%,transparent_100%)] opacity-70 group-hover:opacity-100" />

                <span className="relative inline-flex h-full w-full cursor-pointer items-center justify-center rounded-full bg-slate-50/90 dark:bg-slate-900/90 px-8 py-4 text-sm font-bold text-slate-900 dark:text-white backdrop-blur-3xl transition-all duration-500 group-hover:bg-[#f5bb3e] dark:group-hover:bg-[#f5bb3e] group-hover:text-slate-900">
                  <span className="mr-2">
                    {isLoading ? (
                      <span className="w-5 h-5 border-2 border-slate-900/20 border-t-slate-900 rounded-full animate-spin" />
                    ) : isAuthenticated ? (
                      'Go to Dashboard'
                    ) : (
                      'Sign In'
                    )}
                  </span>
                  {!isLoading && <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-1" />}
                </span>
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
                icon: Globe,
                title: 'Faculty Mentorship',
                desc: 'Connect students with supervisors, schedule meetings, and track progress.'
              },
              {
                icon: Users,
                title: 'Meetings & Reviews',
                desc: 'Schedule reviews, maintain meeting minutes, approvals, and action items.'
              },
              {
                icon: BookOpen,
                title: 'Assessments & Evaluation',
                desc: 'Rubrics, grading, reviewer assignments, approvals, and academic decisions.'
              },
              {
                icon: Globe,
                title: 'Research Repository',
                desc: 'Store reports, presentations, and project documentation.'
              }
            ].map((feature, i) => (
              <Reveal key={i} delay={i * 0.09} duration={0.8} direction="up" className="h-full">
                <TiltedCard
                  containerHeight="100%"
                  containerWidth="100%"
                  imageHeight="100%"
                  imageWidth="100%"
                  rotateAmplitude={12}
                  scaleOnHover={1.05}
                  showMobileWarning={false}
                  showTooltip={false}
                  displayOverlayContent={false}
                >
                  <div className="w-full h-full group flex flex-col items-start p-6 rounded-2xl bg-white/60 border border-slate-100 transition-all duration-300 backdrop-blur-xl dark:bg-slate-900/60 dark:border-slate-800 group-hover:border-amber-500/20 group-hover:bg-white/80 dark:group-hover:border-amber-400/20 dark:group-hover:bg-slate-900/80 group-hover:shadow-[0_8px_30px_rgba(245,187,62,0.02)]">
                    <div className="w-12 h-12 rounded-xl flex items-center justify-center mb-4 transition-all duration-300 bg-amber-500/10 text-amber-600 border border-amber-500/10 group-hover:bg-gradient-to-br group-hover:from-amber-500 group-hover:to-amber-400 group-hover:text-white group-hover:border-transparent group-hover:scale-110 group-hover:rotate-3 group-hover:shadow-[0_4px_15px_rgba(245,187,62,0.35)] dark:bg-amber-400/10 dark:border-amber-400/10 dark:text-amber-400 dark:group-hover:from-amber-400 dark:group-hover:to-amber-300 dark:group-hover:text-slate-950 dark:group-hover:shadow-[0_4px_15px_rgba(245,187,62,0.3)]">
                      <feature.icon className="h-6 w-6" />
                    </div>
                    <h3 className="text-lg font-bold text-slate-900 mb-2 dark:text-white group-hover:text-srm-600 transition-colors">{feature.title}</h3>
                    <p className="text-sm text-slate-600 leading-relaxed dark:text-slate-400">
                      {feature.desc}
                    </p>
                  </div>
                </TiltedCard>
              </Reveal>
            ))}
          </div>
        </section>

        {/* 4. Bottom Image Section (z-20) - Overlaps Background (z-0) */}
        {/* Negative margin pulls it up behind features. Mask fades it in smoothly. */}
        <div className="relative w-full z-20 -mt-24 sm:-mt-48 pointer-events-none">
          <div className="w-full h-[600px] lg:h-[800px] relative">
            <div
              className="w-full h-full bg-cover bg-bottom bg-no-repeat absolute inset-0"
              style={{
                backgroundImage: 'url(/background.webp)',
                // Precise Fade: 0-15% transparent, 15-50% fade in, 50-100% visible
                maskImage: 'linear-gradient(to bottom, transparent 0%, transparent 15%, black 50%, black 100%)',
                WebkitMaskImage: 'linear-gradient(to bottom, transparent 0%, transparent 15%, black 50%, black 100%)'
              }}
            >
              {/* Optional Tint */}
              <div className="absolute inset-0 bg-slate-900/10 mix-blend-overlay"></div>
            </div>
          </div>
        </div>

        {/* 5. Footer (z-20) */}
        <footer className="relative z-20 w-full px-6 py-8 lg:px-12">
          <div className="flex flex-wrap gap-x-4 gap-y-2 justify-center items-center text-xs text-slate-500 dark:text-slate-400 font-medium text-center">
            <Link to="/privacy" className="hover:text-slate-700 dark:hover:text-slate-200 transition-colors">Privacy Policy</Link>
            <span className="text-slate-300 dark:text-slate-700 hidden sm:inline">•</span>
            <Link to="/terms" className="hover:text-slate-700 dark:hover:text-slate-200 transition-colors">Terms of Service</Link>
            <span className="text-slate-300 dark:text-slate-700 hidden sm:inline">•</span>
            <a href={`mailto:${CONTACT_EMAIL}`} className="hover:text-slate-700 dark:hover:text-slate-200 transition-colors">Contact</a>
            <span className="text-slate-300 dark:text-slate-700 hidden sm:inline">•</span>
            <span>© {new Date().getFullYear()} Poojan Patel</span>
          </div>
        </footer>

      </div>
    </div>
  );
}