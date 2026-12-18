import React from "react";
import { AnimatePresence, motion, useScroll, useSpring } from "framer-motion";
import type { LucideIcon } from "lucide-react";
import { ChevronDown } from "lucide-react";
import { PREMIUM_EASE, useLowMotion } from "./MotionPrimitives";

export const ScrollProgressBar: React.FC = () => {
  const lowMotion = useLowMotion();
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, {
    stiffness: 260,
    damping: 34,
    restDelta: 0.001,
  });

  if (lowMotion) return null;

  return (
    <motion.div
      aria-hidden="true"
      style={{ scaleX }}
      className="pointer-events-none fixed top-0 right-0 left-0 z-50 h-[2px] origin-left bg-[#EF233C]"
    />
  );
};

interface SpotlightCardProps {
  children: React.ReactNode;
  className?: string;
  spotlightColor?: string;
  hoverLift?: boolean;
}

export const SpotlightCard: React.FC<SpotlightCardProps> = ({
  children,
  className = "",
  hoverLift = false,
}) => (
  <div
    className={`editorial-card ${hoverLift ? "editorial-card-hover" : ""} relative overflow-hidden ${className}`}
  >
    {children}
  </div>
);

export const MagneticWrap: React.FC<{
  children: React.ReactNode;
  className?: string;
  strength?: number;
}> = ({ children, className = "inline-block" }) => (
  <div className={className}>{children}</div>
);

export interface SpringTabItem<T extends string> {
  id: T;
  label: string;
  icon?: LucideIcon;
  badge?: string | number;
}

export function SpringTabs<T extends string>({
  items,
  activeId,
  onChange,
  layoutId,
  className = "",
}: {
  items: SpringTabItem<T>[];
  activeId: T;
  onChange: (id: T) => void;
  layoutId: string;
  className?: string;
}) {
  return (
    <div
      role="tablist"
      className={`inline-flex flex-wrap gap-1 rounded-lg border border-white/10 bg-[#12141A] p-1 ${className}`}
    >
      {items.map((item) => {
        const Icon = item.icon;
        const active = activeId === item.id;
        return (
          <button
            key={item.id}
            role="tab"
            aria-selected={active}
            type="button"
            onClick={() => onChange(item.id)}
            className={`relative inline-flex items-center gap-2 rounded px-3.5 py-2 text-xs font-semibold transition-colors ${
              active ? "text-[#F4F1EA]" : "text-[#94A3B8] hover:text-white"
            }`}
          >
            {active && (
              <motion.span
                layoutId={layoutId}
                transition={{ duration: 0.24, ease: PREMIUM_EASE }}
                className="absolute inset-0 rounded bg-[#17191B]"
              />
            )}
            <span className="relative z-10 inline-flex items-center gap-2">
              {Icon && <Icon className="h-3.5 w-3.5" />}
              <span>{item.label}</span>
              {item.badge !== undefined && (
                <span
                  className={`font-mono-num rounded px-1.5 py-0.5 text-[10px] ${
                    active ? "bg-white/15 text-[#F4F1EA]" : "bg-[#EAE5DC] text-[#5F6368]"
                  }`}
                >
                  {item.badge}
                </span>
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}

export const LiveRadarDot: React.FC<{
  active?: boolean;
  colorClass?: string;
}> = ({ active = true, colorClass = "bg-emerald-500" }) => {
  const lowMotion = useLowMotion();
  return (
    <span className="relative inline-flex h-2 w-2 shrink-0 items-center justify-center">
      {active && !lowMotion && (
        <span
          aria-hidden="true"
          className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-55 ${colorClass}`}
        />
      )}
      <span
        className={`relative inline-block h-2 w-2 rounded-full ${
          active ? colorClass : "bg-[#E8752A]"
        }`}
      />
    </span>
  );
};

export const AnimatedFAQItem: React.FC<{
  question: string;
  answer: string;
  isOpen: boolean;
  onToggle: () => void;
}> = ({ question, answer, isOpen, onToggle }) => {
  return (
    <div className="border-b border-[#DDD8CE] bg-transparent">
      <button
        type="button"
        aria-expanded={isOpen}
        onClick={onToggle}
        className="flex w-full items-center justify-between gap-4 py-4 text-left text-sm font-semibold text-[#17191B] transition-colors hover:text-[#E8752A]"
      >
        <span>{question}</span>
        <motion.span
          animate={{ rotate: isOpen ? 180 : 0 }}
          transition={{ duration: 0.22, ease: PREMIUM_EASE }}
          className="shrink-0 text-[#E8752A]"
        >
          <ChevronDown className="h-4 w-4" />
        </motion.span>
      </button>
      <AnimatePresence initial={false}>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.22, ease: PREMIUM_EASE }}
            className="overflow-hidden"
          >
            <p className="pb-4 pr-6 text-sm leading-relaxed text-[#5F6368]">{answer}</p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
