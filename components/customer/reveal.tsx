"use client";

import { motion, useReducedMotion } from "motion/react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

const EASE = [0.16, 1, 0.3, 1] as const;

/**
 * Soft scroll entrance. Opacity never starts at 0 — content stays readable
 * if Motion hydrates late. Collapses under prefers-reduced-motion.
 */
export function Reveal({
  children,
  className,
  delay = 0,
  y = 22,
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
  y?: number;
}) {
  const reduce = useReducedMotion();

  return (
    <motion.div
      className={cn(className)}
      initial={reduce ? false : { y, opacity: 0.72, scale: 0.985 }}
      whileInView={{ y: 0, opacity: 1, scale: 1 }}
      viewport={{ once: true, amount: 0.12, margin: "0px 0px -40px 0px" }}
      transition={{
        duration: 0.55,
        delay: reduce ? 0 : delay,
        ease: EASE,
      }}
    >
      {children}
    </motion.div>
  );
}

/**
 * Staggers children that are wrapped in `StaggerItem` as they enter view.
 */
export function Stagger({
  children,
  className,
  stagger = 0.07,
  role,
}: {
  children: ReactNode;
  className?: string;
  stagger?: number;
  role?: React.AriaRole;
}) {
  const reduce = useReducedMotion();

  return (
    <motion.div
      className={cn(className)}
      role={role}
      initial={reduce ? false : "hidden"}
      whileInView="show"
      viewport={{ once: true, amount: 0.08 }}
      variants={{
        hidden: {},
        show: {
          transition: {
            staggerChildren: reduce ? 0 : stagger,
            delayChildren: reduce ? 0 : 0.04,
          },
        },
      }}
    >
      {children}
    </motion.div>
  );
}

export function StaggerItem({
  children,
  className,
  role,
}: {
  children: ReactNode;
  className?: string;
  role?: React.AriaRole;
}) {
  const reduce = useReducedMotion();

  return (
    <motion.div
      className={cn(className)}
      role={role}
      variants={{
        hidden: reduce
          ? { opacity: 1, y: 0 }
          : { opacity: 0.65, y: 18, scale: 0.98 },
        show: {
          opacity: 1,
          y: 0,
          scale: 1,
          transition: { duration: 0.45, ease: EASE },
        },
      }}
    >
      {children}
    </motion.div>
  );
}
