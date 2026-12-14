import { cn } from "@/lib/utils";

/**
 * TrueZehn mark: a sunrise over a horizon line (the morning brief) whose rays are also
 * the strata of a record kept over time. Original artwork; uses currentColor and tokens only.
 */
export function Logomark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden className={cn("size-6", className)}>
      <rect width="32" height="32" rx="8" className="fill-primary" />
      <path d="M8 21a8 8 0 0 1 16 0" className="fill-primary-foreground/90" />
      <path d="M6 21h20" strokeWidth="2" strokeLinecap="round" className="stroke-primary-foreground" />
      <path d="M9 25h14" strokeWidth="2" strokeLinecap="round" className="stroke-primary-foreground/60" />
      <path d="M16 7v3M9.5 9.5l2 2M22.5 9.5l-2 2" strokeWidth="2" strokeLinecap="round" className="stroke-primary-foreground/80" />
    </svg>
  );
}

export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2 font-semibold tracking-tight", className)}>
      <Logomark />
      <span>TrueZehn</span>
    </span>
  );
}
