import { useRef } from 'react';
import { motion, useInView, UseInViewOptions } from 'framer-motion';
import { ReactNode } from 'react';

interface ScrollRevealProps {
    children: ReactNode;
    width?: "fit-content" | "100%";
    delay?: number;
    duration?: number;
    threshold?: number;
    className?: string;
    // Optional Framer Motion specific props
    once?: boolean;
    amount?: UseInViewOptions['amount'];
    /** Start visible elements immediately instead of waiting for the observer's first pass. */
    initiallyInView?: boolean;
    // Legacy mapping
    direction?: 'up' | 'down' | 'left' | 'right' | 'none';
    fullWidth?: boolean;
}

export function ScrollReveal({
    children,
    width = "fit-content",
    delay = 0,
    duration = 0.7,
    threshold,
    className = "",
    once = true,
    amount = 0.1,
    initiallyInView = false,
    direction = 'up',
    fullWidth = false
}: ScrollRevealProps) {
    const ref = useRef(null);
    const viewAmount = threshold !== undefined ? threshold : amount;
    // Slight negative margin so the animation starts when the element is
    // just entering the viewport — giving the user time to appreciate the reveal.
    const isInView = useInView(ref, {
        once,
        amount: viewAmount,
        margin: "0px 0px -20px 0px",
        initial: initiallyInView,
    });

    const getVariants = () => {
        // 20px travel distance — perceptible over the longer 0.7s duration
        // without feeling heavy or dramatic.
        const distance = 20;
        switch (direction) {
            case 'up':    return { hidden: { opacity: 0, y: distance  }, visible: { opacity: 1, y: 0 } };
            case 'down':  return { hidden: { opacity: 0, y: -distance }, visible: { opacity: 1, y: 0 } };
            case 'left':  return { hidden: { opacity: 0, x: distance  }, visible: { opacity: 1, x: 0 } };
            case 'right': return { hidden: { opacity: 0, x: -distance }, visible: { opacity: 1, x: 0 } };
            case 'none':  return { hidden: { opacity: 0 },              visible: { opacity: 1 } };
            default:      return { hidden: { opacity: 0, y: distance  }, visible: { opacity: 1, y: 0 } };
        }
    };

    const appliedWidth = fullWidth ? "100%" : width;

    return (
        // No overflow:hidden — avoids the clip/jump during the y-slide reveal.
        <div ref={ref} style={{ width: appliedWidth }} className={className}>
            <motion.div
                variants={getVariants()}
                initial="hidden"
                animate={isInView ? "visible" : "hidden"}
                style={{ willChange: 'opacity, transform' }}
                transition={{
                    duration: duration,
                    delay: delay,
                    // ease-out-quart: unhurried start, settles gently.
                    // Much softer than expo-out which bursts fast then stops.
                    ease: [0.25, 0.46, 0.45, 0.94]
                }}
            >
                {children}
            </motion.div>
        </div>
    );
}

// Staggered container for lists
export function ScrollRevealGroup({
    children,
    staggerDelay = 0.1,
    className = ""
}: {
    children: ReactNode,
    staggerDelay?: number,
    className?: string
}) {
    return (
        <motion.div
            initial="hidden"
            whileInView="visible"
            viewport={{ once: true, margin: "-50px" }}
            variants={{
                visible: {
                    transition: {
                        staggerChildren: staggerDelay
                    }
                }
            }}
            className={className}
        >
            {children}
        </motion.div>
    );
}

export const revealItem = {
    hidden: { opacity: 0, y: 20 },
    visible: { opacity: 1, y: 0, transition: { duration: 0.5, ease: "easeOut" } }
};
