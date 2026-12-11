import { FlaskConicalIcon } from "lucide-react";

/** Shown on every page of a sample workspace (FR-091). */
export function DemoBanner() {
  return (
    <div role="note" className="flex items-center gap-2 border-b border-attention/30 bg-attention/10 px-4 py-2 text-sm text-attention sm:px-6">
      <FlaskConicalIcon className="size-4 shrink-0" aria-hidden />
      <span>
        <strong className="font-medium">Sample workspace.</strong> Everything here is fictional demonstration data,
        clearly labelled Sample. Real integrations are never shown as connected.
      </span>
    </div>
  );
}
