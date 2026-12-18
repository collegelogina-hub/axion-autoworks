import React, { useEffect, useRef, useState } from "react";
import { animate, motion, useMotionValue } from "framer-motion";

export const PREMIUM_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

export const VIEWPORT_CONFIG = { once: true, amount: "some" } as const;

export const heroContainerVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.09,
      delayChildren: 0.06,
    },
  },
};

export const heroItemVariants = {
  hidden: { opacity: 0, y: 14 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.52, ease: PREMIUM_EASE },
  },
};

export const staggerGridVariants = {
  hidden: {},
  visible: {
    transition: { staggerChildren: 0.055 },
  },
};

export const cardRevealVariants = {
  hidden: { opacity: 0, y: 14 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.4, ease: PREMIUM_EASE },
  },
};

export const EditorialSectionReveal: React.FC<{
  children: React.ReactNode;
  className?: string;
  delay?: number;
}> = ({ children, className = "", delay = 0 }) => {
  const lowMotion = useLowMotion();
  if (lowMotion) {
    return <div className={className}>{children}</div>;
  }
  return (
    <motion.div
      initial={{ opacity: 0, y: 14 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={VIEWPORT_CONFIG}
      transition={{ duration: 0.45, delay, ease: PREMIUM_EASE }}
      className={className}
    >
      {children}
    </motion.div>
  );
};

export const EditorialMaskReveal: React.FC<{
  children: React.ReactNode;
  className?: string;
  delay?: number;
}> = ({ children, className = "", delay = 0 }) => {
  const lowMotion = useLowMotion();
  if (lowMotion) {
    return <div className={className}>{children}</div>;
  }
  return (
    <motion.div
      initial={{ opacity: 0.85, clipPath: "inset(6% 0% 0% 0%)" }}
      whileInView={{ opacity: 1, clipPath: "inset(0% 0% 0% 0%)" }}
      viewport={VIEWPORT_CONFIG}
      transition={{ duration: 0.65, delay, ease: PREMIUM_EASE }}
      className={className}
    >
      {children}
    </motion.div>
  );
};

export function useLowMotion(): boolean {
  const [lowMotion, setLowMotion] = useState(false);

  useEffect(() => {
    const reduced =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const lowCores =
      typeof navigator !== "undefined" &&
      typeof navigator.hardwareConcurrency === "number" &&
      navigator.hardwareConcurrency <= 2;
    setLowMotion(Boolean(reduced || lowCores));
  }, []);

  return lowMotion;
}

const PARTICLES = [
  { id: 1, left: "8%", top: "22%", size: 3, dur: 14, color: "bg-[#E8752A]/30" },
  { id: 2, left: "22%", top: "68%", size: 2, dur: 18, color: "bg-[#F4F1EA]/20" },
  { id: 3, left: "38%", top: "16%", size: 3, dur: 16, color: "bg-[#C8C3B8]/25" },
  { id: 4, left: "54%", top: "78%", size: 2, dur: 20, color: "bg-[#E8752A]/25" },
  { id: 5, left: "66%", top: "28%", size: 3, dur: 15, color: "bg-[#F4F1EA]/20" },
  { id: 6, left: "82%", top: "62%", size: 2, dur: 19, color: "bg-[#E8752A]/30" },
];

export const HeroParticles: React.FC = () => {
  const lowMotion = useLowMotion();
  if (lowMotion) return null;

  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
      {PARTICLES.map((p) => (
        <motion.span
          key={p.id}
          className={`absolute rounded-full ${p.color}`}
          style={{ left: p.left, top: p.top, width: p.size, height: p.size, willChange: "transform, opacity" }}
          animate={{ y: [-10, 10, -10], opacity: [0.25, 0.7, 0.25] }}
          transition={{ duration: p.dur, repeat: Infinity, ease: "easeInOut" }}
        />
      ))}
    </div>
  );
};

function formatAnimatedNumber(num: number, decimals: number, prefix: string, suffix: string): string {
  const formatted = num.toLocaleString(undefined, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return `${prefix}${formatted}${suffix}`;
}

export const AnimatedNumber: React.FC<{
  value: number;
  decimals?: number;
  prefix?: string;
  suffix?: string;
}> = ({ value, decimals = 0, prefix = "", suffix = "" }) => {
  const lowMotion = useLowMotion();
  const motionVal = useMotionValue(value);
  const spanRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    const updateDom = (latest: number) => {
      if (spanRef.current) {
        spanRef.current.textContent = formatAnimatedNumber(latest, decimals, prefix, suffix);
      }
    };

    if (lowMotion) {
      motionVal.set(value);
      updateDom(value);
      return;
    }

    const controls = animate(motionVal, value, {
      duration: 0.42,
      ease: PREMIUM_EASE,
      onUpdate: updateDom,
    });
    return () => controls.stop();
  }, [value, decimals, prefix, suffix, lowMotion, motionVal]);

  return <span ref={spanRef}>{formatAnimatedNumber(value, decimals, prefix, suffix)}</span>;
};

export const RewardBurst: React.FC<{ active: boolean }> = ({ active }) => {
  const lowMotion = useLowMotion();
  if (!active || lowMotion) return null;

  const sparks = [
    { x: -24, y: -18, c: "bg-[#E8752A]" },
    { x: 24, y: -20, c: "bg-[#F4F1EA]" },
    { x: -30, y: 8, c: "bg-amber-400" },
    { x: 30, y: 10, c: "bg-emerald-500" },
    { x: 0, y: -26, c: "bg-[#E8752A]" },
  ];

  return (
    <span aria-hidden="true" className="pointer-events-none relative inline-block">
      {sparks.map((s, idx) => (
        <motion.span
          key={idx}
          className={`absolute h-1.5 w-1.5 rounded-full ${s.c}`}
          style={{ willChange: "transform, opacity" }}
          initial={{ opacity: 0.9, x: 0, y: 0, scale: 0.8 }}
          animate={{ opacity: 0, x: s.x, y: s.y, scale: 1.4 }}
          transition={{ duration: 0.85, delay: 0.1 + idx * 0.04, ease: "easeOut" }}
        />
      ))}
    </span>
  );
};
