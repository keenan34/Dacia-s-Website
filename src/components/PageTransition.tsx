import { motion } from "motion/react";
import type { ReactNode } from "react";

const EASE_OUT: [number, number, number, number] = [0.22, 1, 0.36, 1];

interface PageTransitionProps {
  children: ReactNode;
  className?: string;
}

export function PageTransition({
  children,
  className = "",
}: PageTransitionProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{
        opacity: 1,
        y: 0,
        transition: { duration: 0.18, ease: EASE_OUT },
      }}
      exit={{
        opacity: 0,
        y: -4,
        transition: { duration: 0.11, ease: EASE_OUT },
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
}
