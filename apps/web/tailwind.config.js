/** @type {import('tailwindcss').Config} */
import { heroui } from "@heroui/react";

// The design tokens below are stored as full OKLCH color functions (e.g.
// `--primary: oklch(51% 0.19 262)`), not the bare RGB/HSL triplets Tailwind's
// own `<alpha-value>` placeholder expects — so a plain `'var(--primary)'`
// value makes every `bg-primary/50`-style opacity modifier silently resolve
// to fully transparent (Tailwind can't inject an alpha channel into an
// opaque var() reference). `color-mix()` works on any resolved color
// regardless of its underlying function, so it's used here instead of the
// placeholder pattern.
function withOpacity(variable) {
  return ({ opacityValue }) => {
    // Tailwind 3.3's core color plugins pass opacityValue as the literal
    // string "var(--tw-bg-opacity)" (not undefined) for the bare, no-slash
    // utility — that placeholder exists so the legacy `bg-opacity-NN`
    // utilities can still override it, but Number() on it is NaN. Only a
    // real `/NN` modifier gives a plain numeric fraction.
    if (opacityValue === undefined || `${opacityValue}`.startsWith('var(')) {
      return `var(${variable})`;
    }
    return `color-mix(in oklch, var(${variable}) ${Number(opacityValue) * 100}%, transparent)`;
  };
}

export default {
  content: [
    './index.html',
    './src/**/*.{js,ts,jsx,tsx}',
    "./node_modules/@heroui/theme/dist/**/*.{js,ts,jsx,tsx}"
  ],
  // Was ['class', 'class'] — Tailwind's two-element array form means
  // "custom selector", so that produced the selector `:is(class *)`
  // (literally an HTML tag named <class>), silently no-oping every single
  // `dark:`-prefixed utility class in the entire app. Plain 'class' is the
  // correct value — scope dark: variants to any `.dark` ancestor.
  darkMode: 'class',
  theme: {
  	extend: {
  		transitionTimingFunction: {
  			'out-expo': 'cubic-bezier(0.16, 1, 0.3, 1)',
  			'out-quart': 'cubic-bezier(0.25, 1, 0.5, 1)',
  			'out-quint': 'cubic-bezier(0.22, 1, 0.36, 1)'
  		},
  		colors: {
  			primary: {
  				DEFAULT: withOpacity('--primary'),
  				foreground: withOpacity('--primary-foreground')
  			},
  			secondary: {
  				DEFAULT: withOpacity('--secondary'),
  				foreground: withOpacity('--secondary-foreground')
  			},
  			accent: {
  				DEFAULT: withOpacity('--accent'),
  				foreground: withOpacity('--accent-foreground')
  			},
  			background: withOpacity('--background'),
  			surface: withOpacity('--color-surface'),
  			surfaceAlt: withOpacity('--color-surface-alt'),
  			text: withOpacity('--color-text'),
  			// Alias — `text-textPrimary` shows up in ~11 files but was never
  			// defined here, so it silently generated no CSS rule at all
  			// (those elements were only ever colored by inherited body text).
  			textPrimary: withOpacity('--color-text'),
  			textSecondary: withOpacity('--color-textSecondary'),
  			border: withOpacity('--border'),
  			success: withOpacity('--color-success'),
  			warning: withOpacity('--color-warning'),
  			error: withOpacity('--color-error'),
  			info: withOpacity('--color-info'),
  			foreground: withOpacity('--foreground'),
  			card: {
  				DEFAULT: withOpacity('--card'),
  				foreground: withOpacity('--card-foreground')
  			},
  			popover: {
  				DEFAULT: withOpacity('--popover'),
  				foreground: withOpacity('--popover-foreground')
  			},
  			muted: {
  				DEFAULT: withOpacity('--muted'),
  				foreground: withOpacity('--muted-foreground')
  			},
  			destructive: {
  				DEFAULT: withOpacity('--destructive'),
  				foreground: withOpacity('--destructive-foreground')
  			},
  			input: withOpacity('--input'),
  			ring: withOpacity('--ring'),
  			chart: {
  				'1': withOpacity('--chart-1'),
  				'2': withOpacity('--chart-2'),
  				'3': withOpacity('--chart-3'),
  				'4': withOpacity('--chart-4'),
  				'5': withOpacity('--chart-5')
  			}
  		},
  		fontFamily: {
  			// VD1 — pure system-font stack, zero web-font bytes for body text.
  			sans: [
  				'system-ui',
  				'-apple-system',
  				'"Segoe UI"',
  				'Roboto',
  				'sans-serif'
  			],
  			// VD1 — self-hosted Google Sans (user's own OFL-licensed download),
  			// falls back to the system stack while it swaps in.
  			heading: [
  				'"Google Sans"',
  				'system-ui',
  				'-apple-system',
  				'"Segoe UI"',
  				'Roboto',
  				'sans-serif'
  			],
  			/* Brand face — the "ColabHub" wordmark only (replaced Geist,
  			   2026-08-11 premium-UX rework). */
  			brand: [
  				'"Space Grotesk"',
  				'system-ui',
  				'sans-serif'
  			]
  		},
  		animation: {
  			'fade-in-up': 'fadeInUp 0.8s cubic-bezier(0.16, 1, 0.3, 1) forwards',
  			'fade-in': 'fadeIn 1s cubic-bezier(0.16, 1, 0.3, 1) forwards',
  			'scale-in': 'scaleIn 0.6s cubic-bezier(0.16, 1, 0.3, 1) forwards',
  			'slide-in-right': 'slideInRight 0.6s cubic-bezier(0.16, 1, 0.3, 1) forwards',
  			'spin-slow': 'spin 8s linear infinite',
  			'loader-dash': 'srmLoaderDash 1.5s ease-in-out infinite'
  		},
  		keyframes: {
  			srmLoaderDash: {
  				'0%': {
  					strokeDasharray: '1, 251.33',
  					strokeDashoffset: '0'
  				},
  				'50%': {
  					strokeDasharray: '242, 251.33',
  					strokeDashoffset: '-25'
  				},
  				'100%': {
  					strokeDasharray: '242, 251.33',
  					strokeDashoffset: '-251.33'
  				}
  			},
  			fadeInUp: {
  				'0%': {
  					opacity: '0',
  					transform: 'translateY(20px)'
  				},
  				'100%': {
  					opacity: '1',
  					transform: 'translateY(0)'
  				}
  			},
  			fadeIn: {
  				'0%': {
  					opacity: '0'
  				},
  				'100%': {
  					opacity: '1'
  				}
  			},
  			scaleIn: {
  				'0%': {
  					opacity: '0',
  					transform: 'scale(0.95)'
  				},
  				'100%': {
  					opacity: '1',
  					transform: 'scale(1)'
  				}
  			},
  			slideInRight: {
  				'0%': {
  					opacity: '0',
  					transform: 'translateX(20px)'
  				},
  				'100%': {
  					opacity: '1',
  					transform: 'translateX(0)'
  				}
  			}
  		},
  		borderRadius: {
  			/* --radius: 0.625rem (10px) = Signal's radiusMd; lg/sm derived to hit
  			   the design system's exact 8/10/14 scale (was a flat -2px/-4px
  			   shadcn default, which no longer lines up with Signal's spec). */
  			sm: 'calc(var(--radius) - 2px)',
  			md: 'var(--radius)',
  			lg: 'calc(var(--radius) + 4px)'
  		}
  	}
  },
  plugins: [heroui(), require("tailwindcss-animate")],
};
