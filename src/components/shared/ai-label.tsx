import { SparklesIcon } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

/**
 * Labels AI-written text with the model and generation time (docs/ui-ux-spec.md §4).
 * Every AI output in TrueZehn carries one of these.
 */
export function AiLabel({
  model,
  generatedAt,
  className,
}: {
  model: string;
  generatedAt: Date | string;
  className?: string;
}) {
  const at = typeof generatedAt === "string" ? new Date(generatedAt) : generatedAt;
  const when = at.toLocaleString("en", { dateStyle: "medium", timeStyle: "short" });
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          tabIndex={0}
          className={cn(
            "inline-flex items-center gap-1 rounded-md text-xs text-primary outline-none focus-visible:ring-2 focus-visible:ring-ring",
            className,
          )}
        >
          <SparklesIcon className="size-3" aria-hidden />
          <span>AI-written</span>
          <span className="sr-only">
            {" "}
            by {model}, {when}
          </span>
        </span>
      </TooltipTrigger>
      <TooltipContent>
        Written by {model} through Netlify AI Gateway · {when}
      </TooltipContent>
    </Tooltip>
  );
}
