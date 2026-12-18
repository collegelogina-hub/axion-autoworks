import React, { useState } from "react";
import { MoveHorizontal } from "lucide-react";

interface BeforeAfterSliderProps {
  beforeSrc: string;
  afterSrc: string;
  beforeLabel?: string;
  afterLabel?: string;
}

export const BeforeAfterSlider: React.FC<BeforeAfterSliderProps> = ({
  beforeSrc,
  afterSrc,
  beforeLabel = "Before Correction",
  afterLabel = "After 2-Stage Polish",
}) => {
  const [pos, setPos] = useState(50);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      setPos((p) => Math.max(5, p - 5));
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      setPos((p) => Math.min(95, p + 5));
    } else if (e.key === "Home") {
      e.preventDefault();
      setPos(5);
    } else if (e.key === "End") {
      e.preventDefault();
      setPos(95);
    }
  };

  return (
    <div className="group relative overflow-hidden rounded-lg border border-[#2C3035] bg-[#101214] select-none focus-within:ring-2 focus-within:ring-[#EF233C]">
      <div className="relative aspect-[16/10] w-full">
        <img
          src={afterSrc}
          alt={afterLabel}
          className="photo-editorial h-full w-full object-cover"
          loading="lazy"
          decoding="async"
        />
        <div
          className="absolute inset-0 overflow-hidden"
          style={{ clipPath: `inset(0 ${100 - pos}% 0 0)` }}
        >
          <img
            src={beforeSrc}
            alt={beforeLabel}
            className="photo-editorial h-full w-full object-cover"
            loading="lazy"
            decoding="async"
          />
        </div>

        <div
          className="pointer-events-none absolute inset-0"
          style={{ transform: `translateX(${pos}%)` }}
        >
          <div className="relative h-full w-0.5 -translate-x-1/2 bg-[#EF233C]">
            <div className="absolute top-1/2 left-1/2 flex h-9 w-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-[#EF233C] bg-[#101214] text-[#F4F1EA] shadow-md transition-transform duration-150 group-hover:scale-105">
              <MoveHorizontal className="h-4 w-4" />
            </div>
          </div>
        </div>

        <span className="absolute top-3 left-3 rounded bg-[#101214]/85 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-[#F4F1EA]">
          {beforeLabel}
        </span>
        <span className="absolute top-3 right-3 rounded bg-[#EF233C] px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-white">
          {afterLabel}
        </span>

        <input
          type="range"
          min={5}
          max={95}
          value={pos}
          onChange={(e) => setPos(Number(e.target.value))}
          onKeyDown={handleKeyDown}
          aria-label="Before and after comparison slider"
          aria-valuemin={5}
          aria-valuemax={95}
          aria-valuenow={pos}
          className="absolute inset-0 h-full w-full cursor-ew-resize touch-pan-y opacity-0"
        />
      </div>
    </div>
  );
};
