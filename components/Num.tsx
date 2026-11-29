"use client";

import { useEffect, useRef, useState } from "react";
import { inr, int, pct } from "@/lib/format";

const FORMAT = { int, inr, pct } as const;

// Counts from the previous value to the new one when the as-of date changes. Reduced motion: no tween.
export function Num({ value, as = "int", className = "" }: { value: number | null; as?: keyof typeof FORMAT; className?: string }) {
  const [shown, setShown] = useState(value);
  const from = useRef(value);

  useEffect(() => {
    if (value == null || from.current == null || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      from.current = value;
      setShown(value);
      return;
    }
    const start = from.current, t0 = performance.now(), dur = 450;
    let raf = 0;
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / dur);
      const e = 1 - Math.pow(1 - k, 3);
      setShown(start + (value - start) * e);
      if (k < 1) raf = requestAnimationFrame(tick);
      else from.current = value;
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); from.current = value; };
  }, [value]);

  return <span className={`num ${className}`}>{FORMAT[as](shown)}</span>;
}
