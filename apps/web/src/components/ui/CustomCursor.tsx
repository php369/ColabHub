import { useEffect, useRef, useState } from 'react';
import { motion, useMotionValue, useSpring, AnimatePresence } from 'framer-motion';

// Interactive elements the ring should morph over
const INTERACTIVE_SELECTORS =
    'a, button, [role="button"], input, select, textarea, label, [tabindex]:not([tabindex="-1"]), .cursor-pointer';

// Text-rich elements where we show a softer cursor
const TEXT_SELECTORS = 'p, h1, h2, h3, h4, h5, h6, span, li, blockquote, td, th';

type CursorState = 'default' | 'hover' | 'text' | 'click';

export function CustomCursor() {
    // Raw pointer coordinates — dot follows these instantly
    const rawX = useMotionValue(-100);
    const rawY = useMotionValue(-100);

    // Spring-lagged coordinates — ring trails these
    const springConfig = { damping: 28, stiffness: 220, mass: 0.5 };
    const ringX = useSpring(rawX, springConfig);
    const ringY = useSpring(rawY, springConfig);

    const [state, setState] = useState<CursorState>('default');
    const [isVisible, setIsVisible] = useState(false);
    const stateRef = useRef(state);
    stateRef.current = state;

    useEffect(() => {
        const onMove = (e: MouseEvent) => {
            rawX.set(e.clientX);
            rawY.set(e.clientY);
            if (!isVisible) setIsVisible(true);
        };

        const onEnter = () => setIsVisible(true);
        const onLeave = () => setIsVisible(false);

        const onMouseOver = (e: MouseEvent) => {
            const target = e.target as Element;
            if (target.closest(INTERACTIVE_SELECTORS)) {
                setState('hover');
            } else if (target.closest(TEXT_SELECTORS)) {
                setState('text');
            } else {
                setState('default');
            }
        };

        const onMouseDown = () => setState('click');
        const onMouseUp = () => {
            // Restore to whatever state we were in based on current hovered element
            const el = document.elementFromPoint(rawX.get(), rawY.get());
            if (el?.closest(INTERACTIVE_SELECTORS)) setState('hover');
            else setState('default');
        };

        window.addEventListener('mousemove', onMove, { passive: true });
        window.addEventListener('mouseover', onMouseOver, { passive: true });
        window.addEventListener('mousedown', onMouseDown);
        window.addEventListener('mouseup', onMouseUp);
        document.documentElement.addEventListener('mouseenter', onEnter);
        document.documentElement.addEventListener('mouseleave', onLeave);

        return () => {
            window.removeEventListener('mousemove', onMove);
            window.removeEventListener('mouseover', onMouseOver);
            window.removeEventListener('mousedown', onMouseDown);
            window.removeEventListener('mouseup', onMouseUp);
            document.documentElement.removeEventListener('mouseenter', onEnter);
            document.documentElement.removeEventListener('mouseleave', onLeave);
        };
    }, [isVisible, rawX, rawY]);

    // Don't render on touch devices
    if (typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches) {
        return null;
    }

    // Visual variants per state
    const ringVariants = {
        default: {
            width: 32,
            height: 32,
            backgroundColor: 'rgba(245, 187, 62, 0)',
            borderColor: 'rgba(245, 187, 62, 0.65)',
            borderWidth: 1.5,
            borderRadius: '50%',
            opacity: 1,
        },
        hover: {
            width: 44,
            height: 44,
            backgroundColor: 'rgba(245, 187, 62, 0.12)',
            borderColor: 'rgba(245, 187, 62, 0.9)',
            borderWidth: 1.5,
            borderRadius: '50%',
            opacity: 1,
        },
        text: {
            width: 2,
            height: 28,
            backgroundColor: 'rgba(245, 187, 62, 0.7)',
            borderColor: 'transparent',
            borderWidth: 0,
            borderRadius: '2px',
            opacity: 1,
        },
        click: {
            width: 22,
            height: 22,
            backgroundColor: 'rgba(245, 187, 62, 0.25)',
            borderColor: 'rgba(245, 187, 62, 1)',
            borderWidth: 1.5,
            borderRadius: '50%',
            opacity: 1,
        },
    };

    const dotVariants = {
        default: { width: 5, height: 5, opacity: 1 },
        hover:   { width: 4, height: 4, opacity: 0.6 },
        text:    { width: 0, height: 0, opacity: 0 },
        click:   { width: 6, height: 6, opacity: 1 },
    };

    return (
        <AnimatePresence>
            {isVisible && (
                <>
                    {/* Trailing ring */}
                    <motion.div
                        className="fixed top-0 left-0 pointer-events-none z-[99999] border-solid"
                        style={{
                            x: ringX,
                            y: ringY,
                            translateX: '-50%',
                            translateY: '-50%',
                            borderStyle: 'solid',
                        }}
                        animate={state}
                        variants={ringVariants}
                        transition={{ duration: 0.2, ease: [0.25, 0.46, 0.45, 0.94] }}
                        initial={{ opacity: 0 }}
                        exit={{ opacity: 0 }}
                    />

                    {/* Precise dot */}
                    <motion.div
                        className="fixed top-0 left-0 pointer-events-none z-[99999] rounded-full"
                        style={{
                            x: rawX,
                            y: rawY,
                            translateX: '-50%',
                            translateY: '-50%',
                            backgroundColor: 'rgb(245, 187, 62)',
                        }}
                        animate={state}
                        variants={dotVariants}
                        transition={{ duration: 0.15, ease: 'easeOut' }}
                        initial={{ opacity: 0 }}
                        exit={{ opacity: 0 }}
                    />
                </>
            )}
        </AnimatePresence>
    );
}
