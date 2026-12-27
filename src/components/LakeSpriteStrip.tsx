interface LakeSpriteStripProps {
  visible: boolean;
  onActivate?: () => void;
}

/**
 * Playful AI Studio-inspired miniature bioluminescent lake strip rendered inside
 * the idle composer. Cute cartoon-style sprites drift, bob, and swim smoothly on
 * GPU-composited transforms, then glide cleanly out the moment the user starts typing.
 */
export function LakeSpriteStrip({ visible, onActivate }: LakeSpriteStripProps) {
  return (
    <div
      aria-hidden="true"
      onClick={onActivate}
      className={`relative overflow-hidden transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${
        visible
          ? "mb-2 h-11 opacity-100 sm:h-12"
          : "pointer-events-none mb-0 h-0 opacity-0"
      }`}
    >
      <div className="arman-lake-surface relative h-full w-full overflow-hidden rounded-2xl border border-cyan-400/18">
        {/* Soft distant twilight glow */}
        <div className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-[#0b1936]/90 via-[#071f38]/50 to-transparent" />

        {/* Subtle glowing moon/orb reflection */}
        <div className="pointer-events-none absolute right-[14%] top-1 h-4 w-4 rounded-full bg-cyan-200/75 shadow-[0_0_14px_rgba(103,232,249,0.75)]" />
        <div className="pointer-events-none absolute right-[13%] bottom-1 h-2 w-7 rounded-full bg-cyan-300/20 blur-[2px]" />

        {/* Floating golden & cyan fireflies */}
        <span className="arman-firefly left-[10%] top-[22%]" />
        <span className="arman-firefly arman-firefly-delay-1 left-[38%] top-[18%]" />
        <span className="arman-firefly arman-firefly-delay-2 left-[66%] top-[24%]" />
        <span className="arman-firefly arman-firefly-delay-3 left-[88%] top-[20%]" />

        {/* Cute cartoon floating sprites cruising along the lake */}
        <div className="arman-lake-cruiser arman-cruise-duck">
          <svg viewBox="0 0 36 28" className="h-7 w-9" fill="none">
            {/* Soft water ripple */}
            <ellipse cx="18" cy="24" rx="13" ry="2.2" fill="#22D3EE" fillOpacity="0.28" />
            {/* Duck-bot body */}
            <path
              d="M8 18C8 13.8 11.4 12 16 12C20.4 12 24.5 13 26.8 11C27.5 13.5 27.6 17.5 25.5 20.5C23.6 23 19.6 23.5 15.2 23.5C10.8 23.5 8 21.6 8 18Z"
              fill="#67E8F9"
            />
            {/* Head */}
            <circle cx="14.5" cy="10.2" r="5.2" fill="#A5F3FC" />
            {/* Tiny visor / eye */}
            <rect x="11.4" y="8.4" width="6.2" height="2.6" rx="1.3" fill="#0F172A" />
            <circle cx="13.2" cy="9.7" r="0.85" fill="#22D3EE" />
            <circle cx="15.8" cy="9.7" r="0.85" fill="#22D3EE" />
            {/* Beak */}
            <path d="M9.5 10.6L6.4 11.4L9.5 12.6Z" fill="#FBBF24" />
            {/* Tiny wing accent */}
            <path d="M16.5 17C18.5 15.6 21.5 15.8 22.8 17.2C21.2 19 18 19.4 16.5 17Z" fill="#38BDF8" />
          </svg>
        </div>

        <div className="arman-lake-cruiser arman-cruise-boat">
          <svg viewBox="0 0 34 26" className="h-6 w-8" fill="none">
            <ellipse cx="17" cy="22.5" rx="11" ry="1.9" fill="#A855F7" fillOpacity="0.28" />
            {/* Sail */}
            <path d="M17 4L17 15L25 14L17 4Z" fill="#C084FC" />
            <path d="M17 6L17 15L11 14L17 6Z" fill="#E9D5FF" fillOpacity="0.92" />
            {/* Mast */}
            <rect x="16.4" y="4" width="1.2" height="12" fill="#F8FAFC" />
            {/* Hull */}
            <path d="M6.5 16H27.5L23.5 21.5H10.5L6.5 16Z" fill="#38BDF8" />
          </svg>
        </div>

        <div className="arman-lake-cruiser arman-cruise-spirit">
          <svg viewBox="0 0 28 28" className="h-6 w-6" fill="none">
            {/* Cute hovering mini-bot sprite */}
            <ellipse cx="14" cy="23.5" rx="8" ry="1.7" fill="#34D399" fillOpacity="0.3" />
            <path
              d="M7 15C7 10.6 10.1 7.5 14 7.5C17.9 7.5 21 10.6 21 15V19.5C21 20.6 19.8 21.2 18.8 20.6L17 19.4L15.1 20.7C14.4 21.2 13.6 21.2 12.9 20.7L11 19.4L9.2 20.6C8.2 21.2 7 20.6 7 19.5V15Z"
              fill="#F8FAFC"
            />
            <rect x="9.8" y="12.2" width="8.4" height="3.2" rx="1.6" fill="#0F172A" />
            <circle cx="12.3" cy="13.8" r="1" fill="#34D399" />
            <circle cx="15.7" cy="13.8" r="1" fill="#34D399" />
            {/* Antenna dot */}
            <line x1="14" y1="7.5" x2="14" y2="4.8" stroke="#67E8F9" strokeWidth="1.2" />
            <circle cx="14" cy="4.2" r="1.6" fill="#22D3EE" />
          </svg>
        </div>

        {/* Tiny fish swimming underneath the water line */}
        <div className="arman-lake-cruiser arman-cruise-fish">
          <svg viewBox="0 0 26 14" className="h-3.5 w-6" fill="none">
            <path d="M18 7L24 3V11L18 7Z" fill="#FB923C" fillOpacity="0.9" />
            <ellipse cx="12" cy="7" rx="7" ry="4" fill="#FDBA74" />
            <circle cx="8" cy="6.2" r="0.9" fill="#0F172A" />
          </svg>
        </div>

        <div className="arman-lake-cruiser arman-cruise-fish-2">
          <svg viewBox="0 0 22 12" className="h-3 w-5" fill="none">
            <path d="M6 6L1 2.5V9.5L6 6Z" fill="#22D3EE" fillOpacity="0.85" />
            <ellipse cx="11.5" cy="6" rx="6" ry="3.2" fill="#67E8F9" />
            <circle cx="14.8" cy="5.4" r="0.8" fill="#0F172A" />
          </svg>
        </div>

        {/* Animated glowing wave layers */}
        <svg
          className="arman-wave-track pointer-events-none absolute inset-x-0 bottom-0 h-5 w-[200%]"
          viewBox="0 0 800 32"
          preserveAspectRatio="none"
          fill="none"
        >
          <path
            d="M0 14C45 6 95 22 150 14C205 6 255 22 310 14C365 6 415 22 470 14C525 6 575 22 630 14C685 6 735 22 800 14V32H0V14Z"
            fill="rgba(34, 211, 238, 0.16)"
          />
          <path
            d="M0 19C60 11 115 25 180 18C245 11 300 25 365 18C430 11 495 25 560 18C625 11 690 25 800 18V32H0V19Z"
            fill="rgba(59, 130, 246, 0.22)"
          />
        </svg>

        {/* Quiet caption inside the lake */}
        <span className="pointer-events-none absolute left-3 top-1.5 font-mono text-[9px] tracking-[0.14em] text-cyan-200/55 uppercase">
          ARMAN · v6.0
        </span>
      </div>
    </div>
  );
}
