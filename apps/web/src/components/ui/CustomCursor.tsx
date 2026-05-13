import { useEffect, useState } from 'react';
import { motion, useMotionValue } from 'framer-motion';

const INTERACTIVE = 'a, button, [role="button"], input, select, textarea, label, .cursor-pointer';

export function CustomCursor() {
    const x = useMotionValue(-100);
    const y = useMotionValue(-100);
    const [visible, setVisible] = useState(false);
    const [hovered, setHovered] = useState(false);
    const [clicked, setClicked] = useState(false);

    // Hotspot offset: arrow tip is at (4, 2) within the SVG viewBox
    const HOTSPOT_X = 4;
    const HOTSPOT_Y = 2;

    useEffect(() => {
        // Touch devices — use native cursor
        if (window.matchMedia('(pointer: coarse)').matches) return;

        const onMove = (e: MouseEvent) => {
            x.set(e.clientX - HOTSPOT_X);
            y.set(e.clientY - HOTSPOT_Y);
            setVisible(true);
        };
        const onOver = (e: MouseEvent) => {
            setHovered(!!(e.target as Element).closest(INTERACTIVE));
        };
        const onDown = () => setClicked(true);
        const onUp   = () => setClicked(false);
        const onLeave = () => setVisible(false);
        const onEnter = () => setVisible(true);

        window.addEventListener('mousemove', onMove, { passive: true });
        window.addEventListener('mouseover', onOver, { passive: true });
        window.addEventListener('mousedown', onDown);
        window.addEventListener('mouseup',   onUp);
        document.documentElement.addEventListener('mouseleave', onLeave);
        document.documentElement.addEventListener('mouseenter', onEnter);

        return () => {
            window.removeEventListener('mousemove', onMove);
            window.removeEventListener('mouseover', onOver);
            window.removeEventListener('mousedown', onDown);
            window.removeEventListener('mouseup',   onUp);
            document.documentElement.removeEventListener('mouseleave', onLeave);
            document.documentElement.removeEventListener('mouseenter', onEnter);
        };
    }, [x, y]);

    if (typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches) {
        return null;
    }

    // Arrow fill: slightly darker on hover/click for subtle feedback
    const fill = clicked ? '#0f172a' : hovered ? '#1e293b' : '#334155';
    const scale = clicked ? 0.88 : hovered ? 1.08 : 1;

    return (
        <motion.svg
            xmlns="http://www.w3.org/2000/svg"
            width="22"
            height="26"
            viewBox="0 0 22 26"
            className="fixed top-0 left-0 pointer-events-none z-[99999]"
            style={{ x, y, opacity: visible ? 1 : 0 }}
            animate={{ scale }}
            transition={{ duration: 0.12, ease: 'easeOut' }}
        >
            {/* White outer stroke — keeps arrow visible on any background */}
            <path
                d="M4 2L4 21L8.5 16.5L11.2 22.5L13.8 21.4L11 15.5L17.5 15.5Z"
                fill="white"
                stroke="white"
                strokeWidth="2"
                strokeLinejoin="round"
                strokeLinecap="round"
            />
            {/* Arrow body — greyish-black, transitions on state */}
            <path
                d="M4 2L4 21L8.5 16.5L11.2 22.5L13.8 21.4L11 15.5L17.5 15.5Z"
                fill={fill}
            />
        </motion.svg>
    );
}
