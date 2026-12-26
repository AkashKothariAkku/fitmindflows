import { icons, Dumbbell, type LucideProps } from "lucide-react";

const pascal = (s: string) => s.replace(/(^|[-_\s]+)(\w)/g, (_, __, c: string) => c.toUpperCase());
/** Server-only: resolves a lucide icon by name ("heart-pulse" | "HeartPulse"); falls back to Dumbbell. */
export function DynIcon({ name, ...p }: { name?: string } & LucideProps) {
  const I = (name && (icons as Record<string, React.ComponentType<LucideProps>>)[pascal(name)]) || Dumbbell;
  return <I aria-hidden {...p} />;
}
