import { useEffect, useRef, useState } from "react";
import { ARCH, LATTICE, PAGE_LEFT, PAGE_RIGHT } from "@/components/livingMarkPaths";
import "@/styles/living-mark.css";

/**
 * The Yagona mark that takes part in the sign-in. On load the book opens, the ball rises
 * and the arch is drawn over it. Moods:
 *   look  - leans towards the form while the login is being typed;
 *   cover - the pages close over the ball while a hidden password is being typed;
 *   no    - shakes its head after a failed sign-in;
 *   enter - the ball flies into the star of the arch and the star opens into the cabinet
 *           (ENTER_MS long: the page waits for it before it moves on).
 * The ball also leans a little towards the pointer, and hops when clicked.
 */
export const ENTER_MS = 900;

export default function LivingMark({ mood = "" }) {
  const [awake, setAwake] = useState(false);
  const [hop, setHop] = useState(false);
  const root = useRef(null);
  useEffect(() => {
    const timer = window.setTimeout(() => setAwake(true), 120);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    let frame = 0;
    function follow(event) {
      if (event.pointerType === "touch") return;
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => {
        const svg = root.current;
        if (!svg) return;
        const box = svg.getBoundingClientRect();
        const dx = event.clientX - (box.left + box.width / 2);
        const dy = event.clientY - (box.top + box.height * 0.54);
        const reach = Math.min(1, Math.hypot(dx, dy) / 420) * 24;
        const angle = Math.atan2(dy, dx);
        svg.style.setProperty("--gx", `${(Math.cos(angle) * reach).toFixed(1)}px`);
        svg.style.setProperty("--gy", `${(Math.sin(angle) * reach).toFixed(1)}px`);
      });
    }
    window.addEventListener("pointermove", follow, { passive: true });
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", follow);
    };
  }, []);

  return (
    <svg
      ref={root}
      className={`ym${awake ? " is-awake" : ""}${awake && mood ? ` is-${mood}` : ""}`}
      viewBox="90 56 844 880"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id="ym-left" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#0d95fa" />
          <stop offset="1" stopColor="#0072ff" />
        </linearGradient>
        <linearGradient id="ym-right" x1="1" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#062c78" />
          <stop offset="1" stopColor="#0c4aa6" />
        </linearGradient>
        <linearGradient id="ym-arch" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#02388a" />
          <stop offset="1" stopColor="#001766" />
        </linearGradient>
        <linearGradient id="ym-lattice" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#06bdae" />
          <stop offset="1" stopColor="#078680" />
        </linearGradient>
        <linearGradient id="ym-ball" x1=".2" y1=".1" x2=".8" y2=".95">
          <stop offset="0" stopColor="#0fdfd0" />
          <stop offset="1" stopColor="#00666f" />
        </linearGradient>
        <clipPath id="ym-clip-left"><path d={PAGE_LEFT} /></clipPath>
        <clipPath id="ym-clip-right"><path d={PAGE_RIGHT} /></clipPath>
        {/* A thick line along the arch: drawing it uncovers the arch from the feet to the top. */}
        <mask id="ym-draw" maskUnits="userSpaceOnUse" x="0" y="0" width="1024" height="1024">
          <g className="ym-pen">
            <path pathLength="1" d="M392 500C350 455 300 428 238 406C252 272 362 196 560 66" />
            <path pathLength="1" d="M632 500C674 455 724 428 786 406C772 272 662 196 464 66" />
          </g>
        </mask>
        <mask id="ym-bloom" maskUnits="userSpaceOnUse" x="0" y="0" width="1024" height="1024">
          <circle className="ym-light" cx="512" cy="480" r="420" fill="#fff" />
        </mask>
      </defs>

      <g>
        <path mask="url(#ym-draw)" d={ARCH} fill="url(#ym-arch)" />
        <path mask="url(#ym-bloom)" d={LATTICE} fill="url(#ym-lattice)" fillRule="evenodd" />
      </g>
      <g className="ym-ball">
        <g className="ym-shake">
          <g className="ym-gaze">
            <g className={hop ? "ym-hop" : undefined} onAnimationEnd={() => setHop(false)}>
              <circle className="ym-float" cx="512" cy="534" r="85" fill="url(#ym-ball)" onClick={() => setHop(true)} />
            </g>
          </g>
        </g>
      </g>
      <g className="ym-page ym-page-left">
        <g clipPath="url(#ym-clip-left)">
          <path d="M100 420H514V930H100z" fill="#0061fd" />
          <path d="M100 420H514V850C505 700 330 590 128 534z" fill="url(#ym-left)" />
        </g>
      </g>
      <g className="ym-page ym-page-right">
        <g clipPath="url(#ym-clip-right)">
          <path d="M510 420H924V930H510z" fill="#021c65" />
          <path d="M924 420H510V850C519 700 694 590 896 534z" fill="url(#ym-right)" />
        </g>
      </g>
      <path className="ym-gate" d="M512 240L529.6 257.6H554.4V282.4L572 300L554.4 317.6V342.4H529.6L512 360L494.4 342.4H469.6V317.6L452 300L469.6 282.4V257.6H494.4z" />
    </svg>
  );
}
