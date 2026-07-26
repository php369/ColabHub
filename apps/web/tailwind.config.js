/** @type {import('tailwindcss').Config} */
import { heroui } from "@heroui/react";

export default {
  content: [
    './index.html',
    './src/**/*.{js,ts,jsx,tsx}',
    "./node_modules/@heroui/theme/dist/**/*.{js,ts,jsx,tsx}"
  ],
  darkMode: ['class', 'class'], // Enable class-based dark mode
  theme: {
  	extend: {
  		transitionTimingFunction: {
  			'out-expo': 'cubic-bezier(0.16, 1, 0.3, 1)',
  			'out-quart': 'cubic-bezier(0.25, 1, 0.5, 1)',
  			'out-quint': 'cubic-bezier(0.22, 1, 0.36, 1)'
  		},
  		colors: {
  			srm: {
  				'50': '#fffbea',
  				'100': '#fff7c2',
  				'200': '#ffeaa3',
  				'300': '#fcd34d',
  				'400': '#f5bb3e',
  				'500': '#e59b2e',
  				'600': '#c49b60',
  				'700': '#a1703e',
  				'800': '#7d5232',
  				'900': '#5a3b25'
  			},
  			terracotta: {
  				light: '#F6E8E0',
  				DEFAULT: '#B85C38',
  				deep: '#9E4C2C'
  			},
  			primary: {
  				DEFAULT: 'var(--primary)',
  				foreground: 'var(--primary-foreground)'
  			},
  			secondary: {
  				DEFAULT: 'var(--secondary)',
  				foreground: 'var(--secondary-foreground)'
  			},
  			accent: {
  				DEFAULT: 'var(--accent)',
  				foreground: 'var(--accent-foreground)'
  			},
  			background: 'var(--background)',
  			surface: 'var(--color-surface)',
  			surfaceAlt: 'var(--color-surface-alt)',
  			text: 'var(--color-text)',
  			textSecondary: 'var(--color-textSecondary)',
  			border: 'var(--border)',
  			success: 'var(--color-success)',
  			warning: 'var(--color-warning)',
  			error: 'var(--color-error)',
  			info: 'var(--color-info)',
  			foreground: 'var(--foreground)',
  			card: {
  				DEFAULT: 'var(--card)',
  				foreground: 'var(--card-foreground)'
  			},
  			popover: {
  				DEFAULT: 'var(--popover)',
  				foreground: 'var(--popover-foreground)'
  			},
  			muted: {
  				DEFAULT: 'var(--muted)',
  				foreground: 'var(--muted-foreground)'
  			},
  			destructive: {
  				DEFAULT: 'var(--destructive)',
  				foreground: 'var(--destructive-foreground)'
  			},
  			input: 'var(--input)',
  			ring: 'var(--ring)',
  			chart: {
  				'1': 'var(--chart-1)',
  				'2': 'var(--chart-2)',
  				'3': 'var(--chart-3)',
  				'4': 'var(--chart-4)',
  				'5': 'var(--chart-5)'
  			}
  		},
  		fontFamily: {
  			sans: [
  				'Manrope',
  				'Inter',
  				'system-ui',
  				'sans-serif'
  			],
  			heading: [
  				'Manrope',
  				'Inter',
  				'system-ui',
  				'sans-serif'
  			],
  			geist: [
  				'Geist',
  				'sans-serif'
  			]
  		},
  		animation: {
  			'fade-in-up': 'fadeInUp 0.8s cubic-bezier(0.16, 1, 0.3, 1) forwards',
  			'fade-in': 'fadeIn 1s cubic-bezier(0.16, 1, 0.3, 1) forwards',
  			'scale-in': 'scaleIn 0.6s cubic-bezier(0.16, 1, 0.3, 1) forwards',
  			'slide-in-right': 'slideInRight 0.6s cubic-bezier(0.16, 1, 0.3, 1) forwards',
  			'spin-slow': 'spin 8s linear infinite'
  		},
  		keyframes: {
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
