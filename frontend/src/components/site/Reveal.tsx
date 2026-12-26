import type { ReactNode } from "react";

/** Scroll reveal. Pure CSS (see `.reveal` in globals.css): a server component with no hydration cost, no layout reads and no CLS. `delay` is kept for API compatibility. */
export function Reveal({ children, className = "" }: { children: ReactNode; delay?: number; className?: string }) {
  return <div className={`reveal ${className}`}>{children}</div>;
}
